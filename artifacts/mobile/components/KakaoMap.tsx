import { Feather } from "@expo/vector-icons";
import React, { useEffect, useMemo, useRef } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { WebView, WebViewMessageEvent } from "react-native-webview";

import { DANGER_ZONES } from "@/data/dangerZones";
import { useColors } from "@/hooks/useColors";
import { useProtection } from "@/contexts/ProtectionContext";
import { consumeMapTarget, subscribeMapTarget } from "@/lib/mapTarget";
// 빌드 스크립트(`scripts/src/buildCrosswalks.ts`)가 생성하는 컴팩트 튜플:
// [id, gu, address, intersection, lat, lng] — 39k행. require()로 Metro 번들에 포함됨.
import CROSSWALKS_RAW from "@/assets/crosswalks.json";

const KAKAO_KEY = "f24b3e12e3246e647e222f62c534115a";
const NEARBY_RADIUS_M = 500;

type Crosswalk = {
  id: string;
  gu: string;
  address: string;
  intersection: string;
  lat: number;
  lng: number;
};
type Tuple = [string, string, string, string, number, number];
const CROSSWALKS: Crosswalk[] = (CROSSWALKS_RAW as Tuple[]).map(
  ([id, gu, address, intersection, lat, lng]) => ({
    id,
    gu,
    address,
    intersection,
    lat,
    lng,
  }),
);

/** 두 좌표 간 거리(m). */
function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/** 1차 bbox 프리필터로 39k → 수십개 수준으로 좁힌 뒤 haversine 으로 확정. */
function findNearby(
  list: Crosswalk[],
  lat: number,
  lng: number,
  radiusM: number,
): Array<Crosswalk & { distance: number }> {
  const dLat = radiusM / 111_000;
  const dLng = radiusM / (111_000 * Math.max(Math.cos((lat * Math.PI) / 180), 0.01));
  const loLat = lat - dLat;
  const hiLat = lat + dLat;
  const loLng = lng - dLng;
  const hiLng = lng + dLng;
  const out: Array<Crosswalk & { distance: number }> = [];
  for (const c of list) {
    if (c.lat < loLat || c.lat > hiLat || c.lng < loLng || c.lng > hiLng) continue;
    const d = haversineMeters(lat, lng, c.lat, c.lng);
    if (d <= radiusM) out.push({ ...c, distance: d });
  }
  out.sort((a, b) => a.distance - b.distance);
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
  /* 횡단보도 핀 — 길게 눌렀을 때 살짝 커지도록 transition */
  .cw-pin{
    width:14px;height:14px;border-radius:50%;
    background:#22C58B;border:2px solid #fff;
    box-shadow:0 2px 6px rgba(0,0,0,0.5);
    transform:translate(-50%,-50%);
    transition:transform .15s ease, box-shadow .15s ease;
    cursor:pointer;
    touch-action:none;
    -webkit-user-select:none;user-select:none;
  }
  .cw-pin.pressing{
    transform:translate(-50%,-50%) scale(1.6);
    box-shadow:0 4px 12px rgba(34,197,139,0.6);
  }
  .cw-popup{
    transform:translate(-50%,-115%);
    background:rgba(11,16,32,0.95);
    color:#F4F6FB;
    padding:8px 12px;
    border-radius:12px;
    border:1px solid rgba(255,255,255,0.12);
    font:600 12px -apple-system,Inter,"Apple SD Gothic Neo",sans-serif;
    white-space:nowrap;
    box-shadow:0 8px 24px rgba(0,0,0,0.5);
    pointer-events:none;
  }
  .cw-popup .name{font-size:12.5px;}
  .cw-popup .dist{font-size:11px;color:#8C97B5;font-weight:500;margin-top:2px;}
  /* Crosswalks 탭에서 선택된 핀을 강조하는 오버레이.
     일반 cw-pin 보다 큼 + 파란색 + 펄스 링으로 시각 차별화. */
  .cw-highlight{
    width:22px;height:22px;border-radius:50%;
    background:#3B82F6;border:3px solid #fff;
    box-shadow:0 0 0 4px rgba(59,130,246,0.35), 0 4px 14px rgba(0,0,0,0.55);
    transform:translate(-50%,-50%);
    animation:hl-pulse 1.4s infinite;
    pointer-events:none;
  }
  @keyframes hl-pulse{
    0%{box-shadow:0 0 0 4px rgba(59,130,246,0.45), 0 4px 14px rgba(0,0,0,0.55);}
    70%{box-shadow:0 0 0 16px rgba(59,130,246,0), 0 4px 14px rgba(0,0,0,0.55);}
    100%{box-shadow:0 0 0 4px rgba(59,130,246,0), 0 4px 14px rgba(0,0,0,0.55);}
  }
  /* 핀 옆 교차로명 라벨 — 교차로명이 있을 때만 렌더 */
  .cw-label{
    transform:translate(8px,-50%);
    background:rgba(11,16,32,0.78);
    color:#F4F6FB;
    padding:2px 7px;
    border-radius:8px;
    border:1px solid rgba(255,255,255,0.1);
    font:600 10.5px -apple-system,Inter,"Apple SD Gothic Neo",sans-serif;
    white-space:nowrap;
    box-shadow:0 2px 6px rgba(0,0,0,0.4);
    pointer-events:none;
    letter-spacing:0.1px;
  }
</style>
<script src="https://dapi.kakao.com/v2/maps/sdk.js?appkey=${KAKAO_KEY}"></script>
</head><body>
<div id="map"></div>
<script>
  var ZONES = ${zones};
  var map, userOverlay;
  var sevColor = { 1:'#FFB020', 2:'#FF7A1A', 3:'#FF3B5C' };

  // 횡단보도 핀 상태
  var crosswalkOverlays = [];   // CustomOverlay 인스턴스 목록
  var popupOverlay = null;
  var popupHideTimer = null;
  var highlightOverlay = null;  // Crosswalks 탭에서 선택된 핀 강조 오버레이
  var userLat = 37.5665, userLng = 126.978;

  function post(msg){
    if (window.ReactNativeWebView) {
      window.ReactNativeWebView.postMessage(JSON.stringify(msg));
    }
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
      zIndex: 5
    });

    // 지도 다른 곳을 누르면 팝업 닫기
    kakao.maps.event.addListener(map, 'click', hidePopup);
    kakao.maps.event.addListener(map, 'dragstart', hidePopup);

    // 네이티브: WebView → RN onMessage. 웹: iframe → 부모 window.postMessage.
    post({type:'ready'});
    try { window.parent && window.parent.postMessage({ __kakaomap: 'ready' }, '*'); } catch(e){}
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
    // 표시 우선순위: 교차로명 → 주소 → ID. 모두 "-"/빈값은 빌드 시점에 정규화됨.
    var displayName = item.intersection || item.address || item.id;
    var subParts = [];
    if (item.gu) subParts.push(escapeHtml(item.gu));
    subParts.push(formatDist(dist) + ' away');
    subParts.push('ID ' + escapeHtml(String(item.id)));
    var el = document.createElement('div');
    el.className = 'cw-popup';
    el.innerHTML =
      '<div class="name">' + escapeHtml(displayName) + '</div>' +
      '<div class="dist">' + subParts.join(' · ') + '</div>';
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
  function escapeHtml(s){
    return String(s).replace(/[&<>"']/g, function(c){
      return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];
    });
  }

  /* ───────── 길게 누르기 인식 (터치 + 마우스) ───────── */
  var LONG_PRESS_MS = 450;
  var MOVE_TOLERANCE_PX = 8;
  function attachLongPress(el, onLongPress){
    var pressTimer = null;
    var startX = 0, startY = 0;
    var armed = false;

    function start(x, y){
      armed = true;
      startX = x; startY = y;
      el.classList.add('pressing');
      clearTimeout(pressTimer);
      pressTimer = setTimeout(function(){
        if (!armed) return;
        armed = false;
        onLongPress();
      }, LONG_PRESS_MS);
    }
    function move(x, y){
      if (!armed) return;
      if (Math.abs(x - startX) > MOVE_TOLERANCE_PX ||
          Math.abs(y - startY) > MOVE_TOLERANCE_PX) {
        cancel();
      }
    }
    function cancel(){
      armed = false;
      clearTimeout(pressTimer);
      el.classList.remove('pressing');
    }

    el.addEventListener('touchstart', function(e){
      var t = e.touches[0]; start(t.clientX, t.clientY);
      e.stopPropagation();
    }, { passive: true });
    el.addEventListener('touchmove', function(e){
      var t = e.touches[0]; move(t.clientX, t.clientY);
    }, { passive: true });
    el.addEventListener('touchend', cancel);
    el.addEventListener('touchcancel', cancel);

    el.addEventListener('mousedown', function(e){
      start(e.clientX, e.clientY); e.stopPropagation();
    });
    el.addEventListener('mousemove', function(e){ move(e.clientX, e.clientY); });
    el.addEventListener('mouseup', cancel);
    el.addEventListener('mouseleave', cancel);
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
      // 짧게 탭한 경우엔 팝업을 띄우지 않음 — 길게 눌렀을 때만.
      attachLongPress(el, function(){
        showPopup(item, item.lat, item.lng);
      });
      var ov = new kakao.maps.CustomOverlay({
        map: map,
        position: pos,
        content: el,
        yAnchor: 0.5, xAnchor: 0.5,
        zIndex: 20
      });
      crosswalkOverlays.push(ov);

      // 교차로명 라벨 — "-"/빈 값은 빌드 단계에서 정규화되어 빈 문자열로 옴.
      if (item.intersection) {
        var lbl = document.createElement('div');
        lbl.className = 'cw-label';
        lbl.textContent = item.intersection;
        var lblOv = new kakao.maps.CustomOverlay({
          map: map,
          position: pos,
          content: lbl,
          // 핀 오른쪽에 살짝 띄움 (CSS transform 으로 미세조정)
          yAnchor: 0.5, xAnchor: 0,
          zIndex: 21
        });
        crosswalkOverlays.push(lblOv);
      }
    });
  }

  /* ───────── 외부에 노출되는 API ───────── */
  // 사양에 따라 window.updateLocation(lat, lng) 시그니처를 명시적으로 노출.
  // 기존 호출부 호환을 위해 setUser 도 alias 로 유지.
  window.updateLocation = function(lat, lng, follow){
    userLat = lat; userLng = lng;
    if (!userOverlay) return;
    var p = new kakao.maps.LatLng(lat, lng);
    userOverlay.setPosition(p);
    if (follow) map.panTo(p);
  };
  window.setUser = window.updateLocation;

  // RN 쪽에서 500m 필터링한 결과를 매번 push.
  window.updateCrosswalks = function(items){
    if (!map) return;
    renderCrosswalks(items || []);
  };

  window.recenter = function(lat, lng){
    if (!map) return;
    map.setLevel(3);
    map.panTo(new kakao.maps.LatLng(lat, lng));
  };
  // Crosswalks 탭에서 항목 탭 시 호출되는 외부 API.
  window.centerMap = function(lat, lng){
    if (!map) return;
    map.setLevel(2);
    map.panTo(new kakao.maps.LatLng(lat, lng));
  };
  // Crosswalks 탭에서 선택된 핀 위치에 파란 강조 마커를 표시.
  // 매번 기존 오버레이를 정리하고 새 좌표에 새로 만든다(이동 애니메이션은 불필요).
  window.setHighlight = function(lat, lng){
    if (!map) return;
    window.clearHighlight();
    var el = document.createElement('div');
    el.className = 'cw-highlight';
    highlightOverlay = new kakao.maps.CustomOverlay({
      map: map,
      position: new kakao.maps.LatLng(lat, lng),
      content: el,
      yAnchor: 0.5, xAnchor: 0.5,
      zIndex: 50
    });
  };
  window.clearHighlight = function(){
    if (highlightOverlay) {
      highlightOverlay.setMap(null);
      highlightOverlay = null;
    }
  };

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

  /** WebView(네이티브) + iframe(웹) 양쪽에 동일 스크립트를 주입. */
  const runInWebview = (js: string) => {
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
  };

  // 사용자 위치가 바뀔 때마다 (1) 위치를 WebView에 푸시, (2) 500m 이내 핀 새로 렌더.
  useEffect(() => {
    if (!readyRef.current) return;
    const nearby = findNearby(
      CROSSWALKS,
      position.lat,
      position.lng,
      NEARBY_RADIUS_M,
    );
    // 너무 많이 보내면 DOM 부담 → 최대 200개로 캡.
    const capped = nearby.slice(0, 200);
    runInWebview(
      `window.updateLocation && window.updateLocation(${position.lat}, ${position.lng}, false);` +
        `window.updateCrosswalks && window.updateCrosswalks(${JSON.stringify(capped)});`,
    );
  }, [position.lat, position.lng]);

  // Crosswalks 탭에서 setMapTarget 으로 푸시한 좌표를 받아 지도 중앙으로 이동 + 강조 핀 표시.
  // 구독자는 ready 와 무관하게 등록되지만, runInWebview 는 ready 전엔 no-op.
  // ready 직후 들어온 target 이 누락되지 않도록 pendingTargetRef 로 보관.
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
    // 구독 시점에 이미 대기 중인 target 이 있다면(다른 탭에서 먼저 setMapTarget) 즉시 처리.
    const initial = consumeMapTarget();
    if (initial) flush(initial.lat, initial.lng);
    return unsub;
  }, []);

  // "내 위치" 리셋 버튼: 사용자 GPS 로 다시 센터 + 강조 핀 제거.
  const handleRecenterToMe = () => {
    runInWebview(
      `window.recenter && window.recenter(${position.lat}, ${position.lng});` +
        `window.clearHighlight && window.clearHighlight();`,
    );
  };

  const handleReady = () => {
    readyRef.current = true;
    const nearby = findNearby(
      CROSSWALKS,
      position.lat,
      position.lng,
      NEARBY_RADIUS_M,
    ).slice(0, 200);
    runInWebview(
      `window.updateLocation && window.updateLocation(${position.lat}, ${position.lng}, true);` +
        `window.updateCrosswalks && window.updateCrosswalks(${JSON.stringify(nearby)});`,
    );
    // ready 이전에 들어온 centerMap 요청이 있다면 지금 flush (강조 핀도 함께).
    const pending = pendingTargetRef.current;
    if (pending) {
      pendingTargetRef.current = null;
      runInWebview(
        `window.centerMap && window.centerMap(${pending.lat}, ${pending.lng});` +
          `window.setHighlight && window.setHighlight(${pending.lat}, ${pending.lng});`,
      );
    }
  };

  const onMessage = (e: WebViewMessageEvent) => {
    try {
      const data = JSON.parse(e.nativeEvent.data);
      if (data.type === "ready") handleReady();
    } catch {}
  };

  // 웹: iframe 내부에서 init() 이 완료되면 parent.postMessage({__kakaomap:'ready'}) 를 보낸다.
  // setTimeout 대신 이 이벤트를 기다려야 Kakao SDK 가 늦게 로드되는 환경에서 첫 location/pins 가 유실되지 않음.
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const onMsg = (e: MessageEvent) => {
      if (e?.data && (e.data as { __kakaomap?: string }).__kakaomap === "ready") {
        handleReady();
      }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const insets = useSafeAreaInsets();
  // 탭바(약 70px) 위로 살짝 띄움. 안전 영역 + 탭바 높이 고려.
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
