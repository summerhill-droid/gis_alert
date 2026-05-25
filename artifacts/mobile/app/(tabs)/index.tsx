import { StatusBar } from "expo-status-bar";
import React from "react";
import { StyleSheet, View } from "react-native";

import { AlertOverlay } from "@/components/AlertOverlay";
import { KakaoMap } from "@/components/KakaoMap";
import { StatusHeader } from "@/components/StatusHeader";
import { useColors } from "@/hooks/useColors";

export default function HomeScreen() {
  const colors = useColors();

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <StatusBar style="light" />
      <KakaoMap />
      <StatusHeader />
      <AlertOverlay />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
