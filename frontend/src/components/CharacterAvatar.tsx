import React from "react";
import Svg, { Circle, Ellipse, G, Line, Path, Polygon, Rect } from "react-native-svg";
import { AvatarConfig, BodyType, GenderExpression, mergeAvatarConfig } from "../types/avatar";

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

interface BodyMetrics {
  shoulderHalf: number;
  waistHalf: number;
  hipHalf: number;
  armW: number;
  legGap: number;
  calfW: number;
  bellyCurve: number;
  neckHalf: number;
  browWidth: number;
  showLashes: boolean;
  isMuscular: boolean;
}

function getBodyMetrics(bodyType: BodyType, gender: GenderExpression): BodyMetrics {
  const base: Record<
    BodyType,
    { shoulderHalf: number; waistHalf: number; hipHalf: number; armW: number; legGap: number; calfW: number; bellyCurve: number }
  > = {
    slim: { shoulderHalf: 24, waistHalf: 20, hipHalf: 23, armW: 10, legGap: 4, calfW: 15, bellyCurve: 0 },
    average: { shoulderHalf: 29, waistHalf: 27, hipHalf: 29, armW: 12, legGap: 4, calfW: 18, bellyCurve: 0 },
    athletic: { shoulderHalf: 34, waistHalf: 26, hipHalf: 29, armW: 14, legGap: 4, calfW: 20, bellyCurve: 0 },
    muscular: { shoulderHalf: 39, waistHalf: 30, hipHalf: 33, armW: 17, legGap: 3, calfW: 22, bellyCurve: 1 },
    curvy: { shoulderHalf: 36, waistHalf: 40, hipHalf: 41, armW: 16, legGap: 2, calfW: 23, bellyCurve: 7 },
  };

  const b = base[bodyType] || base.average;

  const gMod =
    gender === "feminine"
      ? { s: -3, w: -4, h: 3, neck: 8.5, brow: 2.1, lashes: true }
      : gender === "masculine"
        ? { s: 3, w: 1, h: -1, neck: 11.5, brow: 3.2, lashes: false }
        : { s: 0, w: 0, h: 0, neck: 10, brow: 2.6, lashes: false };

  return {
    shoulderHalf: Math.max(20, b.shoulderHalf + gMod.s),
    waistHalf: Math.max(17, b.waistHalf + gMod.w),
    hipHalf: Math.max(21, b.hipHalf + gMod.h),
    armW: b.armW,
    legGap: b.legGap,
    calfW: b.calfW,
    bellyCurve: b.bellyCurve,
    neckHalf: gMod.neck,
    browWidth: gMod.brow,
    showLashes: gMod.lashes,
    isMuscular: bodyType === "muscular" || bodyType === "athletic",
  };
}

const OUTLINE = "#1E293B";
const CX = 90;

export const CharacterAvatar: React.FC<Props> = ({
  config,
  width = 160,
  height = 220,
  mode = "full",
}) => {
  const c = mergeAvatarConfig(config);
  const m = getBodyMetrics(c.body_type, c.gender);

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

  // Derived parametric coordinates
  const sL = CX - m.shoulderHalf;
  const sR = CX + m.shoulderHalf;
  const wL = CX - m.waistHalf;
  const wR = CX + m.waistHalf;
  const hL = CX - m.hipHalf;
  const hR = CX + m.hipHalf;

  // Arms & Hands
  const armOuterL = sL - m.armW * 0.9;
  const armOuterR = sR + m.armW * 0.9;
  const handLX = sL - m.armW * 0.42;
  const handRX = sR + m.armW * 0.42;
  const handR = Math.max(6.5, Math.min(9.5, m.armW * 0.58));

  // Legs & Feet
  const legInnerL = CX - m.legGap;
  const legInnerR = CX + m.legGap;
  const legOuterL = hL;
  const legOuterR = hR;
  const ankleOuterL = Math.max(46, hL + 2);
  const ankleOuterR = Math.min(134, hR - 2);
  const ankleInnerL = CX - Math.max(4, m.legGap + 1);
  const ankleInnerR = CX + Math.max(4, m.legGap + 1);
  const footCenterL = (ankleOuterL + ankleInnerL) / 2;
  const footCenterR = (ankleOuterR + ankleInnerR) / 2;
  const calfLX = footCenterL - m.calfW / 2;
  const calfRX = footCenterR - m.calfW / 2;

  // Torso contour path (shared by tops)
  const torsoPath = `M${sL} 100 Q${CX} 95 ${sR} 100 C${sR + m.bellyCurve * 0.4} 122, ${wR + m.bellyCurve} 142, ${hR} 165 L${hL} 165 C${wL - m.bellyCurve} 142, ${sL - m.bellyCurve * 0.4} 122, ${sL} 100 Z`;

  // Backpack dimensions scaling with shoulders
  const packHalf = Math.max(46, m.shoulderHalf + 18);
  const daypackHalf = Math.max(40, m.shoulderHalf + 11);

  const viewBox =
    mode === "portrait"
      ? "24 2 132 132"
      : mode === "upper"
        ? "14 78 152 114"
        : mode === "lower"
          ? "24 144 132 108"
          : mode === "feet"
            ? "30 196 120 62"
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
        <Ellipse
          cx={CX}
          cy="248"
          rx={Math.max(38, m.hipHalf + 14)}
          ry="7"
          fill="#18222F"
          fillOpacity={0.14}
        />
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
          <Rect
            x={CX - packHalf}
            y="88"
            width={packHalf * 2}
            height="86"
            rx="18"
            fill={bag}
            stroke={OUTLINE}
            strokeWidth={2.2}
          />
          <Rect
            x={CX - packHalf + 8}
            y="78"
            width={packHalf * 2 - 16}
            height="16"
            rx="8"
            fill={bagLight}
            stroke={OUTLINE}
            strokeWidth={2}
          />
          <Line x1={CX - packHalf + 24} y1="78" x2={CX - packHalf + 24} y2="94" stroke={OUTLINE} strokeWidth={2} />
          <Line x1={CX + packHalf - 24} y1="78" x2={CX + packHalf - 24} y2="94" stroke={OUTLINE} strokeWidth={2} />
          <Rect
            x={CX - packHalf - 6}
            y="122"
            width="14"
            height="34"
            rx="6"
            fill={bagDark}
            stroke={OUTLINE}
            strokeWidth={2}
          />
          <Rect
            x={CX + packHalf - 8}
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
            x={CX - daypackHalf}
            y="102"
            width={daypackHalf * 2}
            height="68"
            rx="16"
            fill={bag}
            stroke={OUTLINE}
            strokeWidth={2.2}
          />
          <Rect
            x={CX - daypackHalf - 4}
            y="134"
            width="10"
            height="22"
            rx="5"
            fill={bagDark}
            stroke={OUTLINE}
            strokeWidth={1.8}
          />
          <Rect
            x={CX + daypackHalf - 6}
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
      {showBareLowerLegs && (
        <G>
          <Rect
            x={calfLX}
            y="188"
            width={m.calfW}
            height="42"
            rx="7"
            fill={skin}
            stroke={OUTLINE}
            strokeWidth={2}
          />
          <Rect
            x={calfRX}
            y="188"
            width={m.calfW}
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
            d={`M${legOuterL} 162 L${legOuterR} 162 L${ankleOuterR} 228 L${ankleInnerR} 228 L${CX + 1} 185 L${CX - 1} 185 L${ankleInnerL} 228 L${ankleOuterL} 228 Z`}
            fill={pants}
            stroke={OUTLINE}
            strokeWidth={2.2}
          />
          <Rect x={legOuterL} y="162" width={legOuterR - legOuterL} height="9" fill={pantsDark} stroke={OUTLINE} strokeWidth={1.8} />
          <Rect x={CX - 4} y="163" width="8" height="7" rx="1.5" fill="#D97706" stroke={OUTLINE} strokeWidth={1.2} />
          <Path d={`M${legOuterL + 1} 178 Q${legOuterL + 10} 180 ${legOuterL + 12} 171`} fill="none" stroke={pantsDark} strokeWidth={1.8} />
          <Path d={`M${legOuterR - 1} 178 Q${legOuterR - 10} 180 ${legOuterR - 12} 171`} fill="none" stroke={pantsDark} strokeWidth={1.8} />
          <Rect x={ankleOuterL - 1} y="220" width={ankleInnerL - ankleOuterL + 2} height="8" rx="2" fill={pantsDark} stroke={OUTLINE} strokeWidth={1.6} />
          <Rect x={ankleInnerR - 1} y="220" width={ankleOuterR - ankleInnerR + 2} height="8" rx="2" fill={pantsDark} stroke={OUTLINE} strokeWidth={1.6} />
        </G>
      )}

      {c.pants_style === "cargo" && (
        <G>
          <Path
            d={`M${legOuterL - 1} 162 L${legOuterR + 1} 162 L${ankleOuterR + 2} 228 L${ankleInnerR} 228 L${CX + 1} 184 L${CX - 1} 184 L${ankleInnerL} 228 L${ankleOuterL - 2} 228 Z`}
            fill={pants}
            stroke={OUTLINE}
            strokeWidth={2.2}
          />
          <Rect x={legOuterL - 1} y="162" width={legOuterR - legOuterL + 2} height="8" fill={pantsDark} stroke={OUTLINE} strokeWidth={1.8} />
          <Rect x={ankleOuterL - 4} y="186" width="13" height="19" rx="3" fill={pantsDark} stroke={OUTLINE} strokeWidth={1.8} />
          <Line x1={ankleOuterL - 4} y1="192" x2={ankleOuterL + 9} y2="192" stroke={OUTLINE} strokeWidth={1.5} />
          <Rect x={ankleOuterR - 9} y="186" width="13" height="19" rx="3" fill={pantsDark} stroke={OUTLINE} strokeWidth={1.8} />
          <Line x1={ankleOuterR - 9} y1="192" x2={ankleOuterR + 4} y2="192" stroke={OUTLINE} strokeWidth={1.5} />
        </G>
      )}

      {c.pants_style === "shorts" && (
        <G>
          <Path
            d={`M${legOuterL - 1} 162 L${legOuterR + 1} 162 L${legOuterR + 2} 198 L${legInnerR + 1} 198 L${CX} 183 L${legInnerL - 1} 198 L${legOuterL - 2} 198 Z`}
            fill={pants}
            stroke={OUTLINE}
            strokeWidth={2.2}
          />
          <Rect x={legOuterL - 1} y="162" width={legOuterR - legOuterL + 2} height="8" fill={pantsDark} stroke={OUTLINE} strokeWidth={1.8} />
          <Line x1={legOuterL} y1="192" x2={legInnerL} y2="192" stroke={pantsDark} strokeWidth={1.6} />
          <Line x1={legInnerR} y1="192" x2={legOuterR} y2="192" stroke={pantsDark} strokeWidth={1.6} />
        </G>
      )}

      {c.pants_style === "chino" && (
        <G>
          <Path
            d={`M${legOuterL + 1} 162 L${legOuterR - 1} 162 L${ankleOuterR} 228 L${ankleInnerR} 228 L${CX + 1} 186 L${CX - 1} 186 L${ankleInnerL} 228 L${ankleOuterL} 228 Z`}
            fill={pants}
            stroke={OUTLINE}
            strokeWidth={2.2}
          />
          <Line x1={footCenterL} y1="176" x2={footCenterL} y2="222" stroke={pantsDark} strokeWidth={1.4} strokeOpacity={0.65} />
          <Line x1={footCenterR} y1="176" x2={footCenterR} y2="222" stroke={pantsDark} strokeWidth={1.4} strokeOpacity={0.65} />
        </G>
      )}

      {c.pants_style === "jogger" && (
        <G>
          <Path
            d={`M${legOuterL - 1} 162 L${legOuterR + 1} 162 L${ankleOuterR - 1} 224 L${ankleInnerR + 1} 224 L${CX + 1} 184 L${CX - 1} 184 L${ankleInnerL - 1} 224 L${ankleOuterL + 1} 224 Z`}
            fill={pants}
            stroke={OUTLINE}
            strokeWidth={2.2}
          />
          <Path d={`M${CX - 4} 164 L${CX - 6} 176 M${CX + 4} 164 L${CX + 6} 176`} stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" />
          <Rect x={ankleOuterL + 1} y="218" width={ankleInnerL - ankleOuterL - 2} height="10" rx="3" fill={pantsDark} stroke={OUTLINE} strokeWidth={1.8} />
          <Rect x={ankleInnerR + 1} y="218" width={ankleOuterR - ankleInnerR - 2} height="10" rx="3" fill={pantsDark} stroke={OUTLINE} strokeWidth={1.8} />
        </G>
      )}

      {c.pants_style === "skirt" && (
        <G>
          <Path
            d={`M${legOuterL} 162 L${legOuterR} 162 L${legOuterR + 10} 202 Q${CX} 209 ${legOuterL - 10} 202 Z`}
            fill={pants}
            stroke={OUTLINE}
            strokeWidth={2.2}
          />
          <Rect x={legOuterL} y="162" width={legOuterR - legOuterL} height="8" fill={pantsDark} stroke={OUTLINE} strokeWidth={1.8} />
          <Line x1={CX - m.hipHalf * 0.45} y1="170" x2={CX - m.hipHalf * 0.65} y2="203" stroke={pantsDark} strokeWidth={1.6} />
          <Line x1={CX} y1="170" x2={CX} y2="205" stroke={pantsDark} strokeWidth={1.6} />
          <Line x1={CX + m.hipHalf * 0.45} y1="170" x2={CX + m.hipHalf * 0.65} y2="203" stroke={pantsDark} strokeWidth={1.6} />
        </G>
      )}

      {/* ==================== LAYER 4: SHOES ==================== */}
      {c.shoes_style === "sneakers" && (
        <G>
          <Path
            d={`M${footCenterL - 13} 224 L${footCenterL + 13} 224 L${footCenterL + 14} 240 L${footCenterL - 20} 240 Q${footCenterL - 20} 228 ${footCenterL - 13} 224 Z`}
            fill={shoes}
            stroke={OUTLINE}
            strokeWidth={2}
          />
          <Rect x={footCenterL - 21} y="238" width="36" height="6" rx="3" fill="#FFFFFF" stroke={OUTLINE} strokeWidth={1.8} />
          <Line x1={footCenterL - 7} y1="228" x2={footCenterL + 2} y2="228" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" />
          <Line x1={footCenterL - 9} y1="232" x2={footCenterL + 1} y2="232" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" />

          <Path
            d={`M${footCenterR - 13} 224 L${footCenterR + 13} 224 Q${footCenterR + 20} 228 ${footCenterR + 20} 240 L${footCenterR - 14} 240 Z`}
            fill={shoes}
            stroke={OUTLINE}
            strokeWidth={2}
          />
          <Rect x={footCenterR - 15} y="238" width="36" height="6" rx="3" fill="#FFFFFF" stroke={OUTLINE} strokeWidth={1.8} />
          <Line x1={footCenterR - 2} y1="228" x2={footCenterR + 7} y2="228" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" />
          <Line x1={footCenterR - 1} y1="232" x2={footCenterR + 9} y2="232" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" />
        </G>
      )}

      {c.shoes_style === "hiking_boots" && (
        <G>
          <Path
            d={`M${footCenterL - 13} 216 L${footCenterL + 13} 216 L${footCenterL + 14} 240 L${footCenterL - 21} 240 Q${footCenterL - 21} 227 ${footCenterL - 13} 223 Z`}
            fill={shoes}
            stroke={OUTLINE}
            strokeWidth={2.2}
          />
          <Rect x={footCenterL - 13} y="214" width="26" height="6" rx="3" fill={shoesDark} stroke={OUTLINE} strokeWidth={1.6} />
          <Rect x={footCenterL - 22} y="239" width="37" height="6" rx="2" fill="#1E293B" stroke={OUTLINE} strokeWidth={1.6} />
          <Circle cx={footCenterL - 4} cy="224" r="1.8" fill="#F59E0B" />
          <Circle cx={footCenterL - 4} cy="230" r="1.8" fill="#F59E0B" />

          <Path
            d={`M${footCenterR - 13} 216 L${footCenterR + 13} 216 L${footCenterR + 13} 223 Q${footCenterR + 21} 227 ${footCenterR + 21} 240 L${footCenterR - 14} 240 Z`}
            fill={shoes}
            stroke={OUTLINE}
            strokeWidth={2.2}
          />
          <Rect x={footCenterR - 13} y="214" width="26" height="6" rx="3" fill={shoesDark} stroke={OUTLINE} strokeWidth={1.6} />
          <Rect x={footCenterR - 15} y="239" width="37" height="6" rx="2" fill="#1E293B" stroke={OUTLINE} strokeWidth={1.6} />
          <Circle cx={footCenterR + 4} cy="224" r="1.8" fill="#F59E0B" />
          <Circle cx={footCenterR + 4} cy="230" r="1.8" fill="#F59E0B" />
        </G>
      )}

      {c.shoes_style === "sandals" && (
        <G>
          <Path d={`M${footCenterL - 11} 226 L${footCenterL + 12} 226 L${footCenterL + 12} 239 L${footCenterL - 18} 239 Q${footCenterL - 18} 231 ${footCenterL - 11} 226 Z`} fill={skin} stroke={OUTLINE} strokeWidth={1.8} />
          <Rect x={footCenterL - 20} y="238" width="34" height="6" rx="3" fill={shoesDark} stroke={OUTLINE} strokeWidth={1.8} />
          <Path d={`M${footCenterL - 14} 231 L${footCenterL + 10} 231 M${footCenterL - 10} 231 L${footCenterL + 2} 238`} stroke={shoes} strokeWidth={3.2} strokeLinecap="round" />

          <Path d={`M${footCenterR - 12} 226 L${footCenterR + 11} 226 Q${footCenterR + 18} 231 ${footCenterR + 18} 239 L${footCenterR - 12} 239 Z`} fill={skin} stroke={OUTLINE} strokeWidth={1.8} />
          <Rect x={footCenterR - 14} y="238" width="34" height="6" rx="3" fill={shoesDark} stroke={OUTLINE} strokeWidth={1.8} />
          <Path d={`M${footCenterR - 10} 231 L${footCenterR + 14} 231 M${footCenterR + 10} 231 L${footCenterR - 2} 238`} stroke={shoes} strokeWidth={3.2} strokeLinecap="round" />
        </G>
      )}

      {c.shoes_style === "boots" && (
        <G>
          <Path d={`M${footCenterL - 13} 208 L${footCenterL + 13} 208 L${footCenterL + 14} 244 L${footCenterL - 20} 244 Q${footCenterL - 20} 232 ${footCenterL - 13} 228 Z`} fill={shoes} stroke={OUTLINE} strokeWidth={2.2} />
          <Rect x={footCenterL - 13} y="216" width="26" height="4" fill={shoesDark} />
          <Circle cx={footCenterL - 8} cy="218" r="2.2" fill="#EAB308" />

          <Path d={`M${footCenterR - 13} 208 L${footCenterR + 13} 208 L${footCenterR + 13} 228 Q${footCenterR + 20} 232 ${footCenterR + 20} 244 L${footCenterR - 14} 244 Z`} fill={shoes} stroke={OUTLINE} strokeWidth={2.2} />
          <Rect x={footCenterR - 13} y="216" width="26" height="4" fill={shoesDark} />
          <Circle cx={footCenterR + 8} cy="218" r="2.2" fill="#EAB308" />
        </G>
      )}

      {c.shoes_style === "loafers" && (
        <G>
          <Path d={`M${footCenterL - 13} 227 L${footCenterL + 13} 227 L${footCenterL + 13} 243 L${footCenterL - 20} 243 Q${footCenterL - 20} 233 ${footCenterL - 13} 227 Z`} fill={shoes} stroke={OUTLINE} strokeWidth={2} />
          <Rect x={footCenterL - 10} y="231" width="14" height="4" rx="2" fill={shoesDark} />

          <Path d={`M${footCenterR - 13} 227 L${footCenterR + 13} 227 Q${footCenterR + 20} 233 ${footCenterR + 20} 243 L${footCenterR - 13} 243 Z`} fill={shoes} stroke={OUTLINE} strokeWidth={2} />
          <Rect x={footCenterR - 4} y="231" width="14" height="4" rx="2" fill={shoesDark} />
        </G>
      )}

      {/* ==================== LAYER 5: NECK, ARMS & TOP ==================== */}
      {/* Neck */}
      <Rect
        x={CX - m.neckHalf}
        y="84"
        width={m.neckHalf * 2}
        height="20"
        rx="6"
        fill={skin}
        stroke={OUTLINE}
        strokeWidth={2}
      />
      <Path d={`M${CX - m.neckHalf} 90 Q${CX} 97 ${CX + m.neckHalf} 90`} fill={skinDark} fillOpacity={0.55} />

      {/* Arms (under sleeves / bare) */}
      <G>
        <Path
          d={`M${sL} 102 C${armOuterL - 3} 118, ${armOuterL - 2} 142, ${handLX - m.armW * 0.42} 162 L${handLX + m.armW * 0.5} 162 C${sL - 1} 144, ${sL + 2} 126, ${sL + 6} 114 Z`}
          fill={isLongSleeve ? top : skin}
          stroke={OUTLINE}
          strokeWidth={2}
        />
        <Circle cx={handLX} cy="166" r={handR} fill={skin} stroke={OUTLINE} strokeWidth={2} />

        <Path
          d={`M${sR} 102 C${armOuterR + 3} 118, ${armOuterR + 2} 142, ${handRX + m.armW * 0.42} 162 L${handRX - m.armW * 0.5} 162 C${sR + 1} 144, ${sR - 2} 126, ${sR - 6} 114 Z`}
          fill={isLongSleeve ? top : skin}
          stroke={OUTLINE}
          strokeWidth={2}
        />
        <Circle cx={handRX} cy="166" r={handR} fill={skin} stroke={OUTLINE} strokeWidth={2} />
      </G>

      {/* Torso / Top Styles */}
      {c.top_style === "tshirt" && (
        <G>
          <Path d={`M${sL + 2} 100 L${armOuterL - 2} 118 L${armOuterL + m.armW} 128 L${sL + 6} 118 Z`} fill={top} stroke={OUTLINE} strokeWidth={2} />
          <Path d={`M${sR - 2} 100 L${armOuterR + 2} 118 L${armOuterR - m.armW} 128 L${sR - 6} 118 Z`} fill={top} stroke={OUTLINE} strokeWidth={2} />
          <Path d={torsoPath} fill={top} stroke={OUTLINE} strokeWidth={2.2} />
          <Path d={`M${CX - 13} 99 Q${CX} 111 ${CX + 13} 99`} fill="none" stroke={topDark} strokeWidth={3.5} />
          <Polygon points={`${CX},121 ${CX + 4},130 ${CX},139 ${CX - 4},130`} fill={topLight} fillOpacity={0.85} />
          <Polygon points={`${CX - 9},130 ${CX},126 ${CX + 9},130 ${CX},134`} fill={topLight} fillOpacity={0.65} />
        </G>
      )}

      {c.top_style === "hoodie" && (
        <G>
          <Rect x={handLX - m.armW * 0.55} y="154" width={m.armW * 1.15} height="8" rx="3" fill={topDark} stroke={OUTLINE} strokeWidth={1.8} />
          <Rect x={handRX - m.armW * 0.6} y="154" width={m.armW * 1.15} height="8" rx="3" fill={topDark} stroke={OUTLINE} strokeWidth={1.8} />
          <Path d={torsoPath} fill={top} stroke={OUTLINE} strokeWidth={2.2} />
          <Path d={`M${CX - 22} 101 Q${CX} 118 ${CX + 22} 101 Q${CX + 14} 94 ${CX} 96 Q${CX - 14} 94 ${CX - 22} 101 Z`} fill={topDark} stroke={OUTLINE} strokeWidth={1.8} />
          <Line x1={CX - 6} y1="108" x2={CX - 6} y2="128" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" />
          <Line x1={CX + 6} y1="108" x2={CX + 6} y2="128" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" />
          <Path d={`M${CX - m.waistHalf * 0.65} 142 L${CX + m.waistHalf * 0.65} 142 L${CX + m.hipHalf * 0.72} 160 L${CX - m.hipHalf * 0.72} 160 Z`} fill={topDark} stroke={OUTLINE} strokeWidth={1.8} />
        </G>
      )}

      {c.top_style === "jacket" && (
        <G>
          <Path d={torsoPath} fill="#F8FAFC" stroke={OUTLINE} strokeWidth={2} />
          <Path
            d={`M${sL} 100 L${CX - 6} 100 L${CX - 6} 165 L${hL} 165 C${wL - m.bellyCurve} 142, ${sL - m.bellyCurve * 0.4} 122, ${sL} 100 Z`}
            fill={top}
            stroke={OUTLINE}
            strokeWidth={2.2}
          />
          <Path
            d={`M${CX + 6} 100 L${sR} 100 C${sR + m.bellyCurve * 0.4} 122, ${wR + m.bellyCurve} 142, ${hR} 165 L${CX + 6} 165 Z`}
            fill={top}
            stroke={OUTLINE}
            strokeWidth={2.2}
          />
          <Polygon points={`${CX - 16},98 ${CX - 6},100 ${CX - 6},116 ${CX - 20},110`} fill={topDark} stroke={OUTLINE} strokeWidth={1.6} />
          <Polygon points={`${CX + 16},98 ${CX + 6},100 ${CX + 6},116 ${CX + 20},110`} fill={topDark} stroke={OUTLINE} strokeWidth={1.6} />
          <Rect x={Math.max(hL + 4, CX - m.hipHalf + 5)} y="136" width="13" height="14" rx="2" fill={topDark} stroke={OUTLINE} strokeWidth={1.6} />
          <Rect x={Math.min(hR - 17, CX + m.hipHalf - 18)} y="136" width="13" height="14" rx="2" fill={topDark} stroke={OUTLINE} strokeWidth={1.6} />
        </G>
      )}

      {c.top_style === "shirt" && (
        <G>
          {isRolledSleeve && (
            <G>
              <Path d={`M${sL + 2} 100 L${armOuterL - 3} 128 L${armOuterL + m.armW + 1} 134 L${sL + 6} 117 Z`} fill={top} stroke={OUTLINE} strokeWidth={2} />
              <Path d={`M${sR - 2} 100 L${armOuterR + 3} 128 L${armOuterR - m.armW - 1} 134 L${sR - 6} 117 Z`} fill={top} stroke={OUTLINE} strokeWidth={2} />
            </G>
          )}
          <Path d={torsoPath} fill={top} stroke={OUTLINE} strokeWidth={2.2} />
          <Polygon points={`${CX - 14},98 ${CX},110 ${CX - 10},114`} fill={topLight} stroke={OUTLINE} strokeWidth={1.6} />
          <Polygon points={`${CX + 14},98 ${CX},110 ${CX + 10},114`} fill={topLight} stroke={OUTLINE} strokeWidth={1.6} />
          <Line x1={CX} y1="110" x2={CX} y2="165" stroke={topDark} strokeWidth={2} />
          <Circle cx={CX} cy="122" r="2" fill="#FFFFFF" stroke={OUTLINE} strokeWidth={1} />
          <Circle cx={CX} cy="136" r="2" fill="#FFFFFF" stroke={OUTLINE} strokeWidth={1} />
          <Circle cx={CX} cy="150" r="2" fill="#FFFFFF" stroke={OUTLINE} strokeWidth={1} />
        </G>
      )}

      {c.top_style === "sweater" && (
        <G>
          <Path d={torsoPath} fill={top} stroke={OUTLINE} strokeWidth={2.2} />
          <Path
            d={`M${sL + 1} 120 L${sR - 1} 120 L${wR + m.bellyCurve * 0.4} 132 L${wL - m.bellyCurve * 0.4} 132 Z`}
            fill={topLight}
            fillOpacity={0.75}
          />
          <Rect x={hL} y="157" width={hR - hL} height="8" rx="2" fill={topDark} stroke={OUTLINE} strokeWidth={1.8} />
          <Path d={`M${CX - 14} 99 Q${CX} 110 ${CX + 14} 99`} fill="none" stroke={topDark} strokeWidth={4} />
        </G>
      )}

      {isTank && (
        <G>
          <Path
            d={`M${sL + 6} 100 L${CX - 14} 100 Q${CX} 114 ${CX + 14} 100 L${sR - 6} 100 L${sR - 2} 122 C${wR + m.bellyCurve} 142, ${hR} 154, ${hR} 165 L${hL} 165 C${hL} 154, ${wL - m.bellyCurve} 142, ${sL + 2} 122 Z`}
            fill={top}
            stroke={OUTLINE}
            strokeWidth={2.2}
          />
          <Path d={`M${CX - 14} 100 Q${CX} 115 ${CX + 14} 100`} fill="none" stroke={topDark} strokeWidth={2.5} />
        </G>
      )}

      {/* Subtle chest definition for muscular/athletic */}
      {m.isMuscular && c.top_style !== "jacket" && (
        <Path
          d={`M${CX - m.shoulderHalf * 0.48} 121 Q${CX - m.shoulderHalf * 0.22} 125 ${CX - 3} 121 M${CX + 3} 121 Q${CX + m.shoulderHalf * 0.22} 125 ${CX + m.shoulderHalf * 0.48} 121`}
          fill="none"
          stroke={topDark}
          strokeOpacity={0.45}
          strokeWidth={1.8}
          strokeLinecap="round"
        />
      )}

      {/* ==================== LAYER 6: FRONT BAG STRAPS / POUCHES ==================== */}
      {(c.bag_style === "backpack" || c.bag_style === "daypack") && (
        <G>
          <Path
            d={`M${sL + 6} 100 C${sL + 3} 118, ${wL + 3} 136, ${hL + 3} 154`}
            fill="none"
            stroke={bagDark}
            strokeWidth={c.bag_style === "backpack" ? 7 : 5.5}
            strokeLinecap="round"
          />
          <Path
            d={`M${sR - 6} 100 C${sR - 3} 118, ${wR - 3} 136, ${hR - 3} 154`}
            fill="none"
            stroke={bagDark}
            strokeWidth={c.bag_style === "backpack" ? 7 : 5.5}
            strokeLinecap="round"
          />
          {c.bag_style === "backpack" && (
            <>
              <Line x1={sL + 4} y1="126" x2={sR - 4} y2="126" stroke={OUTLINE} strokeWidth={3} />
              <Rect x={CX - 4} y="122" width="8" height="8" rx="2" fill="#F59E0B" stroke={OUTLINE} strokeWidth={1.4} />
            </>
          )}
        </G>
      )}

      {c.bag_style === "crossbody" && (
        <G>
          <Line x1={sL + 6} y1="100" x2={hR - 1} y2="162" stroke={bagDark} strokeWidth={6} strokeLinecap="round" />
          <Rect
            x={hR - 12}
            y="152"
            width="28"
            height="24"
            rx="6"
            fill={bag}
            stroke={OUTLINE}
            strokeWidth={2}
          />
          <Path d={`M${hR - 12} 158 L${hR + 16} 158 L${hR + 13} 166 L${hR - 9} 166 Z`} fill={bagLight} stroke={OUTLINE} strokeWidth={1.6} />
          <Circle cx={hR + 2} cy="165" r="2.2" fill="#F59E0B" stroke={OUTLINE} strokeWidth={1} />
        </G>
      )}

      {c.bag_style === "fanny_pack" && (
        <G>
          <Line x1={hL} y1="158" x2={hR} y2="158" stroke={OUTLINE} strokeWidth={4.5} />
          <Rect
            x={CX - 19}
            y="148"
            width="38"
            height="18"
            rx="8"
            fill={bag}
            stroke={OUTLINE}
            strokeWidth={2}
          />
          <Line x1={CX - 13} y1="154" x2={CX + 13} y2="154" stroke={bagLight} strokeWidth={2} strokeLinecap="round" />
        </G>
      )}

      {c.bag_style === "camera_bag" && (
        <G>
          <Path d={`M${CX - 14} 100 Q${CX} 132 ${CX + 14} 100`} fill="none" stroke={bagDark} strokeWidth={3.5} />
          <Rect
            x={CX - 15}
            y="124"
            width="30"
            height="20"
            rx="4"
            fill={bag}
            stroke={OUTLINE}
            strokeWidth={2}
          />
          <Rect x={CX - 7} y="120" width="12" height="5" rx="1.5" fill={bagDark} stroke={OUTLINE} strokeWidth={1.5} />
          <Circle cx={CX} cy="134" r="6.5" fill="#1E293B" stroke="#E2E8F0" strokeWidth={2} />
          <Circle cx={CX + 2} cy="132" r="2" fill="#93C5FD" />
        </G>
      )}

      {/* ==================== LAYER 7: HEAD & FACE ==================== */}
      <Circle cx="56" cy="61" r="7.5" fill={skin} stroke={OUTLINE} strokeWidth={2} />
      <Circle cx="124" cy="61" r="7.5" fill={skin} stroke={OUTLINE} strokeWidth={2} />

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

      <Ellipse cx="69" cy="69" rx="6" ry="3.5" fill="#EF4444" fillOpacity={0.18} />
      <Ellipse cx="111" cy="69" rx="6" ry="3.5" fill="#EF4444" fillOpacity={0.18} />

      {/* Eyebrows */}
      <Path d="M68 48 Q76 45 83 48" fill="none" stroke={browColor} strokeWidth={m.browWidth} strokeLinecap="round" />
      <Path d="M97 48 Q104 45 112 48" fill="none" stroke={browColor} strokeWidth={m.browWidth} strokeLinecap="round" />

      {/* Eyes with customizable Eye Color */}
      <G>
        <Ellipse cx="76" cy="58" rx="7" ry="6.2" fill="#FFFFFF" stroke={OUTLINE} strokeWidth={1.6} />
        <Circle cx="76" cy="58" r="4.5" fill={c.eye_color} stroke={eyeDark} strokeWidth={1} />
        <Circle cx="76" cy="58" r="2.2" fill="#0F172A" />
        <Circle cx="78" cy="56" r="1.4" fill="#FFFFFF" />
        {m.showLashes && (
          <Path d="M69 55 L66 52 M71 53 L69 50" stroke={OUTLINE} strokeWidth={1.6} strokeLinecap="round" />
        )}

        <Ellipse cx="104" cy="58" rx="7" ry="6.2" fill="#FFFFFF" stroke={OUTLINE} strokeWidth={1.6} />
        <Circle cx="104" cy="58" r="4.5" fill={c.eye_color} stroke={eyeDark} strokeWidth={1} />
        <Circle cx="104" cy="58" r="2.2" fill="#0F172A" />
        <Circle cx="106" cy="56" r="1.4" fill="#FFFFFF" />
        {m.showLashes && (
          <Path d="M111 55 L114 52 M109 53 L111 50" stroke={OUTLINE} strokeWidth={1.6} strokeLinecap="round" />
        )}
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
          <Ellipse cx="90" cy="34" rx="48" ry="9" fill={hatDark} stroke={OUTLINE} strokeWidth={2.2} />
          <Path
            d="M62 33 L67 12 Q90 16 113 12 L118 33 Q90 37 62 33 Z"
            fill={hat}
            stroke={OUTLINE}
            strokeWidth={2.2}
          />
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
