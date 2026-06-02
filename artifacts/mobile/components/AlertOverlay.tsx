import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useEffect, useRef } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";

import { useColors } from "@/hooks/useColors";
import { useSmartAlert } from "@/hooks/useSmartAlert";
import {
  getBehaviorLabelKo,
  getSignalLabelKo,
} from "@/services/alertLogic";

function getLevelStyle(level: string, colors: ReturnType<typeof useColors>) {
  if (level === "위험") {
    return {
      color: "#E53935",
      bg: "rgba(229,57,53,0.14)",
      border: "#E53935",
      icon: "alert-octagon" as const,
    };
  }

  if (level === "경고") {
    return {
      color: "#FF8A00",
      bg: "rgba(255,138,0,0.16)",
      border: "#FF8A00",
      icon: "alert-triangle" as const,
    };
  }

  if (level === "주의") {
    return {
      color: colors.warning,
      bg: "rgba(255,193,7,0.16)",
      border: colors.warning,
      icon: "info" as const,
    };
  }

  return {
    color: colors.mutedForeground,
    bg: "rgba(128,128,128,0.12)",
    border: colors.border,
    icon: "check-circle" as const,
  };
}

export function AlertOverlay() {
  const colors = useColors();
  const alert = useSmartAlert();

  const [dismissedKey, setDismissedKey] = React.useState<string | null>(null);
  const lastHapticKeyRef = useRef<string | null>(null);

  const levelStyle = getLevelStyle(alert.level, colors);

  const alertKey = `${alert.level}-${Math.round(
    alert.distanceM ?? 9999,
  )}-${alert.behavior}-${alert.signalState}-${alert.remainingSec ?? "none"}`;

  const visible = alert.level !== "OFF" && dismissedKey !== alertKey;

  useEffect(() => {
    if (alert.level === "OFF") {
      setDismissedKey(null);
      lastHapticKeyRef.current = null;
    }
  }, [alert.level]);

  useEffect(() => {
    if (!visible) return;

    if (Platform.OS !== "web" && lastHapticKeyRef.current !== alertKey) {
      lastHapticKeyRef.current = alertKey;

      const feedbackType =
        alert.level === "위험"
          ? Haptics.NotificationFeedbackType.Error
          : Haptics.NotificationFeedbackType.Warning;

      Haptics.notificationAsync(feedbackType).catch(() => {});
    }
  }, [visible, alert.level, alertKey]);

  if (!visible) return null;

  const distanceText =
    typeof alert.distanceM === "number"
      ? `${Math.round(alert.distanceM)}m`
      : "거리 확인 중";

  const remainingText =
    typeof alert.remainingSec === "number"
      ? `잔여 ${alert.remainingSec}초`
      : "잔여초 없음";

  return (
    <View pointerEvents="box-none" style={styles.wrap}>
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            backgroundColor:
              alert.level === "위험"
                ? "rgba(0,0,0,0.45)"
                : "rgba(0,0,0,0.25)",
          },
        ]}
      />

      <View
        style={[
          styles.popup,
          {
            backgroundColor: colors.card,
            borderColor: levelStyle.border,
            borderRadius: colors.radius + 8,
          },
        ]}
      >
        <View style={styles.top}>
          <View
            style={[
              styles.iconCircle,
              {
                backgroundColor: levelStyle.bg,
                borderColor: levelStyle.border,
              },
            ]}
          >
            <Feather name={levelStyle.icon} size={30} color={levelStyle.color} />
          </View>

          <View
            style={[
              styles.levelBadge,
              {
                backgroundColor: levelStyle.bg,
                borderColor: levelStyle.border,
              },
            ]}
          >
            <Text style={[styles.levelText, { color: levelStyle.color }]}>
              {alert.level}
            </Text>
          </View>
        </View>

        <Text style={[styles.title, { color: colors.foreground }]}>
          {alert.title}
        </Text>

        <Text style={[styles.message, { color: colors.foreground }]}>
          {alert.message}
        </Text>

        <View style={styles.infoBox}>
          <Text style={[styles.infoText, { color: colors.mutedForeground }]}>
            {alert.crosswalkName ?? "전방 횡단보도"} · {distanceText}
          </Text>

          <Text style={[styles.infoText, { color: colors.mutedForeground }]}>
            {getBehaviorLabelKo(alert.behavior)} ·{" "}
            {getSignalLabelKo(alert.signalState)} · {remainingText}
          </Text>
        </View>

        <Pressable
          onPress={() => setDismissedKey(alertKey)}
          style={({ pressed }) => [
            styles.button,
            {
              backgroundColor: levelStyle.color,
              borderRadius: colors.radius,
              opacity: pressed ? 0.85 : 1,
            },
          ]}
        >
          <Text style={[styles.buttonText, { color: "#FFFFFF" }]}>
            확인했어요
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
    zIndex: 100,
  },
  popup: {
    width: "100%",
    maxWidth: 360,
    padding: 22,
    borderWidth: 2,
    alignItems: "center",
    ...Platform.select({
      ios: {
        shadowColor: "#000",
        shadowOpacity: 0.35,
        shadowRadius: 22,
        shadowOffset: { width: 0, height: 12 },
      },
      android: {
        elevation: 14,
      },
      default: {},
    }),
  },
  top: {
    width: "100%",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 14,
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  levelBadge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  levelText: {
    fontSize: 14,
    fontFamily: "Inter_700Bold",
  },
  title: {
    fontSize: 22,
    fontFamily: "Inter_700Bold",
    textAlign: "center",
    marginBottom: 10,
  },
  message: {
    fontSize: 16,
    lineHeight: 23,
    fontFamily: "Inter_600SemiBold",
    textAlign: "center",
  },
  infoBox: {
    width: "100%",
    marginTop: 16,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: "rgba(128,128,128,0.12)",
    gap: 4,
  },
  infoText: {
    fontSize: 12,
    lineHeight: 17,
    fontFamily: "Inter_500Medium",
    textAlign: "center",
  },
  button: {
    width: "100%",
    marginTop: 18,
    paddingVertical: 14,
    alignItems: "center",
  },
  buttonText: {
    fontSize: 15,
    fontFamily: "Inter_700Bold",
  },
});