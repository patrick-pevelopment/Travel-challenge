import React from "react";
import Svg, { Circle, Ellipse, G, Line, Path, Polygon, Rect } from "react-native-svg";
import { AvatarConfig, mergeAvatarConfig } from "../types/avatar";

interface Props {
  config?: Partial<AvatarConfig> | null;
  width?: number;
  height?: number;
  mode?: "full" | "portrait" | "upper" | "lower" | "feet";
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function adjustHex(hex: string, amount: number): string {
  const clean = (hex || "#64748B").replace("#", "");
  if (clean.length !== 6) return hex;
  const r = clampByte(parseInt(clean.slice(0, 2), 16) + amount);
  const g = clampByte(parseInt(clean.slice(2, 4), 16) + amount);
  const b = clampByte(parseInt(clean.slice(4, 6), 16) + amount);
  return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
}

const OUTLINE = "#1E293B";

export const CharacterAvatar: React.FC<Props> = ({
  config,
  width = 160,
  height = 220,
  mode = "full",
}) => {
  const c = mergeAvatarConfig(config);

  const skin = c.skin_tone;
  const skinDark = adjustHex(skin, -24);
  const hair = c.hair_color;
  const hairDark = adjustHex(hair, -26);
  const hairLight = adjustHex(hair, 26);
  const top = c.top_color;
  const topDark = adjustHex(top, -28);
  const topLight = adjustHex(top, 26);
  const pants = c.pants_color;
  const pantsDark = adjustHex(pants, -28);
  const shoes = c.shoes_color;
  const shoesDark = adjustHex(shoes, -30);
  const hat = c.headwear_color;
  const hatDark = adjustHex(hat, -28);
  const hatLight = adjustHex(hat, 26);
  const bag = c.bag_color;
  const bagDark = adjustHex(bag, -28);
  const bagLight = adjustHex(bag, 24);
  const glasses = c.sunglasses_color;
  const glassesLens = adjustHex(glasses, -12);
  const eyeDark = adjustHex(c.eye_color, -35);
  const browColor = c.hair_style === "none" ? "#475569" : hairDark;

  const viewBox =
    mode === "portrait"
      ? "24 2 132 132"
      : mode === "upper"
        ? "20 78 140 112"
        : mode === "lower"
          ? "30 144 120 108"
          : mode === "feet"
            ? "36 196 108 62"
            : "0 0 180 260";

  const isLongSleeve =
    c.top_style === "hoodie" || c.top_style === "jacket" || c.top_style === "sweater";
  const isRolledSleeve = c.top_style === "shirt";
  const isTank = c.top_style === "tank";
  const showBareLowerLegs = c.pants_style === "shorts" || c.pants_style === "skirt";

  return (
    <Svg width={width} height={height} viewBox={viewBox}>
      {/* Ground Shadow */}
      {mode === "full" && (
        <Ellipse cx="90" cy="248" rx="44" ry="7" fill="#18222F" fillOpacity={0.14} />
      )}

      {/* ==================== LAYER 1: BACK HAIR ==================== */}
      {c.hair_style === "long" && (
        <G>
          <Path
            d="M52 50 C42 74, 42 114, 52 136 L128 136 C138 114, 138 74, 128 50 Z"
            fill={hairDark}
            stroke={OUTLINE}
            strokeWidth={2}
          />
        </G>
      )}
      {c.hair_style === "bob" && (
        <G>
          <Path
            d="M52 52 C46 72, 46 92, 56 102 L124 102 C134 92, 134 72, 128 52 Z"
            fill={hairDark}
            stroke={OUTLINE}
            strokeWidth={2}
          />
        </G>
      )}
      {c.hair_style === "ponytail" && (
        <G>
          <Path
            d="M116 42 C138 40, 148 64, 142 98 C139 112, 128 118, 122 106 C126 88, 124 68, 114 58 Z"
            fill={hairDark}
            stroke={OUTLINE}
            strokeWidth={2}
          />
          <Circle cx="122" cy="48" r="5" fill="#C84B31" stroke={OUTLINE} strokeWidth={1.6} />
        </G>
      )}
      {c.hair_style === "curly" && (
        <G>
          <Circle cx="52" cy="54" r="18" fill={hairDark} stroke={OUTLINE} strokeWidth={2} />
          <Circle cx="128" cy="54" r="18" fill={hairDark} stroke={OUTLINE} strokeWidth={2} />
          <Circle cx="58" cy="36" r="17" fill={hair} stroke={OUTLINE} strokeWidth={2} />
          <Circle cx="122" cy="36" r="17" fill={hair} stroke={OUTLINE} strokeWidth={2} />
          <Circle cx="90" cy="26" r="20" fill={hair} stroke={OUTLINE} strokeWidth={2} />
          <Circle cx="72" cy="28" r="16" fill={hair} />
          <Circle cx="108" cy="28" r="16" fill={hair} />
        </G>
      )}

      {/* ==================== LAYER 2: BACK BAG / BACKPACK ==================== */}
      {c.bag_style === "backpack" && (
        <G>
          {/* Large trekking pack behind torso */}
          <Rect
            x="40"
            y="88"
            width="100"
            height="86"
            rx="18"
            fill={bag}
            stroke={OUTLINE}
            strokeWidth={2.2}
          />
          {/* Top sleeping roll */}
          <Rect
            x="48"
            y="78"
            width="84"
            height="16"
            rx="8"
            fill={bagLight}
            stroke={OUTLINE}
            strokeWidth={2}
          />
          <Line x1="66" y1="78" x2="66" y2="94" stroke={OUTLINE} strokeWidth={2} />
          <Line x1="114" y1="78" x2="114" y2="94" stroke={OUTLINE} strokeWidth={2} />
          {/* Side pockets */}
          <Rect
            x="34"
            y="122"
            width="14"
            height="34"
            rx="6"
            fill={bagDark}
            stroke={OUTLINE}
            strokeWidth={2}
          />
          <Rect
            x="132"
            y="122"
            width="14"
            height="34"
            rx="6"
            fill={bagDark}
            stroke={OUTLINE}
            strokeWidth={2}
          />
        </G>
      )}
      {c.bag_style === "daypack" && (
        <G>
          <Rect
            x="48"
            y="102"
            width="84"
            height="68"
            rx="16"
            fill={bag}
            stroke={OUTLINE}
            strokeWidth={2.2}
          />
          <Rect
            x="44"
            y="134"
            width="10"
            height="22"
            rx="5"
            fill={bagDark}
            stroke={OUTLINE}
            strokeWidth={1.8}
          />
          <Rect
            x="126"
            y="134"
            width="10"
            height="22"
            rx="5"
            fill={bagDark}
            stroke={OUTLINE}
            strokeWidth={1.8}
          />
        </G>
      )}

      {/* ==================== LAYER 3: LEGS & PANTS ==================== */}
      {/* Bare calves for shorts or skirt */}
      {showBareLowerLegs && (
        <G>
          <Rect
            x="64"
            y="188"
            width="19"
            height="42"
            rx="7"
            fill={skin}
            stroke={OUTLINE}
            strokeWidth={2}
          />
          <Rect
            x="97"
            y="188"
            width="19"
            height="42"
            rx="7"
            fill={skin}
            stroke={OUTLINE}
            strokeWidth={2}
          />
        </G>
      )}

      {c.pants_style === "jeans" && (
        <G>
          <Path
            d="M61 162 L119 162 L120 228 L96 228 L91 185 L89 185 L84 228 L60 228 Z"
            fill={pants}
            stroke={OUTLINE}
            strokeWidth={2.2}
          />
          {/* Waistband & belt */}
          <Rect x="61" y="162" width="58" height="9" fill={pantsDark} stroke={OUTLINE} strokeWidth={1.8} />
          <Rect x="86" y="163" width="8" height="7" rx="1.5" fill="#D97706" stroke={OUTLINE} strokeWidth={1.2} />
          {/* Pocket curves & cuffs */}
          <Path d="M62 178 Q71 180 73 171" fill="none" stroke={pantsDark} strokeWidth={1.8} />
          <Path d="M118 178 Q109 180 107 171" fill="none" stroke={pantsDark} strokeWidth={1.8} />
          <Rect x="59" y="220" width="26" height="8" rx="2" fill={pantsDark} stroke={OUTLINE} strokeWidth={1.6} />
          <Rect x="95" y="220" width="26" height="8" rx="2" fill={pantsDark} stroke={OUTLINE} strokeWidth={1.6} />
        </G>
      )}

      {c.pants_style === "cargo" && (
        <G>
          <Path
            d="M60 162 L120 162 L122 228 L95 228 L91 184 L89 184 L85 228 L58 228 Z"
            fill={pants}
            stroke={OUTLINE}
            strokeWidth={2.2}
          />
          <Rect x="60" y="162" width="60" height="8" fill={pantsDark} stroke={OUTLINE} strokeWidth={1.8} />
          {/* Cargo side pockets */}
          <Rect x="56" y="186" width="13" height="19" rx="3" fill={pantsDark} stroke={OUTLINE} strokeWidth={1.8} />
          <Line x1="56" y1="192" x2="69" y2="192" stroke={OUTLINE} strokeWidth={1.5} />
          <Rect x="111" y="186" width="13" height="19" rx="3" fill={pantsDark} stroke={OUTLINE} strokeWidth={1.8} />
          <Line x1="111" y1="192" x2="124" y2="192" stroke={OUTLINE} strokeWidth={1.5} />
        </G>
      )}

      {c.pants_style === "shorts" && (
        <G>
          <Path
            d="M60 162 L120 162 L122 198 L95 198 L90 183 L85 198 L58 198 Z"
            fill={pants}
            stroke={OUTLINE}
            strokeWidth={2.2}
          />
          <Rect x="60" y="162" width="60" height="8" fill={pantsDark} stroke={OUTLINE} strokeWidth={1.8} />
          <Line x1="60" y1="192" x2="85" y2="192" stroke={pantsDark} strokeWidth={1.6} />
          <Line x1="95" y1="192" x2="120" y2="192" stroke={pantsDark} strokeWidth={1.6} />
        </G>
      )}

      {c.pants_style === "chino" && (
        <G>
          <Path
            d="M62 162 L118 162 L118 228 L96 228 L91 186 L89 186 L84 228 L62 228 Z"
            fill={pants}
            stroke={OUTLINE}
            strokeWidth={2.2}
          />
          <Line x1="73" y1="176" x2="73" y2="222" stroke={pantsDark} strokeWidth={1.4} strokeOpacity={0.65} />
          <Line x1="107" y1="176" x2="107" y2="222" stroke={pantsDark} strokeWidth={1.4} strokeOpacity={0.65} />
        </G>
      )}

      {c.pants_style === "jogger" && (
        <G>
          <Path
            d="M60 162 L120 162 L118 224 L98 224 L91 184 L89 184 L82 224 L62 224 Z"
            fill={pants}
            stroke={OUTLINE}
            strokeWidth={2.2}
          />
          {/* Drawstring */}
          <Path d="M86 164 L84 176 M94 164 L96 176" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" />
          {/* Ribbed ankle cuffs */}
          <Rect x="62" y="218" width="20" height="10" rx="3" fill={pantsDark} stroke={OUTLINE} strokeWidth={1.8} />
          <Rect x="98" y="218" width="20" height="10" rx="3" fill={pantsDark} stroke={OUTLINE} strokeWidth={1.8} />
        </G>
      )}

      {c.pants_style === "skirt" && (
        <G>
          <Path
            d="M62 162 L118 162 L128 202 Q90 208 52 202 Z"
            fill={pants}
            stroke={OUTLINE}
            strokeWidth={2.2}
          />
          <Rect x="62" y="162" width="56" height="8" fill={pantsDark} stroke={OUTLINE} strokeWidth={1.8} />
          {/* Pleats */}
          <Line x1="76" y1="170" x2="71" y2="203" stroke={pantsDark} strokeWidth={1.6} />
          <Line x1="90" y1="170" x2="90" y2="205" stroke={pantsDark} strokeWidth={1.6} />
          <Line x1="104" y1="170" x2="109" y2="203" stroke={pantsDark} strokeWidth={1.6} />
        </G>
      )}

      {/* ==================== LAYER 4: SHOES ==================== */}
      {c.shoes_style === "sneakers" && (
        <G>
          {/* Left sneaker */}
          <Path
            d="M58 224 L85 224 L86 240 L52 240 Q52 228 58 224 Z"
            fill={shoes}
            stroke={OUTLINE}
            strokeWidth={2}
          />
          <Rect x="51" y="238" width="36" height="6" rx="3" fill="#FFFFFF" stroke={OUTLINE} strokeWidth={1.8} />
          <Line x1="65" y1="228" x2="74" y2="228" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" />
          <Line x1="63" y1="232" x2="73" y2="232" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" />
          {/* Right sneaker */}
          <Path
            d="M95 224 L122 224 Q128 228 128 240 L94 240 Z"
            fill={shoes}
            stroke={OUTLINE}
            strokeWidth={2}
          />
          <Rect x="93" y="238" width="36" height="6" rx="3" fill="#FFFFFF" stroke={OUTLINE} strokeWidth={1.8} />
          <Line x1="106" y1="228" x2="115" y2="228" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" />
          <Line x1="107" y1="232" x2="117" y2="232" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" />
        </G>
      )}

      {c.shoes_style === "hiking_boots" && (
        <G>
          {/* Left hiking boot */}
          <Path
            d="M58 216 L85 216 L86 240 L50 240 Q50 227 58 223 Z"
            fill={shoes}
            stroke={OUTLINE}
            strokeWidth={2.2}
          />
          <Rect x="58" y="214" width="27" height="6" rx="3" fill={shoesDark} stroke={OUTLINE} strokeWidth={1.6} />
          <Path d="M49 239 L87 239 L87 245 L49 245 Z" fill="#1E293B" stroke={OUTLINE} strokeWidth={1.6} />
          <Circle cx="68" cy="224" r="1.8" fill="#F59E0B" />
          <Circle cx="68" cy="230" r="1.8" fill="#F59E0B" />
          {/* Right hiking boot */}
          <Path
            d="M95 216 L122 216 L122 223 Q130 227 130 240 L94 240 Z"
            fill={shoes}
            stroke={OUTLINE}
            strokeWidth={2.2}
          />
          <Rect x="95" y="214" width="27" height="6" rx="3" fill={shoesDark} stroke={OUTLINE} strokeWidth={1.6} />
          <Path d="M93 239 L131 239 L131 245 L93 245 Z" fill="#1E293B" stroke={OUTLINE} strokeWidth={1.6} />
          <Circle cx="112" cy="224" r="1.8" fill="#F59E0B" />
          <Circle cx="112" cy="230" r="1.8" fill="#F59E0B" />
        </G>
      )}

      {c.shoes_style === "sandals" && (
        <G>
          {/* Left bare foot + sandal */}
          <Path d="M60 226 L84 226 L84 239 L54 239 Q54 231 60 226 Z" fill={skin} stroke={OUTLINE} strokeWidth={1.8} />
          <Rect x="52" y="238" width="34" height="6" rx="3" fill={shoesDark} stroke={OUTLINE} strokeWidth={1.8} />
          <Path d="M58 231 L82 231 M62 231 L74 238" stroke={shoes} strokeWidth={3.2} strokeLinecap="round" />
          {/* Right bare foot + sandal */}
          <Path d="M96 226 L120 226 Q126 231 126 239 L96 239 Z" fill={skin} stroke={OUTLINE} strokeWidth={1.8} />
          <Rect x="94" y="238" width="34" height="6" rx="3" fill={shoesDark} stroke={OUTLINE} strokeWidth={1.8} />
          <Path d="M98 231 L122 231 M118 231 L106 238" stroke={shoes} strokeWidth={3.2} strokeLinecap="round" />
        </G>
      )}

      {c.shoes_style === "boots" && (
        <G>
          <Path d="M59 208 L85 208 L86 244 L52 244 Q52 232 59 228 Z" fill={shoes} stroke={OUTLINE} strokeWidth={2.2} />
          <Rect x="59" y="216" width="26" height="4" fill={shoesDark} />
          <Circle cx="64" cy="218" r="2.2" fill="#EAB308" />
          <Path d="M95 208 L121 208 L121 228 Q128 232 128 244 L94 244 Z" fill={shoes} stroke={OUTLINE} strokeWidth={2.2} />
          <Rect x="95" y="216" width="26" height="4" fill={shoesDark} />
          <Circle cx="116" cy="218" r="2.2" fill="#EAB308" />
        </G>
      )}

      {c.shoes_style === "loafers" && (
        <G>
          <Path d="M59 227 L85 227 L85 243 L52 243 Q52 233 59 227 Z" fill={shoes} stroke={OUTLINE} strokeWidth={2} />
          <Rect x="62" y="231" width="14" height="4" rx="2" fill={shoesDark} />
          <Path d="M95 227 L121 227 Q128 233 128 243 L95 243 Z" fill={shoes} stroke={OUTLINE} strokeWidth={2} />
          <Rect x="104" y="231" width="14" height="4" rx="2" fill={shoesDark} />
        </G>
      )}

      {/* ==================== LAYER 5: NECK, ARMS & TOP ==================== */}
      {/* Neck */}
      <Rect x="80" y="84" width="20" height="20" rx="6" fill={skin} stroke={OUTLINE} strokeWidth={2} />
      <Path d="M80 90 Q90 97 100 90" fill={skinDark} fillOpacity={0.55} />

      {/* Arms (under sleeves / bare) */}
      <G>
        {/* Left arm */}
        <Path
          d="M58 106 C47 118, 45 142, 48 162 L61 162 C61 144, 62 126, 66 114 Z"
          fill={isLongSleeve ? top : skin}
          stroke={OUTLINE}
          strokeWidth={2}
        />
        {/* Left hand */}
        <Circle cx="54" cy="166" r="8" fill={skin} stroke={OUTLINE} strokeWidth={2} />

        {/* Right arm */}
        <Path
          d="M122 106 C133 118, 135 142, 132 162 L119 162 C119 144, 118 126, 114 114 Z"
          fill={isLongSleeve ? top : skin}
          stroke={OUTLINE}
          strokeWidth={2}
        />
        {/* Right hand */}
        <Circle cx="126" cy="166" r="8" fill={skin} stroke={OUTLINE} strokeWidth={2} />
      </G>

      {/* Torso / Top Styles */}
      {c.top_style === "tshirt" && (
        <G>
          {/* Short sleeves */}
          <Path d="M62 100 L46 118 L57 128 L65 117 Z" fill={top} stroke={OUTLINE} strokeWidth={2} />
          <Path d="M118 100 L134 118 L123 128 L115 117 Z" fill={top} stroke={OUTLINE} strokeWidth={2} />
          {/* Main shirt body */}
          <Path
            d="M62 100 Q90 95 118 100 L121 165 L59 165 Z"
            fill={top}
            stroke={OUTLINE}
            strokeWidth={2.2}
          />
          {/* Crew collar */}
          <Path d="M77 99 Q90 111 103 99" fill="none" stroke={topDark} strokeWidth={3.5} />
          {/* Subtle travel compass emblem */}
          <Polygon points="90,121 94,130 90,139 86,130" fill={topLight} fillOpacity={0.85} />
          <Polygon points="81,130 90,126 99,130 90,134" fill={topLight} fillOpacity={0.65} />
        </G>
      )}

      {c.top_style === "hoodie" && (
        <G>
          {/* Cuffs */}
          <Rect x="46" y="154" width="16" height="8" rx="3" fill={topDark} stroke={OUTLINE} strokeWidth={1.8} />
          <Rect x="118" y="154" width="16" height="8" rx="3" fill={topDark} stroke={OUTLINE} strokeWidth={1.8} />
          {/* Hoodie body */}
          <Path
            d="M60 100 Q90 94 120 100 L122 166 L58 166 Z"
            fill={top}
            stroke={OUTLINE}
            strokeWidth={2.2}
          />
          {/* Hood around neck */}
          <Path d="M68 101 Q90 118 112 101 Q104 94 90 96 Q76 94 68 101 Z" fill={topDark} stroke={OUTLINE} strokeWidth={1.8} />
          {/* Drawstrings */}
          <Line x1="84" y1="108" x2="84" y2="128" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" />
          <Line x1="96" y1="108" x2="96" y2="128" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" />
          {/* Kangaroo pocket */}
          <Path d="M72 142 L108 142 L112 160 L68 160 Z" fill={topDark} stroke={OUTLINE} strokeWidth={1.8} />
        </G>
      )}

      {c.top_style === "jacket" && (
        <G>
          {/* Inner light shirt */}
          <Path d="M62 100 L118 100 L120 165 L60 165 Z" fill="#F8FAFC" stroke={OUTLINE} strokeWidth={2} />
          {/* Left & Right jacket panels */}
          <Path d="M60 100 L84 100 L84 166 L58 166 Z" fill={top} stroke={OUTLINE} strokeWidth={2.2} />
          <Path d="M96 100 L120 100 L122 166 L96 166 Z" fill={top} stroke={OUTLINE} strokeWidth={2.2} />
          {/* Collar lapels */}
          <Polygon points="74,98 84,100 84,116 70,110" fill={topDark} stroke={OUTLINE} strokeWidth={1.6} />
          <Polygon points="106,98 96,100 96,116 110,110" fill={topDark} stroke={OUTLINE} strokeWidth={1.6} />
          {/* Jacket pockets */}
          <Rect x="64" y="136" width="14" height="14" rx="2" fill={topDark} stroke={OUTLINE} strokeWidth={1.6} />
          <Rect x="102" y="136" width="14" height="14" rx="2" fill={topDark} stroke={OUTLINE} strokeWidth={1.6} />
        </G>
      )}

      {c.top_style === "shirt" && (
        <G>
          {/* Rolled 3/4 sleeves */}
          {isRolledSleeve && (
            <G>
              <Path d="M62 100 L45 128 L59 134 L65 117 Z" fill={top} stroke={OUTLINE} strokeWidth={2} />
              <Path d="M118 100 L135 128 L121 134 L115 117 Z" fill={top} stroke={OUTLINE} strokeWidth={2} />
            </G>
          )}
          <Path d="M62 100 Q90 95 118 100 L120 165 L60 165 Z" fill={top} stroke={OUTLINE} strokeWidth={2.2} />
          {/* Shirt collar */}
          <Polygon points="76,98 90,110 80,114" fill={topLight} stroke={OUTLINE} strokeWidth={1.6} />
          <Polygon points="104,98 90,110 100,114" fill={topLight} stroke={OUTLINE} strokeWidth={1.6} />
          {/* Placket & buttons */}
          <Line x1="90" y1="110" x2="90" y2="165" stroke={topDark} strokeWidth={2} />
          <Circle cx="90" cy="122" r="2" fill="#FFFFFF" stroke={OUTLINE} strokeWidth={1} />
          <Circle cx="90" cy="136" r="2" fill="#FFFFFF" stroke={OUTLINE} strokeWidth={1} />
          <Circle cx="90" cy="150" r="2" fill="#FFFFFF" stroke={OUTLINE} strokeWidth={1} />
        </G>
      )}

      {c.top_style === "sweater" && (
        <G>
          <Path d="M60 100 Q90 95 120 100 L121 165 L59 165 Z" fill={top} stroke={OUTLINE} strokeWidth={2.2} />
          {/* Chest stripe */}
          <Rect x="60" y="120" width="60" height="12" fill={topLight} fillOpacity={0.75} />
          <Rect x="60" y="132" width="60" height="5" fill={topDark} fillOpacity={0.7} />
          {/* Ribbed hem & collar */}
          <Rect x="59" y="157" width="62" height="8" fill={topDark} stroke={OUTLINE} strokeWidth={1.8} />
          <Path d="M76 99 Q90 110 104 99" fill="none" stroke={topDark} strokeWidth={4} />
        </G>
      )}

      {isTank && (
        <G>
          <Path
            d="M68 100 L76 100 Q90 114 104 100 L112 100 L116 122 L119 165 L61 165 L64 122 Z"
            fill={top}
            stroke={OUTLINE}
            strokeWidth={2.2}
          />
          <Path d="M76 100 Q90 115 104 100" fill="none" stroke={topDark} strokeWidth={2.5} />
        </G>
      )}

      {/* ==================== LAYER 6: FRONT BAG STRAPS / POUCHES ==================== */}
      {(c.bag_style === "backpack" || c.bag_style === "daypack") && (
        <G>
          {/* Shoulder straps */}
          <Path
            d="M66 100 C64 118, 63 136, 61 154"
            fill="none"
            stroke={bagDark}
            strokeWidth={c.bag_style === "backpack" ? 7 : 5.5}
            strokeLinecap="round"
          />
          <Path
            d="M114 100 C116 118, 117 136, 119 154"
            fill="none"
            stroke={bagDark}
            strokeWidth={c.bag_style === "backpack" ? 7 : 5.5}
            strokeLinecap="round"
          />
          {c.bag_style === "backpack" && (
            <>
              <Line x1="65" y1="126" x2="115" y2="126" stroke={OUTLINE} strokeWidth={3} />
              <Rect x="86" y="122" width="8" height="8" rx="2" fill="#F59E0B" stroke={OUTLINE} strokeWidth={1.4} />
            </>
          )}
        </G>
      )}

      {c.bag_style === "crossbody" && (
        <G>
          <Line x1="66" y1="100" x2="120" y2="162" stroke={bagDark} strokeWidth={6} strokeLinecap="round" />
          <Rect
            x="108"
            y="152"
            width="28"
            height="24"
            rx="6"
            fill={bag}
            stroke={OUTLINE}
            strokeWidth={2}
          />
          <Path d="M108 158 L136 158 L133 166 L111 166 Z" fill={bagLight} stroke={OUTLINE} strokeWidth={1.6} />
          <Circle cx="122" cy="165" r="2.2" fill="#F59E0B" stroke={OUTLINE} strokeWidth={1} />
        </G>
      )}

      {c.bag_style === "fanny_pack" && (
        <G>
          <Line x1="59" y1="158" x2="121" y2="158" stroke={OUTLINE} strokeWidth={4.5} />
          <Rect
            x="71"
            y="148"
            width="38"
            height="18"
            rx="8"
            fill={bag}
            stroke={OUTLINE}
            strokeWidth={2}
          />
          <Line x1="77" y1="154" x2="103" y2="154" stroke={bagLight} strokeWidth={2} strokeLinecap="round" />
        </G>
      )}

      {c.bag_style === "camera_bag" && (
        <G>
          <Path d="M76 100 Q90 132 104 100" fill="none" stroke={bagDark} strokeWidth={3.5} />
          {/* Compact travel camera hanging on chest */}
          <Rect
            x="75"
            y="124"
            width="30"
            height="20"
            rx="4"
            fill={bag}
            stroke={OUTLINE}
            strokeWidth={2}
          />
          <Rect x="83" y="120" width="12" height="5" rx="1.5" fill={bagDark} stroke={OUTLINE} strokeWidth={1.5} />
          <Circle cx="90" cy="134" r="6.5" fill="#1E293B" stroke="#E2E8F0" strokeWidth={2} />
          <Circle cx="92" cy="132" r="2" fill="#93C5FD" />
        </G>
      )}

      {/* ==================== LAYER 7: HEAD & FACE ==================== */}
      {/* Ears */}
      <Circle cx="56" cy="61" r="7.5" fill={skin} stroke={OUTLINE} strokeWidth={2} />
      <Circle cx="124" cy="61" r="7.5" fill={skin} stroke={OUTLINE} strokeWidth={2} />

      {/* Head Shapes */}
      {c.head_shape === "oval" && (
        <Ellipse cx="90" cy="58" rx="33" ry="37" fill={skin} stroke={OUTLINE} strokeWidth={2.2} />
      )}
      {c.head_shape === "round" && (
        <Circle cx="90" cy="59" r="35" fill={skin} stroke={OUTLINE} strokeWidth={2.2} />
      )}
      {c.head_shape === "square" && (
        <Rect x="57" y="23" width="66" height="71" rx="22" fill={skin} stroke={OUTLINE} strokeWidth={2.2} />
      )}
      {c.head_shape === "heart" && (
        <Path
          d="M57 52 C57 28, 72 22, 90 22 C108 22, 123 28, 123 52 C123 74, 106 94, 90 95 C74 94, 57 74, 57 52 Z"
          fill={skin}
          stroke={OUTLINE}
          strokeWidth={2.2}
        />
      )}

      {/* Subtle cheek blush */}
      <Ellipse cx="69" cy="69" rx="6" ry="3.5" fill="#EF4444" fillOpacity={0.18} />
      <Ellipse cx="111" cy="69" rx="6" ry="3.5" fill="#EF4444" fillOpacity={0.18} />

      {/* Eyebrows */}
      <Path d="M68 48 Q76 45 83 48" fill="none" stroke={browColor} strokeWidth={2.6} strokeLinecap="round" />
      <Path d="M97 48 Q104 45 112 48" fill="none" stroke={browColor} strokeWidth={2.6} strokeLinecap="round" />

      {/* Eyes with customizable Eye Color */}
      <G>
        {/* Left Eye */}
        <Ellipse cx="76" cy="58" rx="7" ry="6.2" fill="#FFFFFF" stroke={OUTLINE} strokeWidth={1.6} />
        <Circle cx="76" cy="58" r="4.5" fill={c.eye_color} stroke={eyeDark} strokeWidth={1} />
        <Circle cx="76" cy="58" r="2.2" fill="#0F172A" />
        <Circle cx="78" cy="56" r="1.4" fill="#FFFFFF" />
        {/* Right Eye */}
        <Ellipse cx="104" cy="58" rx="7" ry="6.2" fill="#FFFFFF" stroke={OUTLINE} strokeWidth={1.6} />
        <Circle cx="104" cy="58" r="4.5" fill={c.eye_color} stroke={eyeDark} strokeWidth={1} />
        <Circle cx="104" cy="58" r="2.2" fill="#0F172A" />
        <Circle cx="106" cy="56" r="1.4" fill="#FFFFFF" />
      </G>

      {/* Nose & Smile */}
      <Path d="M90 61 L88 68 Q90 70 92 68" fill="none" stroke={skinDark} strokeWidth={2} strokeLinecap="round" />
      <Path d="M79 76 Q90 85 101 76" fill="none" stroke={OUTLINE} strokeWidth={2.4} strokeLinecap="round" />

      {/* ==================== LAYER 8: FRONT HAIR ==================== */}
      {c.hair_style === "none" && (
        <Path d="M74 31 Q84 26 94 29" fill="none" stroke="#FFFFFF" strokeOpacity={0.45} strokeWidth={3} strokeLinecap="round" />
      )}

      {c.hair_style === "short" && (
        <Path
          d="M55 54 C54 30, 70 18, 90 18 C110 18, 126 30, 125 54 C120 42, 110 35, 90 35 C70 35, 60 42, 55 54 Z"
          fill={hair}
          stroke={OUTLINE}
          strokeWidth={2}
        />
      )}

      {c.hair_style === "spiky" && (
        <Path
          d="M55 54 L53 36 L64 38 L66 19 L79 29 L90 13 L101 29 L114 19 L116 38 L127 36 L125 54 C118 42, 108 37, 90 37 C72 37, 62 42, 55 54 Z"
          fill={hair}
          stroke={OUTLINE}
          strokeWidth={2}
          strokeLinejoin="round"
        />
      )}

      {c.hair_style === "side_part" && (
        <G>
          <Path
            d="M55 55 C54 28, 70 17, 92 17 C113 17, 126 30, 125 55 C121 43, 113 38, 104 38 C92 43, 74 44, 62 39 C58 44, 57 49, 55 55 Z"
            fill={hair}
            stroke={OUTLINE}
            strokeWidth={2}
          />
          <Path d="M72 24 Q88 32 108 34" fill="none" stroke={hairLight} strokeWidth={2} strokeLinecap="round" />
        </G>
      )}

      {c.hair_style === "long" && (
        <Path
          d="M55 58 C53 28, 69 17, 90 17 C111 17, 127 28, 125 58 C122 44, 112 36, 98 34 C90 42, 74 43, 62 38 C58 45, 57 52, 55 58 Z"
          fill={hair}
          stroke={OUTLINE}
          strokeWidth={2}
        />
      )}

      {c.hair_style === "curly" && (
        <G>
          <Circle cx="65" cy="36" r="11" fill={hair} />
          <Circle cx="82" cy="32" r="11" fill={hair} />
          <Circle cx="99" cy="32" r="11" fill={hair} />
          <Circle cx="115" cy="36" r="11" fill={hair} />
          <Path d="M58 42 Q66 36 74 41 Q84 34 94 40 Q105 34 115 41" fill="none" stroke={hairLight} strokeWidth={2} strokeLinecap="round" />
        </G>
      )}

      {c.hair_style === "ponytail" && (
        <Path
          d="M56 54 C55 29, 71 18, 90 18 C109 18, 125 29, 124 54 C118 40, 108 34, 90 34 C72 34, 62 40, 56 54 Z"
          fill={hair}
          stroke={OUTLINE}
          strokeWidth={2}
        />
      )}

      {c.hair_style === "bob" && (
        <Path
          d="M54 58 C53 29, 69 18, 90 18 C111 18, 127 29, 126 58 L120 42 L60 42 Z"
          fill={hair}
          stroke={OUTLINE}
          strokeWidth={2}
        />
      )}

      {/* ==================== LAYER 9: SUNGLASSES ==================== */}
      {c.sunglasses === "aviator" && (
        <G>
          <Line x1="57" y1="54" x2="64" y2="54" stroke="#D97706" strokeWidth={2.2} />
          <Line x1="116" y1="54" x2="123" y2="54" stroke="#D97706" strokeWidth={2.2} />
          <Line x1="84" y1="52" x2="96" y2="52" stroke="#D97706" strokeWidth={2} />
          <Path d="M85 56 Q90 54 95 56" fill="none" stroke="#D97706" strokeWidth={2} />
          <Path
            d="M62 52 L85 52 C86 63, 81 69, 72 68 C64 67, 61 60, 62 52 Z"
            fill={glassesLens}
            fillOpacity={0.88}
            stroke="#D97706"
            strokeWidth={2}
          />
          <Path
            d="M95 52 L118 52 C119 60, 116 67, 108 68 C99 69, 94 63, 95 52 Z"
            fill={glassesLens}
            fillOpacity={0.88}
            stroke="#D97706"
            strokeWidth={2}
          />
          <Line x1="67" y1="56" x2="72" y2="63" stroke="#FFFFFF" strokeOpacity={0.45} strokeWidth={2} strokeLinecap="round" />
          <Line x1="100" y1="56" x2="105" y2="63" stroke="#FFFFFF" strokeOpacity={0.45} strokeWidth={2} strokeLinecap="round" />
        </G>
      )}

      {c.sunglasses === "wayfarer" && (
        <G>
          <Line x1="56" y1="54" x2="124" y2="54" stroke={glasses} strokeWidth={3.2} />
          <Path
            d="M61 51 L86 51 L84 65 Q73 67 64 64 Z"
            fill={glassesLens}
            fillOpacity={0.9}
            stroke={glasses}
            strokeWidth={2.6}
            strokeLinejoin="round"
          />
          <Path
            d="M94 51 L119 51 L116 64 Q107 67 96 65 Z"
            fill={glassesLens}
            fillOpacity={0.9}
            stroke={glasses}
            strokeWidth={2.6}
            strokeLinejoin="round"
          />
          <Line x1="66" y1="55" x2="72" y2="61" stroke="#FFFFFF" strokeOpacity={0.4} strokeWidth={2} strokeLinecap="round" />
          <Line x1="99" y1="55" x2="105" y2="61" stroke="#FFFFFF" strokeOpacity={0.4} strokeWidth={2} strokeLinecap="round" />
        </G>
      )}

      {c.sunglasses === "round" && (
        <G>
          <Line x1="57" y1="57" x2="64" y2="57" stroke={glasses} strokeWidth={2.2} />
          <Line x1="116" y1="57" x2="123" y2="57" stroke={glasses} strokeWidth={2.2} />
          <Path d="M85 57 Q90 54 95 57" fill="none" stroke={glasses} strokeWidth={2.2} />
          <Circle cx="75" cy="58" r="10.5" fill={glassesLens} fillOpacity={0.85} stroke={glasses} strokeWidth={2.4} />
          <Circle cx="105" cy="58" r="10.5" fill={glassesLens} fillOpacity={0.85} stroke={glasses} strokeWidth={2.4} />
          <Path d="M70 54 Q73 51 77 52" fill="none" stroke="#FFFFFF" strokeOpacity={0.5} strokeWidth={2} strokeLinecap="round" />
          <Path d="M100 54 Q103 51 107 52" fill="none" stroke="#FFFFFF" strokeOpacity={0.5} strokeWidth={2} strokeLinecap="round" />
        </G>
      )}

      {c.sunglasses === "sport" && (
        <G>
          <Path
            d="M58 51 Q90 47 122 51 L119 64 Q105 66 94 61 L90 59 L86 61 Q75 66 61 64 Z"
            fill={glassesLens}
            fillOpacity={0.92}
            stroke={glasses}
            strokeWidth={2.4}
            strokeLinejoin="round"
          />
          <Path d="M64 55 L116 55" stroke="#38BDF8" strokeOpacity={0.65} strokeWidth={2.5} strokeLinecap="round" />
        </G>
      )}

      {c.sunglasses === "star" && (
        <G>
          <Line x1="84" y1="57" x2="96" y2="57" stroke={glasses} strokeWidth={2.5} />
          <Polygon
            points="75,46 78,54 87,54 80,59 83,68 75,63 67,68 70,59 63,54 72,54"
            fill={glassesLens}
            fillOpacity={0.88}
            stroke={glasses}
            strokeWidth={2}
            strokeLinejoin="round"
          />
          <Polygon
            points="105,46 108,54 117,54 110,59 113,68 105,63 97,68 100,59 93,54 102,54"
            fill={glassesLens}
            fillOpacity={0.88}
            stroke={glasses}
            strokeWidth={2}
            strokeLinejoin="round"
          />
        </G>
      )}

      {/* ==================== LAYER 10: HEADWEAR ==================== */}
      {c.headwear === "cap" && (
        <G>
          <Path
            d="M54 38 C56 16, 72 10, 90 10 C108 10, 124 16, 126 38 Z"
            fill={hat}
            stroke={OUTLINE}
            strokeWidth={2.2}
          />
          {/* Cap brim */}
          <Path
            d="M52 38 Q92 31 136 40 Q120 46 88 43 Q64 43 52 38 Z"
            fill={hatDark}
            stroke={OUTLINE}
            strokeWidth={2}
          />
          <Circle cx="90" cy="10" r="3" fill={hatDark} stroke={OUTLINE} strokeWidth={1.4} />
        </G>
      )}

      {c.headwear === "beanie" && (
        <G>
          <Circle cx="90" cy="9" r="7" fill={hatLight} stroke={OUTLINE} strokeWidth={2} />
          <Path
            d="M55 39 C56 17, 72 11, 90 11 C108 11, 124 17, 125 39 Z"
            fill={hat}
            stroke={OUTLINE}
            strokeWidth={2.2}
          />
          <Rect x="53" y="32" width="74" height="11" rx="5" fill={hatDark} stroke={OUTLINE} strokeWidth={2} />
          <Line x1="66" y1="33" x2="66" y2="42" stroke={OUTLINE} strokeOpacity={0.35} strokeWidth={1.6} />
          <Line x1="82" y1="33" x2="82" y2="42" stroke={OUTLINE} strokeOpacity={0.35} strokeWidth={1.6} />
          <Line x1="98" y1="33" x2="98" y2="42" stroke={OUTLINE} strokeOpacity={0.35} strokeWidth={1.6} />
          <Line x1="114" y1="33" x2="114" y2="42" stroke={OUTLINE} strokeOpacity={0.35} strokeWidth={1.6} />
        </G>
      )}

      {c.headwear === "bucket_hat" && (
        <G>
          <Path
            d="M60 34 L65 14 Q90 10 115 14 L120 34 Z"
            fill={hat}
            stroke={OUTLINE}
            strokeWidth={2.2}
          />
          <Path
            d="M44 42 Q90 31 136 42 L126 32 Q90 26 54 32 Z"
            fill={hatLight}
            stroke={OUTLINE}
            strokeWidth={2}
          />
          <Path d="M60 31 Q90 28 120 31" fill="none" stroke={hatDark} strokeWidth={4} />
        </G>
      )}

      {c.headwear === "explorer_hat" && (
        <G>
          {/* Wide safari/explorer brim */}
          <Ellipse cx="90" cy="34" rx="48" ry="9" fill={hatDark} stroke={OUTLINE} strokeWidth={2.2} />
          {/* Crown */}
          <Path
            d="M62 33 L67 12 Q90 16 113 12 L118 33 Q90 37 62 33 Z"
            fill={hat}
            stroke={OUTLINE}
            strokeWidth={2.2}
          />
          {/* Leather band */}
          <Path d="M63 29 Q90 33 117 29" fill="none" stroke="#451A03" strokeWidth={4.5} />
        </G>
      )}

      {c.headwear === "headband" && (
        <G>
          <Path
            d="M55 41 Q90 33 125 41 L125 48 Q90 40 55 48 Z"
            fill={hat}
            stroke={OUTLINE}
            strokeWidth={2}
          />
          {/* Knot & tail */}
          <Path d="M123 44 L137 51 L133 57 L122 49 Z" fill={hatDark} stroke={OUTLINE} strokeWidth={1.8} />
        </G>
      )}

      {c.headwear === "crown" && (
        <G>
          <Polygon
            points="62,34 65,12 78,24 90,7 102,24 115,12 118,34"
            fill="#F59E0B"
            stroke={OUTLINE}
            strokeWidth={2.2}
            strokeLinejoin="round"
          />
          <Circle cx="90" cy="24" r="3.5" fill="#DC2626" stroke={OUTLINE} strokeWidth={1.2} />
          <Circle cx="74" cy="27" r="2.6" fill="#2563EB" stroke={OUTLINE} strokeWidth={1.1} />
          <Circle cx="106" cy="27" r="2.6" fill="#10B981" stroke={OUTLINE} strokeWidth={1.1} />
        </G>
      )}
    </Svg>
  );
};
