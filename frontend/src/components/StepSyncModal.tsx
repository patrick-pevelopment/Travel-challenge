import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { syncStepsApi } from "../api/client";
import {
  formatStepsNumber,
  getLocalDateKey,
  getNativeStepProviderInfo,
  openHealthConnectSettingsSafe,
  readStepsFromDevice,
} from "../services/stepTracker";
import { theme } from "../theme";
import type { StepSource, StepSummaryOut, StepSyncResponse } from "../types/api";

interface Props {
  visible: boolean;
  campaignId: string;
  campaignStatus?: "PLANNED" | "ACTIVE" | "COMPLETED";
  campaignStartedAt?: string | null;
  summary?: StepSummaryOut | null;
  onClose: () => void;
  onSynced: (res: StepSyncResponse) => Promise<void> | void;
}

const SOURCE_LABELS: Record<StepSource, string> = {
  health_connect: "Health Connect",
  apple_health: "Apple Health",
  pedometer: "Schrittzähler",
  manual: "Manuell",
};

function getYesterdayDateKey(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return getLocalDateKey(d);
}

export const StepSyncModal: React.FC<Props> = ({
  visible,
  campaignId,
  campaignStatus,
  campaignStartedAt,
  summary,
  onClose,
  onSynced,
}) => {
  const provider = getNativeStepProviderInfo();
  const [syncingNative, setSyncingNative] = useState(false);
  const [syncingManual, setSyncingManual] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [showOpenSettings, setShowOpenSettings] = useState(false);

  const [manualDate, setManualDate] = useState(getLocalDateKey());
  const [manualSteps, setManualSteps] = useState("");

  useEffect(() => {
    if (visible) {
      setStatusMessage(null);
      setShowOpenSettings(false);
      const today = getLocalDateKey();
      setManualDate(today);
      setManualSteps(summary && summary.today_steps > 0 ? String(summary.today_steps) : "");
    }
  }, [visible, summary]);

  const isLocked = campaignStatus !== "ACTIVE";

  const handleNativeSync = async () => {
    if (isLocked) {
      Alert.alert(
        "Hinweis",
        campaignStatus === "PLANNED"
          ? "Die Reise ist noch in Planung. Sobald der Admin sie startet, kannst du Schritte übernehmen."
          : "Diese Reise ist bereits abgeschlossen."
      );
      return;
    }

    setSyncingNative(true);
    setStatusMessage(null);
    setShowOpenSettings(false);

    try {
      const readRes = await readStepsFromDevice(campaignStartedAt);
      if (!readRes.ok || readRes.entries.length === 0) {
        setStatusMessage(
          readRes.message || "Schritte konnten nicht automatisch ausgelesen werden."
        );
        setShowOpenSettings(Boolean(readRes.canOpenSettings));
        return;
      }

      const syncRes = await syncStepsApi(campaignId, {
        entries: readRes.entries,
        today_date: readRes.todayDate,
      });

      await onSynced(syncRes);

      const readyCount = syncRes.summary.step_quests_ready_count;
      const readyHint =
        readyCount > 0
          ? ` ${readyCount} Schritt-Quest${readyCount === 1 ? " ist" : "s sind"} jetzt bereit zum Abschließen!`
          : "";
      setStatusMessage(
        `✓ ${formatStepsNumber(syncRes.summary.today_steps)} Schritte heute (${formatStepsNumber(
          syncRes.summary.total_steps
        )} gesamt) aus ${SOURCE_LABELS[readRes.source]} übernommen.${readyHint}`
      );
    } catch (err: any) {
      setStatusMessage(
        err?.response?.data?.detail ||
          err?.message ||
          "Schritte konnten nicht synchronisiert werden."
      );
    } finally {
      setSyncingNative(false);
    }
  };

  const handleManualSync = async () => {
    if (isLocked) {
      Alert.alert(
        "Hinweis",
        campaignStatus === "PLANNED"
          ? "Die Reise ist noch in Planung. Sobald der Admin sie startet, kannst du Schritte eintragen."
          : "Diese Reise ist bereits abgeschlossen."
      );
      return;
    }

    const cleanDate = manualDate.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
      Alert.alert("Ungültiges Datum", "Bitte Datum im Format JJJJ-MM-TT angeben.");
      return;
    }
    const parsedSteps = parseInt(manualSteps.replace(/[^\d]/g, ""), 10);
    if (Number.isNaN(parsedSteps) || parsedSteps < 0 || parsedSteps > 300000) {
      Alert.alert("Ungültige Schrittzahl", "Bitte eine gültige Schrittzahl (0 – 300.000) eingeben.");
      return;
    }

    setSyncingManual(true);
    setStatusMessage(null);
    try {
      const syncRes = await syncStepsApi(campaignId, {
        today_date: getLocalDateKey(),
        entries: [
          {
            step_date: cleanDate,
            steps: parsedSteps,
            source: "manual",
          },
        ],
      });
      await onSynced(syncRes);

      const readyCount = syncRes.summary.step_quests_ready_count;
      const readyHint =
        readyCount > 0
          ? ` ${readyCount} Schritt-Quest${readyCount === 1 ? " ist" : "s sind"} jetzt bereit zum Abschließen!`
          : "";
      setStatusMessage(
        `✓ ${formatStepsNumber(parsedSteps)} Schritte für ${cleanDate} übernommen.${readyHint}`
      );
    } catch (err: any) {
      Alert.alert(
        "Fehler",
        err?.response?.data?.detail || "Schritte konnten nicht gespeichert werden."
      );
    } finally {
      setSyncingManual(false);
    }
  };

  const todayKey = getLocalDateKey();
  const yesterdayKey = getYesterdayDateKey();

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.headerRow}>
            <Text style={styles.title}>👟 Schritte übernehmen</Text>
            <Pressable onPress={onClose} hitSlop={8}>
              <Text style={styles.closeText}>✕</Text>
            </Pressable>
          </View>

          <ScrollView showsVerticalScrollIndicator={false}>
            {/* Stats Overview */}
            <View style={styles.statsRow}>
              <View style={styles.statCard}>
                <Text style={styles.statLabel}>Heute</Text>
                <Text style={styles.statValue}>
                  {formatStepsNumber(summary?.today_steps ?? 0)}
                </Text>
              </View>
              <View style={styles.statCard}>
                <Text style={styles.statLabel}>Bester Tag</Text>
                <Text style={styles.statValue}>
                  {formatStepsNumber(summary?.best_day_steps ?? 0)}
                </Text>
              </View>
              <View style={styles.statCard}>
                <Text style={styles.statLabel}>Reise gesamt</Text>
                <Text style={styles.statValue}>
                  {formatStepsNumber(summary?.total_steps ?? 0)}
                </Text>
              </View>
            </View>

            {summary?.last_synced_at ? (
              <Text style={styles.lastSyncText}>
                Zuletzt übernommen:{" "}
                {new Date(summary.last_synced_at).toLocaleString("de-DE", {
                  day: "2-digit",
                  month: "2-digit",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
                {summary.last_source ? ` · ${SOURCE_LABELS[summary.last_source]}` : ""}
              </Text>
            ) : null}

            {/* Native Sync Section */}
            <View style={styles.sectionBox}>
              <Text style={styles.sectionTitle}>Automatisch aus dem Smartphone</Text>
              <Text style={styles.sectionHint}>
                Liest deine täglichen Schritte seit Reisestart aus{" "}
                <Text style={{ fontWeight: "700" }}>{provider.providerLabel}</Text> und aktualisiert
                alle offenen Schritt-Quests automatisch.
              </Text>

              <Pressable
                style={[
                  styles.primaryBtn,
                  (syncingNative || isLocked || !provider.supported) && styles.btnDisabled,
                ]}
                disabled={syncingNative || isLocked || !provider.supported}
                onPress={handleNativeSync}
              >
                {syncingNative ? (
                  <ActivityIndicator color="#FFF" />
                ) : (
                  <Text style={styles.primaryBtnText}>
                    {provider.supported
                      ? `👟 Aus ${provider.providerLabel} auslesen`
                      : "Nur auf Android / iOS verfügbar"}
                  </Text>
                )}
              </Pressable>

              {showOpenSettings ? (
                <Pressable
                  style={styles.secondaryBtn}
                  onPress={() => {
                    const opened = openHealthConnectSettingsSafe();
                    if (!opened) {
                      Alert.alert(
                        "Hinweis",
                        "Bitte öffne die Health Connect Einstellungen manuell auf deinem Gerät."
                      );
                    }
                  }}
                >
                  <Text style={styles.secondaryBtnText}>Health Connect Einstellungen öffnen</Text>
                </Pressable>
              ) : null}
            </View>

            {statusMessage ? (
              <View
                style={[
                  styles.statusBox,
                  statusMessage.startsWith("✓") ? styles.statusSuccess : styles.statusWarn,
                ]}
              >
                <Text style={styles.statusText}>{statusMessage}</Text>
              </View>
            ) : null}

            {/* Manual Fallback Section */}
            <View style={styles.sectionBox}>
              <Text style={styles.sectionTitle}>Manuelle Übernahme (Fallback)</Text>
              <Text style={styles.sectionHint}>
                Falls Health Connect / Apple Health nicht verbunden ist oder du Schritte von einer
                anderen Uhr übernehmen möchtest:
              </Text>

              <View style={styles.quickDateRow}>
                <Pressable
                  style={[styles.dateChip, manualDate === todayKey && styles.dateChipActive]}
                  onPress={() => setManualDate(todayKey)}
                >
                  <Text
                    style={[
                      styles.dateChipText,
                      manualDate === todayKey && styles.dateChipTextActive,
                    ]}
                  >
                    Heute ({todayKey})
                  </Text>
                </Pressable>
                <Pressable
                  style={[styles.dateChip, manualDate === yesterdayKey && styles.dateChipActive]}
                  onPress={() => setManualDate(yesterdayKey)}
                >
                  <Text
                    style={[
                      styles.dateChipText,
                      manualDate === yesterdayKey && styles.dateChipTextActive,
                    ]}
                  >
                    Gestern
                  </Text>
                </Pressable>
              </View>

              <View style={styles.manualRow}>
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  placeholder="JJJJ-MM-TT"
                  value={manualDate}
                  onChangeText={setManualDate}
                />
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  placeholder="Schritte (z. B. 10500)"
                  keyboardType="numeric"
                  value={manualSteps}
                  onChangeText={setManualSteps}
                />
              </View>

              <Pressable
                style={[styles.accentBtn, (syncingManual || isLocked) && styles.btnDisabled]}
                disabled={syncingManual || isLocked}
                onPress={handleManualSync}
              >
                {syncingManual ? (
                  <ActivityIndicator color="#FFF" />
                ) : (
                  <Text style={styles.primaryBtnText}>Manuell übernehmen</Text>
                )}
              </Pressable>
            </View>

            {/* Recent Logs */}
            {summary && summary.daily_logs.length > 0 ? (
              <View style={styles.logsBox}>
                <Text style={styles.sectionTitle}>Übernommene Tage</Text>
                {summary.daily_logs.slice(0, 7).map((log) => (
                  <View key={log.step_date} style={styles.logRow}>
                    <Text style={styles.logDate}>{log.step_date}</Text>
                    <Text style={styles.logSource}>{SOURCE_LABELS[log.source]}</Text>
                    <Text style={styles.logSteps}>{formatStepsNumber(log.steps)}</Text>
                  </View>
                ))}
              </View>
            ) : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(24, 34, 47, 0.55)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: theme.colors.bg,
    borderTopLeftRadius: theme.radius.lg,
    borderTopRightRadius: theme.radius.lg,
    padding: 18,
    maxHeight: "88%",
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  title: {
    fontSize: 19,
    fontWeight: "800",
    color: theme.colors.ink,
  },
  closeText: {
    fontSize: 20,
    fontWeight: "700",
    color: theme.colors.inkMuted,
  },
  statsRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 8,
  },
  statCard: {
    flex: 1,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    padding: 10,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: "center",
  },
  statLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: theme.colors.inkMuted,
    marginBottom: 2,
  },
  statValue: {
    fontSize: 17,
    fontWeight: "800",
    color: theme.colors.ink,
  },
  lastSyncText: {
    fontSize: 12,
    color: theme.colors.inkMuted,
    textAlign: "center",
    marginBottom: 12,
  },
  sectionBox: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    padding: 14,
    borderWidth: 1,
    borderColor: theme.colors.border,
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: theme.colors.ink,
    marginBottom: 4,
  },
  sectionHint: {
    fontSize: 12,
    color: theme.colors.inkMuted,
    lineHeight: 17,
    marginBottom: 10,
  },
  primaryBtn: {
    backgroundColor: theme.colors.primary,
    borderRadius: theme.radius.sm,
    paddingVertical: 12,
    alignItems: "center",
  },
  accentBtn: {
    backgroundColor: theme.colors.accent,
    borderRadius: theme.radius.sm,
    paddingVertical: 11,
    alignItems: "center",
  },
  primaryBtnText: {
    color: "#FFFFFF",
    fontWeight: "800",
    fontSize: 14,
  },
  secondaryBtn: {
    marginTop: 8,
    backgroundColor: theme.colors.surfaceAlt,
    borderRadius: theme.radius.sm,
    paddingVertical: 10,
    alignItems: "center",
  },
  secondaryBtnText: {
    color: theme.colors.ink,
    fontWeight: "700",
    fontSize: 13,
  },
  btnDisabled: {
    opacity: 0.55,
  },
  statusBox: {
    borderRadius: theme.radius.sm,
    padding: 10,
    marginBottom: 12,
    borderWidth: 1,
  },
  statusSuccess: {
    backgroundColor: theme.colors.accentSoft,
    borderColor: theme.colors.accent,
  },
  statusWarn: {
    backgroundColor: theme.colors.goldSoft,
    borderColor: theme.colors.gold,
  },
  statusText: {
    fontSize: 12,
    fontWeight: "600",
    color: theme.colors.ink,
    lineHeight: 17,
  },
  quickDateRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 8,
  },
  dateChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surfaceAlt,
  },
  dateChipActive: {
    backgroundColor: theme.colors.ink,
  },
  dateChipText: {
    fontSize: 12,
    fontWeight: "700",
    color: theme.colors.ink,
  },
  dateChipTextActive: {
    color: "#FFFFFF",
  },
  manualRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 10,
  },
  input: {
    backgroundColor: theme.colors.bg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 9,
    fontSize: 14,
    color: theme.colors.ink,
  },
  logsBox: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    padding: 14,
    borderWidth: 1,
    borderColor: theme.colors.border,
    marginBottom: 10,
  },
  logRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 6,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  logDate: {
    fontSize: 13,
    fontWeight: "700",
    color: theme.colors.ink,
    width: 96,
  },
  logSource: {
    flex: 1,
    fontSize: 12,
    color: theme.colors.inkMuted,
  },
  logSteps: {
    fontSize: 13,
    fontWeight: "800",
    color: theme.colors.accent,
  },
});
