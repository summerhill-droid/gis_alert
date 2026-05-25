import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Haptics from "expo-haptics";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Platform } from "react-native";

import { DANGER_ZONES, DangerZone, SEOUL_CENTER } from "@/data/dangerZones";

type Position = { lat: number; lng: number };

type ProtectionState = {
  enabled: boolean;
  walking: boolean;
  position: Position;
  activeAlert: DangerZone | null;
  recentAlertId: string | null;
  speedKmh: number;
  distanceToday: number;
  alertsToday: number;
  ranked: { zone: DangerZone; distance: number }[];
  toggle: () => void;
  dismissAlert: () => void;
  setWalking: (w: boolean) => void;
};

const ProtectionContext = createContext<ProtectionState | null>(null);

const STORAGE_KEY = "@smombiealert/state/v1";

function haversine(a: Position, b: Position) {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

// Simulated walking path looping through downtown Seoul danger zones for the demo.
const PATH: Position[] = [
  { lat: 37.5665, lng: 126.978 },
  { lat: 37.5672, lng: 126.9784 },
  { lat: 37.568, lng: 126.9787 },
  { lat: 37.569, lng: 126.9779 },
  { lat: 37.5701, lng: 126.9772 },
  { lat: 37.5712, lng: 126.9766 },
  { lat: 37.572, lng: 126.9769 },
  { lat: 37.5715, lng: 126.9788 },
  { lat: 37.5703, lng: 126.9826 },
  { lat: 37.5685, lng: 126.9828 },
  { lat: 37.5668, lng: 126.9826 },
  { lat: 37.5662, lng: 126.9805 },
  { lat: 37.5658, lng: 126.9778 },
];

export function ProtectionProvider({ children }: { children: React.ReactNode }) {
  const [enabled, setEnabled] = useState(true);
  const [walking, setWalking] = useState(true);
  const [position, setPosition] = useState<Position>(SEOUL_CENTER);
  const [activeAlert, setActiveAlert] = useState<DangerZone | null>(null);
  const [recentAlertId, setRecentAlertId] = useState<string | null>(null);
  const [speedKmh, setSpeedKmh] = useState(4.2);
  const [distanceToday, setDistanceToday] = useState(0);
  const [alertsToday, setAlertsToday] = useState(0);
  const stepRef = useRef(0);
  const lastAlertedRef = useRef<string | null>(null);

  // hydrate
  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (!raw) return;
        const v = JSON.parse(raw);
        if (typeof v.enabled === "boolean") setEnabled(v.enabled);
        if (typeof v.distanceToday === "number") setDistanceToday(v.distanceToday);
        if (typeof v.alertsToday === "number") setAlertsToday(v.alertsToday);
      })
      .catch(() => {});
  }, []);

  // persist
  useEffect(() => {
    AsyncStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ enabled, distanceToday, alertsToday }),
    ).catch(() => {});
  }, [enabled, distanceToday, alertsToday]);

  // simulated walk
  useEffect(() => {
    if (!walking) return;
    const id = setInterval(() => {
      stepRef.current = (stepRef.current + 1) % (PATH.length * 4);
      const i = Math.floor(stepRef.current / 4);
      const next = PATH[i];
      const after = PATH[(i + 1) % PATH.length];
      const t = (stepRef.current % 4) / 4;
      const interp: Position = {
        lat: next.lat + (after.lat - next.lat) * t,
        lng: next.lng + (after.lng - next.lng) * t,
      };
      setPosition((prev) => {
        const dist = haversine(prev, interp);
        setDistanceToday((d) => d + dist);
        setSpeedKmh(3.6 + Math.random() * 1.4);
        return interp;
      });
    }, 1400);
    return () => clearInterval(id);
  }, [walking]);

  // distance ranking
  const ranked = useMemo(() => {
    return DANGER_ZONES.map((zone) => ({
      zone,
      distance: haversine(position, { lat: zone.lat, lng: zone.lng }),
    })).sort((a, b) => a.distance - b.distance);
  }, [position]);

  // proximity alert
  useEffect(() => {
    if (!enabled) {
      setActiveAlert(null);
      return;
    }
    const nearest = ranked[0];
    if (!nearest) return;
    const insideTrigger = nearest.distance <= nearest.zone.radius + 20;
    if (insideTrigger && lastAlertedRef.current !== nearest.zone.id) {
      lastAlertedRef.current = nearest.zone.id;
      setActiveAlert(nearest.zone);
      setRecentAlertId(nearest.zone.id);
      setAlertsToday((n) => n + 1);
      if (Platform.OS !== "web") {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(
          () => {},
        );
      }
    }
    if (!insideTrigger && lastAlertedRef.current === nearest.zone.id) {
      // user has moved away from the last alerted zone — allow re-trigger later
      const stillClose = nearest.distance <= nearest.zone.radius + 60;
      if (!stillClose) lastAlertedRef.current = null;
    }
  }, [ranked, enabled]);

  const toggle = useCallback(() => {
    setEnabled((e) => {
      if (Platform.OS !== "web") {
        Haptics.impactAsync(
          e ? Haptics.ImpactFeedbackStyle.Light : Haptics.ImpactFeedbackStyle.Medium,
        ).catch(() => {});
      }
      return !e;
    });
  }, []);

  const dismissAlert = useCallback(() => {
    setActiveAlert(null);
    if (Platform.OS !== "web") {
      Haptics.selectionAsync().catch(() => {});
    }
  }, []);

  const value = useMemo<ProtectionState>(
    () => ({
      enabled,
      walking,
      position,
      activeAlert,
      recentAlertId,
      speedKmh,
      distanceToday,
      alertsToday,
      ranked,
      toggle,
      dismissAlert,
      setWalking,
    }),
    [
      enabled,
      walking,
      position,
      activeAlert,
      recentAlertId,
      speedKmh,
      distanceToday,
      alertsToday,
      ranked,
      toggle,
      dismissAlert,
    ],
  );

  return (
    <ProtectionContext.Provider value={value}>
      {children}
    </ProtectionContext.Provider>
  );
}

export function useProtection() {
  const ctx = useContext(ProtectionContext);
  if (!ctx) throw new Error("useProtection must be used within ProtectionProvider");
  return ctx;
}
