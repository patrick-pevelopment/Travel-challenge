import { useQueryClient } from "@tanstack/react-query";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { updateMyUserProfile } from "../api/client";
import { useAppStore } from "../store/useAppStore";
import { theme } from "../theme";
import type { UserOut } from "../types/api";
import {
  AvatarConfig,
  BAG_STYLE_OPTIONS,
  BODY_TYPE_OPTIONS,
  CLOTHING_COLOR_OPTIONS,
  ColorOption,
  createRandomAvatarConfig,
  DEFAULT_AVATAR_CONFIG,
  EYE_COLOR_OPTIONS,
  GENDER_OPTIONS,
  HAIR_COLOR_OPTIONS,
  HAIR_STYLE_OPTIONS,
  HEAD_SHAPE_OPTIONS,
  HEADWEAR_OPTIONS,
  mergeAvatarConfig,
  PANTS_STYLE_OPTIONS,
  SHOES_STYLE_OPTIONS,
  SKIN_TONE_OPTIONS,
  StyleOption,
  SUNGLASSES_COLOR_OPTIONS,
  SUNGLASSES_OPTIONS,
  TOP_STYLE_OPTIONS,
} from "../types/avatar";
import { CharacterAvatar } from "./CharacterAvatar";

type CategoryId =
  | "body"
  | "head"
  | "eyes"
  | "hair"
  | "headwear"
  | "sunglasses"
  | "top"
  | "pants"
  | "shoes"
  | "bag";

interface CategoryDef {
  id: CategoryId;
  icon: string;
  label: string;
  previewMode: "full" | "portrait" | "upper" | "lower" | "feet";
}

const CATEGORIES: CategoryDef[] = [
  { id: "body", icon: "🧍", label: "Figur & Stil", previewMode: "full" },
  { id: "head", icon: "🙂", label: "Kopf", previewMode: "portrait" },
  { id: "eyes", icon: "👁️", label: "Augenfarbe", previewMode: "portrait" },
  { id: "hair", icon: "💇", label: "Haare", previewMode: "portrait" },
  { id: "headwear", icon: "🧢", label: "Kopfbedeckung", previewMode: "portrait" },
  { id: "sunglasses", icon: "🕶️", label: "Sonnenbrille", previewMode: "portrait" },
  { id: "top", icon: "👕", label: "Oberteil", previewMode: "upper" },
  { id: "pants", icon: "👖", label: "Hose", previewMode: "lower" },
  { id: "shoes", icon: "👟", label: "Schuhe", previewMode: "feet" },
  { id: "bag", icon: "🎒", label: "Rucksack/Tasche", previewMode: "upper" },
];

interface ContentProps {
  value: AvatarConfig;
  onChange: (next: AvatarConfig) => void;
}

export const AvatarBuilderContent: React.FC<ContentProps> = ({ value, onChange }) => {
  const [activeCategory, setActiveCategory] = useState<CategoryId>("body");

  const updateField = <K extends keyof AvatarConfig>(key: K, fieldValue: AvatarConfig[K]) => {
    onChange({ ...value, [key]: fieldValue });
  };

  const renderStyleGrid = <K extends keyof AvatarConfig>(
    field: K,
    options: StyleOption<AvatarConfig[K] & string>[],
    previewMode: CategoryDef["previewMode"],
    title: string
  ) => (
    <View style={styles.sectionBlock}>
      <Text style={styles.sectionLabel}>{title}</Text>
      <View style={styles.optionGrid}>
        {options.map((opt) => {
          const selected = value[field] === opt.id;
          const previewCfg: AvatarConfig = { ...value, [field]: opt.id };
          return (
            <Pressable
              key={opt.id}
              style={[styles.optionCard, selected && styles.optionCardActive]}
              onPress={() => updateField(field, opt.id as AvatarConfig[K])}
            >
              <View style={styles.optionPreviewBox}>
                <CharacterAvatar
                  config={previewCfg}
                  mode={previewMode}
                  width={56}
                  height={56}
                />
              </View>
              <Text style={[styles.optionLabel, selected && styles.optionLabelActive]}>
                {opt.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );

  const renderColorPicker = <K extends keyof AvatarConfig>(
    field: K,
    colors: ColorOption[],
    title: string
  ) => {
    const activeHex = String(value[field]).toLowerCase();
    const activeLabel = colors.find((c) => c.hex.toLowerCase() === activeHex)?.label;
    return (
      <View style={styles.sectionBlock}>
        <View style={styles.colorHeaderRow}>
          <Text style={styles.sectionLabel}>{title}</Text>
          {activeLabel ? <Text style={styles.colorActiveName}>{activeLabel}</Text> : null}
        </View>
        <View style={styles.swatchRow}>
          {colors.map((col) => {
            const selected = col.hex.toLowerCase() === activeHex;
            return (
              <Pressable
                key={col.hex}
                style={[styles.swatchWrap, selected && styles.swatchWrapActive]}
                onPress={() => updateField(field, col.hex as AvatarConfig[K])}
                accessibilityLabel={`${title}: ${col.label}`}
              >
                <View style={[styles.swatchDot, { backgroundColor: col.hex }]}>
                  {selected && <Text style={styles.swatchCheck}>✓</Text>}
                </View>
                <Text style={[styles.swatchLabel, selected && styles.swatchLabelActive]}>
                  {col.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    );
  };

  const renderCategoryContent = () => {
    switch (activeCategory) {
      case "body":
        return (
          <>
            {renderStyleGrid("gender", GENDER_OPTIONS, "full", "Ausdruck / Stil (neutral)")}
            {renderStyleGrid("body_type", BODY_TYPE_OPTIONS, "full", "Körpertyp")}
          </>
        );
      case "head":
        return (
          <>
            {renderStyleGrid("head_shape", HEAD_SHAPE_OPTIONS, "portrait", "Kopfform")}
            {renderColorPicker("skin_tone", SKIN_TONE_OPTIONS, "Hautton")}
          </>
        );
      case "eyes":
        return (
          <>
            {value.sunglasses !== "none" && (
              <View style={styles.infoNotice}>
                <Text style={styles.infoNoticeText}>
                  Hinweis: Du trägst aktuell eine Sonnenbrille. Zum Betrachten der Augenfarbe kannst
                  du sie im Tab „Sonnenbrille“ abnehmen.
                </Text>
              </View>
            )}
            <View style={styles.sectionBlock}>
              <Text style={styles.sectionLabel}>Augenfarbe wählen</Text>
              <View style={styles.optionGrid}>
                {EYE_COLOR_OPTIONS.map((col) => {
                  const selected = value.eye_color.toLowerCase() === col.hex.toLowerCase();
                  const previewCfg: AvatarConfig = {
                    ...value,
                    eye_color: col.hex,
                    sunglasses: "none",
                  };
                  return (
                    <Pressable
                      key={col.hex}
                      style={[styles.optionCard, selected && styles.optionCardActive]}
                      onPress={() => updateField("eye_color", col.hex)}
                    >
                      <View style={styles.optionPreviewBox}>
                        <CharacterAvatar
                          config={previewCfg}
                          mode="portrait"
                          width={56}
                          height={56}
                        />
                      </View>
                      <View style={styles.eyeLabelRow}>
                        <View style={[styles.miniColorDot, { backgroundColor: col.hex }]} />
                        <Text style={[styles.optionLabel, selected && styles.optionLabelActive]}>
                          {col.label}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </>
        );
      case "hair":
        return (
          <>
            {renderStyleGrid("hair_style", HAIR_STYLE_OPTIONS, "portrait", "Frisur")}
            {value.hair_style !== "none" &&
              renderColorPicker("hair_color", HAIR_COLOR_OPTIONS, "Haarfarbe")}
          </>
        );
      case "headwear":
        return (
          <>
            {renderStyleGrid("headwear", HEADWEAR_OPTIONS, "portrait", "Kopfbedeckung")}
            {value.headwear !== "none" &&
              value.headwear !== "crown" &&
              renderColorPicker("headwear_color", CLOTHING_COLOR_OPTIONS, "Farbe")}
          </>
        );
      case "sunglasses":
        return (
          <>
            {renderStyleGrid("sunglasses", SUNGLASSES_OPTIONS, "portrait", "Sonnenbrille")}
            {value.sunglasses !== "none" &&
              renderColorPicker("sunglasses_color", SUNGLASSES_COLOR_OPTIONS, "Rahmen & Tönung")}
          </>
        );
      case "top":
        return (
          <>
            {renderStyleGrid("top_style", TOP_STYLE_OPTIONS, "upper", "Oberteil")}
            {renderColorPicker("top_color", CLOTHING_COLOR_OPTIONS, "Farbe")}
          </>
        );
      case "pants":
        return (
          <>
            {renderStyleGrid("pants_style", PANTS_STYLE_OPTIONS, "lower", "Hose / Rock")}
            {renderColorPicker("pants_color", CLOTHING_COLOR_OPTIONS, "Farbe")}
          </>
        );
      case "shoes":
        return (
          <>
            {renderStyleGrid("shoes_style", SHOES_STYLE_OPTIONS, "feet", "Schuhe")}
            {renderColorPicker("shoes_color", CLOTHING_COLOR_OPTIONS, "Farbe")}
          </>
        );
      case "bag":
        return (
          <>
            {renderStyleGrid("bag_style", BAG_STYLE_OPTIONS, "upper", "Rucksack & Tasche")}
            {value.bag_style !== "none" &&
              renderColorPicker("bag_color", CLOTHING_COLOR_OPTIONS, "Farbe")}
          </>
        );
    }
  };

  return (
    <View style={{ flex: 1 }}>
      {/* Live Full-Body Character Stage */}
      <View style={styles.stageCard}>
        <View style={styles.stageAvatarWrap}>
          <CharacterAvatar config={value} mode="full" width={132} height={190} />
        </View>
        <View style={styles.stageSide}>
          <View style={styles.portraitPreviewCard}>
            <View style={styles.portraitCircle}>
              <CharacterAvatar config={value} mode="portrait" width={54} height={54} />
            </View>
            <Text style={styles.portraitCaption}>Badge-Vorschau</Text>
          </View>

          <Pressable
            style={styles.stageActionBtn}
            onPress={() => onChange(createRandomAvatarConfig())}
          >
            <Text style={styles.stageActionText}>🎲 Zufällig</Text>
          </Pressable>
          <Pressable
            style={[styles.stageActionBtn, styles.stageResetBtn]}
            onPress={() => onChange(DEFAULT_AVATAR_CONFIG)}
          >
            <Text style={styles.stageResetText}>↺ Standard</Text>
          </Pressable>
        </View>
      </View>

      {/* Category Tabs */}
      <View style={styles.tabsContainer}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabsScroll}
        >
          {CATEGORIES.map((cat) => {
            const active = cat.id === activeCategory;
            return (
              <Pressable
                key={cat.id}
                style={[styles.tabPill, active && styles.tabPillActive]}
                onPress={() => setActiveCategory(cat.id)}
              >
                <Text style={styles.tabIcon}>{cat.icon}</Text>
                <Text style={[styles.tabText, active && styles.tabTextActive]}>
                  {cat.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Active Category Controls */}
      <ScrollView style={styles.optionsScroll} contentContainerStyle={styles.optionsContent}>
        {renderCategoryContent()}
      </ScrollView>
    </View>
  );
};

interface Props {
  visible: boolean;
  initialConfig?: Partial<AvatarConfig> | null;
  characterName?: string;
  onClose: () => void;
  onSaved?: (user: UserOut) => void;
}

export const AvatarBuilderModal: React.FC<Props> = ({
  visible,
  initialConfig,
  characterName,
  onClose,
  onSaved,
}) => {
  const queryClient = useQueryClient();
  const setUser = useAppStore((s) => s.setUser);

  const [draft, setDraft] = useState<AvatarConfig>(() => mergeAvatarConfig(initialConfig));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible) {
      setDraft(mergeAvatarConfig(initialConfig));
    }
  }, [visible, initialConfig]);

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const updated = await updateMyUserProfile({ avatar_config: draft });
      setUser(updated);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["campaign"] }),
        queryClient.invalidateQueries({ queryKey: ["feed"] }),
        queryClient.invalidateQueries({ queryKey: ["loot-overview"] }),
      ]);
      onSaved?.(updated);
      onClose();
    } catch (err: any) {
      Alert.alert(
        "Speichern fehlgeschlagen",
        err?.response?.data?.detail || "Dein Avatar konnte nicht gespeichert werden."
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          {/* Header */}
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>🧙 Charakter-Editor</Text>
              {characterName ? (
                <Text style={styles.subtitle}>Avatar für {characterName}</Text>
              ) : null}
            </View>
            <Pressable style={styles.closeBtn} onPress={onClose} disabled={saving} hitSlop={8}>
              <Text style={styles.closeBtnText}>✕</Text>
            </Pressable>
          </View>

          <AvatarBuilderContent value={draft} onChange={setDraft} />

          {/* Sticky Footer */}
          <View style={styles.footer}>
            <Pressable style={styles.cancelBtn} onPress={onClose} disabled={saving}>
              <Text style={styles.cancelBtnText}>Abbrechen</Text>
            </Pressable>
            <Pressable
              style={[styles.saveBtn, saving && styles.saveBtnDisabled]}
              onPress={handleSave}
              disabled={saving}
            >
              {saving ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.saveBtnText}>✓ Avatar speichern</Text>
              )}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(24, 34, 47, 0.6)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: theme.colors.bg,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    height: "92%",
    overflow: "hidden",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingVertical: 14,
    backgroundColor: theme.colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  title: {
    fontSize: 18,
    fontWeight: "900",
    color: theme.colors.ink,
  },
  subtitle: {
    fontSize: 12,
    fontWeight: "600",
    color: theme.colors.inkMuted,
    marginTop: 1,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: theme.colors.surfaceAlt,
    alignItems: "center",
    justifyContent: "center",
  },
  closeBtnText: {
    fontSize: 15,
    fontWeight: "800",
    color: theme.colors.inkMuted,
  },
  stageCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginHorizontal: 14,
    marginTop: 12,
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    borderWidth: 1.5,
    borderColor: theme.colors.border,
  },
  stageAvatarWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  stageSide: {
    width: 112,
    alignItems: "center",
    gap: 8,
  },
  portraitPreviewCard: {
    alignItems: "center",
    gap: 4,
    padding: 8,
    backgroundColor: theme.colors.bg,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    width: "100%",
  },
  portraitCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: theme.colors.surfaceAlt,
    borderWidth: 2,
    borderColor: theme.colors.primary,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  portraitCaption: {
    fontSize: 10.5,
    fontWeight: "700",
    color: theme.colors.inkMuted,
  },
  stageActionBtn: {
    width: "100%",
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.primarySoft,
    borderWidth: 1,
    borderColor: theme.colors.primary,
    alignItems: "center",
  },
  stageActionText: {
    fontSize: 12,
    fontWeight: "800",
    color: theme.colors.primary,
  },
  stageResetBtn: {
    backgroundColor: theme.colors.surfaceAlt,
    borderColor: theme.colors.border,
  },
  stageResetText: {
    fontSize: 12,
    fontWeight: "700",
    color: theme.colors.inkMuted,
  },
  tabsContainer: {
    marginTop: 10,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  tabsScroll: {
    paddingHorizontal: 14,
    paddingBottom: 10,
    gap: 8,
  },
  tabPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  tabPillActive: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  tabIcon: {
    fontSize: 14,
  },
  tabText: {
    fontSize: 12.5,
    fontWeight: "800",
    color: theme.colors.ink,
  },
  tabTextActive: {
    color: "#FFFFFF",
  },
  optionsScroll: {
    flex: 1,
  },
  optionsContent: {
    padding: 14,
    paddingBottom: 24,
    gap: 16,
  },
  sectionBlock: {
    gap: 8,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: "800",
    color: theme.colors.inkMuted,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  optionGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 9,
  },
  optionCard: {
    width: "31%",
    minWidth: 96,
    flexGrow: 1,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    borderWidth: 1.5,
    borderColor: theme.colors.border,
    paddingVertical: 8,
    paddingHorizontal: 6,
    alignItems: "center",
    gap: 4,
  },
  optionCardActive: {
    borderColor: theme.colors.primary,
    backgroundColor: theme.colors.primarySoft,
  },
  optionPreviewBox: {
    width: 60,
    height: 60,
    borderRadius: 12,
    backgroundColor: theme.colors.bg,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  optionLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: theme.colors.ink,
    textAlign: "center",
  },
  optionLabelActive: {
    color: theme.colors.primary,
    fontWeight: "900",
  },
  eyeLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  miniColorDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.2)",
  },
  colorHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  colorActiveName: {
    fontSize: 12,
    fontWeight: "800",
    color: theme.colors.primary,
  },
  swatchRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  swatchWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surface,
    borderWidth: 1.5,
    borderColor: theme.colors.border,
  },
  swatchWrapActive: {
    borderColor: theme.colors.primary,
    backgroundColor: theme.colors.primarySoft,
  },
  swatchDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(24, 34, 47, 0.25)",
    alignItems: "center",
    justifyContent: "center",
  },
  swatchCheck: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "900",
    textShadowColor: "rgba(0,0,0,0.65)",
    textShadowRadius: 2,
  },
  swatchLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: theme.colors.ink,
  },
  swatchLabelActive: {
    color: theme.colors.primary,
    fontWeight: "800",
  },
  infoNotice: {
    backgroundColor: theme.colors.goldSoft,
    borderColor: theme.colors.gold,
    borderWidth: 1,
    borderRadius: theme.radius.md,
    padding: 10,
  },
  infoNoticeText: {
    fontSize: 12,
    fontWeight: "600",
    color: theme.colors.ink,
    lineHeight: 17,
  },
  footer: {
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: theme.colors.surface,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surfaceAlt,
    alignItems: "center",
    justifyContent: "center",
  },
  cancelBtnText: {
    fontSize: 14,
    fontWeight: "800",
    color: theme.colors.ink,
  },
  saveBtn: {
    flex: 2,
    paddingVertical: 12,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  saveBtnDisabled: {
    opacity: 0.65,
  },
  saveBtnText: {
    fontSize: 14.5,
    fontWeight: "900",
    color: "#FFFFFF",
  },
});
