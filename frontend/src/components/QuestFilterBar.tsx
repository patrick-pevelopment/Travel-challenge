import React, { useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { theme } from "../theme";

export const GENERAL_LOCATION_KEY = "__general__";

export type QuestSortMode = "default" | "xp_desc" | "progress_desc";

export interface QuestFilterState {
  locations: string[];
  typeIds: string[];
  pinnedOnly: boolean;
  perkOnly: boolean;
  firstClaimOnly: boolean;
  coopOnly: boolean;
  stepOnly: boolean;
  inProgressOnly: boolean;
  sortBy: QuestSortMode;
}

export const DEFAULT_QUEST_FILTERS: QuestFilterState = {
  locations: [],
  typeIds: [],
  pinnedOnly: false,
  perkOnly: false,
  firstClaimOnly: false,
  coopOnly: false,
  stepOnly: false,
  inProgressOnly: false,
  sortBy: "default",
};

export interface LocationFilterOption {
  key: string;
  label: string;
  scope: "general" | "country" | "city";
  count: number;
}

export interface TypeFilterOption {
  id: string;
  name: string;
  icon?: string | null;
  color?: string | null;
  count: number;
}

export interface SpecialFilterAvailability {
  hasPerk: boolean;
  hasFirstClaim: boolean;
  hasCoop: boolean;
  hasStep: boolean;
  hasInProgress: boolean;
}

type ActiveDropdown = "location" | "type" | "more" | null;

interface Props {
  filters: QuestFilterState;
  onChange: (next: QuestFilterState) => void;
  locationOptions: LocationFilterOption[];
  typeOptions: TypeFilterOption[];
  specialAvailability: SpecialFilterAvailability;
  resultCount: number;
}

const SORT_OPTIONS: { value: QuestSortMode; label: string; sub: string }[] = [
  { value: "default", label: "Standard", sub: "Gepinnte Quests zuerst" },
  { value: "xp_desc", label: "Meiste XP", sub: "Höchste XP inkl. Klassen-Bonus zuerst" },
  { value: "progress_desc", label: "Fortschritt", sub: "Fast fertige Quests zuerst" },
];

export const QuestFilterBar: React.FC<Props> = ({
  filters,
  onChange,
  locationOptions,
  typeOptions,
  specialAvailability,
  resultCount,
}) => {
  const [openDropdown, setOpenDropdown] = useState<ActiveDropdown>(null);

  const toggleLocation = (key: string) => {
    const exists = filters.locations.includes(key);
    const locations = exists
      ? filters.locations.filter((item) => item !== key)
      : [...filters.locations, key];
    onChange({ ...filters, locations });
  };

  const toggleType = (id: string) => {
    const exists = filters.typeIds.includes(id);
    const typeIds = exists
      ? filters.typeIds.filter((item) => item !== id)
      : [...filters.typeIds, id];
    onChange({ ...filters, typeIds });
  };

  const resetAll = () => {
    onChange({ ...DEFAULT_QUEST_FILTERS });
  };

  const generalLocations = locationOptions.filter((o) => o.scope === "general");
  const countryLocations = locationOptions.filter((o) => o.scope === "country");
  const cityLocations = locationOptions.filter((o) => o.scope === "city");

  const locationPillLabel = (() => {
    if (filters.locations.length === 0) return "📍 Ort";
    if (filters.locations.length === 1) {
      const found = locationOptions.find((o) => o.key === filters.locations[0]);
      const name =
        found?.label ||
        (filters.locations[0] === GENERAL_LOCATION_KEY ? "Allgemein" : filters.locations[0]);
      return `📍 ${name}`;
    }
    return `📍 Orte (${filters.locations.length})`;
  })();

  const typePillLabel = (() => {
    if (filters.typeIds.length === 0) return "🏷️ Typ";
    if (filters.typeIds.length === 1) {
      const found = typeOptions.find((t) => t.id === filters.typeIds[0]);
      if (found) {
        return `${found.icon ? `${found.icon} ` : "🏷️ "}${found.name}`;
      }
      return "🏷️ Typ (1)";
    }
    return `🏷️ Typen (${filters.typeIds.length})`;
  })();

  const moreActiveCount =
    (filters.perkOnly ? 1 : 0) +
    (filters.firstClaimOnly ? 1 : 0) +
    (filters.coopOnly ? 1 : 0) +
    (filters.stepOnly ? 1 : 0) +
    (filters.inProgressOnly ? 1 : 0) +
    (filters.sortBy !== "default" ? 1 : 0);

  const hasAnyFilter =
    filters.locations.length > 0 ||
    filters.typeIds.length > 0 ||
    filters.pinnedOnly ||
    moreActiveCount > 0;

  return (
    <>
      <View style={styles.barWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.barScroll}
          contentContainerStyle={styles.barContent}
        >
        {/* Dropdown 1: Land / Ort */}
        {locationOptions.length > 0 && (
          <Pressable
            style={[
              styles.dropdownPill,
              filters.locations.length > 0 && styles.dropdownPillActive,
            ]}
            onPress={() => setOpenDropdown("location")}
          >
            <Text
              style={[
                styles.dropdownPillText,
                filters.locations.length > 0 && styles.dropdownPillTextActive,
              ]}
            >
              {locationPillLabel}
            </Text>
            <Text
              style={[
                styles.caret,
                filters.locations.length > 0 && styles.dropdownPillTextActive,
              ]}
            >
              ▾
            </Text>
          </Pressable>
        )}

        {/* Dropdown 2: Quest-Typ */}
        {typeOptions.length > 0 && (
          <Pressable
            style={[
              styles.dropdownPill,
              filters.typeIds.length > 0 && styles.dropdownPillActive,
            ]}
            onPress={() => setOpenDropdown("type")}
          >
            <Text
              style={[
                styles.dropdownPillText,
                filters.typeIds.length > 0 && styles.dropdownPillTextActive,
              ]}
            >
              {typePillLabel}
            </Text>
            <Text
              style={[
                styles.caret,
                filters.typeIds.length > 0 && styles.dropdownPillTextActive,
              ]}
            >
              ▾
            </Text>
          </Pressable>
        )}

        {/* Dropdown 3: Mehr (Quest-Art & Sortierung) */}
        <Pressable
          style={[
            styles.dropdownPill,
            moreActiveCount > 0 && styles.dropdownPillAccentActive,
          ]}
          onPress={() => setOpenDropdown("more")}
        >
          <Text
            style={[
              styles.dropdownPillText,
              moreActiveCount > 0 && styles.dropdownPillTextActive,
            ]}
          >
            {moreActiveCount > 0 ? `⚡ Mehr (${moreActiveCount})` : "⚡ Mehr"}
          </Text>
          <Text
            style={[
              styles.caret,
              moreActiveCount > 0 && styles.dropdownPillTextActive,
            ]}
          >
            ▾
          </Text>
        </Pressable>

        {/* 1-Tap Quick Toggle: Gepinnt */}
        <Pressable
          style={[
            styles.dropdownPill,
            filters.pinnedOnly && styles.dropdownPillPinnedActive,
          ]}
          onPress={() => onChange({ ...filters, pinnedOnly: !filters.pinnedOnly })}
        >
          <Text
            style={[
              styles.dropdownPillText,
              filters.pinnedOnly && styles.dropdownPillTextActive,
            ]}
          >
            📌 Gepinnt
          </Text>
        </Pressable>

        {/* Reset Pill when any filter is active */}
        {hasAnyFilter && (
          <Pressable style={styles.resetPill} onPress={resetAll}>
            <Text style={styles.resetPillText}>✕ Zurücksetzen</Text>
          </Pressable>
        )}
        </ScrollView>
      </View>

      {/* Dropdown Bottom-Sheet Modal */}
      <Modal
        visible={openDropdown !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setOpenDropdown(null)}
      >
        <View style={styles.modalBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setOpenDropdown(null)}
          />
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />

            {/* Sheet Header */}
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>
                {openDropdown === "location"
                  ? "📍 Land & Ort filtern"
                  : openDropdown === "type"
                    ? "🏷️ Quest-Typ filtern"
                    : "⚡ Weitere Filter & Sortierung"}
              </Text>
              <View style={styles.sheetHeaderActions}>
                {openDropdown === "location" && filters.locations.length > 0 && (
                  <Pressable
                    onPress={() => onChange({ ...filters, locations: [] })}
                    style={styles.sheetClearBtn}
                  >
                    <Text style={styles.sheetClearText}>Alle</Text>
                  </Pressable>
                )}
                {openDropdown === "type" && filters.typeIds.length > 0 && (
                  <Pressable
                    onPress={() => onChange({ ...filters, typeIds: [] })}
                    style={styles.sheetClearBtn}
                  >
                    <Text style={styles.sheetClearText}>Alle</Text>
                  </Pressable>
                )}
                {openDropdown === "more" && (moreActiveCount > 0 || filters.pinnedOnly) && (
                  <Pressable
                    onPress={() =>
                      onChange({
                        ...filters,
                        pinnedOnly: false,
                        perkOnly: false,
                        firstClaimOnly: false,
                        coopOnly: false,
                        stepOnly: false,
                        inProgressOnly: false,
                        sortBy: "default",
                      })
                    }
                    style={styles.sheetClearBtn}
                  >
                    <Text style={styles.sheetClearText}>Zurücksetzen</Text>
                  </Pressable>
                )}
                <Pressable
                  onPress={() => setOpenDropdown(null)}
                  style={styles.sheetCloseBtn}
                  hitSlop={8}
                >
                  <Text style={styles.sheetCloseText}>✕</Text>
                </Pressable>
              </View>
            </View>

            <ScrollView
              style={styles.sheetBody}
              contentContainerStyle={styles.sheetBodyContent}
            >
              {/* LOCATION SHEET */}
              {openDropdown === "location" && (
                <>
                  <View style={styles.optionGroup}>
                    <Pressable
                      style={[
                        styles.optionChip,
                        filters.locations.length === 0 && styles.optionChipActive,
                      ]}
                      onPress={() => onChange({ ...filters, locations: [] })}
                    >
                      <Text
                        style={[
                          styles.optionChipText,
                          filters.locations.length === 0 && styles.optionChipTextActive,
                        ]}
                      >
                        Alle Orte
                      </Text>
                    </Pressable>
                  </View>

                  {generalLocations.length > 0 && (
                    <View style={styles.section}>
                      <Text style={styles.sectionLabel}>🌍 Allgemein</Text>
                      <View style={styles.optionGroup}>
                        {generalLocations.map((opt) => {
                          const active = filters.locations.includes(opt.key);
                          return (
                            <Pressable
                              key={opt.key}
                              style={[styles.optionChip, active && styles.optionChipActive]}
                              onPress={() => toggleLocation(opt.key)}
                            >
                              <Text
                                style={[
                                  styles.optionChipText,
                                  active && styles.optionChipTextActive,
                                ]}
                              >
                                {active ? "✓ " : ""}
                                {opt.label}
                              </Text>
                              <Text
                                style={[
                                  styles.optionCount,
                                  active && styles.optionCountActive,
                                ]}
                              >
                                {opt.count}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                  )}

                  {countryLocations.length > 0 && (
                    <View style={styles.section}>
                      <Text style={styles.sectionLabel}>🗺️ Länder</Text>
                      <View style={styles.optionGroup}>
                        {countryLocations.map((opt) => {
                          const active = filters.locations.includes(opt.key);
                          return (
                            <Pressable
                              key={opt.key}
                              style={[styles.optionChip, active && styles.optionChipActive]}
                              onPress={() => toggleLocation(opt.key)}
                            >
                              <Text
                                style={[
                                  styles.optionChipText,
                                  active && styles.optionChipTextActive,
                                ]}
                              >
                                {active ? "✓ " : ""}
                                {opt.label}
                              </Text>
                              <Text
                                style={[
                                  styles.optionCount,
                                  active && styles.optionCountActive,
                                ]}
                              >
                                {opt.count}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                  )}

                  {cityLocations.length > 0 && (
                    <View style={styles.section}>
                      <Text style={styles.sectionLabel}>📍 Städte & Orte</Text>
                      <View style={styles.optionGroup}>
                        {cityLocations.map((opt) => {
                          const active = filters.locations.includes(opt.key);
                          return (
                            <Pressable
                              key={opt.key}
                              style={[styles.optionChip, active && styles.optionChipActive]}
                              onPress={() => toggleLocation(opt.key)}
                            >
                              <Text
                                style={[
                                  styles.optionChipText,
                                  active && styles.optionChipTextActive,
                                ]}
                              >
                                {active ? "✓ " : ""}
                                {opt.label}
                              </Text>
                              <Text
                                style={[
                                  styles.optionCount,
                                  active && styles.optionCountActive,
                                ]}
                              >
                                {opt.count}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                  )}
                </>
              )}

              {/* TYPE SHEET */}
              {openDropdown === "type" && (
                <>
                  <View style={styles.optionGroup}>
                    <Pressable
                      style={[
                        styles.optionChip,
                        filters.typeIds.length === 0 && styles.optionChipActive,
                      ]}
                      onPress={() => onChange({ ...filters, typeIds: [] })}
                    >
                      <Text
                        style={[
                          styles.optionChipText,
                          filters.typeIds.length === 0 && styles.optionChipTextActive,
                        ]}
                      >
                        Alle Typen
                      </Text>
                    </Pressable>
                  </View>

                  <View style={styles.section}>
                    <Text style={styles.sectionLabel}>Kategorien (Mehrfachauswahl möglich)</Text>
                    <View style={styles.optionGroup}>
                      {typeOptions.map((t) => {
                        const active = filters.typeIds.includes(t.id);
                        return (
                          <Pressable
                            key={t.id}
                            style={[
                              styles.optionChip,
                              active && styles.optionChipActive,
                              !active && t.color
                                ? { borderColor: `${t.color}55` }
                                : null,
                            ]}
                            onPress={() => toggleType(t.id)}
                          >
                            {t.color && !active ? (
                              <View
                                style={[styles.colorDot, { backgroundColor: t.color }]}
                              />
                            ) : null}
                            <Text
                              style={[
                                styles.optionChipText,
                                active && styles.optionChipTextActive,
                              ]}
                            >
                              {active ? "✓ " : ""}
                              {t.icon ? `${t.icon} ` : ""}
                              {t.name}
                            </Text>
                            <Text
                              style={[
                                styles.optionCount,
                                active && styles.optionCountActive,
                              ]}
                            >
                              {t.count}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                </>
              )}

              {/* MORE SHEET */}
              {openDropdown === "more" && (
                <>
                  <View style={styles.section}>
                    <Text style={styles.sectionLabel}>Quest-Art & Highlights</Text>
                    <View style={styles.optionGroup}>
                      <Pressable
                        style={[
                          styles.optionChip,
                          filters.pinnedOnly && styles.optionChipPinnedActive,
                        ]}
                        onPress={() =>
                          onChange({ ...filters, pinnedOnly: !filters.pinnedOnly })
                        }
                      >
                        <Text
                          style={[
                            styles.optionChipText,
                            filters.pinnedOnly && styles.optionChipTextActive,
                          ]}
                        >
                          {filters.pinnedOnly ? "✓ " : ""}📌 Gepinnt
                        </Text>
                      </Pressable>

                      {specialAvailability.hasPerk && (
                        <Pressable
                          style={[
                            styles.optionChip,
                            filters.perkOnly && styles.optionChipAccentActive,
                          ]}
                          onPress={() =>
                            onChange({ ...filters, perkOnly: !filters.perkOnly })
                          }
                        >
                          <Text
                            style={[
                              styles.optionChipText,
                              filters.perkOnly && styles.optionChipTextActive,
                            ]}
                          >
                            {filters.perkOnly ? "✓ " : ""}✨ Klassen-Bonus
                          </Text>
                        </Pressable>
                      )}

                      {specialAvailability.hasFirstClaim && (
                        <Pressable
                          style={[
                            styles.optionChip,
                            filters.firstClaimOnly && styles.optionChipAccentActive,
                          ]}
                          onPress={() =>
                            onChange({
                              ...filters,
                              firstClaimOnly: !filters.firstClaimOnly,
                            })
                          }
                        >
                          <Text
                            style={[
                              styles.optionChipText,
                              filters.firstClaimOnly && styles.optionChipTextActive,
                            ]}
                          >
                            {filters.firstClaimOnly ? "✓ " : ""}⚡ First-Claim
                          </Text>
                        </Pressable>
                      )}

                      {specialAvailability.hasCoop && (
                        <Pressable
                          style={[
                            styles.optionChip,
                            filters.coopOnly && styles.optionChipAccentActive,
                          ]}
                          onPress={() =>
                            onChange({ ...filters, coopOnly: !filters.coopOnly })
                          }
                        >
                          <Text
                            style={[
                              styles.optionChipText,
                              filters.coopOnly && styles.optionChipTextActive,
                            ]}
                          >
                            {filters.coopOnly ? "✓ " : ""}🤝 Co-op Boss
                          </Text>
                        </Pressable>
                      )}

                      {specialAvailability.hasStep && (
                        <Pressable
                          style={[
                            styles.optionChip,
                            filters.stepOnly && styles.optionChipAccentActive,
                          ]}
                          onPress={() =>
                            onChange({ ...filters, stepOnly: !filters.stepOnly })
                          }
                        >
                          <Text
                            style={[
                              styles.optionChipText,
                              filters.stepOnly && styles.optionChipTextActive,
                            ]}
                          >
                            {filters.stepOnly ? "✓ " : ""}👟 Schritte
                          </Text>
                        </Pressable>
                      )}

                      {specialAvailability.hasInProgress && (
                        <Pressable
                          style={[
                            styles.optionChip,
                            filters.inProgressOnly && styles.optionChipAccentActive,
                          ]}
                          onPress={() =>
                            onChange({
                              ...filters,
                              inProgressOnly: !filters.inProgressOnly,
                            })
                          }
                        >
                          <Text
                            style={[
                              styles.optionChipText,
                              filters.inProgressOnly && styles.optionChipTextActive,
                            ]}
                          >
                            {filters.inProgressOnly ? "✓ " : ""}⏳ In Arbeit
                          </Text>
                        </Pressable>
                      )}
                    </View>
                  </View>

                  <View style={styles.section}>
                    <Text style={styles.sectionLabel}>Sortierung</Text>
                    <View style={styles.sortList}>
                      {SORT_OPTIONS.map((opt) => {
                        const active = filters.sortBy === opt.value;
                        return (
                          <Pressable
                            key={opt.value}
                            style={[styles.sortRow, active && styles.sortRowActive]}
                            onPress={() => onChange({ ...filters, sortBy: opt.value })}
                          >
                            <View style={{ flex: 1 }}>
                              <Text
                                style={[
                                  styles.sortLabel,
                                  active && styles.sortLabelActive,
                                ]}
                              >
                                {opt.label}
                              </Text>
                              <Text style={styles.sortSub}>{opt.sub}</Text>
                            </View>
                            <Text
                              style={[
                                styles.sortCheck,
                                active && styles.sortCheckActive,
                              ]}
                            >
                              {active ? "●" : "○"}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                </>
              )}
            </ScrollView>

            {/* Footer CTA */}
            <Pressable
              style={styles.applyBtn}
              onPress={() => setOpenDropdown(null)}
            >
              <Text style={styles.applyBtnText}>
                {resultCount === 1
                  ? "1 Quest anzeigen"
                  : `${resultCount} Quests anzeigen`}
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </>
  );
};

const styles = StyleSheet.create({
  barWrap: {
    flexGrow: 0,
    flexShrink: 0,
    marginBottom: 10,
  },
  barScroll: {
    flexGrow: 0,
    flexShrink: 0,
  },
  barContent: {
    gap: 6,
    alignItems: "center",
    paddingRight: 6,
    paddingVertical: 1,
  },
  dropdownPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: theme.radius.pill,
  },
  dropdownPillActive: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  dropdownPillAccentActive: {
    backgroundColor: theme.colors.accent,
    borderColor: theme.colors.accent,
  },
  dropdownPillPinnedActive: {
    backgroundColor: theme.colors.ink,
    borderColor: theme.colors.ink,
  },
  dropdownPillText: {
    fontSize: 12.5,
    fontWeight: "700",
    color: theme.colors.ink,
  },
  dropdownPillTextActive: {
    color: "#FFFFFF",
  },
  caret: {
    fontSize: 11,
    color: theme.colors.inkMuted,
    marginTop: 1,
  },
  resetPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.primarySoft,
  },
  resetPillText: {
    fontSize: 12,
    fontWeight: "700",
    color: theme.colors.primary,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(24, 34, 47, 0.45)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: theme.colors.bg,
    borderTopLeftRadius: theme.radius.lg,
    borderTopRightRadius: theme.radius.lg,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 22,
    maxHeight: "78%",
  },
  sheetHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: theme.colors.border,
    alignSelf: "center",
    marginBottom: 12,
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  sheetTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: theme.colors.ink,
  },
  sheetHeaderActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  sheetClearBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.primarySoft,
  },
  sheetClearText: {
    fontSize: 12,
    fontWeight: "700",
    color: theme.colors.primary,
  },
  sheetCloseBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: theme.colors.surfaceAlt,
    alignItems: "center",
    justifyContent: "center",
  },
  sheetCloseText: {
    fontSize: 14,
    fontWeight: "800",
    color: theme.colors.inkMuted,
  },
  sheetBody: {
    flexGrow: 0,
  },
  sheetBodyContent: {
    gap: 14,
    paddingBottom: 14,
  },
  section: {
    gap: 8,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: "800",
    color: theme.colors.inkMuted,
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  optionGroup: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  optionChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: theme.radius.pill,
  },
  optionChipActive: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  optionChipAccentActive: {
    backgroundColor: theme.colors.accent,
    borderColor: theme.colors.accent,
  },
  optionChipPinnedActive: {
    backgroundColor: theme.colors.ink,
    borderColor: theme.colors.ink,
  },
  optionChipText: {
    fontSize: 13,
    fontWeight: "700",
    color: theme.colors.ink,
  },
  optionChipTextActive: {
    color: "#FFFFFF",
  },
  optionCount: {
    fontSize: 11.5,
    fontWeight: "700",
    color: theme.colors.inkMuted,
    backgroundColor: theme.colors.surfaceAlt,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: theme.radius.pill,
    overflow: "hidden",
  },
  optionCountActive: {
    color: "#FFFFFF",
    backgroundColor: "rgba(255,255,255,0.22)",
  },
  colorDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  sortList: {
    gap: 8,
  },
  sortRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  sortRowActive: {
    borderColor: theme.colors.accent,
    backgroundColor: theme.colors.accentSoft,
  },
  sortLabel: {
    fontSize: 13.5,
    fontWeight: "800",
    color: theme.colors.ink,
  },
  sortLabelActive: {
    color: theme.colors.accent,
  },
  sortSub: {
    fontSize: 11.5,
    color: theme.colors.inkMuted,
    marginTop: 1,
  },
  sortCheck: {
    fontSize: 16,
    color: theme.colors.inkMuted,
  },
  sortCheckActive: {
    color: theme.colors.accent,
  },
  applyBtn: {
    backgroundColor: theme.colors.ink,
    borderRadius: theme.radius.pill,
    paddingVertical: 12,
    alignItems: "center",
    marginTop: 6,
  },
  applyBtnText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "800",
  },
});
