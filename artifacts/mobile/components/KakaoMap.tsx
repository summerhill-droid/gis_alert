import { Feather } from "@expo/vector-icons";
import React, { useCallback, useEffect, useMemo, useRef } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { WebView, WebViewMessageEvent } from "react-native-webview";

import { DANGER_ZONES } from "@/data/dangerZones";
import { useColors } from "@/hooks/useColors";
import { useProtection } from "@/contexts/ProtectionContext";
import { stripParens } from "@/lib/crosswalkName";
import { consumeMapTarget, subscribeMapTarget } from "@/lib/mapTarget";
import { useV2XSignals } from "@/hooks/useV2XSignals";
// 빌드 스크립트(`scripts/src/buildCrosswalks.ts`)가 생성하는 컴팩트 튜플:
// [id, gu, address, intersection, lat, lng] — 39k행. require()로 Metro 번들에 포함됨.
import CROSSWALKS_RAW from "@/assets/crosswalks.json";

const KAKAO_KEY = "f24b3e12e3246e647e222f62c534115a";
// 한 번에 렌더하는 핀의 상한. 매우 줌아웃된 상태에서 수천개를 그리지 않도록 보호.
const MAX_PINS = 300;

type Crosswalk = {
  id: string;
  gu: string;
  address: string;
  intersection: string; // 괄호 제거된 표시용 이름
  lat: number;
  lng: number;
};
type Tuple = [string, string, string, string, number, number];
// 빌드 단계에서 "-"/빈값은 빈 문자열로 정규화됨. 여기서는 추가로 괄호 제거만 수행.
const CROSSWALKS: Crosswalk[] = (CROSSWALKS_RAW as Tuple[]).map(
  ([id, gu, address, intersection, lat, lng]) => ({
    id,
    gu,
    address,
    intersection: stripParens(intersection),
    lat,
    lng,
  }),
);

/** 지도 viewport(bbox) 안의 횡단보도만 추려서 반환. */
function findInBounds(
  list: Crosswalk[],
  swLat: number,
  swLng: number,
  neLat: number,
  neLng: number,
  cap: number,
): Crosswalk[] {
  const loLat = Math.min(swLat, neLat);
  const hiLat = Math.max(swLat, neLat);
  const loLng = Math.min(swLng, neLng);
  const hiLng = Math.max(swLng, neLng);
  const out: Crosswalk[] = [];
  for (const c of list) {
    if (c.lat < loLat || c.lat > hiLat) continue;
    if (c.lng < loLng || c.lng > hiLng) continue;
    out.push(c);
    if (out.length >= cap) break;
  }
  return out;
}

function buildHtml(bg: string) {
  const zones = JSON.stringify(DANGER_ZONES);
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"/>
<style>
  html,body,#map{margin:0;padding:0;width:100%;height:100%;background:${bg};}
  .pulse{
    width:22px;height:22px;border-radius:50%;
    background:#3B82F6;border:3px solid #fff;
    box-shadow:0 0 0 0 rgba(59,130,246,0.6);
    animation:pulse 1.6s infinite;
  }
  @keyframes pulse{
    0%{box-shadow:0 0 0 0 rgba(59,130,246,0.6);}
    70%{box-shadow:0 0 0 18px rgba(59,130,246,0);}
    100%{box-shadow:0 0 0 0 rgba(59,130,246,0);}
  }
  /* 횡단보도 핀 — 위치 정렬은 CustomOverlay 의 xAnchor/yAnchor (둘 다 0.5) 가
     담당한다. CSS 에서 translate(-50%,-50%) 같은 중앙 보정을 추가로 걸면
     좌표에서 어긋나므로 절대 추가하지 말 것. transition/scale 만 사용. */
  /* CSV 횡단보도 핀 — V2X 마커(채워진 큰 원)와 시각적으로 구분되도록
     흰색 배경 + 회색 테두리의 작은 원. */
  .cw-pin{
    width:16px;height:16px;border-radius:50%;
    background:transparent;border:2px solid #2196F3;
    box-shadow:0 1px 3px rgba(0,0,0,0.4);
    transition:transform .15s ease, box-shadow .15s ease;
    cursor:pointer;
    touch-action:manipulation;
    -webkit-user-select:none;user-select:none;
  }
  .cw-pin.pressing{
    transform:scale(1.6);
    box-shadow:0 4px 10px rgba(0,0,0,0.45);
  }
  /* 팝업 — yAnchor:1.0 + xAnchor:0.5 로 핀 바로 위에 정렬.
     수직 갭만 margin-bottom 으로 확보 (수평 보정 금지). */
  .cw-popup{
    background:rgba(11,16,32,0.95);
    color:#F4F6FB;
    padding:8px 12px;
    border-radius:12px;
    border:1px solid rgba(255,255,255,0.12);
    font:600 12.5px -apple-system,Inter,"Apple SD Gothic Neo",sans-serif;
    white-space:nowrap;
    box-shadow:0 8px 24px rgba(0,0,0,0.5);
    pointer-events:none;
    margin-bottom:14px;
  }
  /* Crosswalks 탭에서 선택된 핀을 강조하는 빨간 물방울(teardrop) 마커.
     일반 cw-pin 과 시각적으로 확실히 구분되도록 SVG 로 그린다.
     위치 정렬은 Kakao CustomOverlay 의 xAnchor:0.5 / yAnchor:1.0 에 일임.
     CSS transform 으로 이중 보정하지 않는다 (그러면 좌표에서 어긋남). */
  .cw-highlight{
    pointer-events:none;
    filter:drop-shadow(0 4px 8px rgba(0,0,0,0.55));
    animation:hl-bounce 1.4s ease-in-out infinite;
    transform-origin:50% 100%;
  }
  @keyframes hl-bounce{
    0%,100%{transform:translateY(0);}
    50%{transform:translateY(-4px);}
  }
  /* 핀 위쪽에 떠 있는 교차로명 라벨.
     CustomOverlay 의 xAnchor:0.5 + yAnchor:1.0 로 라벨의 하단-중앙이 좌표에 정렬됨.
     핀(반경 7px) 위로 띄우기 위한 수직 갭만 margin-bottom 으로 확보. 수평 보정 금지. */
  .cw-label{
    margin-bottom:10px;
    background:rgba(255,255,255,0.95);
    color:#0B1020;
    padding:2px 7px;
    border-radius:8px;
    border:1px solid rgba(0,0,0,0.08);
    font:600 10.5px -apple-system,Inter,"Apple SD Gothic Neo",sans-serif;
    white-space:nowrap;
    box-shadow:0 2px 5px rgba(0,0,0,0.25);
    pointer-events:none;
    letter-spacing:0.1px;
  }
  /* V2X 보행 신호 마커 — 교차로 좌표 정중앙 정렬(xAnchor:0.5/yAnchor:0.5).
     색상은 인라인 background 로, 라벨은 별도 오버레이로 핀 우측에 띄움. */
  .v2x-pin{
    width:16px;height:16px;border-radius:50%;
    border:2px solid #fff;
    box-shadow:0 0 0 1px rgba(0,0,0,0.4), 0 2px 6px rgba(0,0,0,0.45);
    pointer-events:none;
  }
  .v2x-pin.green{ background:#4CAF50; }
  .v2x-pin.red  { background:#E84545; }
  .v2x-pin.grey { background:#666666; }
  /* 라벨: 핀 오른쪽에 살짝 띄워서 부착. xAnchor:0 + yAnchor:0.5 로 좌표 우측에 붙음.
     수평 갭은 margin-left 로 확보 (CSS translate 보정 금지). */
  .v2x-label{
    margin-left:14px;
    background:rgba(11,16,32,0.85);
    color:#F4F6FB;
    padding:2px 7px;
    border-radius:999px;
    border:1px solid rgba(255,255,255,0.12);
    font:700 11px -apple-system,Inter,"Apple SD Gothic Neo",sans-serif;
    white-space:nowrap;
    box-shadow:0 2px 6px rgba(0,0,0,0.4);
    pointer-events:none;
    letter-spacing:0.2px;
  }
</style>
<script src="https://dapi.kakao.com/v2/maps/sdk.js?appkey=${KAKAO_KEY}"></script>
</head><body>
<div id="map"></div>
<script>
  var ZONES = ${zones};
  var map, userOverlay;
  var sevColor = { 1:'#FFB020', 2:'#FF7A1A', 3:'#FF3B5C' };

  var crosswalkOverlays = [];
  var popupOverlay = null;
  var popupHideTimer = null;
  var highlightOverlay = null;
  var v2xOverlays = [];
  var userLat = 37.5665, userLng = 126.978;

  function post(msg){
    if (window.ReactNativeWebView) {
      window.ReactNativeWebView.postMessage(JSON.stringify(msg));
    }
    try { window.parent && window.parent.postMessage({ __kakaomap: msg }, '*'); } catch(e){}
  }

  function emitBounds(){
    if (!map) return;
    var b = map.getBounds();
    var sw = b.getSouthWest(), ne = b.getNorthEast();
    post({
      type:'bounds',
      swLat: sw.getLat(), swLng: sw.getLng(),
      neLat: ne.getLat(), neLng: ne.getLng()
    });
  }

  function init(){
    map = new kakao.maps.Map(document.getElementById('map'), {
      center: new kakao.maps.LatLng(userLat, userLng),
      level: 3,
      draggable: true
    });

    ZONES.forEach(function(z){
      new kakao.maps.Circle({
        map: map,
        center: new kakao.maps.LatLng(z.lat, z.lng),
        radius: z.radius,
        strokeWeight: 2,
        strokeColor: sevColor[z.severity],
        strokeOpacity: 0.95,
        strokeStyle: 'solid',
        fillColor: sevColor[z.severity],
        fillOpacity: 0.18
      });

      var el = document.createElement('div');
      el.style.cssText = 'transform:translate(-50%,-100%);background:'+sevColor[z.severity]+';color:#0B1020;font:600 11px -apple-system,Inter,sans-serif;padding:4px 8px;border-radius:999px;white-space:nowrap;box-shadow:0 4px 12px rgba(0,0,0,0.35);';
      el.textContent = z.name;
      new kakao.maps.CustomOverlay({
        map: map,
        position: new kakao.maps.LatLng(z.lat, z.lng),
        content: el,
        yAnchor: 1.6,
        xAnchor: 0.5
      });
    });

    var dot = document.createElement('div');
    dot.className = 'pulse';
    userOverlay = new kakao.maps.CustomOverlay({
      map: map,
      position: new kakao.maps.LatLng(userLat, userLng),
      content: dot,
      yAnchor: 0.5, xAnchor: 0.5,
      // 항상 다른 모든 마커(횡단보도/V2X/팝업/하이라이트) 위에 렌더.
      zIndex: 9999
    });

    kakao.maps.event.addListener(map, 'click', hidePopup);
    // 사양: 사용자가 지도를 움직이거나 줌하면 viewport 안의 핀을 다시 계산.
    kakao.maps.event.addListener(map, 'idle', emitBounds);

    post({type:'ready'});
    // 초기 bounds 도 즉시 전송 (idle 이 항상 발화한다는 보장이 없는 환경 대비).
    setTimeout(emitBounds, 0);
  }

  /* ───────── 거리 계산 ───────── */
  function haversine(lat1, lng1, lat2, lng2){
    var R = 6371000;
    var toRad = function(d){ return d * Math.PI / 180; };
    var dLat = toRad(lat2 - lat1);
    var dLng = toRad(lng2 - lng1);
    var a = Math.sin(dLat/2)*Math.sin(dLat/2) +
            Math.cos(toRad(lat1))*Math.cos(toRad(lat2))*Math.sin(dLng/2)*Math.sin(dLng/2);
    return 2 * R * Math.asin(Math.sqrt(a));
  }
  function formatDist(m){
    if (m == null) return '';
    return m < 1000 ? Math.round(m) + 'm' : (m/1000).toFixed(1) + 'km';
  }

  /* ───────── 팝업 ───────── */
  function showPopup(item, lat, lng){
    hidePopup();
    var dist = haversine(userLat, userLng, lat, lng);
    var name = item.intersection || item.address || ('ID ' + item.id);
    var el = document.createElement('div');
    el.className = 'cw-popup';
    el.textContent = name + ' · ' + formatDist(dist);
    popupOverlay = new kakao.maps.CustomOverlay({
      map: map,
      position: new kakao.maps.LatLng(lat, lng),
      content: el,
      yAnchor: 1.0, xAnchor: 0.5,
      zIndex: 80
    });
    clearTimeout(popupHideTimer);
    popupHideTimer = setTimeout(hidePopup, 3500);
  }
  function hidePopup(){
    if (popupOverlay) { popupOverlay.setMap(null); popupOverlay = null; }
    clearTimeout(popupHideTimer);
  }

  /* ───────── 횡단보도 핀 렌더 ───────── */
  function clearCrosswalks(){
    crosswalkOverlays.forEach(function(o){ o.setMap(null); });
    crosswalkOverlays = [];
  }
  function renderCrosswalks(items){
    clearCrosswalks();
    items.forEach(function(item){
      var pos = new kakao.maps.LatLng(item.lat, item.lng);

      var el = document.createElement('div');
      el.className = 'cw-pin';
      // 사양: 탭 시 팝업(교차로명 · 거리). pointerdown 으로 약간의 피드백.
      var onTap = function(e){
        e.stopPropagation && e.stopPropagation();
        showPopup(item, item.lat, item.lng);
      };
      el.addEventListener('click', onTap);
      el.addEventListener('touchend', function(e){
        // touch 환경에서는 click 합성 지연이 있을 수 있으므로 직접 처리.
        e.preventDefault && e.preventDefault();
        onTap(e);
      });

      var ov = new kakao.maps.CustomOverlay({
        map: map,
        position: pos,
        content: el,
        yAnchor: 0.5, xAnchor: 0.5,
        zIndex: 20
      });
      crosswalkOverlays.push(ov);

      // 교차로명 라벨 — 핀 위쪽 중앙에 흰 배경 칩으로 표시.
      // 데이터 파이프라인에서 이미 괄호 제거 + "-"/빈값은 빈 문자열로 정규화됨.
      var name = (item.intersection || '').trim();
      if (name && name !== '-') {
        var lbl = document.createElement('div');
        lbl.className = 'cw-label';
        lbl.textContent = name;
        var lblOv = new kakao.maps.CustomOverlay({
          map: map,
          position: pos,
          content: lbl,
          // 라벨 하단-중앙이 좌표에 정렬되도록 yAnchor:1.0, xAnchor:0.5.
          yAnchor: 1.0, xAnchor: 0.5,
          zIndex: 21
        });
        crosswalkOverlays.push(lblOv);
      }
    });
  }

  /* ───────── V2X 보행 신호 마커 ───────── */
  function clearV2X(){
    v2xOverlays.forEach(function(o){ o.setMap(null); });
    v2xOverlays = [];
  }
  function renderV2X(items){
    clearV2X();
    if (!items || !items.length) return;
    var emoji = { green:'🟢', red:'🔴', grey:'⚪' };
    items.forEach(function(it){
      if (it.lat == null || it.lng == null) return;
      var pos = new kakao.maps.LatLng(it.lat, it.lng);
      var color = (it.color === 'green' || it.color === 'red') ? it.color : 'grey';

      // 핀
      var dot = document.createElement('div');
      dot.className = 'v2x-pin ' + color;
      var pinOv = new kakao.maps.CustomOverlay({
        map: map,
        position: pos,
        content: dot,
        yAnchor: 0.5, xAnchor: 0.5,
        zIndex: 30
      });
      v2xOverlays.push(pinOv);

      // 라벨 — 핀 우측에 부착.
      //  - green/red: "🟢 12s" / "🔴 5s" (잔여시간 없으면 emoji 만)
      //  - grey: "⚫ 망원역" 형태 (교차로명 있을 때만 표시, 시간 없음)
      var labelText = null;
      if (color === 'grey') {
        if (it.name) labelText = emoji.grey + ' ' + it.name;
      } else {
        var hasSec = (typeof it.remainingSec === 'number' && isFinite(it.remainingSec));
        labelText = emoji[color] + (hasSec ? (' ' + it.remainingSec + 's') : '');
      }
      if (labelText) {
        var lbl = document.createElement('div');
        lbl.className = 'v2x-label';
        lbl.textContent = labelText;
        var lblOv = new kakao.maps.CustomOverlay({
          map: map,
          position: pos,
          content: lbl,
          // 핀(반경 8px) 오른쪽에 라벨 좌측이 닿도록 yAnchor:0.5 / xAnchor:0.
          yAnchor: 0.5, xAnchor: 0,
          zIndex: 31
        });
        v2xOverlays.push(lblOv);
      }
    });
  }

  /* ───────── 외부에 노출되는 API ───────── */
  window.updateLocation = function(lat, lng, follow){
    userLat = lat; userLng = lng;
    if (!userOverlay) return;
    var p = new kakao.maps.LatLng(lat, lng);
    userOverlay.setPosition(p);
    if (follow) map.panTo(p);
  };
  window.setUser = window.updateLocation;

  window.updateCrosswalks = function(items){
    if (!map) return;
    renderCrosswalks(items || []);
  };

  window.updateV2XSignals = function(items){
    if (!map) return;
    renderV2X(items || []);
  };

  window.recenter = function(lat, lng){
    if (!map) return;
    map.setLevel(3);
    map.panTo(new kakao.maps.LatLng(lat, lng));
  };
  window.centerMap = function(lat, lng){
    if (!map) return;
    map.setLevel(2);
    map.panTo(new kakao.maps.LatLng(lat, lng));
  };
  // 빨간 teardrop SVG. xAnchor/yAnchor 는 마커의 뾰족한 끝이 좌표에 닿도록 조정.
  window.setHighlight = function(lat, lng){
    if (!map) return;
    window.clearHighlight();
    var el = document.createElement('div');
    el.className = 'cw-highlight';
    el.innerHTML =
      '<svg width="30" height="40" viewBox="0 0 24 32" xmlns="http://www.w3.org/2000/svg">' +
        '<path d="M12 0 C5 0 0 5 0 12 C0 21 12 32 12 32 C12 32 24 21 24 12 C24 5 19 0 12 0 Z" ' +
              'fill="#EF4444" stroke="#fff" stroke-width="2"/>' +
        '<circle cx="12" cy="11" r="4" fill="#fff"/>' +
      '</svg>';
    highlightOverlay = new kakao.maps.CustomOverlay({
      map: map,
      position: new kakao.maps.LatLng(lat, lng),
      content: el,
      yAnchor: 1.0, xAnchor: 0.5,
      zIndex: 60
    });
  };
  window.clearHighlight = function(){
    if (highlightOverlay) {
      highlightOverlay.setMap(null);
      highlightOverlay = null;
    }
  };
  // RN 쪽에서 명시적으로 bounds 재요청.
  window.requestBounds = function(){ emitBounds(); };

  kakao.maps.load(init);
</script>
</body></html>`;
}

export function KakaoMap() {
  const colors = useColors();
  const webRef = useRef<WebView>(null);
  const html = useMemo(() => buildHtml(colors.background), [colors.background]);
  const { position } = useProtection();
  const readyRef = useRef(false);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const v2xSignals = useV2XSignals();

  /** WebView(네이티브) + iframe(웹) 양쪽에 동일 스크립트를 주입. */
  const runInWebview = useCallback((js: string) => {
    if (Platform.OS === "web") {
      const w = iframeRef.current?.contentWindow as
        | (Window & { eval?: (s: string) => unknown })
        | undefined;
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (w as any)?.eval?.(js);
      } catch {
        // iframe 미준비 등은 무시
      }
    } else {
      webRef.current?.injectJavaScript(js + " true;");
    }
  }, []);

  // viewport 안의 핀 목록을 계산해 WebView 로 푸시.
  const pushPinsForBounds = useCallback(
    (swLat: number, swLng: number, neLat: number, neLng: number) => {
      const pins = findInBounds(CROSSWALKS, swLat, swLng, neLat, neLng, MAX_PINS);
      runInWebview(
        `window.updateCrosswalks && window.updateCrosswalks(${JSON.stringify(pins)});`,
      );
    },
    [runInWebview],
  );

  // 사용자 위치 갱신은 WebView 의 사용자 dot 위치만 갱신.
  // 핀 갱신은 viewport(idle) 기반으로 분리되어 위치 변경과 독립적으로 동작.
  useEffect(() => {
    if (!readyRef.current) return;
    runInWebview(
      `window.updateLocation && window.updateLocation(${position.lat}, ${position.lng}, false);`,
    );
  }, [position.lat, position.lng, runInWebview]);

  // V2X 보행 신호: 2초마다 갱신되는 마커 배열을 그대로 WebView 로 푸시.
  // 빈 배열도 보내서(=업스트림 실패) 이전 마커가 stale 하게 남지 않도록 한다.
  useEffect(() => {
    if (!readyRef.current) return;
    runInWebview(
      `window.updateV2XSignals && window.updateV2XSignals(${JSON.stringify(v2xSignals)});`,
    );
  }, [v2xSignals, runInWebview]);

  // Crosswalks 탭에서 setMapTarget 으로 푸시한 좌표를 받아 지도 중앙으로 이동 + 강조 핀 표시.
  const pendingTargetRef = useRef<{ lat: number; lng: number } | null>(null);
  useEffect(() => {
    const flush = (lat: number, lng: number) => {
      if (!readyRef.current) {
        pendingTargetRef.current = { lat, lng };
        return;
      }
      runInWebview(
        `window.centerMap && window.centerMap(${lat}, ${lng});` +
          `window.setHighlight && window.setHighlight(${lat}, ${lng});`,
      );
    };
    const unsub = subscribeMapTarget((t) => flush(t.lat, t.lng));
    const initial = consumeMapTarget();
    if (initial) flush(initial.lat, initial.lng);
    return unsub;
  }, [runInWebview]);

  // "내 위치" 리셋 버튼: 사용자 GPS 로 다시 센터 + 강조 핀 제거.
  const handleRecenterToMe = () => {
    runInWebview(
      `window.recenter && window.recenter(${position.lat}, ${position.lng});` +
        `window.clearHighlight && window.clearHighlight();`,
    );
  };

  const handleReady = () => {
    if (readyRef.current) return;
    readyRef.current = true;
    runInWebview(
      `window.updateLocation && window.updateLocation(${position.lat}, ${position.lng}, true);` +
        `window.requestBounds && window.requestBounds();` +
        `window.updateV2XSignals && window.updateV2XSignals(${JSON.stringify(v2xSignals)});`,
    );
    const pending = pendingTargetRef.current;
    if (pending) {
      pendingTargetRef.current = null;
      runInWebview(
        `window.centerMap && window.centerMap(${pending.lat}, ${pending.lng});` +
          `window.setHighlight && window.setHighlight(${pending.lat}, ${pending.lng});`,
      );
    }
  };

  // WebView → RN 메시지: { type:'ready' } 또는 { type:'bounds', swLat,..., neLng }.
  const handleMessageData = useCallback(
    (data: unknown) => {
      if (!data || typeof data !== "object") return;
      const msg = data as { type?: string };
      if (msg.type === "ready") {
        handleReady();
      } else if (msg.type === "bounds") {
        const b = msg as {
          swLat: number;
          swLng: number;
          neLat: number;
          neLng: number;
        };
        pushPinsForBounds(b.swLat, b.swLng, b.neLat, b.neLng);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pushPinsForBounds],
  );

  const onMessage = (e: WebViewMessageEvent) => {
    try {
      handleMessageData(JSON.parse(e.nativeEvent.data));
    } catch {}
  };

  // 웹(iframe): 부모 window 에서 메시지 수신.
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const onMsg = (e: MessageEvent) => {
      const payload = (e?.data as { __kakaomap?: unknown })?.__kakaomap;
      if (payload == null) return;
      // 구버전 호환: 'ready' 문자열 그대로도 처리.
      if (payload === "ready") handleReady();
      else handleMessageData(payload);
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handleMessageData]);

  const insets = useSafeAreaInsets();
  const buttonBottom = (insets.bottom || 0) + 86;

  const myLocationButton = (
    <Pressable
      onPress={handleRecenterToMe}
      accessibilityLabel="내 위치로 이동"
      style={({ pressed }) => [
        styles.locBtn,
        {
          bottom: buttonBottom,
          backgroundColor: colors.card,
          borderColor: colors.border,
          opacity: pressed ? 0.75 : 1,
        },
      ]}
    >
      <Feather name="navigation" size={20} color={colors.accent} />
    </Pressable>
  );

  if (Platform.OS === "web") {
    return (
      <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]}>
        <iframe
          ref={iframeRef}
          title="kakao-map"
          srcDoc={html}
          style={{ border: 0, width: "100%", height: "100%" }}
        />
        {myLocationButton}
      </View>
    );
  }

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]}>
      <WebView
        ref={webRef}
        style={StyleSheet.absoluteFill}
        originWhitelist={["*"]}
        source={{ html, baseUrl: "https://localhost" }}
        onMessage={onMessage}
        javaScriptEnabled
        domStorageEnabled
        mixedContentMode="always"
        setSupportMultipleWindows={false}
        androidLayerType="hardware"
      />
      {myLocationButton}
    </View>
  );
}

const styles = StyleSheet.create({
  locBtn: {
    position: "absolute",
    right: 14,
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    shadowColor: "#000",
    shadowOpacity: 0.35,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
});
