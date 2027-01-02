import React from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { theme } from "../theme";
import type { ChapterRecapOut } from "../types/api";
import { AvatarBadge } from "./AvatarBadge";

interface Props {
  visible: boolean;
  recap: ChapterRecapOut | null;
  loading?: boolean;
  currentUserId?: string | null;
  onClose: () => void;
}

const MEDALS = ["🥇", "🥈", "🥉"];

export const ChapterRecapModal: React.FC<Props> = ({
  visible,
  recap,
  loading = false,
  currentUserId,
  onClose,
}) => {
  const isCompleted = recap?.chapter.status === "COMPLETED";

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.kicker}>
                {isCompleted ? "🏁 KAPITEL ABGESCHLOSSEN" : "📊 KAPITEL-ZWISCHENSTAND"}
              </Text>
              <Text style={styles.title}>
                {recap ? `Kapitel ${recap.chapter.order_index + 1}: ${recap.chapter.title}` : "Kapitel-Recap"}
              </Text>
              {recap?.chapter.location_ref ? (
                <Text style={styles.location}>📍 {recap.chapter.location_ref}</Text>
              ) : null}
            </View>
            <Pressable style={styles.closeBtn} onPress={onClose} hitSlop={8}>
              <Text style={styles.closeBtnText}>✕</Text>
            </Pressable>
          </View>

          {loading || !recap ? (
            <View style={styles.loadingWrap}>
              <ActivityIndicator size="large" color={theme.colors.primary} />
              <Text style={styles.loadingText}>Lade Kapitel-Statistik & Leaderboard…</Text>
            </View>
          ) : (
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollBody}>
              {/* Stats Grid */}
              <View style={styles.statsGrid}>
                <View style={styles.statCard}>
                  <Text style={styles.statValue}>{recap.total_xp_earned}</Text>
                  <Text style={styles.statLabel}>Gruppen-XP</Text>
                </View>
                <View style={styles.statCard}>
                  <Text style={styles.statValue}>
                    {recap.unique_quests_completed}/{recap.total_quests}
                  </Text>
                  <Text style={styles.statLabel}>Quests gelöst</Text>
                </View>
                <View style={styles.statCard}>
                  <Text style={styles.statValue}>{recap.total_completions}</Text>
                  <Text style={styles.statLabel}>Abschlüsse</Text>
                </View>
                <View style={styles.statCard}>
                  <Text style={styles.statValue}>{recap.polaroid_count}</Text>
                  <Text style={styles.statLabel}>Polaroids 📸</Text>
                </View>
              </View>

              {/* Group Leaderboard */}
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>🏆 Gruppen-Leaderboard (Kapitel)</Text>
                <Text style={styles.sectionSub}>Sortiert nach Kapitel-XP</Text>
              </View>

              {recap.leaderboard.length === 0 ? (
                <Text style={styles.emptyText}>Noch keine Spieler in diesem Kapitel.</Text>
              ) : (
                recap.leaderboard.map((entry) => {
                  const isMe = currentUserId && entry.user_id === currentUserId;
                  const medal = MEDALS[entry.rank - 1];
                  return (
                    <View
                      key={entry.user_id}
                      style={[
                        styles.leaderRow,
                        entry.rank === 1 && entry.chapter_xp > 0 && styles.leaderRowFirst,
                        isMe && styles.leaderRowMe,
                      ]}
                    >
                      <View style={styles.rankBox}>
                        <Text style={styles.rankText}>{medal || `#${entry.rank}`}</Text>
                      </View>
                      <AvatarBadge
                        name={entry.character_name}
                        level={entry.current_level}
                        frameColor={entry.frame_color}
                        classIcon={entry.class_icon}
                        avatarConfig={entry.avatar_config}
                        size={38}
                      />
                      <View style={styles.leaderMeta}>
                        <Text style={styles.leaderName}>
                          {entry.character_name}
                          {isMe ? " (Du)" : ""}
                        </Text>
                        <Text style={styles.leaderSub}>
                          {entry.completed_quests} Quest{entry.completed_quests === 1 ? "" : "s"}
                          {entry.first_claims > 0 ? ` · ${entry.first_claims}× First-Claim` : ""}
                          {entry.class_name ? ` · ${entry.class_name}` : ""}
                        </Text>
                      </View>
                      <View style={styles.xpCol}>
                        <Text style={styles.xpValue}>+{entry.chapter_xp} XP</Text>
                        <Text style={styles.xpTotal}>Gesamt: {entry.total_campaign_xp}</Text>
                      </View>
                    </View>
                  );
                })
              )}

              {/* Next Chapter Banner */}
              {isCompleted && recap.next_chapter ? (
                <View style={styles.nextBanner}>
                  <Text style={styles.nextKicker}>🔓 NÄCHSTES KAPITEL FREIGESCHALTET</Text>
                  <Text style={styles.nextTitle}>
                    Kapitel {recap.next_chapter.order_index + 1}: {recap.next_chapter.title}
                  </Text>
                  <Text style={styles.nextSub}>
                    {recap.next_chapter.quest_count} Quests warten auf eure Gruppe!
                  </Text>
                </View>
              ) : isCompleted ? (
                <View style={styles.doneBanner}>
                  <Text style={styles.doneBannerText}>
                    🎉 Alle Story-Kapitel dieser Reise wurden abgeschlossen!
                  </Text>
                </View>
              ) : null}

              <Pressable style={styles.primaryBtn} onPress={onClose}>
                <Text style={styles.primaryBtnText}>
                  {isCompleted && recap.next_chapter ? "Weiter zum nächsten Kapitel" : "Schließen"}
                </Text>
              </Pressable>
            </ScrollView>
          )}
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
    maxHeight: "88%",
    paddingTop: 18,
    paddingHorizontal: 16,
    paddingBottom: 24,
  },
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    marginBottom: 14,
  },
  kicker: {
    fontSize: 11,
    fontWeight: "800",
    color: theme.colors.primary,
    letterSpacing: 0.6,
  },
  title: {
    fontSize: 20,
    fontWeight: "800",
    color: theme.colors.ink,
    marginTop: 2,
  },
  location: {
    fontSize: 13,
    fontWeight: "600",
    color: theme.colors.accent,
    marginTop: 2,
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
    fontWeight: "700",
    color: theme.colors.inkMuted,
  },
  loadingWrap: {
    paddingVertical: 40,
    alignItems: "center",
    gap: 12,
  },
  loadingText: {
    fontSize: 13,
    color: theme.colors.inkMuted,
  },
  scrollBody: {
    paddingBottom: 16,
  },
  statsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 16,
  },
  statCard: {
    flex: 1,
    minWidth: "46%",
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 12,
    alignItems: "center",
  },
  statValue: {
    fontSize: 20,
    fontWeight: "800",
    color: theme.colors.ink,
  },
  statLabel: {
    fontSize: 11.5,
    fontWeight: "600",
    color: theme.colors.inkMuted,
    marginTop: 2,
  },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
    marginBottom: 8,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: theme.colors.ink,
  },
  sectionSub: {
    fontSize: 11.5,
    color: theme.colors.inkMuted,
  },
  emptyText: {
    fontSize: 13,
    color: theme.colors.inkMuted,
    fontStyle: "italic",
    marginBottom: 12,
  },
  leaderRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 10,
    marginBottom: 8,
    gap: 10,
  },
  leaderRowFirst: {
    backgroundColor: "#FFF9EA",
    borderColor: theme.colors.gold,
  },
  leaderRowMe: {
    borderColor: theme.colors.primary,
    borderWidth: 1.5,
  },
  rankBox: {
    width: 28,
    alignItems: "center",
  },
  rankText: {
    fontSize: 16,
    fontWeight: "800",
    color: theme.colors.ink,
  },
  leaderMeta: {
    flex: 1,
  },
  leaderName: {
    fontSize: 14,
    fontWeight: "800",
    color: theme.colors.ink,
  },
  leaderSub: {
    fontSize: 11.5,
    color: theme.colors.inkMuted,
    marginTop: 2,
  },
  xpCol: {
    alignItems: "flex-end",
  },
  xpValue: {
    fontSize: 14,
    fontWeight: "800",
    color: theme.colors.primary,
  },
  xpTotal: {
    fontSize: 10.5,
    color: theme.colors.inkMuted,
    marginTop: 1,
  },
  nextBanner: {
    backgroundColor: "#E8F5F0",
    borderColor: theme.colors.accent,
    borderWidth: 1,
    borderRadius: theme.radius.md,
    padding: 12,
    marginTop: 8,
    marginBottom: 14,
  },
  nextKicker: {
    fontSize: 11,
    fontWeight: "800",
    color: theme.colors.accent,
  },
  nextTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: theme.colors.ink,
    marginTop: 3,
  },
  nextSub: {
    fontSize: 12,
    color: theme.colors.inkMuted,
    marginTop: 2,
  },
  doneBanner: {
    backgroundColor: theme.colors.goldSoft,
    borderColor: theme.colors.gold,
    borderWidth: 1,
    borderRadius: theme.radius.md,
    padding: 12,
    marginTop: 8,
    marginBottom: 14,
  },
  doneBannerText: {
    fontSize: 13,
    fontWeight: "700",
    color: theme.colors.ink,
    textAlign: "center",
  },
  primaryBtn: {
    backgroundColor: theme.colors.primary,
    borderRadius: theme.radius.md,
    paddingVertical: 13,
    alignItems: "center",
    marginTop: 6,
  },
  primaryBtnText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "800",
  },
});
