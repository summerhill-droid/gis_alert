import { StatusBar } from "expo-status-bar";
import React, { useState } from "react";
import { StyleSheet, View } from "react-native";

import { AlertOverlay } from "@/components/AlertOverlay";
import { DangerSheet } from "@/components/DangerSheet";
import { KakaoMap } from "@/components/KakaoMap";
import { StatusHeader } from "@/components/StatusHeader";
import { useColors } from "@/hooks/useColors";

export default function HomeScreen() {
  const colors = useColors();
  const [recenterKey, setRecenterKey] = useState(0);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <StatusBar style="light" />
      <KakaoMap recenterKey={recenterKey} />
      <StatusHeader />
      <DangerSheet onRecenter={() => setRecenterKey((k) => k + 1)} />
      <AlertOverlay />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
