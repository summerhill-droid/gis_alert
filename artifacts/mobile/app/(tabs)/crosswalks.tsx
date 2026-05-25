import { Feather } from "@expo/vector-icons";
import { StatusBar } from "expo-status-bar";
import { router } from "expo-router";
import React from "react";
import {
  FlatList,
  Platform,
  Pressable,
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
import { setMapTarget } from "@/lib/mapTarget";

function formatDistance(m: number) {
  if (m < 1000) return `${Math.round(m)}m`;
  return `${(m / 1000).toFixed(1)}km`;
}

export default function CrosswalksScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { position, hasFix } = useProtection();

  // radiusM=null → 전체 횡단보도를 거리 기준으로 정렬해 반환.
  // 10초마다 자동 재계산 (위치 변동이 없어도).
  const all = useNearbyCsvCrosswalks(hasFix ? position : null, null, 10_000);

  const topPad = Platform.OS === "web" ? Math.max(insets.top, 16) : insets.top + 8;

  const handlePress = (item: NearbyCsvCrosswalk) => {
    // 대상 좌표 설정 → KakaoMap 이 구독해서 window.centerMap 호출.
    setMapTarget(item.lat, item.lng);
    // 동일한 (tabs) 그룹 내 라우트로 이동. expo-router 가 자동으로 탭 전환.
    router.navigate("/(tabs)/");
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <StatusBar style="light" />

      <View style={[styles.header, { paddingTop: topPad, borderBottomColor: colors.border }]}>
        <Text style={[styles.title, { color: colors.foreground }]}>전체 횡단보도</Text>
        <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>
          가까운 순으로 정렬 · 10초마다 갱신 · 총 {all.length.toLocaleString()}개
        </Text>
      </View>

      {!hasFix ? (
        <EmptyState
          colors={colors}
          icon="navigation"
          title="위치 확인 중…"
          subtitle="GPS 신호를 잡고 있어요"
        />
      ) : all.length === 0 ? (
        <EmptyState
          colors={colors}
          icon="alert-circle"
          title="횡단보도 데이터가 없습니다"
          subtitle="CSV 로드를 확인하세요"
        />
      ) : (
        <FlatList
          data={all}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ paddingHorizontal: 14, paddingTop: 10, paddingBottom: 24 }}
          // 39k 행 — initialNumToRender / windowSize 작게 잡아 초기 렌더 빠르게.
          initialNumToRender={20}
          windowSize={10}
          maxToRenderPerBatch={20}
          removeClippedSubviews
          renderItem={({ item }) => (
            <CrosswalkRow item={item} onPress={() => handlePress(item)} />
          )}
        />
      )}
    </View>
  );
}

function CrosswalkRow({
  item,
  onPress,
}: {
  item: NearbyCsvCrosswalk;
  onPress: () => void;
}) {
  const colors = useColors();
  const hasIntersection = !!item.intersection;
  const hasAddress = !!item.address;
  // 표시 우선순위: 교차로명(있으면) → 주소 fallback. 둘 다 없으면 ID.
  const primary = hasIntersection
    ? item.intersection
    : hasAddress
    ? item.address
    : `ID ${item.id}`;
  // primary 가 교차로명일 때만 주소를 보조 라인으로 표시.
  const secondary = hasIntersection && hasAddress ? item.address : null;

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        {
          borderColor: colors.border,
          borderRadius: colors.radius,
          opacity: pressed ? 0.7 : 1,
          backgroundColor: pressed ? "rgba(255,255,255,0.04)" : "transparent",
        },
      ]}
    >
      <View style={styles.distCol}>
        <Feather name="map-pin" size={14} color={colors.accent} />
        <Text style={[styles.dist, { color: colors.foreground }]}>
          {formatDistance(item.distance)}
        </Text>
      </View>

      <View style={{ flex: 1, gap: 4 }}>
        <Text
          style={[styles.primary, { color: colors.foreground }]}
          numberOfLines={1}
        >
          {primary}
        </Text>
        {secondary ? (
          <Text
            style={[styles.secondary, { color: colors.mutedForeground }]}
            numberOfLines={2}
          >
            {secondary}
          </Text>
        ) : null}
        {item.gu ? (
          <View style={styles.metaRow}>
            <View style={[styles.guPill, { backgroundColor: colors.secondary }]}>
              <Text style={[styles.guText, { color: colors.foreground }]}>
                {item.gu}
              </Text>
            </View>
          </View>
        ) : null}
      </View>

      <Feather name="chevron-right" size={18} color={colors.mutedForeground} />
    </Pressable>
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
    gap: 12,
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
  primary: {
    // 사양: 교차로명이 큰 글씨로 위에.
    fontSize: 15,
    fontFamily: "Inter_700Bold",
    lineHeight: 19,
  },
  secondary: {
    // 사양: 주소는 작은 보조 텍스트로 아래.
    fontSize: 12,
    fontFamily: "Inter_500Medium",
    lineHeight: 16,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexWrap: "wrap",
    marginTop: 2,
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
