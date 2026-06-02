import { useMemo, useState } from "react";
import {
  View, Text, TextInput, TouchableOpacity, FlatList, Switch, StyleSheet,
} from "react-native";
import { getIntersections } from "@/services/seoulSignals";

type Props = {
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  enabled: boolean;
  onToggle: (v: boolean) => void;
  max?: number;
};

export function CrosswalkSelector({
  selectedIds, onChange, enabled, onToggle, max = 5,
}: Props) {
  const [query, setQuery] = useState("");
  const all = useMemo(() => getIntersections(), []);

  const results = useMemo(() => {
    const t = query.trim();
    if (!t) return [];
    return all.filter((i) => i.name?.includes(t)).slice(0, 30);
  }, [query, all]);

  const selected = useMemo(
    () => all.filter((i) => selectedIds.includes(i.itstId)),
    [all, selectedIds],
  );

  const toggle = (id: string) => {
    if (selectedIds.includes(id)) onChange(selectedIds.filter((x) => x !== id));
    else if (selectedIds.length < max) onChange([...selectedIds, id]);
  };

  return (
    <View style={styles.box}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>신호 표시 ({selectedIds.length}/{max})</Text>
        <Switch value={enabled} onValueChange={onToggle} />
      </View>

      {selected.length > 0 && (
        <View style={styles.chips}>
          {selected.map((i) => (
            <TouchableOpacity key={i.itstId} style={styles.chip} onPress={() => toggle(i.itstId)}>
              <Text style={styles.chipText}>{i.name ?? i.itstId} ✕</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      <TextInput
        style={styles.input}
        placeholder="교차로 이름 검색"
        value={query}
        onChangeText={setQuery}
      />

      {results.length > 0 && (
        <FlatList
          style={styles.list}
          data={results}
          keyExtractor={(i) => i.itstId}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => {
            const on = selectedIds.includes(item.itstId);
            const full = !on && selectedIds.length >= max;
            return (
              <TouchableOpacity
                style={[styles.row, on && styles.rowOn, full && styles.rowDisabled]}
                disabled={full}
                onPress={() => toggle(item.itstId)}
              >
                <Text style={styles.rowText}>{item.name ?? "(이름없음)"} · {item.itstId}</Text>
                {on && <Text style={styles.check}>✓</Text>}
              </TouchableOpacity>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: "#fff", borderRadius: 12, padding: 12, gap: 8 },
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  title: { fontSize: 15, fontWeight: "600", color: "#1A2D7A" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { backgroundColor: "#1A2D7A", borderRadius: 16, paddingHorizontal: 10, paddingVertical: 5 },
  chipText: { color: "#fff", fontSize: 13 },
  input: { borderWidth: 1, borderColor: "#ccc", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8 },
  list: { maxHeight: 220 },
  row: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 10, paddingHorizontal: 6, borderBottomWidth: 1, borderBottomColor: "#eee" },
  rowOn: { backgroundColor: "#EEF1FB" },
  rowDisabled: { opacity: 0.4 },
  rowText: { fontSize: 14 },
  check: { color: "#1A2D7A", fontWeight: "700" },
});