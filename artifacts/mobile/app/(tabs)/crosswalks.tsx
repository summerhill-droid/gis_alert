import { Feather } from "@expo/vector-icons";
import { StatusBar } from "expo-status-bar";
import React from "react";
import {
  FlatList,
  Platform,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useColors } from "@/hooks/useColors";
import { useProtection } from "@/contexts/ProtectionContext";
import {
  useNearbyCsvCrosswalks,
  type NearbyCsvCrosswalk,
} from "@/hooks/useNearbyCsvCrosswalks";

function formatDistance(m: number) {
  if (m < 1000) return `${Math.round(m)}m`;
  return `${(m / 1000).toFixed(1)}km`;
}

export default function CrosswalksScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { position, hasFix } = useProtection();

  // hasFix 가 false 면 origin=null → 빈 결과. 10초마다 자동 재계산.
  const nearby = useNearbyCsvCrosswalks(hasFix ? position : null, 500, 10_000);

  const topPad = Platform.OS === "web" ? Math.max(insets.top, 16) : insets.top + 8;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <StatusBar style="light" />

      <View style={[styles.header, { paddingTop: topPad, borderBottomColor: colors.border }]}>
        <Text style={[styles.title, { color: colors.foreground }]}>주변 횡단보도</Text>
        <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>
          500m 이내 · 10초마다 갱신 · {nearby.length}개
        </Text>
      </View>

      {!hasFix ? (
        <EmptyState
          colors={colors}
          icon="navigation"
          title="위치 확인 중…"
          subtitle="GPS 신호를 잡고 있어요"
        />
      ) : nearby.length === 0 ? (
        <EmptyState
          colors={colors}
          icon="check-circle"
          title="주변 500m 내 횡단보도가 없습니다"
          subtitle="안전한 구역입니다"
          tint={colors.safe}
        />
      ) : (
        <FlatList
          data={nearby}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ paddingHorizontal: 14, paddingTop: 10, paddingBottom: 24 }}
          renderItem={({ item }) => <CrosswalkRow item={item} />}
        />
      )}
    </View>
  );
}

function CrosswalkRow({ item }: { item: NearbyCsvCrosswalk }) {
  const colors = useColors();
  // 교차로명이 "-" 또는 빈 값이면 표시하지 않음 (빌드 스크립트에서 이미 정규화함).
  const showIntersection = !!item.intersection;

  return (
    <View
      style={[
        styles.row,
        { borderColor: colors.border, borderRadius: colors.radius },
      ]}
    >
      <View style={styles.distCol}>
        <Feather name="map-pin" size={14} color={colors.accent} />
        <Text style={[styles.dist, { color: colors.foreground }]}>
          {formatDistance(item.distance)}
        </Text>
      </View>

      <View style={{ flex: 1, gap: 3 }}>
        <Text
          style={[styles.address, { color: colors.foreground }]}
          numberOfLines={2}
        >
          {item.address || `(주소 없음) ${item.id}`}
        </Text>
        <View style={styles.metaRow}>
          {item.gu ? (
            <View style={[styles.guPill, { backgroundColor: colors.secondary }]}>
              <Text style={[styles.guText, { color: colors.foreground }]}>
                {item.gu}
              </Text>
            </View>
          ) : null}
          {showIntersection ? (
            <Text
              style={[styles.intersection, { color: colors.mutedForeground }]}
              numberOfLines={1}
            >
              {item.intersection}
            </Text>
          ) : null}
        </View>
      </View>
    </View>
  );
}

function EmptyState({
  colors,
  icon,
  title,
  subtitle,
  tint,
}: {
  colors: ReturnType<typeof useColors>;
  icon: keyof typeof Feather.glyphMap;
  title: string;
  subtitle?: string;
  tint?: string;
}) {
  return (
    <View style={styles.emptyWrap}>
      <View
        style={[
          styles.emptyIcon,
          {
            borderColor: tint ?? colors.border,
            backgroundColor: (tint ?? colors.mutedForeground) + "1F",
          },
        ]}
      >
        <Feather name={icon} size={28} color={tint ?? colors.mutedForeground} />
      </View>
      <Text style={[styles.emptyTitle, { color: colors.foreground }]}>{title}</Text>
      {subtitle ? (
        <Text style={[styles.emptySub, { color: colors.mutedForeground }]}>
          {subtitle}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    paddingHorizontal: 18,
    paddingBottom: 14,
    borderBottomWidth: 1,
    gap: 4,
  },
  title: {
    fontSize: 22,
    fontFamily: "Inter_700Bold",
  },
  subtitle: {
    fontSize: 12,
    fontFamily: "Inter_500Medium",
    letterSpacing: 0.3,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderWidth: 1,
    marginBottom: 8,
  },
  distCol: {
    width: 64,
    alignItems: "center",
    gap: 2,
  },
  dist: {
    fontSize: 15,
    fontFamily: "Inter_700Bold",
  },
  address: {
    fontSize: 14,
    fontFamily: "Inter_600SemiBold",
    lineHeight: 19,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexWrap: "wrap",
  },
  guPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  guText: {
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: 0.2,
  },
  intersection: {
    fontSize: 12,
    fontFamily: "Inter_500Medium",
    flexShrink: 1,
  },
  emptyWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 32,
    gap: 12,
  },
  emptyIcon: {
    width: 72,
    height: 72,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
  emptyTitle: {
    fontSize: 16,
    fontFamily: "Inter_700Bold",
    textAlign: "center",
  },
  emptySub: {
    fontSize: 13,
    fontFamily: "Inter_500Medium",
    textAlign: "center",
  },
});
