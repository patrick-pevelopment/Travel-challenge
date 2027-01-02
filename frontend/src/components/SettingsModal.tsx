import { useQuery, useQueryClient } from "@tanstack/react-query";
import Constants from "expo-constants";
import * as Updates from "expo-updates";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  API_BASE_URL,
  fetchLootCatalog,
  fetchPlayerClasses,
  updateMyUserProfile,
} from "../api/client";
import { useAppStore } from "../store/useAppStore";
import { theme } from "../theme";
import { AvatarBuilderModal } from "./AvatarBuilderModal";
import { CharacterAvatar } from "./CharacterAvatar";

type UpdateStatusTone = "neutral" | "info" | "success" | "warning" | "error";

interface UpdateFeedback {
  tone: UpdateStatusTone;
  message: string;
  checkedAt?: string;
}

function formatDateTime(date: Date | null | undefined): string {
  if (!date) return "–";
  try {
    return date.toLocaleString("de-DE", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return date.toISOString();
  }
}

function formatTimeNow(): string {
  return new Date().toLocaleTimeString("de-DE", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function formatShortId(id: string | null | undefined): string {
  if (!id) return "Eingebetteter Build";
  return id.length > 16 ? `${id.slice(0, 8)}…${id.slice(-6)}` : id;
}

export const SettingsModal: React.FC = () => {
  const queryClient = useQueryClient();
  const user = useAppStore((s) => s.user);
  const developerMode = useAppStore((s) => s.developerMode);
  const settingsOpen = useAppStore((s) => s.settingsOpen);
  const setUser = useAppStore((s) => s.setUser);
  const setDeveloperMode = useAppStore((s) => s.setDeveloperMode);
  const setSettingsOpen = useAppStore((s) => s.setSettingsOpen);
  const logout = useAppStore((s) => s.logout);

  const [savingClassId, setSavingClassId] = useState<string | null>(null);
  const [avatarBuilderOpen, setAvatarBuilderOpen] = useState(false);
  const [nicknameDraft, setNicknameDraft] = useState(user?.display_name || "");
  const [savingNickname, setSavingNickname] = useState(false);
  const [lootPickerOpen, setLootPickerOpen] = useState(false);
  const [lootDraftIds, setLootDraftIds] = useState<string[]>([]);
  const [lootSearch, setLootSearch] = useState("");
  const [savingLoot, setSavingLoot] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [updateReady, setUpdateReady] = useState(false);
  const [feedback, setFeedback] = useState<UpdateFeedback | null>(null);

  const MAX_PERSONAL_LOOTS = 3;

  useEffect(() => {
    if (settingsOpen && user) {
      setNicknameDraft(user.display_name || "");
    }
  }, [settingsOpen, user?.display_name]);

  const currentPersonalLoots = useMemo(() => {
    if (user?.personal_loots && user.personal_loots.length > 0) {
      return user.personal_loots;
    }
    return user?.personal_loot ? [user.personal_loot] : [];
  }, [user?.personal_loots, user?.personal_loot]);

  const currentPersonalLootIds = useMemo(
    () => currentPersonalLoots.map((item) => item.id),
    [currentPersonalLoots]
  );

  const classesQuery = useQuery({
    queryKey: ["rpg-classes"],
    queryFn: fetchPlayerClasses,
    enabled: settingsOpen && Boolean(user),
  });

  const lootCatalogQuery = useQuery({
    queryKey: ["rpg-loot-catalog"],
    queryFn: fetchLootCatalog,
    enabled: (settingsOpen || lootPickerOpen) && Boolean(user),
  });

  const filteredCatalog = useMemo(() => {
    const q = lootSearch.trim().toLowerCase();
    const list = lootCatalogQuery.data || [];
    if (!q) return list;
    return list.filter((item) =>
      `${item.title} ${item.description || ""} ${item.category}`.toLowerCase().includes(q)
    );
  }, [lootCatalogQuery.data, lootSearch]);

  const handleSaveNickname = async () => {
    if (!user || savingNickname) return;
    const cleaned = nicknameDraft.trim();
    if (!cleaned) {
      Alert.alert("Hinweis", "Der Nickname darf nicht leer sein.");
      return;
    }
    if (cleaned === user.display_name) return;
    setSavingNickname(true);
    try {
      const updated = await updateMyUserProfile({ display_name: cleaned });
      setUser(updated);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["campaigns"] }),
        queryClient.invalidateQueries({ queryKey: ["campaign"] }),
        queryClient.invalidateQueries({ queryKey: ["feed"] }),
      ]);
    } catch (err: any) {
      Alert.alert(
        "Fehler",
        err?.response?.data?.detail || "Nickname konnte nicht gespeichert werden."
      );
    } finally {
      setSavingNickname(false);
    }
  };

  const handleToggleDraftLoot = (templateId: string) => {
    setLootDraftIds((prev) => {
      if (prev.includes(templateId)) {
        return prev.filter((id) => id !== templateId);
      }
      if (prev.length >= MAX_PERSONAL_LOOTS) {
        Alert.alert(
          `Maximal ${MAX_PERSONAL_LOOTS} Profil-Loots`,
          `Du kannst bis zu ${MAX_PERSONAL_LOOTS} persönliche Wunsch-Loots festlegen. Entferne zuerst einen anderen Loot.`
        );
        return prev;
      }
      return [...prev, templateId];
    });
  };

  const handleSavePersonalLoots = async (nextIds: string[]) => {
    if (!user || savingLoot) return;
    setSavingLoot(true);
    try {
      const updated = await updateMyUserProfile({ personal_loot_template_ids: nextIds });
      setUser(updated);
      await queryClient.invalidateQueries({ queryKey: ["loot-overview"] });
      setLootPickerOpen(false);
    } catch (err: any) {
      Alert.alert(
        "Fehler",
        err?.response?.data?.detail || "Persönliche Loots konnten nicht gespeichert werden."
      );
    } finally {
      setSavingLoot(false);
    }
  };

  const handleRemoveSinglePersonalLoot = async (templateId: string) => {
    const remaining = currentPersonalLootIds.filter((id) => id !== templateId);
    await handleSavePersonalLoots(remaining);
  };

  const handleSelectDefaultClass = async (classId: string) => {
    if (!user || user.default_class_id === classId || savingClassId) return;
    setSavingClassId(classId);
    try {
      const updated = await updateMyUserProfile({ default_class_id: classId });
      setUser(updated);
    } catch (err: any) {
      Alert.alert(
        "Fehler",
        err?.response?.data?.detail || "Standard-Klasse konnte nicht gespeichert werden."
      );
    } finally {
      setSavingClassId(null);
    }
  };

  const appVersion = Constants.expoConfig?.version || "1.0.0";
  const runtimeVersion = Updates.runtimeVersion || appVersion;
  const channel = Updates.channel || (__DEV__ ? "development (lokal)" : "Nicht gesetzt");
  const updatesSupported = Platform.OS !== "web" && !__DEV__ && Updates.isEnabled;

  const updateSourceLabel = !Updates.isEnabled
    ? "Deaktiviert (Dev / Expo Go)"
    : Updates.isEmbeddedLaunch
      ? "Eingebetteter Build"
      : "Expo OTA-Update";

  const handleApplyUpdate = async () => {
    setReloading(true);
    try {
      await Updates.reloadAsync();
    } catch (err: any) {
      setReloading(false);
      setFeedback({
        tone: "error",
        message: `Neustart fehlgeschlagen: ${err?.message || "Unbekannter Fehler"}`,
        checkedAt: formatTimeNow(),
      });
    }
  };

  const handleCheckAndFetchUpdate = async () => {
    if (!updatesSupported) {
      setFeedback({
        tone: "warning",
        message:
          Platform.OS === "web"
            ? "Expo OTA-Updates sind im Web nicht verfügbar."
            : "Expo OTA-Updates sind im lokalen Dev-Modus / Expo Go deaktiviert. In einem EAS Preview- oder Production-Build kannst du hier direkt Updates abrufen.",
        checkedAt: formatTimeNow(),
      });
      return;
    }

    setCheckingUpdate(true);
    setFeedback({
      tone: "info",
      message: "Suche nach neuen Expo-Updates…",
    });

    try {
      const checkResult = await Updates.checkForUpdateAsync();

      if (!checkResult.isAvailable && !checkResult.isRollBackToEmbedded) {
        setUpdateReady(false);
        setFeedback({
          tone: "success",
          message: "Du nutzt bereits die aktuellste Expo-Version.",
          checkedAt: formatTimeNow(),
        });
        return;
      }

      setFeedback({
        tone: "info",
        message: checkResult.isRollBackToEmbedded
          ? "Rollback auf eingebettete Version gefunden – wird geladen…"
          : "Neues Expo-Update gefunden – wird heruntergeladen…",
      });

      const fetchResult = await Updates.fetchUpdateAsync();

      if (fetchResult.isNew || fetchResult.isRollBackToEmbedded) {
        setUpdateReady(true);
        setFeedback({
          tone: "success",
          message: "Neues Expo-Update wurde heruntergeladen und ist bereit zum Neustart.",
          checkedAt: formatTimeNow(),
        });

        Alert.alert(
          "Update geladen",
          "Das neueste Expo-Update wurde heruntergeladen. Möchtest du die App jetzt neu starten, um es zu aktivieren?",
          [
            { text: "Später", style: "cancel" },
            {
              text: "Jetzt neu starten",
              onPress: () => {
                handleApplyUpdate();
              },
            },
          ]
        );
      } else {
        setUpdateReady(false);
        setFeedback({
          tone: "success",
          message: "Kein neueres Update zum Herunterladen vorhanden.",
          checkedAt: formatTimeNow(),
        });
      }
    } catch (err: any) {
      setFeedback({
        tone: "error",
        message: `Update-Prüfung fehlgeschlagen: ${err?.message || "Bitte Internetverbindung prüfen."}`,
        checkedAt: formatTimeNow(),
      });
    } finally {
      setCheckingUpdate(false);
    }
  };

  return (
    <Modal
      visible={settingsOpen}
      animationType="slide"
      transparent
      onRequestClose={() => {
        if (lootPickerOpen) {
          setLootPickerOpen(false);
        } else if (avatarBuilderOpen) {
          setAvatarBuilderOpen(false);
        } else {
          setSettingsOpen(false);
        }
      }}
    >
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>👤 Profil & Einstellungen</Text>
            <Pressable
              style={styles.closeBtn}
              onPress={() => setSettingsOpen(false)}
              hitSlop={8}
            >
              <Text style={styles.closeText}>Fertig</Text>
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.content}>
            {/* Account Card */}
            {user && (
              <View style={styles.card}>
                <Text style={styles.sectionTitle}>Profil & Konto</Text>
                <View style={styles.accountRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.accountName}>{user.display_name}</Text>
                    <Text style={styles.hint}>{user.email}</Text>
                  </View>
                  <Pressable style={styles.logoutBtn} onPress={logout}>
                    <Text style={styles.logoutText}>Abmelden</Text>
                  </Pressable>
                </View>

                <View style={styles.nicknameSection}>
                  <Text style={styles.nicknameLabel}>Nickname ändern</Text>
                  <View style={styles.nicknameRow}>
                    <TextInput
                      style={styles.nicknameInput}
                      value={nicknameDraft}
                      onChangeText={setNicknameDraft}
                      placeholder="Dein Nickname"
                      placeholderTextColor={theme.colors.inkMuted}
                      maxLength={120}
                      returnKeyType="done"
                      onSubmitEditing={handleSaveNickname}
                    />
                    <Pressable
                      style={[
                        styles.nicknameSaveBtn,
                        (savingNickname ||
                          !nicknameDraft.trim() ||
                          nicknameDraft.trim() === user.display_name) &&
                          styles.btnDisabled,
                      ]}
                      onPress={handleSaveNickname}
                      disabled={
                        savingNickname ||
                        !nicknameDraft.trim() ||
                        nicknameDraft.trim() === user.display_name
                      }
                    >
                      {savingNickname ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <Text style={styles.nicknameSaveText}>Speichern</Text>
                      )}
                    </Pressable>
                  </View>
                </View>
              </View>
            )}

            {/* Character Avatar Card */}
            {user && (
              <View style={styles.card}>
                <Text style={styles.sectionTitle}>🧙 Mein Charakter-Avatar</Text>
                <View style={styles.avatarCardRow}>
                  <Pressable
                    style={styles.avatarPreviewFrame}
                    onPress={() => setAvatarBuilderOpen(true)}
                  >
                    <CharacterAvatar
                      config={user.avatar_config}
                      mode="full"
                      width={78}
                      height={112}
                    />
                  </Pressable>
                  <View style={{ flex: 1, gap: 8 }}>
                    <Text style={styles.cardTitle}>
                      {user.avatar_config ? "Eigener Reise-Charakter" : "Charakter erstellen"}
                    </Text>
                    <Text style={styles.hint}>
                      Passe Figur & Stil, Körpertyp, Kopf, Augenfarbe, Haare, Kopfbedeckung,
                      Sonnenbrille, Oberteil, Hose, Schuhe und Rucksack/Tasche frei an.
                    </Text>
                    <Pressable
                      style={styles.primaryBtn}
                      onPress={() => setAvatarBuilderOpen(true)}
                    >
                      <Text style={styles.primaryBtnText}>🎨 Avatar gestalten</Text>
                    </Pressable>
                  </View>
                </View>
              </View>
            )}

            {/* Default Player Class Card */}
            {user && (
              <View style={styles.card}>
                <View>
                  <Text style={styles.sectionTitle}>Standard-Spielerklasse</Text>
                  <Text style={styles.hint}>
                    Wird automatisch als Vorauswahl für neue Reisen genutzt. Pro Reise kannst du
                    optional eine andere Klasse wählen.
                  </Text>
                </View>
                {classesQuery.isLoading ? (
                  <ActivityIndicator color={theme.colors.primary} />
                ) : (
                  <View style={styles.classList}>
                    {(classesQuery.data || []).map((cls) => {
                      const active = user.default_class_id === cls.id;
                      const isSaving = savingClassId === cls.id;
                      return (
                        <Pressable
                          key={cls.id}
                          style={[styles.classOption, active && styles.classOptionActive]}
                          onPress={() => handleSelectDefaultClass(cls.id)}
                          disabled={Boolean(savingClassId)}
                        >
                          <Text style={styles.classIcon}>{cls.icon}</Text>
                          <View style={{ flex: 1 }}>
                            <View style={styles.classTitleRow}>
                              <Text style={styles.classTitle}>{cls.name}</Text>
                              {active && (
                                <View style={styles.activeBadge}>
                                  <Text style={styles.activeBadgeText}>Standard</Text>
                                </View>
                              )}
                            </View>
                            <Text style={styles.classPerks}>
                              {cls.perks
                                .map(
                                  (p) =>
                                    `+${Math.round((p.xp_multiplier - 1) * 100)}% ${p.quest_type_name}`
                                )
                                .join(" · ")}
                            </Text>
                          </View>
                          {isSaving && <ActivityIndicator size="small" color={theme.colors.primary} />}
                        </Pressable>
                      );
                    })}
                  </View>
                )}
              </View>
            )}

            {/* Personal Profile Loots (up to 3 Slots) */}
            {user && (
              <View style={styles.card}>
                <View>
                  <Text style={styles.sectionTitle}>
                    ⭐ Persönliche Profil-Loots ({currentPersonalLoots.length} / {MAX_PERSONAL_LOOTS} Slots)
                  </Text>
                  <Text style={styles.hint}>
                    Wähle bis zu {MAX_PERSONAL_LOOTS} persönliche Wunsch-Loots aus dem Katalog, die
                    dir in jeder deiner Reisen zusätzlich zum Reise-Pool zum Erwerb mit XP zur
                    Verfügung stehen.
                  </Text>
                </View>

                {currentPersonalLoots.length > 0 ? (
                  <View style={styles.classList}>
                    {currentPersonalLoots.map((loot) => (
                      <View key={loot.id} style={styles.personalLootBox}>
                        <Text style={styles.personalLootIcon}>{loot.icon || "⭐"}</Text>
                        <View style={{ flex: 1 }}>
                          <View style={styles.classTitleRow}>
                            <Text style={styles.classTitle}>{loot.title}</Text>
                            <View style={styles.lootCostPill}>
                              <Text style={styles.lootCostPillText}>{loot.xp_cost} XP</Text>
                            </View>
                          </View>
                          {!!loot.description && (
                            <Text style={styles.classPerks}>{loot.description}</Text>
                          )}
                        </View>
                        <Pressable
                          style={[styles.removeSlotBtn, savingLoot && styles.btnDisabled]}
                          onPress={() => handleRemoveSinglePersonalLoot(loot.id)}
                          disabled={savingLoot}
                          hitSlop={8}
                        >
                          <Text style={styles.logoutText}>✕</Text>
                        </Pressable>
                      </View>
                    ))}
                  </View>
                ) : (
                  <View style={styles.personalLootEmpty}>
                    <Text style={styles.hint}>Noch keine persönlichen Loots gewählt.</Text>
                  </View>
                )}

                <View style={styles.personalLootActions}>
                  <Pressable
                    style={[styles.primaryBtn, { flex: 1 }, savingLoot && styles.btnDisabled]}
                    onPress={() => {
                      setLootSearch("");
                      setLootDraftIds(currentPersonalLootIds);
                      setLootPickerOpen(true);
                    }}
                    disabled={savingLoot}
                  >
                    <Text style={styles.primaryBtnText}>
                      {currentPersonalLoots.length > 0
                        ? `🎁 Profil-Loots bearbeiten (${currentPersonalLoots.length}/${MAX_PERSONAL_LOOTS})`
                        : "🎁 Aus Katalog wählen (bis zu 3)"}
                    </Text>
                  </Pressable>
                </View>
              </View>
            )}

            {/* Developer Mode Toggle */}
            <View style={styles.card}>
              <View style={styles.switchRow}>
                <View style={{ flex: 1, paddingRight: 12 }}>
                  <Text style={styles.cardTitle}>🛠️ Developer Mode</Text>
                  <Text style={styles.hint}>
                    Zeigt die aktuelle App-Version, Build-Infos und erlaubt das manuelle Laden von
                    Expo-Updates.
                  </Text>
                </View>
                <Switch
                  value={developerMode}
                  onValueChange={(val) => {
                    setDeveloperMode(val);
                  }}
                  trackColor={{ false: theme.colors.border, true: theme.colors.primarySoft }}
                  thumbColor={developerMode ? theme.colors.primary : "#FFFFFF"}
                />
              </View>
            </View>

            {/* Developer Mode Details */}
            {developerMode && (
              <View style={[styles.card, styles.devCard]}>
                <View style={styles.devHeaderRow}>
                  <Text style={styles.cardTitle}>📦 Version & Expo Updates</Text>
                  <View style={styles.versionBadge}>
                    <Text style={styles.versionBadgeText}>v{appVersion}</Text>
                  </View>
                </View>

                <View style={styles.infoList}>
                  <InfoRow label="App-Version" value={appVersion} />
                  <InfoRow label="Runtime-Version" value={runtimeVersion} />
                  <InfoRow label="Expo-Channel" value={channel} />
                  <InfoRow label="Quelle" value={updateSourceLabel} />
                  <InfoRow label="Update-ID" value={formatShortId(Updates.updateId)} mono />
                  <InfoRow label="Update-Stand" value={formatDateTime(Updates.createdAt)} />
                  <InfoRow label="API-Endpunkt" value={API_BASE_URL} mono isLast />
                </View>

                {feedback && (
                  <View style={[styles.statusBox, statusToneStyles[feedback.tone]]}>
                    <Text style={[styles.statusText, statusTextToneStyles[feedback.tone]]}>
                      {feedback.message}
                    </Text>
                    {feedback.checkedAt && (
                      <Text style={styles.statusMeta}>Stand: {feedback.checkedAt}</Text>
                    )}
                  </View>
                )}

                <Pressable
                  style={[styles.primaryBtn, checkingUpdate && styles.btnDisabled]}
                  onPress={handleCheckAndFetchUpdate}
                  disabled={checkingUpdate || reloading}
                >
                  {checkingUpdate ? (
                    <View style={styles.btnLoadingRow}>
                      <ActivityIndicator size="small" color="#FFFFFF" />
                      <Text style={styles.primaryBtnText}>Prüfe Expo-Updates…</Text>
                    </View>
                  ) : (
                    <Text style={styles.primaryBtnText}>🔄 Nach Expo-Updates suchen</Text>
                  )}
                </Pressable>

                {updateReady && (
                  <Pressable
                    style={[styles.reloadBtn, reloading && styles.btnDisabled]}
                    onPress={handleApplyUpdate}
                    disabled={reloading}
                  >
                    {reloading ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={styles.primaryBtnText}>
                        🚀 Update jetzt anwenden (Neustart)
                      </Text>
                    )}
                  </Pressable>
                )}
              </View>
            )}
          </ScrollView>
        </View>
      </View>

      {/* Character Avatar Builder Modal */}
      <AvatarBuilderModal
        visible={avatarBuilderOpen}
        initialConfig={user?.avatar_config}
        characterName={user?.display_name}
        onClose={() => setAvatarBuilderOpen(false)}
      />

      {/* Personal Loot Catalog Picker Modal */}
      <Modal
        visible={lootPickerOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setLootPickerOpen(false)}
      >
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
            <View style={styles.header}>
              <View style={{ flex: 1 }}>
                <Text style={styles.title}>
                  🎁 Loot-Katalog ({lootDraftIds.length}/{MAX_PERSONAL_LOOTS})
                </Text>
              </View>
              <Pressable
                style={styles.closeBtn}
                onPress={() => setLootPickerOpen(false)}
                hitSlop={8}
                disabled={savingLoot}
              >
                <Text style={styles.closeText}>Abbrechen</Text>
              </Pressable>
            </View>
            <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
              <TextInput
                style={styles.lootSearchInput}
                placeholder="🔍 Loot durchsuchen..."
                placeholderTextColor={theme.colors.inkMuted}
                value={lootSearch}
                onChangeText={setLootSearch}
              />
            </View>
            <ScrollView contentContainerStyle={styles.content}>
              {lootCatalogQuery.isLoading ? (
                <ActivityIndicator color={theme.colors.primary} style={{ marginTop: 24 }} />
              ) : (
                filteredCatalog.map((item) => {
                  const isSelected = lootDraftIds.includes(item.id);
                  const limitReached = !isSelected && lootDraftIds.length >= MAX_PERSONAL_LOOTS;
                  return (
                    <Pressable
                      key={item.id}
                      style={[
                        styles.classOption,
                        isSelected && styles.classOptionActive,
                        limitReached && { opacity: 0.6 },
                      ]}
                      onPress={() => handleToggleDraftLoot(item.id)}
                      disabled={savingLoot}
                    >
                      <Text style={styles.classIcon}>{item.icon || "🎁"}</Text>
                      <View style={{ flex: 1 }}>
                        <View style={styles.classTitleRow}>
                          <Text style={styles.classTitle}>{item.title}</Text>
                          <View style={styles.lootCostPill}>
                            <Text style={styles.lootCostPillText}>{item.xp_cost} XP</Text>
                          </View>
                          {isSelected && (
                            <View style={styles.activeBadge}>
                              <Text style={styles.activeBadgeText}>✓ Gewählt</Text>
                            </View>
                          )}
                        </View>
                        {!!item.description && (
                          <Text style={styles.classPerks}>{item.description}</Text>
                        )}
                      </View>
                    </Pressable>
                  );
                })
              )}
            </ScrollView>
            <View style={styles.pickerFooter}>
              <Pressable
                style={[styles.primaryBtn, savingLoot && styles.btnDisabled]}
                onPress={() => handleSavePersonalLoots(lootDraftIds)}
                disabled={savingLoot}
              >
                {savingLoot ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.primaryBtnText}>
                    ✓ Auswahl speichern ({lootDraftIds.length}/{MAX_PERSONAL_LOOTS})
                  </Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </Modal>
  );
};

const InfoRow: React.FC<{ label: string; value: string; mono?: boolean; isLast?: boolean }> = ({
  label,
  value,
  mono,
  isLast,
}) => (
  <View style={[styles.infoRow, isLast && styles.infoRowLast]}>
    <Text style={styles.infoLabel}>{label}</Text>
    <Text style={[styles.infoValue, mono && styles.monoText]}>
      {value}
    </Text>
  </View>
);

const statusToneStyles = StyleSheet.create({
  neutral: {
    backgroundColor: theme.colors.bg,
    borderColor: theme.colors.border,
  },
  info: {
    backgroundColor: theme.colors.coopSoft,
    borderColor: theme.colors.coop,
  },
  success: {
    backgroundColor: theme.colors.accentSoft,
    borderColor: theme.colors.accent,
  },
  warning: {
    backgroundColor: theme.colors.goldSoft,
    borderColor: theme.colors.gold,
  },
  error: {
    backgroundColor: theme.colors.dangerSoft,
    borderColor: theme.colors.danger,
  },
});

const statusTextToneStyles = StyleSheet.create({
  neutral: { color: theme.colors.ink },
  info: { color: theme.colors.coop },
  success: { color: theme.colors.accent },
  warning: { color: theme.colors.ink },
  error: { color: theme.colors.danger },
});

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(24, 34, 47, 0.55)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: theme.colors.bg,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: "88%",
    overflow: "hidden",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 16,
    backgroundColor: theme.colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  title: {
    fontSize: 19,
    fontWeight: "900",
    color: theme.colors.ink,
  },
  closeBtn: {
    backgroundColor: theme.colors.surfaceAlt,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: theme.radius.pill,
  },
  closeText: {
    color: theme.colors.ink,
    fontWeight: "800",
    fontSize: 13,
  },
  content: {
    padding: 16,
    paddingBottom: 32,
    gap: 14,
  },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    padding: 15,
    borderWidth: 1,
    borderColor: theme.colors.border,
    gap: 12,
  },
  devCard: {
    borderColor: theme.colors.primary,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: "800",
    color: theme.colors.inkMuted,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  cardTitle: {
    fontSize: 15.5,
    fontWeight: "900",
    color: theme.colors.ink,
  },
  hint: {
    fontSize: 12.5,
    color: theme.colors.inkMuted,
    marginTop: 2,
    lineHeight: 17,
  },
  accountRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  avatarCardRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  avatarPreviewFrame: {
    width: 88,
    height: 120,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.bg,
    borderWidth: 1.5,
    borderColor: theme.colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  accountName: {
    fontSize: 15,
    fontWeight: "800",
    color: theme.colors.ink,
  },
  logoutBtn: {
    backgroundColor: theme.colors.dangerSoft,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: theme.radius.pill,
  },
  logoutText: {
    color: theme.colors.danger,
    fontWeight: "800",
    fontSize: 12.5,
  },
  classList: {
    gap: 8,
  },
  classOption: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 10,
    borderRadius: theme.radius.sm,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.bg,
  },
  classOptionActive: {
    borderColor: theme.colors.primary,
    backgroundColor: theme.colors.primarySoft,
  },
  classIcon: {
    fontSize: 22,
  },
  classTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  classTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: theme.colors.ink,
  },
  classPerks: {
    fontSize: 11.5,
    color: theme.colors.inkMuted,
    marginTop: 2,
  },
  activeBadge: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: theme.radius.pill,
  },
  activeBadgeText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "800",
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  devHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  versionBadge: {
    backgroundColor: theme.colors.primarySoft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: theme.radius.pill,
  },
  versionBadgeText: {
    color: theme.colors.primary,
    fontWeight: "900",
    fontSize: 12.5,
  },
  infoList: {
    backgroundColor: theme.colors.bg,
    borderRadius: theme.radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  infoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 7,
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  infoRowLast: {
    borderBottomWidth: 0,
  },
  infoLabel: {
    fontSize: 12.5,
    fontWeight: "700",
    color: theme.colors.inkMuted,
  },
  infoValue: {
    flex: 1,
    textAlign: "right",
    fontSize: 12.5,
    fontWeight: "800",
    color: theme.colors.ink,
  },
  monoText: {
    fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace",
    fontSize: 11.5,
  },
  statusBox: {
    borderWidth: 1,
    borderRadius: theme.radius.sm,
    padding: 11,
    gap: 4,
  },
  statusText: {
    fontSize: 12.5,
    fontWeight: "700",
    lineHeight: 18,
  },
  statusMeta: {
    fontSize: 11,
    color: theme.colors.inkMuted,
    fontWeight: "600",
  },
  primaryBtn: {
    backgroundColor: theme.colors.primary,
    paddingVertical: 13,
    paddingHorizontal: 14,
    borderRadius: theme.radius.pill,
    alignItems: "center",
  },
  reloadBtn: {
    backgroundColor: theme.colors.accent,
    paddingVertical: 13,
    paddingHorizontal: 14,
    borderRadius: theme.radius.pill,
    alignItems: "center",
  },
  btnDisabled: {
    opacity: 0.65,
  },
  btnLoadingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  primaryBtnText: {
    color: "#FFFFFF",
    fontWeight: "800",
    fontSize: 13.5,
  },
  personalLootBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    borderRadius: theme.radius.sm,
    borderWidth: 1,
    borderColor: theme.colors.gold,
    backgroundColor: theme.colors.goldSoft,
  },
  personalLootIcon: {
    fontSize: 26,
  },
  personalLootEmpty: {
    padding: 10,
    borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.bg,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  personalLootActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  removeLootBtn: {
    backgroundColor: theme.colors.dangerSoft,
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderRadius: theme.radius.pill,
  },
  lootCostPill: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.gold,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: theme.radius.pill,
  },
  lootCostPillText: {
    fontSize: 10.5,
    fontWeight: "800",
    color: theme.colors.gold,
  },
  lootSearchInput: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 9,
    backgroundColor: theme.colors.surface,
    color: theme.colors.ink,
    fontSize: 14,
  },
  nicknameSection: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    paddingTop: 10,
    gap: 6,
  },
  nicknameLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: theme.colors.inkMuted,
  },
  nicknameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  nicknameInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 9,
    backgroundColor: theme.colors.bg,
    color: theme.colors.ink,
    fontSize: 14,
    fontWeight: "700",
  },
  nicknameSaveBtn: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: theme.radius.sm,
    alignItems: "center",
    justifyContent: "center",
    minWidth: 92,
  },
  nicknameSaveText: {
    color: "#FFFFFF",
    fontWeight: "800",
    fontSize: 13,
  },
  removeSlotBtn: {
    backgroundColor: theme.colors.dangerSoft,
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  pickerFooter: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: theme.colors.surface,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
});
