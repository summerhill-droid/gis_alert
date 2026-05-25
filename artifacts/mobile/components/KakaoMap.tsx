import React, { useEffect, useMemo, useRef } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { WebView, WebViewMessageEvent } from "react-native-webview";

import { DANGER_ZONES } from "@/data/dangerZones";
import { useColors } from "@/hooks/useColors";
import { useProtection } from "@/contexts/ProtectionContext";

const KAKAO_KEY = "f24b3e12e3246e647e222f62c534115a";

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
</style>
<script src="https://dapi.kakao.com/v2/maps/sdk.js?appkey=${KAKAO_KEY}"></script>
</head><body>
<div id="map"></div>
<script>
  var ZONES = ${zones};
  var map, userOverlay, userCircle;
  var sevColor = { 1:'#FFB020', 2:'#FF7A1A', 3:'#FF3B5C' };

  function post(msg){
    if (window.ReactNativeWebView) {
      window.ReactNativeWebView.postMessage(JSON.stringify(msg));
    }
  }

  function init(){
    map = new kakao.maps.Map(document.getElementById('map'), {
      center: new kakao.maps.LatLng(37.5665, 126.978),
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
      position: new kakao.maps.LatLng(37.5665, 126.978),
      content: dot,
      yAnchor: 0.5, xAnchor: 0.5,
      zIndex: 5
    });

    post({type:'ready'});
  }

  window.setUser = function(lat, lng, follow){
    if (!userOverlay) return;
    var p = new kakao.maps.LatLng(lat, lng);
    userOverlay.setPosition(p);
    if (follow) map.panTo(p);
  };

  window.recenter = function(lat, lng){
    if (!map) return;
    map.setLevel(3);
    map.panTo(new kakao.maps.LatLng(lat, lng));
  };

  kakao.maps.load(init);
</script>
</body></html>`;
}

export function KakaoMap({ recenterKey }: { recenterKey: number }) {
  const colors = useColors();
  const webRef = useRef<WebView>(null);
  const html = useMemo(() => buildHtml(colors.background), [colors.background]);
  const { position } = useProtection();
  const readyRef = useRef(false);

  useEffect(() => {
    if (!readyRef.current) return;
    webRef.current?.injectJavaScript(
      `window.setUser && window.setUser(${position.lat}, ${position.lng}, false); true;`,
    );
  }, [position.lat, position.lng]);

  useEffect(() => {
    if (!readyRef.current || recenterKey === 0) return;
    webRef.current?.injectJavaScript(
      `window.recenter && window.recenter(${position.lat}, ${position.lng}); true;`,
    );
  }, [recenterKey, position.lat, position.lng]);

  const onMessage = (e: WebViewMessageEvent) => {
    try {
      const data = JSON.parse(e.nativeEvent.data);
      if (data.type === "ready") {
        readyRef.current = true;
        webRef.current?.injectJavaScript(
          `window.setUser && window.setUser(${position.lat}, ${position.lng}, true); true;`,
        );
      }
    } catch {}
  };

  if (Platform.OS === "web") {
    return (
      <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]}>
        <iframe
          title="kakao-map"
          srcDoc={html}
          style={{ border: 0, width: "100%", height: "100%" }}
        />
      </View>
    );
  }

  return (
    <WebView
      ref={webRef}
      style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]}
      originWhitelist={["*"]}
      source={{ html, baseUrl: "https://localhost" }}
      onMessage={onMessage}
      javaScriptEnabled
      domStorageEnabled
      mixedContentMode="always"
      setSupportMultipleWindows={false}
      androidLayerType="hardware"
    />
  );
}
