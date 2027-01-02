import React from "react";
import { StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Path, Polygon } from "react-native-svg";
import { theme } from "../theme";
import type { AvatarConfig } from "../types/avatar";
import { CharacterAvatar } from "./CharacterAvatar";

interface Props {
  name: string;
  level: number;
  frameColor?: string;
  gearBadge?: string;
  classIcon?: string | null;
  avatarConfig?: Partial<AvatarConfig> | null;
  size?: number;
}

const GEAR_EMOJI: Record<string, string> = {
  backpack: "🎒",
  compass: "🧭",
  map: "🗺️",
  scroll: "📜",
  globe: "🌍",
  shield: "🛡️",
  laurel: "🌿",
  crown: "👑",
};

export const AvatarBadge: React.FC<Props> = ({
  name,
  level,
  frameColor = "#94A3B8",
  gearBadge = "backpack",
  classIcon,
  avatarConfig,
  size = 54,
}) => {
  const initial = (name || "?").trim().charAt(0).toUpperCase();
  const hasAura = level >= 5;
  const ringStroke = hasAura ? 4 : 3;
  const innerDiameter = Math.round((size + 8) * (50 / 64));

  return (
    <View style={[styles.container, { width: size + 8, height: size + 8 }]}>
      <Svg width={size + 8} height={size + 8} viewBox="0 0 64 64" style={StyleSheet.absoluteFill}>
        {hasAura && (
          <Circle
            cx="32"
            cy="32"
            r="30"
            fill="none"
            stroke={frameColor}
            strokeOpacity={0.3}
            strokeWidth={4}
          />
        )}
        <Circle
          cx="32"
          cy="32"
          r="26"
          fill={theme.colors.surfaceAlt}
          stroke={frameColor}
          strokeWidth={ringStroke}
        />
        {level >= 7 && (
          <Polygon
            points="32,2 34.5,7 40,7.5 36,11 37,16 32,13.5 27,16 28,11 24,7.5 29.5,7"
            fill="#F59E0B"
          />
        )}
        {level >= 3 && level < 7 && (
          <Path d="M22 6 Q32 1 42 6" stroke={frameColor} strokeWidth="2.5" fill="none" />
        )}
      </Svg>

      {avatarConfig ? (
        <View
          style={[
            styles.avatarClip,
            {
              width: innerDiameter,
              height: innerDiameter,
              borderRadius: innerDiameter / 2,
            },
          ]}
        >
          <CharacterAvatar
            config={avatarConfig}
            mode="portrait"
            width={innerDiameter}
            height={innerDiameter}
          />
        </View>
      ) : (
        <Text style={[styles.avatarText, { fontSize: size * 0.4 }]}>
          {classIcon || initial}
        </Text>
      )}

      <View style={[styles.levelPill, { backgroundColor: frameColor }]}>
        <Text style={styles.levelText}>Lv.{level}</Text>
      </View>

      <View style={styles.gearBubble}>
        <Text style={styles.gearText}>{GEAR_EMOJI[gearBadge] || "🎒"}</Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  avatarClip: {
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    fontWeight: "700",
    color: theme.colors.ink,
  },
  levelPill: {
    position: "absolute",
    bottom: -2,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 999,
  },
  levelText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "800",
  },
  gearBubble: {
    position: "absolute",
    top: -2,
    right: -2,
    backgroundColor: "#FFFFFF",
    borderRadius: 999,
    width: 22,
    height: 22,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  gearText: {
    fontSize: 12,
  },
});
