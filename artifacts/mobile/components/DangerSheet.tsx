import { Feather } from "@expo/vector-icons";
import { BlurView } from "expo-blur";
import React, { useMemo } from "react";
import {
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { DANGER_ICON, DANGER_LABELS, DangerZone } from "@/data/dangerZones";
import { useColors } from "@/hooks/useColors";
import { useProtection } from "@/contexts/ProtectionContext";

function formatDistance(m: number) {
  if (m < 1000) return `${Math.round(m)}m`;
  return `${(m / 1000).toFixed(1)}km`;
}

function severityColor(s: 1 | 2 | 3, colors: ReturnType<typeof useColors>) {
  return s === 3 ? colors.danger : s === 2 ? "#FF7A1A" : colors.warning;
}

export function DangerSheet({ onRecenter }: { onRecenter: () => void }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { ranked, distanceToday, alertsToday, recentAlertId } = useProtection();

  const closest = ranked.slice(0, 6);
  const recent = useMemo(() => closest.find((r) => r.zone.id === recentAlertId), [
    closest,
    recentAlertId,
  ]);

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
          <Text style={[styles.heading, { color: colors.foreground }]}>주변 위험 구역</Text>
          <Text style={[styles.subheading, { color: colors.mutedForeground }]}>
            {closest.length}개 표시 중
          </Text>
        </View>

        <FlatList
          data={closest}
          keyExtractor={(item) => item.zone.id}
          contentContainerStyle={{ paddingBottom: 4 }}
          showsVerticalScrollIndicator={false}
          scrollEnabled={closest.length > 3}
          style={{ maxHeight: 240 }}
          renderItem={({ item, index }) => (
            <ZoneRow
              zone={item.zone}
              distance={item.distance}
              colors={colors}
              highlighted={recent?.zone.id === item.zone.id}
              index={index}
            />
          )}
        />
      </View>
    </View>
  );
}

function StatPill({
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
}) {
  return (
    <View
      style={[
        styles.stat,
        { backgroundColor: "rgba(255,255,255,0.04)", borderRadius: colors.radius },
      ]}
    >
      <View style={styles.statHead}>
        <Feather name={icon} size={13} color={tint ?? colors.mutedForeground} />
        <Text style={[styles.statLabel, { color: colors.mutedForeground }]}>{label}</Text>
      </View>
      <Text style={[styles.statValue, { color: colors.foreground }]}>{value}</Text>
    </View>
  );
}

function ZoneRow({
  zone,
  distance,
  colors,
  highlighted,
  index,
}: {
  zone: DangerZone;
  distance: number;
  colors: ReturnType<typeof useColors>;
  highlighted: boolean;
  index: number;
}) {
  const sevColor = severityColor(zone.severity, colors);
  const inside = distance <= zone.radius;
  return (
    <Animated.View
      entering={FadeInDown.delay(index * 40).springify().damping(18)}
      style={[
        styles.row,
        {
          borderColor: highlighted ? sevColor : "transparent",
          backgroundColor: highlighted ? "rgba(255,59,92,0.08)" : "transparent",
          borderRadius: colors.radius,
        },
      ]}
    >
      <View
        style={[
          styles.rowIcon,
          { backgroundColor: sevColor + "26", borderColor: sevColor },
        ]}
      >
        <Feather
          name={DANGER_ICON[zone.kind] as keyof typeof Feather.glyphMap}
          size={18}
          color={sevColor}
        />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[styles.rowTitle, { color: colors.foreground }]} numberOfLines={1}>
          {zone.name}
        </Text>
        <Text style={[styles.rowMeta, { color: colors.mutedForeground }]} numberOfLines={1}>
          {DANGER_LABELS[zone.kind]} · {zone.note}
        </Text>
      </View>
      <View style={{ alignItems: "flex-end", gap: 2 }}>
        <Text
          style={[
            styles.rowDist,
            { color: inside ? sevColor : colors.foreground },
          ]}
        >
          {inside ? "진입" : formatDistance(distance)}
        </Text>
        <View
          style={[
            styles.sevDots,
          ]}
        >
          {[1, 2, 3].map((i) => (
            <View
              key={i}
              style={{
                width: 5,
                height: 5,
                borderRadius: 3,
                backgroundColor: i <= zone.severity ? sevColor : colors.border,
              }}
            />
          ))}
        </View>
      </View>
    </Animated.View>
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
    marginBottom: 4,
  },
  rowIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
  rowTitle: {
    fontSize: 14,
    fontFamily: "Inter_600SemiBold",
  },
  rowMeta: {
    fontSize: 11,
    fontFamily: "Inter_400Regular",
  },
  rowDist: {
    fontSize: 14,
    fontFamily: "Inter_700Bold",
  },
  sevDots: {
    flexDirection: "row",
    gap: 3,
  },
});
