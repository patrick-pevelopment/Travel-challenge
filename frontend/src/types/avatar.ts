export type GenderExpression = "neutral" | "feminine" | "masculine";
export type BodyType = "slim" | "average" | "athletic" | "muscular" | "curvy";
export type HeadShape = "oval" | "round" | "square" | "heart";
export type HairStyle =
  | "none"
  | "short"
  | "spiky"
  | "side_part"
  | "long"
  | "curly"
  | "ponytail"
  | "bob";
export type HeadwearStyle =
  | "none"
  | "cap"
  | "beanie"
  | "bucket_hat"
  | "explorer_hat"
  | "headband"
  | "crown";
export type SunglassesStyle = "none" | "aviator" | "wayfarer" | "round" | "sport" | "star";
export type TopStyle = "tshirt" | "hoodie" | "jacket" | "shirt" | "sweater" | "tank";
export type PantsStyle = "jeans" | "cargo" | "shorts" | "chino" | "jogger" | "skirt";
export type ShoesStyle = "sneakers" | "hiking_boots" | "sandals" | "boots" | "loafers";
export type BagStyle =
  | "none"
  | "backpack"
  | "daypack"
  | "crossbody"
  | "fanny_pack"
  | "camera_bag";

export interface AvatarConfig {
  gender: GenderExpression;
  body_type: BodyType;
  head_shape: HeadShape;
  skin_tone: string;
  eye_color: string;
  hair_style: HairStyle;
  hair_color: string;
  headwear: HeadwearStyle;
  headwear_color: string;
  sunglasses: SunglassesStyle;
  sunglasses_color: string;
  top_style: TopStyle;
  top_color: string;
  pants_style: PantsStyle;
  pants_color: string;
  shoes_style: ShoesStyle;
  shoes_color: string;
  bag_style: BagStyle;
  bag_color: string;
}

export const DEFAULT_AVATAR_CONFIG: AvatarConfig = {
  gender: "neutral",
  body_type: "average",
  head_shape: "oval",
  skin_tone: "#F2C6A0",
  eye_color: "#3B82F6",
  hair_style: "short",
  hair_color: "#3D2B1F",
  headwear: "none",
  headwear_color: "#C84B31",
  sunglasses: "none",
  sunglasses_color: "#1E293B",
  top_style: "tshirt",
  top_color: "#1F6F5B",
  pants_style: "jeans",
  pants_color: "#2B4C7E",
  shoes_style: "sneakers",
  shoes_color: "#334155",
  bag_style: "backpack",
  bag_color: "#B45309",
};

export interface StyleOption<T extends string> {
  id: T;
  label: string;
}

export interface ColorOption {
  hex: string;
  label: string;
}

export const GENDER_OPTIONS: StyleOption<GenderExpression>[] = [
  { id: "neutral", label: "Neutral" },
  { id: "feminine", label: "Feminin" },
  { id: "masculine", label: "Maskulin" },
];

export const BODY_TYPE_OPTIONS: StyleOption<BodyType>[] = [
  { id: "slim", label: "Schlank" },
  { id: "average", label: "Standard" },
  { id: "athletic", label: "Athletisch" },
  { id: "muscular", label: "Muskulös" },
  { id: "curvy", label: "Korpulenter" },
];

export const HEAD_SHAPE_OPTIONS: StyleOption<HeadShape>[] = [
  { id: "oval", label: "Oval" },
  { id: "round", label: "Rund" },
  { id: "square", label: "Markant" },
  { id: "heart", label: "Schmal" },
];

export const SKIN_TONE_OPTIONS: ColorOption[] = [
  { hex: "#FCE0C8", label: "Sehr hell" },
  { hex: "#F2C6A0", label: "Hell" },
  { hex: "#E0AC80", label: "Warm" },
  { hex: "#C68B59", label: "Mittel" },
  { hex: "#9E633D", label: "Gebräunt" },
  { hex: "#6F4128", label: "Dunkel" },
];

export const EYE_COLOR_OPTIONS: ColorOption[] = [
  { hex: "#4A2E1B", label: "Braun" },
  { hex: "#3B82F6", label: "Blau" },
  { hex: "#16A34A", label: "Grün" },
  { hex: "#B45309", label: "Bernstein" },
  { hex: "#64748B", label: "Grau" },
  { hex: "#0D9488", label: "Türkis" },
  { hex: "#7C3AED", label: "Violett" },
];

export const HAIR_STYLE_OPTIONS: StyleOption<HairStyle>[] = [
  { id: "short", label: "Kurz" },
  { id: "spiky", label: "Wuschelig" },
  { id: "side_part", label: "Scheitel" },
  { id: "long", label: "Lang" },
  { id: "curly", label: "Lockig" },
  { id: "ponytail", label: "Zopf" },
  { id: "bob", label: "Bob" },
  { id: "none", label: "Glatze" },
];

export const HAIR_COLOR_OPTIONS: ColorOption[] = [
  { hex: "#1C1917", label: "Schwarz" },
  { hex: "#3D2B1F", label: "Dunkelbraun" },
  { hex: "#7C4A26", label: "Kastanie" },
  { hex: "#D4A14B", label: "Blond" },
  { hex: "#B84325", label: "Kupferrot" },
  { hex: "#94A3B8", label: "Silbergrau" },
  { hex: "#2563EB", label: "Ozeanblau" },
  { hex: "#DB2777", label: "Beere" },
];

export const HEADWEAR_OPTIONS: StyleOption<HeadwearStyle>[] = [
  { id: "none", label: "Keine" },
  { id: "cap", label: "Basecap" },
  { id: "beanie", label: "Beanie" },
  { id: "bucket_hat", label: "Bucket Hat" },
  { id: "explorer_hat", label: "Entdecker-Hut" },
  { id: "headband", label: "Stirnband" },
  { id: "crown", label: "Krone" },
];

export const SUNGLASSES_OPTIONS: StyleOption<SunglassesStyle>[] = [
  { id: "none", label: "Keine" },
  { id: "aviator", label: "Pilotenbrille" },
  { id: "wayfarer", label: "Klassisch" },
  { id: "round", label: "Rund Retro" },
  { id: "sport", label: "Sportbrille" },
  { id: "star", label: "Stern-Brille" },
];

export const TOP_STYLE_OPTIONS: StyleOption<TopStyle>[] = [
  { id: "tshirt", label: "T-Shirt" },
  { id: "hoodie", label: "Hoodie" },
  { id: "jacket", label: "Reise-Jacke" },
  { id: "shirt", label: "Hemd" },
  { id: "sweater", label: "Pullover" },
  { id: "tank", label: "Tanktop" },
];

export const PANTS_STYLE_OPTIONS: StyleOption<PantsStyle>[] = [
  { id: "jeans", label: "Jeans" },
  { id: "cargo", label: "Cargo-Hose" },
  { id: "shorts", label: "Shorts" },
  { id: "chino", label: "Chino" },
  { id: "jogger", label: "Jogger" },
  { id: "skirt", label: "Reiserock" },
];

export const SHOES_STYLE_OPTIONS: StyleOption<ShoesStyle>[] = [
  { id: "sneakers", label: "Sneaker" },
  { id: "hiking_boots", label: "Wanderstiefel" },
  { id: "sandals", label: "Sandalen" },
  { id: "boots", label: "Stiefel" },
  { id: "loafers", label: "Slip-Ons" },
];

export const BAG_STYLE_OPTIONS: StyleOption<BagStyle>[] = [
  { id: "none", label: "Keine" },
  { id: "backpack", label: "Trekking-Pack" },
  { id: "daypack", label: "Tages-Rucksack" },
  { id: "crossbody", label: "Umhängetasche" },
  { id: "fanny_pack", label: "Bauchtasche" },
  { id: "camera_bag", label: "Kamera-Tasche" },
];

export const CLOTHING_COLOR_OPTIONS: ColorOption[] = [
  { hex: "#C84B31", label: "Terrakotta" },
  { hex: "#1F6F5B", label: "Waldgrün" },
  { hex: "#2B4C7E", label: "Denim" },
  { hex: "#D97706", label: "Ocker" },
  { hex: "#7C3AED", label: "Violett" },
  { hex: "#DB2777", label: "Koralle" },
  { hex: "#0284C7", label: "Himmelblau" },
  { hex: "#334155", label: "Schiefer" },
  { hex: "#1E293B", label: "Schwarz" },
  { hex: "#785A3D", label: "Khaki/Leder" },
  { hex: "#B45309", label: "Rostbraun" },
  { hex: "#E2DACB", label: "Sand" },
];

export const SUNGLASSES_COLOR_OPTIONS: ColorOption[] = [
  { hex: "#1E293B", label: "Schwarz" },
  { hex: "#78350F", label: "Havanna" },
  { hex: "#D97706", label: "Gold" },
  { hex: "#C84B31", label: "Terrakotta" },
  { hex: "#0284C7", label: "Ozean" },
  { hex: "#7C3AED", label: "Violett" },
];

export function mergeAvatarConfig(partial?: Partial<AvatarConfig> | null): AvatarConfig {
  return {
    ...DEFAULT_AVATAR_CONFIG,
    ...(partial || {}),
  };
}

function pickRandom<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function createRandomAvatarConfig(): AvatarConfig {
  return {
    gender: pickRandom(GENDER_OPTIONS).id,
    body_type: pickRandom(BODY_TYPE_OPTIONS).id,
    head_shape: pickRandom(HEAD_SHAPE_OPTIONS).id,
    skin_tone: pickRandom(SKIN_TONE_OPTIONS).hex,
    eye_color: pickRandom(EYE_COLOR_OPTIONS).hex,
    hair_style: pickRandom(HAIR_STYLE_OPTIONS).id,
    hair_color: pickRandom(HAIR_COLOR_OPTIONS).hex,
    headwear: pickRandom(HEADWEAR_OPTIONS).id,
    headwear_color: pickRandom(CLOTHING_COLOR_OPTIONS).hex,
    sunglasses: pickRandom(SUNGLASSES_OPTIONS).id,
    sunglasses_color: pickRandom(SUNGLASSES_COLOR_OPTIONS).hex,
    top_style: pickRandom(TOP_STYLE_OPTIONS).id,
    top_color: pickRandom(CLOTHING_COLOR_OPTIONS).hex,
    pants_style: pickRandom(PANTS_STYLE_OPTIONS).id,
    pants_color: pickRandom(CLOTHING_COLOR_OPTIONS).hex,
    shoes_style: pickRandom(SHOES_STYLE_OPTIONS).id,
    shoes_color: pickRandom(CLOTHING_COLOR_OPTIONS).hex,
    bag_style: pickRandom(BAG_STYLE_OPTIONS).id,
    bag_color: pickRandom(CLOTHING_COLOR_OPTIONS).hex,
  };
}
