import { Feather } from "@expo/vector-icons";
import { BlurView } from "expo-blur";
import React, { useEffect } from "react";
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated, {
  Easing,
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useColors } from "@/hooks/useColors";
import { useNearbyCrosswalks } from "@/hooks/useNearbyCrosswalks";
import { useProtection } from "@/contexts/ProtectionContext";
import type { MergedCrosswalk, Phase } from "@/services/seoulSignals";

function formatDistance(m: number) {
  if (m < 1000) return `${Math.round(m)}m`;
  return `${(m / 1000).toFixed(1)}km`;
}

function phaseColor(p: Phase, colors: ReturnType<typeof useColors>) {
  if (p === "green") return colors.safe;
  if (p === "red") return colors.danger;
  if (p === "yellow") return colors.warning;
  return colors.mutedForeground;
}

function phaseLabelKo(p: Phase, fallback?: string) {
  if (p === "green") return "보행 신호";
  if (p === "red") return "정지 신호";
  if (p === "yellow") return "주의";
  return fallback || "신호 정보 없음";
}

export function DangerSheet({ onRecenter }: { onRecenter: () => void }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const {
    position,
    hasFix,
    locationStatus,
    locationError,
    distanceToday,
    alertsToday,
  } = useProtection();

  const nearby = useNearbyCrosswalks(hasFix ? position : null, 500);

  const bottomPad = Platform.OS === "web" ? 34 : insets.bottom + 8;

  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrap, { paddingBottom: bottomPad }]}
    >
      <View style={[styles.sheet, { borderRadius: colors.radius + 8 }]}>
        <BlurView
          intensity={Platform.OS === "ios" ? 70 : 0}
          tint="dark"
          style={StyleSheet.absoluteFill}
        />
        <View
          style={[
            StyleSheet.absoluteFill,
            {
              backgroundColor:
                Platform.OS === "ios" ? "rgba(11,16,32,0.78)" : colors.card,
              borderRadius: colors.radius + 8,
              borderWidth: 1,
              borderColor: colors.border,
            },
          ]}
        />

        <View style={styles.handle} />

        <View style={styles.statsRow}>
          <StatPill
            icon="map-pin"
            value={formatDistance(distanceToday)}
            label="오늘 이동"
            colors={colors}
          />
          <StatPill
            icon="alert-octagon"
            value={`${alertsToday}`}
            label="경고 횟수"
            colors={colors}
            tint={colors.danger}
          />
          <Pressable
            onPress={onRecenter}
            style={({ pressed }) => [
              styles.recenter,
              {
                borderRadius: colors.radius,
                backgroundColor: colors.accent,
                opacity: pressed ? 0.85 : 1,
              },
            ]}
          >
            <Feather name="crosshair" size={18} color={colors.accentForeground} />
          </Pressable>
        </View>

        <View style={styles.headingRow}>
          <Text style={[styles.heading, { color: colors.foreground }]}>
            500m 내 횡단보도
          </Text>
          <SubBadge nearby={nearby} colors={colors} locationStatus={locationStatus} />
        </View>

        <ListBody
          nearby={nearby}
          colors={colors}
          hasFix={hasFix}
          locationStatus={locationStatus}
          locationError={locationError}
        />
      </View>
    </View>
  );
}

function SubBadge({
  nearby,
  colors,
  locationStatus,
}: {
  nearby: ReturnType<typeof useNearbyCrosswalks>;
  colors: ReturnType<typeof useColors>;
  locationStatus: string;
}) {
  if (locationStatus === "simulated" || locationStatus === "denied") {
    return (
      <Text style={[styles.subheading, { color: colors.warning }]}>
        데모 위치
      </Text>
    );
  }
  if (nearby.isLoading) {
    return (
      <Text style={[styles.subheading, { color: colors.mutedForeground }]}>
        불러오는 중…
      </Text>
    );
  }
  return (
    <Text style={[styles.subheading, { color: colors.mutedForeground }]}>
      {nearby.data.length}개
    </Text>
  );
}

function ListBody({
  nearby,
  colors,
  hasFix,
  locationStatus,
  locationError,
}: {
  nearby: ReturnType<typeof useNearbyCrosswalks>;
  colors: ReturnType<typeof useColors>;
  hasFix: boolean;
  locationStatus: string;
  locationError?: string;
}) {
  if (!hasFix && locationStatus === "pending") {
    return (
      <Empty colors={colors} icon="navigation" title="위치 확인 중…" subtitle="GPS 신호를 잡고 있어요" loading />
    );
  }
  if (nearby.isLoading) {
    return (
      <Empty
        colors={colors}
        icon="radio"
        title="서울시 신호 정보 불러오는 중"
        subtitle="실시간 보행 신호와 횡단보도 위치 조회 중"
        loading
      />
    );
  }
  if (nearby.intersectionError) {
    return (
      <Empty
        colors={colors}
        icon="wifi-off"
        title="교차로 정보를 불러오지 못했습니다"
        subtitle={nearby.intersectionError}
        tint={colors.danger}
      />
    );
  }
  if (!nearby.data.length) {
    return (
      <Empty
        colors={colors}
        icon="check-circle"
        title="500m 이내 횡단보도 없음"
        subtitle={
          locationStatus === "simulated" || locationStatus === "denied"
            ? locationError ?? "데모 좌표 기준"
            : "주변이 안전합니다"
        }
        tint={colors.safe}
      />
    );
  }
  return (
    <FlatList
      data={nearby.data}
      keyExtractor={(item) => item.itstId}
      contentContainerStyle={{ paddingBottom: 4 }}
      showsVerticalScrollIndicator={false}
      scrollEnabled={nearby.data.length > 3}
      style={{ maxHeight: 260 }}
      renderItem={({ item, index }) => (
        <CrosswalkRow item={item} index={index} colors={colors} />
      )}
    />
  );
}

function Empty({
  colors,
  icon,
  title,
  subtitle,
  loading,
  tint,
}: {
  colors: ReturnType<typeof useColors>;
  icon: keyof typeof Feather.glyphMap;
  title: string;
  subtitle?: string;
  loading?: boolean;
  tint?: string;
}) {
  return (
    <View style={[styles.empty, { borderRadius: colors.radius }]}>
      <View
        style={[
          styles.emptyIcon,
          {
            backgroundColor: (tint ?? colors.mutedForeground) + "1F",
            borderColor: tint ?? colors.border,
          },
        ]}
      >
        {loading ? (
          <ActivityIndicator color={tint ?? colors.mutedForeground} />
        ) : (
          <Feather name={icon} size={20} color={tint ?? colors.mutedForeground} />
        )}
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[styles.emptyTitle, { color: colors.foreground }]}>{title}</Text>
        {subtitle ? (
          <Text style={[styles.emptySub, { color: colors.mutedForeground }]}>
            {subtitle}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

function CrosswalkRow({
  item,
  index,
  colors,
}: {
  item: MergedCrosswalk;
  index: number;
  colors: ReturnType<typeof useColors>;
}) {
  const hasSignal = !!item.signal;
  const phase = item.signal?.phase ?? "unknown";
  const pColor = phaseColor(phase, colors);
  const showCountdown =
    hasSignal && typeof item.signal?.remainingSec === "number";

  return (
    <Animated.View
      entering={FadeInDown.delay(index * 35).springify().damping(18)}
      style={[
        styles.row,
        { borderColor: colors.border, borderRadius: colors.radius },
      ]}
    >
      <SignalDot phase={phase} colors={colors} active={hasSignal} />

      <View style={{ flex: 1, gap: 3 }}>
        <Text style={[styles.rowTitle, { color: colors.foreground }]} numberOfLines={1}>
          {item.name || `교차로 ${item.itstId}`}
        </Text>
        {hasSignal ? (
          <Text style={[styles.rowMeta, { color: pColor }]} numberOfLines={1}>
            {phaseLabelKo(phase, item.signal?.phaseLabel)}
            {showCountdown ? ` · ${Math.max(0, Math.round(item.signal!.remainingSec!))}초 남음` : ""}
          </Text>
        ) : (
          <Text
            style={[styles.rowMeta, { color: colors.mutedForeground }]}
            numberOfLines={1}
          >
            {`횡단보도 ${formatDistance(item.distance)} 전방`}
          </Text>
        )}
      </View>

      <View style={{ alignItems: "flex-end", gap: 2 }}>
        <Text style={[styles.rowDist, { color: colors.foreground }]}>
          {formatDistance(item.distance)}
        </Text>
        <Text style={[styles.rowDistMeta, { color: colors.mutedForeground }]}>
          itst {item.itstId}
        </Text>
      </View>
    </Animated.View>
  );
}

function SignalDot({
  phase,
  colors,
  active,
}: {
  phase: Phase;
  colors: ReturnType<typeof useColors>;
  active: boolean;
}) {
  const pulse = useSharedValue(0);
  const color = phaseColor(phase, colors);
  useEffect(() => {
    if (active) {
      pulse.value = withRepeat(
        withSequence(
          withTiming(1, { duration: 800, easing: Easing.inOut(Easing.quad) }),
          withTiming(0, { duration: 800, easing: Easing.inOut(Easing.quad) }),
        ),
        -1,
        false,
      );
    } else {
      pulse.value = 0;
    }
  }, [active, pulse]);
  const ringStyle = useAnimatedStyle(() => ({
    opacity: 0.2 + 0.6 * pulse.value,
    transform: [{ scale: 0.9 + 0.25 * pulse.value }],
  }));
  return (
    <View style={styles.dotWrap}>
      {active ? (
        <Animated.View
          style={[styles.dotRing, ringStyle, { borderColor: color }]}
        />
      ) : null}
      <View
        style={[
          styles.dotCore,
          { backgroundColor: active ? color : "transparent", borderColor: color },
        ]}
      >
        {!active ? (
          <Feather name="minus" size={12} color={color} />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 12,
    zIndex: 10,
  },
  sheet: {
    overflow: "hidden",
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 14,
  },
  handle: {
    alignSelf: "center",
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.2)",
    marginBottom: 12,
  },
  statsRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 14,
  },
  recenter: {
    width: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  headingRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    marginBottom: 8,
    paddingHorizontal: 2,
  },
  heading: {
    fontSize: 15,
    fontFamily: "Inter_700Bold",
  },
  subheading: {
    fontSize: 11,
    fontFamily: "Inter_500Medium",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderWidth: 1,
    marginBottom: 6,
  },
  rowTitle: {
    fontSize: 14,
    fontFamily: "Inter_600SemiBold",
  },
  rowMeta: {
    fontSize: 12,
    fontFamily: "Inter_500Medium",
  },
  rowDist: {
    fontSize: 14,
    fontFamily: "Inter_700Bold",
  },
  rowDistMeta: {
    fontSize: 10,
    fontFamily: "Inter_400Regular",
  },
  dotWrap: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
  },
  dotRing: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 19,
    borderWidth: 2,
  },
  dotCore: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  empty: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 14,
    backgroundColor: "rgba(255,255,255,0.03)",
  },
  emptyIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
  emptyTitle: {
    fontSize: 14,
    fontFamily: "Inter_600SemiBold",
  },
  emptySub: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
  },
});

const StatPill = ({
  icon,
  value,
  label,
  colors,
  tint,
}: {
  icon: keyof typeof Feather.glyphMap;
  value: string;
  label: string;
  colors: ReturnType<typeof useColors>;
  tint?: string;
}) => (
  <View
    style={[
      pillStyles.stat,
      { backgroundColor: "rgba(255,255,255,0.04)", borderRadius: colors.radius },
    ]}
  >
    <View style={pillStyles.statHead}>
      <Feather name={icon} size={13} color={tint ?? colors.mutedForeground} />
      <Text style={[pillStyles.statLabel, { color: colors.mutedForeground }]}>
        {label}
      </Text>
    </View>
    <Text style={[pillStyles.statValue, { color: colors.foreground }]}>{value}</Text>
  </View>
);

const pillStyles = StyleSheet.create({
  stat: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 4,
  },
  statHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  statLabel: {
    fontSize: 11,
    fontFamily: "Inter_500Medium",
    letterSpacing: 0.3,
  },
  statValue: {
    fontSize: 18,
    fontFamily: "Inter_700Bold",
  },
});
