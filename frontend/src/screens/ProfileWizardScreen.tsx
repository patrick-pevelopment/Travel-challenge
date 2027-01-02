import { useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  fetchLootCatalog,
  fetchPlayerClasses,
  updateMyUserProfile,
} from "../api/client";
import { AvatarBuilderContent } from "../components/AvatarBuilderModal";
import { CharacterAvatar } from "../components/CharacterAvatar";
import { useAppStore } from "../store/useAppStore";
import { theme } from "../theme";
import { AvatarConfig, mergeAvatarConfig } from "../types/avatar";
import { EdgeSwipeBackView, useBackHandler } from "../utils/backNavigation";

const MAX_PERSONAL_LOOTS = 3;

const STEPS = [
  { key: "nickname", label: "Nickname", icon: "✍️" },
  { key: "avatar", label: "Charakter", icon: "🧙" },
  { key: "class", label: "Klasse", icon: "🛡️" },
  { key: "loots", label: "Loots", icon: "⭐" },
  { key: "summary", label: "Start", icon: "🚀" },
] as const;

const LOOT_CATEGORIES: { id: string; label: string }[] = [
  { id: "all", label: "Alle" },
  { id: "genuss", label: "Genuss" },
  { id: "entscheidung", label: "Entscheidung" },
  { id: "komfort", label: "Komfort" },
  { id: "erlebnis", label: "Erlebnis" },
];

export const ProfileWizardScreen: React.FC = () => {
  const queryClient = useQueryClient();
  const user = useAppStore((s) => s.user);
  const setUser = useAppStore((s) => s.setUser);
  const logout = useAppStore((s) => s.logout);

  const [step, setStep] = useState(0);
  const [nickname, setNickname] = useState(user?.display_name || "");
  const [avatarConfig, setAvatarConfig] = useState<AvatarConfig>(() =>
    mergeAvatarConfig(user?.avatar_config)
  );
  const [selectedClassId, setSelectedClassId] = useState<string>(
    user?.default_class_id || "map_ranger"
  );
  const [selectedLootIds, setSelectedLootIds] = useState<string[]>(() => {
    if (user?.personal_loot_template_ids && user.personal_loot_template_ids.length > 0) {
      return user.personal_loot_template_ids.slice(0, MAX_PERSONAL_LOOTS);
    }
    if (user?.personal_loot_template_id) {
      return [user.personal_loot_template_id];
    }
    return [];
  });
  const [lootSearch, setLootSearch] = useState("");
  const [lootCategory, setLootCategory] = useState("all");
  const [saving, setSaving] = useState(false);

  const classesQuery = useQuery({
    queryKey: ["rpg-classes"],
    queryFn: fetchPlayerClasses,
  });

  const lootCatalogQuery = useQuery({
    queryKey: ["rpg-loot-catalog"],
    queryFn: fetchLootCatalog,
  });

  const selectedClass = useMemo(
    () => (classesQuery.data || []).find((c) => c.id === selectedClassId),
    [classesQuery.data, selectedClassId]
  );

  const selectedLootObjects = useMemo(() => {
    const byId = new Map((lootCatalogQuery.data || []).map((item) => [item.id, item]));
    return selectedLootIds
      .map((id) => byId.get(id))
      .filter((item): item is NonNullable<typeof item> => Boolean(item));
  }, [lootCatalogQuery.data, selectedLootIds]);

  const filteredCatalog = useMemo(() => {
    const q = lootSearch.trim().toLowerCase();
    return (lootCatalogQuery.data || []).filter((item) => {
      if (lootCategory !== "all" && item.category.toLowerCase() !== lootCategory) {
        return false;
      }
      if (!q) return true;
      return `${item.title} ${item.description || ""} ${item.category} ${item.location_ref || ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [lootCatalogQuery.data, lootSearch, lootCategory]);

  const toggleLootSelection = (templateId: string) => {
    setSelectedLootIds((prev) => {
      if (prev.includes(templateId)) {
        return prev.filter((id) => id !== templateId);
      }
      if (prev.length >= MAX_PERSONAL_LOOTS) {
        Alert.alert(
          `Maximal ${MAX_PERSONAL_LOOTS} Profil-Loots`,
          `Du kannst bis zu ${MAX_PERSONAL_LOOTS} persönliche Wunsch-Loots auswählen. Entferne zuerst einen, um einen anderen zu wählen.`
        );
        return prev;
      }
      return [...prev, templateId];
    });
  };

  const canGoNext = useMemo(() => {
    if (step === 0) return nickname.trim().length > 0;
    if (step === 2) return Boolean(selectedClassId);
    return true;
  }, [step, nickname, selectedClassId]);

  const handleNext = () => {
    if (step === 0 && !nickname.trim()) {
      Alert.alert("Nickname fehlt", "Bitte gib einen Nickname ein, unter dem dich deine Reisegruppe sieht.");
      return;
    }
    if (step < STEPS.length - 1) {
      setStep((s) => s + 1);
    }
  };

  const handleBack = () => {
    if (step > 0) {
      setStep((s) => s - 1);
    }
  };

  useBackHandler(() => {
    if (step > 0) {
      setStep((s) => s - 1);
      return true;
    }
    return false;
  }, step > 0);

  const handleFinish = async () => {
    if (saving) return;
    const cleanedName = nickname.trim();
    if (!cleanedName) {
      setStep(0);
      Alert.alert("Nickname fehlt", "Bitte gib einen Nickname ein.");
      return;
    }
    setSaving(true);
    try {
      const updated = await updateMyUserProfile({
        display_name: cleanedName,
        avatar_config: avatarConfig,
        default_class_id: selectedClassId,
        personal_loot_template_ids: selectedLootIds,
        onboarding_completed: true,
      });
      setUser(updated);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["campaigns"] }),
        queryClient.invalidateQueries({ queryKey: ["campaign"] }),
        queryClient.invalidateQueries({ queryKey: ["loot-overview"] }),
      ]);
    } catch (err: any) {
      Alert.alert(
        "Speichern fehlgeschlagen",
        err?.response?.data?.detail || "Dein Profil konnte nicht gespeichert werden. Bitte versuche es erneut."
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <EdgeSwipeBackView style={{ flex: 1 }} enabled={step > 0}>
      <KeyboardAvoidingView
        style={styles.root}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
      {/* Top Progress Header */}
      <View style={styles.header}>
        <View style={styles.headerTopRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.kicker}>PROFIL EINRICHTEN · SCHRITT {step + 1} VON {STEPS.length}</Text>
            <Text style={styles.headerTitle}>
              {step === 0 && "Willkommen bei Travel Quest!"}
              {step === 1 && "Gestalte deinen Reise-Charakter"}
              {step === 2 && "Wähle deine Spielerklasse"}
              {step === 3 && "Deine persönlichen Profil-Loots"}
              {step === 4 && "Dein Reise-Held ist bereit!"}
            </Text>
          </View>
          {step === 0 && (
            <Pressable style={styles.logoutPill} onPress={logout}>
              <Text style={styles.logoutPillText}>Abmelden</Text>
            </Pressable>
          )}
        </View>

        {/* Stepper Pills */}
        <View style={styles.stepperRow}>
          {STEPS.map((st, idx) => {
            const isActive = idx === step;
            const isDone = idx < step;
            return (
              <Pressable
                key={st.key}
                style={[
                  styles.stepChip,
                  isActive && styles.stepChipActive,
                  isDone && styles.stepChipDone,
                ]}
                onPress={() => {
                  if (idx < step || (idx > step && canGoNext && idx <= step + 1)) {
                    setStep(idx);
                  }
                }}
              >
                <Text style={styles.stepChipIcon}>{isDone ? "✓" : st.icon}</Text>
                <Text
                  style={[
                    styles.stepChipLabel,
                    isActive && styles.stepChipLabelActive,
                    isDone && styles.stepChipLabelDone,
                  ]}
                >
                  {st.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Step Content */}
      <View style={styles.body}>
        {/* STEP 0: Nickname */}
        {step === 0 && (
          <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
            <View style={styles.heroCard}>
              <View style={styles.heroAvatarFrame}>
                <CharacterAvatar config={avatarConfig} mode="portrait" width={88} height={88} />
              </View>
              <Text style={styles.heroSubtitle}>
                Wie soll dich deine Reisegruppe im Reise-Feed, auf Polaroids und im Leaderboard sehen?
              </Text>
            </View>

            <View style={styles.card}>
              <Text style={styles.fieldLabel}>Dein Nickname</Text>
              <TextInput
                style={styles.input}
                value={nickname}
                onChangeText={setNickname}
                placeholder="z. B. Patrick, Wanderfuchs, ..."
                placeholderTextColor={theme.colors.inkMuted}
                maxLength={120}
                autoFocus
                returnKeyType="next"
                onSubmitEditing={handleNext}
              />
              <Text style={styles.hint}>
                Du kannst deinen Nickname später jederzeit in den Profil-Einstellungen wieder ändern.
              </Text>
            </View>
          </ScrollView>
        )}

        {/* STEP 1: Character Designer */}
        {step === 1 && (
          <AvatarBuilderContent value={avatarConfig} onChange={setAvatarConfig} />
        )}

        {/* STEP 2: Class Selection */}
        {step === 2 && (
          <ScrollView contentContainerStyle={styles.scrollContent}>
            <Text style={styles.introText}>
              Deine Standard-Klasse wird automatisch bei neuen Reisen vorausgewählt und gibt dir
              Bonus-XP auf passende Quest-Typen. Pro Reise kannst du sie bei Bedarf auch noch anpassen.
            </Text>

            {classesQuery.isLoading ? (
              <ActivityIndicator color={theme.colors.primary} style={{ marginTop: 24 }} />
            ) : (
              <View style={styles.listGap}>
                {(classesQuery.data || []).map((cls) => {
                  const active = selectedClassId === cls.id;
                  return (
                    <Pressable
                      key={cls.id}
                      style={[styles.classCard, active && styles.classCardActive]}
                      onPress={() => setSelectedClassId(cls.id)}
                    >
                      <View style={styles.classCardHeader}>
                        <Text style={styles.classIcon}>{cls.icon || "🛡️"}</Text>
                        <View style={{ flex: 1 }}>
                          <View style={styles.classTitleRow}>
                            <Text style={styles.className}>{cls.name}</Text>
                            {active && (
                              <View style={styles.selectedBadge}>
                                <Text style={styles.selectedBadgeText}>✓ Gewählt</Text>
                              </View>
                            )}
                          </View>
                          {!!cls.description && (
                            <Text style={styles.classDesc}>{cls.description}</Text>
                          )}
                        </View>
                      </View>
                      <View style={styles.perkRow}>
                        {cls.perks.map((p) => (
                          <View key={p.quest_type_id} style={styles.perkPill}>
                            <Text style={styles.perkPillText}>
                              +{Math.round((p.xp_multiplier - 1) * 100)}% {p.quest_type_name}
                            </Text>
                          </View>
                        ))}
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </ScrollView>
        )}

        {/* STEP 3: Personal Profile Loots (up to 3) */}
        {step === 3 && (
          <View style={{ flex: 1 }}>
            <View style={styles.lootHeaderBlock}>
              <View style={styles.lootTitleRow}>
                <Text style={styles.introTextCompact}>
                  Wähle bis zu {MAX_PERSONAL_LOOTS} persönliche Wunsch-Loots aus dem Katalog. Sie stehen dir
                  in jeder deiner Reisen zusätzlich zum Reise-Pool im XP-Shop zur Verfügung.
                </Text>
                <View style={styles.counterPill}>
                  <Text style={styles.counterPillText}>
                    {selectedLootIds.length} / {MAX_PERSONAL_LOOTS}
                  </Text>
                </View>
              </View>

              {selectedLootObjects.length > 0 && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.selectedChipsRow}
                >
                  {selectedLootObjects.map((item) => (
                    <Pressable
                      key={item.id}
                      style={styles.selectedLootChip}
                      onPress={() => toggleLootSelection(item.id)}
                    >
                      <Text style={styles.selectedLootChipText}>
                        {item.icon || "⭐"} {item.title} ✕
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              )}

              <TextInput
                style={styles.searchInput}
                placeholder="🔍 Loot-Katalog durchsuchen..."
                placeholderTextColor={theme.colors.inkMuted}
                value={lootSearch}
                onChangeText={setLootSearch}
              />

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.filterRow}
              >
                {LOOT_CATEGORIES.map((cat) => {
                  const active = lootCategory === cat.id;
                  return (
                    <Pressable
                      key={cat.id}
                      style={[styles.filterPill, active && styles.filterPillActive]}
                      onPress={() => setLootCategory(cat.id)}
                    >
                      <Text style={[styles.filterPillText, active && styles.filterPillTextActive]}>
                        {cat.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>

            <ScrollView contentContainerStyle={styles.lootListContent}>
              {lootCatalogQuery.isLoading ? (
                <ActivityIndicator color={theme.colors.primary} style={{ marginTop: 24 }} />
              ) : filteredCatalog.length === 0 ? (
                <Text style={styles.emptyText}>Keine Loots für diesen Filter gefunden.</Text>
              ) : (
                filteredCatalog.map((item) => {
                  const isSelected = selectedLootIds.includes(item.id);
                  const limitReached = !isSelected && selectedLootIds.length >= MAX_PERSONAL_LOOTS;
                  return (
                    <Pressable
                      key={item.id}
                      style={[
                        styles.lootCard,
                        isSelected && styles.lootCardSelected,
                        limitReached && styles.lootCardDimmed,
                      ]}
                      onPress={() => toggleLootSelection(item.id)}
                    >
                      <Text style={styles.lootIcon}>{item.icon || "🎁"}</Text>
                      <View style={{ flex: 1 }}>
                        <View style={styles.classTitleRow}>
                          <Text style={styles.lootTitle}>{item.title}</Text>
                          <View style={styles.xpPill}>
                            <Text style={styles.xpPillText}>{item.xp_cost} XP</Text>
                          </View>
                        </View>
                        {!!item.description && (
                          <Text style={styles.lootDesc}>{item.description}</Text>
                        )}
                      </View>
                      <View style={[styles.checkCircle, isSelected && styles.checkCircleActive]}>
                        <Text
                          style={[
                            styles.checkCircleText,
                            isSelected && { color: "#FFFFFF" },
                          ]}
                        >
                          {isSelected ? "✓" : "+"}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })
              )}
            </ScrollView>
          </View>
        )}

        {/* STEP 4: Summary */}
        {step === 4 && (
          <ScrollView contentContainerStyle={styles.scrollContent}>
            <View style={styles.summaryCard}>
              <View style={styles.summaryAvatarBox}>
                <CharacterAvatar config={avatarConfig} mode="full" width={140} height={200} />
              </View>
              <Text style={styles.summaryName}>{nickname.trim()}</Text>
              {selectedClass && (
                <View style={styles.summaryClassPill}>
                  <Text style={styles.summaryClassText}>
                    {selectedClass.icon} {selectedClass.name}
                  </Text>
                </View>
              )}
              {selectedClass && (
                <View style={styles.perkRowCentered}>
                  {selectedClass.perks.map((p) => (
                    <View key={p.quest_type_id} style={styles.perkPill}>
                      <Text style={styles.perkPillText}>
                        +{Math.round((p.xp_multiplier - 1) * 100)}% {p.quest_type_name}
                      </Text>
                    </View>
                  ))}
                </View>
              )}
            </View>

            <View style={styles.card}>
              <Text style={styles.fieldLabel}>
                ⭐ Deine persönlichen Profil-Loots ({selectedLootObjects.length} / {MAX_PERSONAL_LOOTS})
              </Text>
              {selectedLootObjects.length === 0 ? (
                <Text style={styles.hint}>
                  Noch keine persönlichen Loots gewählt – du kannst sie jederzeit später im Profil hinzufügen.
                </Text>
              ) : (
                <View style={styles.listGap}>
                  {selectedLootObjects.map((loot) => (
                    <View key={loot.id} style={styles.summaryLootRow}>
                      <Text style={styles.lootIcon}>{loot.icon || "⭐"}</Text>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.lootTitle}>{loot.title}</Text>
                        {!!loot.description && (
                          <Text style={styles.lootDesc}>{loot.description}</Text>
                        )}
                      </View>
                      <View style={styles.xpPill}>
                        <Text style={styles.xpPillText}>{loot.xp_cost} XP</Text>
                      </View>
                    </View>
                  ))}
                </View>
              )}
            </View>
          </ScrollView>
        )}
      </View>

      {/* Sticky Navigation Footer */}
      <View style={styles.footer}>
        {step > 0 ? (
          <Pressable style={styles.backBtn} onPress={handleBack} disabled={saving}>
            <Text style={styles.backBtnText}>← Zurück</Text>
          </Pressable>
        ) : null}

        {step < STEPS.length - 1 ? (
          <Pressable
            style={[styles.nextBtn, !canGoNext && styles.btnDisabled]}
            onPress={handleNext}
            disabled={!canGoNext}
          >
            <Text style={styles.nextBtnText}>
              {step === 3 && selectedLootIds.length === 0 ? "Überspringen →" : "Weiter →"}
            </Text>
          </Pressable>
        ) : (
          <Pressable
            style={[styles.nextBtn, saving && styles.btnDisabled]}
            onPress={handleFinish}
            disabled={saving}
          >
            {saving ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={styles.nextBtnText}>🚀 Abenteuer starten</Text>
            )}
          </Pressable>
        )}
      </View>
      </KeyboardAvoidingView>
    </EdgeSwipeBackView>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: theme.colors.bg,
  },
  header: {
    backgroundColor: theme.colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 12,
    gap: 10,
  },
  headerTopRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  kicker: {
    fontSize: 11,
    fontWeight: "800",
    color: theme.colors.primary,
    letterSpacing: 0.6,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: "900",
    color: theme.colors.ink,
    marginTop: 2,
  },
  logoutPill: {
    backgroundColor: theme.colors.dangerSoft,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: theme.radius.pill,
  },
  logoutPillText: {
    fontSize: 12,
    fontWeight: "800",
    color: theme.colors.danger,
  },
  stepperRow: {
    flexDirection: "row",
    gap: 6,
  },
  stepChip: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    paddingVertical: 6,
    paddingHorizontal: 4,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.bg,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  stepChipActive: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  stepChipDone: {
    backgroundColor: theme.colors.accentSoft,
    borderColor: theme.colors.accent,
  },
  stepChipIcon: {
    fontSize: 11,
  },
  stepChipLabel: {
    fontSize: 10.5,
    fontWeight: "800",
    color: theme.colors.inkMuted,
  },
  stepChipLabelActive: {
    color: "#FFFFFF",
  },
  stepChipLabelDone: {
    color: theme.colors.accent,
  },
  body: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 28,
    gap: 14,
  },
  heroCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 18,
    alignItems: "center",
    gap: 12,
  },
  heroAvatarFrame: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: theme.colors.surfaceAlt,
    borderWidth: 2.5,
    borderColor: theme.colors.primary,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  heroSubtitle: {
    fontSize: 14,
    color: theme.colors.inkMuted,
    textAlign: "center",
    lineHeight: 20,
  },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 16,
    gap: 10,
  },
  fieldLabel: {
    fontSize: 12.5,
    fontWeight: "800",
    color: theme.colors.inkMuted,
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  input: {
    borderWidth: 1.5,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: theme.colors.bg,
    color: theme.colors.ink,
    fontSize: 16,
    fontWeight: "700",
  },
  hint: {
    fontSize: 12.5,
    color: theme.colors.inkMuted,
    lineHeight: 18,
  },
  introText: {
    fontSize: 13.5,
    color: theme.colors.inkMuted,
    lineHeight: 19,
  },
  introTextCompact: {
    flex: 1,
    fontSize: 12.5,
    color: theme.colors.inkMuted,
    lineHeight: 17,
  },
  listGap: {
    gap: 10,
  },
  classCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    borderWidth: 1.5,
    borderColor: theme.colors.border,
    padding: 14,
    gap: 10,
  },
  classCardActive: {
    borderColor: theme.colors.primary,
    backgroundColor: theme.colors.primarySoft,
  },
  classCardHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  classIcon: {
    fontSize: 28,
  },
  classTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
  },
  className: {
    fontSize: 16,
    fontWeight: "900",
    color: theme.colors.ink,
  },
  classDesc: {
    fontSize: 13,
    color: theme.colors.inkMuted,
    marginTop: 3,
    lineHeight: 18,
  },
  selectedBadge: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: theme.radius.pill,
  },
  selectedBadgeText: {
    fontSize: 11,
    fontWeight: "800",
    color: "#FFFFFF",
  },
  perkRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  perkRowCentered: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 6,
  },
  perkPill: {
    backgroundColor: theme.colors.accentSoft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: theme.radius.pill,
  },
  perkPillText: {
    fontSize: 12,
    fontWeight: "800",
    color: theme.colors.accent,
  },
  lootHeaderBlock: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
    gap: 10,
    backgroundColor: theme.colors.bg,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  lootTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  counterPill: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: theme.radius.pill,
  },
  counterPillText: {
    color: "#FFFFFF",
    fontWeight: "900",
    fontSize: 13,
  },
  selectedChipsRow: {
    gap: 6,
  },
  selectedLootChip: {
    backgroundColor: theme.colors.goldSoft,
    borderWidth: 1,
    borderColor: theme.colors.gold,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: theme.radius.pill,
  },
  selectedLootChipText: {
    fontSize: 12,
    fontWeight: "800",
    color: theme.colors.ink,
  },
  searchInput: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
    backgroundColor: theme.colors.surface,
    color: theme.colors.ink,
    fontSize: 14,
  },
  filterRow: {
    gap: 6,
  },
  filterPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  filterPillActive: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  filterPillText: {
    fontSize: 12,
    fontWeight: "700",
    color: theme.colors.ink,
  },
  filterPillTextActive: {
    color: "#FFFFFF",
  },
  lootListContent: {
    padding: 16,
    paddingBottom: 28,
    gap: 9,
  },
  lootCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surface,
    borderWidth: 1.5,
    borderColor: theme.colors.border,
  },
  lootCardSelected: {
    borderColor: theme.colors.primary,
    backgroundColor: theme.colors.primarySoft,
  },
  lootCardDimmed: {
    opacity: 0.65,
  },
  lootIcon: {
    fontSize: 24,
  },
  lootTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: theme.colors.ink,
  },
  lootDesc: {
    fontSize: 12.5,
    color: theme.colors.inkMuted,
    marginTop: 2,
    lineHeight: 17,
  },
  xpPill: {
    backgroundColor: theme.colors.goldSoft,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: theme.radius.pill,
  },
  xpPillText: {
    fontSize: 11.5,
    fontWeight: "800",
    color: theme.colors.ink,
  },
  checkCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: theme.colors.surfaceAlt,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  checkCircleActive: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  checkCircleText: {
    fontSize: 14,
    fontWeight: "900",
    color: theme.colors.ink,
  },
  emptyText: {
    textAlign: "center",
    color: theme.colors.inkMuted,
    marginTop: 24,
    fontSize: 14,
  },
  summaryCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    borderWidth: 1.5,
    borderColor: theme.colors.primary,
    padding: 20,
    alignItems: "center",
    gap: 10,
  },
  summaryAvatarBox: {
    paddingVertical: 4,
  },
  summaryName: {
    fontSize: 22,
    fontWeight: "900",
    color: theme.colors.ink,
  },
  summaryClassPill: {
    backgroundColor: theme.colors.primarySoft,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: theme.radius.pill,
  },
  summaryClassText: {
    fontSize: 14,
    fontWeight: "900",
    color: theme.colors.primary,
  },
  summaryLootRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 10,
    borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.bg,
    borderWidth: 1,
    borderColor: theme.colors.border,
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
  backBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surfaceAlt,
    alignItems: "center",
    justifyContent: "center",
  },
  backBtnText: {
    fontSize: 14,
    fontWeight: "800",
    color: theme.colors.ink,
  },
  nextBtn: {
    flex: 2,
    paddingVertical: 13,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  nextBtnText: {
    fontSize: 15,
    fontWeight: "900",
    color: "#FFFFFF",
  },
  btnDisabled: {
    opacity: 0.55,
  },
});
