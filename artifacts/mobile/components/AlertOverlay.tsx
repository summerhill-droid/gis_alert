import { Feather } from "@expo/vector-icons";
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

import { DANGER_ICON, DANGER_LABELS } from "@/data/dangerZones";
import { useColors } from "@/hooks/useColors";
import { useProtection } from "@/contexts/ProtectionContext";

export function AlertOverlay() {
  const colors = useColors();
  const { activeAlert, dismissAlert } = useProtection();

  const pulse = useSharedValue(0);
  const slide = useSharedValue(0);

  useEffect(() => {
    if (activeAlert) {
      slide.value = withTiming(1, { duration: 320, easing: Easing.out(Easing.cubic) });
      pulse.value = withRepeat(
        withSequence(
          withTiming(1, { duration: 700, easing: Easing.inOut(Easing.quad) }),
          withTiming(0, { duration: 700, easing: Easing.inOut(Easing.quad) }),
        ),
        -1,
        false,
      );
    } else {
      slide.value = withTiming(0, { duration: 220 });
      pulse.value = 0;
    }
  }, [activeAlert, slide, pulse]);

  const cardStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: 30 * (1 - slide.value) },
      { scale: 0.96 + 0.04 * slide.value },
    ],
    opacity: slide.value,
  }));

  const ringStyle = useAnimatedStyle(() => ({
    opacity: 0.25 + 0.4 * pulse.value,
    transform: [{ scale: 1 + 0.08 * pulse.value }],
  }));

  if (!activeAlert) return null;

  const iconName = DANGER_ICON[activeAlert.kind] as keyof typeof Feather.glyphMap;

  return (
    <View pointerEvents="box-none" style={styles.wrap}>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]} />
      <Animated.View
        style={[
          styles.card,
          cardStyle,
          {
            backgroundColor: colors.card,
            borderColor: colors.danger,
            borderRadius: colors.radius + 6,
          },
        ]}
      >
        <View style={styles.iconWrap}>
          <Animated.View
            style={[
              styles.iconRing,
              ringStyle,
              { borderColor: colors.danger },
            ]}
          />
          <View style={[styles.iconCore, { backgroundColor: colors.danger }]}>
            <Feather name={iconName} size={28} color={colors.primaryForeground} />
          </View>
        </View>

        <Text style={[styles.eyebrow, { color: colors.danger }]}>위험 구역 진입</Text>
        <Text style={[styles.title, { color: colors.foreground }]}>{activeAlert.name}</Text>
        <Text style={[styles.kind, { color: colors.mutedForeground }]}>
          {DANGER_LABELS[activeAlert.kind]} · 반경 {activeAlert.radius}m
        </Text>
        <Text style={[styles.note, { color: colors.foreground }]}>{activeAlert.note}</Text>

        <View style={styles.advice}>
          <Feather name="eye" size={16} color={colors.accent} />
          <Text style={[styles.adviceText, { color: colors.foreground }]}>
            화면에서 눈을 떼고 전방을 확인하세요
          </Text>
        </View>

        <Pressable
          onPress={dismissAlert}
          style={({ pressed }) => [
            styles.btn,
            {
              backgroundColor: colors.danger,
              borderRadius: colors.radius,
              opacity: pressed ? 0.85 : 1,
            },
          ]}
        >
          <Text style={[styles.btnText, { color: colors.primaryForeground }]}>확인했어요</Text>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
    zIndex: 50,
  },
  card: {
    width: "100%",
    maxWidth: 380,
    borderWidth: 1.5,
    padding: 24,
    alignItems: "center",
    ...Platform.select({
      ios: {
        shadowColor: "#000",
        shadowOpacity: 0.4,
        shadowRadius: 24,
        shadowOffset: { width: 0, height: 12 },
      },
      android: { elevation: 12 },
      default: {},
    }),
  },
  iconWrap: {
    width: 96,
    height: 96,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  iconRing: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 48,
    borderWidth: 3,
  },
  iconCore: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  eyebrow: {
    fontSize: 12,
    letterSpacing: 1.4,
    fontFamily: "Inter_700Bold",
    textTransform: "uppercase",
    marginBottom: 6,
  },
  title: {
    fontSize: 24,
    fontFamily: "Inter_700Bold",
    textAlign: "center",
  },
  kind: {
    marginTop: 6,
    fontSize: 13,
    fontFamily: "Inter_500Medium",
  },
  note: {
    marginTop: 14,
    fontSize: 15,
    lineHeight: 22,
    textAlign: "center",
    fontFamily: "Inter_400Regular",
  },
  advice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: "rgba(255,176,32,0.12)",
  },
  adviceText: {
    fontSize: 13,
    fontFamily: "Inter_500Medium",
  },
  btn: {
    marginTop: 22,
    alignSelf: "stretch",
    paddingVertical: 14,
    alignItems: "center",
  },
  btnText: {
    fontSize: 15,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: 0.3,
  },
});
