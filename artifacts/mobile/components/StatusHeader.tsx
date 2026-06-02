import { Feather } from "@expo/vector-icons";
import React, { useState } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";

import { useColors } from "@/hooks/useColors";
import { useSmartAlert } from "@/hooks/useSmartAlert";
import {
  getBehaviorLabelKo,
  getDistanceZoneLabelKo,
  getSignalLabelKo,
} from "@/services/alertLogic";

function formatDistance(distanceM?: number) {
  if (typeof distanceM !== "number" || !Number.isFinite(distanceM)) {
    return "확인 중";
  }

  return `${Math.round(distanceM)}m`;
}

function formatSeconds(sec?: number) {
  if (typeof sec !== "number" || !Number.isFinite(sec)) {
    return "없음";
  }

  return `${sec}초`;
}

function formatAngle(angle?: number) {
  if (typeof angle !== "number" || !Number.isFinite(angle)) {
    return "매칭 없음";
  }

  return `${angle}°`;
}

function getLevelColor(level: string, colors: ReturnType<typeof useColors>) {
  if (level === "위험") return colors.danger;
  if (level === "경고") return "#FF8A00";
  if (level === "주의") return colors.warning;
  return colors.mutedForeground;
}

function StatusRow({
  label,
  value,
  valueColor,
}: {
  label: string;
  value: string;
  valueColor?: string;
}) {
  const colors = useColors();

  return (
    <View style={styles.row}>
      <Text style={[styles.label, { color: colors.mutedForeground }]}>
        {label}
      </Text>
      <Text
        style={[
          styles.value,
          {
            color: valueColor ?? colors.foreground,
          },
        ]}
        numberOfLines={3}
      >
        {value}
      </Text>
    </View>
  );
}

export function StatusHeader() {
  const colors = useColors();
  const alert = useSmartAlert();
  const [expanded, setExpanded] = useState(false);

  const levelColor = getLevelColor(alert.level, colors);

  const v2xText = `${getSignalLabelKo(alert.signalState)} (${alert.signalState})`;

  const crosswalkText = alert.crosswalkName
    ? `${alert.crosswalkName} · ${formatDistance(alert.distanceM)}`
    : `가까운 횡단보도 확인 중 · ${formatDistance(alert.distanceM)}`;

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.card,
          borderColor: colors.border,
          borderRadius: colors.radius + 4,
        },
      ]}
    >
      <TouchableOpacity
        activeOpacity={0.8}
        onPress={() => setExpanded((prev) => !prev)}
        style={styles.header}
      >
        <View style={styles.headerLeft}>
          <View
            style={[
              styles.iconBox,
              {
                backgroundColor: `${levelColor}22`,
              },
            ]}
          >
            <Feather name="activity" size={18} color={levelColor} />
          </View>

          <View style={styles.headerTextBox}>
            <Text style={[styles.title, { color: colors.foreground }]}>
              알림로직 검증 패널
            </Text>
            <Text
              style={[styles.subtitle, { color: colors.mutedForeground }]}
              numberOfLines={1}
            >
              {formatDistance(alert.distanceM)} · {getBehaviorLabelKo(alert.behavior)} · {alert.level}
            </Text>
          </View>
        </View>

        <View style={styles.headerRight}>
          <View
            style={[
              styles.levelBadge,
              {
                backgroundColor: `${levelColor}22`,
                borderColor: levelColor,
              },
            ]}
          >
            <Text style={[styles.levelText, { color: levelColor }]}>
              {alert.level}
            </Text>
          </View>

          <Feather
            name={expanded ? "chevron-up" : "chevron-down"}
            size={20}
            color={colors.mutedForeground}
          />
        </View>
      </TouchableOpacity>

      {expanded ? (
        <ScrollView
          horizontal={false}
          showsVerticalScrollIndicator={false}
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
        >
          <StatusRow label="가까운 횡단보도" value={crosswalkText} />

          <StatusRow
            label="거리구간"
            value={getDistanceZoneLabelKo(alert.distanceZone)}
          />

          <StatusRow label="V2X" value={v2xText} />

          <StatusRow label="잔여초" value={formatSeconds(alert.remainingSec)} />

          <StatusRow label="방향오차" value={formatAngle(alert.angleError)} />

          <StatusRow
            label="행동"
            value={`${getBehaviorLabelKo(alert.behavior)} (${alert.behavior})`}
          />

          <StatusRow
            label="알림 단계"
            value={alert.level}
            valueColor={levelColor}
          />

          <StatusRow
            label="알림 메시지"
            value={alert.message || "알림 없음"}
          />

          <StatusRow label="판단 이유" value={alert.reason} />

          <StatusRow
            label="횡단보도 선택"
            value={
              alert.crosswalkSelectionReason === "heading"
                ? `진행방향 기준${
                    typeof alert.headingError === "number"
                      ? ` · 진행방향오차 ${alert.headingError}°`
                      : ""
                  }`
                : "최단거리 기준"
            }
          />

          {alert.intersectionName ? (
            <StatusRow label="연동 교차로" value={alert.intersectionName} />
          ) : null}
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginHorizontal: 12,
    marginTop: 10,
    padding: 10,
    borderWidth: 1,
    maxHeight: 390,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flex: 1,
  },
  headerTextBox: {
    flex: 1,
  },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    fontSize: 15,
    fontFamily: "Inter_700Bold",
  },
  subtitle: {
    marginTop: 2,
    fontSize: 11,
    fontFamily: "Inter_400Regular",
  },
  headerRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  levelBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  levelText: {
    fontSize: 13,
    fontFamily: "Inter_700Bold",
  },
  scroll: {
    maxHeight: 300,
    marginTop: 10,
  },
  scrollContent: {
    gap: 6,
    paddingBottom: 4,
  },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(128,128,128,0.25)",
  },
  label: {
    width: 92,
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
  },
  value: {
    flex: 1,
    textAlign: "right",
    fontSize: 12,
    lineHeight: 17,
    fontFamily: "Inter_500Medium",
  },
});