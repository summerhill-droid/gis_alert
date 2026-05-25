import { Feather } from "@expo/vector-icons";
import { BlurView } from "expo-blur";
import React, { useEffect } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useColors } from "@/hooks/useColors";
import { useProtection } from "@/contexts/ProtectionContext";

export function StatusHeader() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { enabled, toggle, locationStatus } = useProtection();

  const dot = useSharedValue(0);
  useEffect(() => {
    if (enabled) {
      dot.value = withRepeat(
        withSequence(
          withTiming(1, { duration: 900, easing: Easing.inOut(Easing.quad) }),
          withTiming(0, { duration: 900, easing: Easing.inOut(Easing.quad) }),
        ),
        -1,
        false,
      );
    } else {
      dot.value = withTiming(0, { duration: 200 });
    }
  }, [enabled, dot]);

  const dotStyle = useAnimatedStyle(() => ({
    opacity: 0.4 + 0.6 * dot.value,
    transform: [{ scale: 0.9 + 0.25 * dot.value }],
  }));

  const topPad =
    Platform.OS === "web" ? Math.max(insets.top, 67) : insets.top + 6;

  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrap, { paddingTop: topPad }]}
    >
      <View style={styles.row}>
        <View style={[styles.card, { borderRadius: colors.radius }]}>
          <BlurView
            intensity={Platform.OS === "ios" ? 60 : 0}
            tint="dark"
            style={StyleSheet.absoluteFill}
          />
          <View
            style={[
              StyleSheet.absoluteFill,
              {
                backgroundColor:
                  Platform.OS === "ios" ? "rgba(11,16,32,0.55)" : colors.card,
                borderRadius: colors.radius,
              },
            ]}
          />
          <View style={styles.cardInner}>
            <View style={styles.brandRow}>
              <View style={[styles.brandMark, { backgroundColor: colors.danger }]}>
                <Feather name="alert-triangle" size={14} color="#fff" />
              </View>
              <Text style={[styles.brand, { color: colors.foreground }]}>
                Smombie<Text style={{ color: colors.danger }}>Alert</Text>
              </Text>
            </View>

            <View style={styles.metaRow}>
              <Animated.View
                style={[
                  styles.statusDot,
                  dotStyle,
                  { backgroundColor: enabled ? colors.safe : colors.mutedForeground },
                ]}
              />
              <Text style={[styles.metaText, { color: colors.mutedForeground }]}>
                {enabled ? "보호 모드 작동 중" : "보호 모드 꺼짐"}
                {"  ·  "}
                {locationStatus === "granted"
                  ? "GPS 추적 중"
                  : locationStatus === "simulated"
                  ? "데모 위치"
                  : locationStatus === "denied"
                  ? "위치 권한 없음"
                  : "위치 확인 중"}
              </Text>
            </View>
          </View>
        </View>

        <Pressable
          onPress={toggle}
          style={({ pressed }) => [
            styles.toggle,
            {
              backgroundColor: enabled ? colors.danger : colors.secondary,
              borderRadius: colors.radius,
              opacity: pressed ? 0.85 : 1,
            },
          ]}
        >
          <Feather
            name={enabled ? "shield" : "shield-off"}
            size={22}
            color={enabled ? "#fff" : colors.mutedForeground}
          />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 16,
    zIndex: 20,
  },
  row: {
    flexDirection: "row",
    gap: 10,
    alignItems: "stretch",
  },
  card: {
    flex: 1,
    overflow: "hidden",
  },
  cardInner: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 6,
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  brandMark: {
    width: 26,
    height: 26,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  brand: {
    fontSize: 17,
    fontFamily: "Inter_700Bold",
    letterSpacing: 0.2,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  metaText: {
    fontSize: 12,
    fontFamily: "Inter_500Medium",
    letterSpacing: 0.2,
  },
  toggle: {
    width: 54,
    alignItems: "center",
    justifyContent: "center",
  },
});
