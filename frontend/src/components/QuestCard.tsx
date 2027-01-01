import React from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { theme } from "../theme";
import type { QuestOut } from "../types/api";

interface Props {
  quest: QuestOut;
  polaroidUri?: string | null;
  onTogglePin: (quest: QuestOut) => void;
  onPressComplete: (quest: QuestOut) => void;
  onPressEdit?: (quest: QuestOut) => void;
  onPressUndo?: (quest: QuestOut) => void;
  onPressPhoto?: (quest: QuestOut, uri: string) => void;
}

export const QuestCard: React.FC<Props> = ({
  quest,
  polaroidUri,
  onTogglePin,
  onPressComplete,
  onPressEdit,
  onPressUndo,
  onPressPhoto,
}) => {
  const isFirstClaim = quest.max_claims === 1;
  const hasPerk = quest.potential_perk_multiplier > 1;

  return (
    <View
      style={[
        styles.card,
        quest.is_pinned && styles.cardPinned,
        quest.completed_by_me && styles.cardDone,
        quest.is_locked_by_first_claim && styles.cardLocked,
      ]}
    >
      <View style={styles.topRow}>
        <View style={styles.badgesRow}>
          {quest.location_ref ? (
            <View style={styles.locationChip}>
              <Text style={styles.locationText}>📍 {quest.location_ref}</Text>
            </View>
          ) : null}
          {isFirstClaim ? (
            <View style={styles.firstClaimChip}>
              <Text style={styles.firstClaimText}>⚡ First-Claim</Text>
            </View>
          ) : null}
          {quest.is_coop ? (
            <View style={styles.coopChip}>
              <Text style={styles.coopText}>🤝 Co-op Boss</Text>
            </View>
          ) : null}
        </View>

        <Pressable onPress={() => onTogglePin(quest)} hitSlop={8} style={styles.pinBtn}>
          <Text style={styles.pinText}>{quest.is_pinned ? "📌" : "📍"}</Text>
        </Pressable>
      </View>

      <Text style={styles.title}>{quest.title}</Text>
      {quest.description ? <Text style={styles.desc}>{quest.description}</Text> : null}

      {quest.completed_by_me && polaroidUri ? (
        <Pressable
          style={styles.polaroidPreview}
          onPress={() => onPressPhoto?.(quest, polaroidUri)}
        >
          <Image source={{ uri: polaroidUri }} style={styles.polaroidThumb} resizeMode="cover" />
          <Text style={styles.polaroidCaption}>📸 Dein Polaroid antippen zum Anzeigen</Text>
        </Pressable>
      ) : null}

      <View style={styles.typesRow}>
        {quest.types.map((t) => (
          <View key={t.id} style={styles.typePill}>
            <Text style={styles.typeText}>
              {t.icon} {t.name}
            </Text>
          </View>
        ))}
      </View>

      <View style={styles.footer}>
        <View>
          <Text style={styles.xpText}>
            +{quest.potential_xp_for_me || quest.base_xp} XP
            {hasPerk ? ` (${Math.round((quest.potential_perk_multiplier - 1) * 100)}% Perk ✨)` : ""}
          </Text>
          {quest.is_locked_by_first_claim && quest.claimed_by ? (
            <Text style={styles.lockedText}>
              🔒 Gesichert von {quest.claimed_by.character_name}
            </Text>
          ) : null}
        </View>

        {quest.completed_by_me ? (
          <View style={styles.doneActions}>
            {onPressEdit && (
              <Pressable style={styles.secondaryBtn} onPress={() => onPressEdit(quest)}>
                <Text style={styles.secondaryBtnText}>📷 Bearbeiten</Text>
              </Pressable>
            )}
            {onPressUndo && (
              <Pressable style={styles.undoBtn} onPress={() => onPressUndo(quest)}>
                <Text style={styles.undoBtnText}>↩️</Text>
              </Pressable>
            )}
          </View>
        ) : quest.is_locked_by_first_claim ? (
          <View style={styles.lockedBadge}>
            <Text style={styles.lockedBadgeText}>Gesperrt</Text>
          </View>
        ) : (
          <Pressable style={styles.completeBtn} onPress={() => onPressComplete(quest)}>
            <Text style={styles.completeBtnText}>Abschließen</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  cardPinned: {
    borderColor: theme.colors.gold,
    borderWidth: 1.5,
  },
  cardDone: {
    backgroundColor: "#F2F8F5",
    borderColor: theme.colors.accent,
  },
  cardLocked: {
    opacity: 0.72,
    backgroundColor: "#F3F1EC",
  },
  topRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  badgesRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    flex: 1,
  },
  locationChip: {
    backgroundColor: theme.colors.surfaceAlt,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: theme.radius.pill,
  },
  locationText: {
    fontSize: 11,
    fontWeight: "700",
    color: theme.colors.ink,
  },
  firstClaimChip: {
    backgroundColor: theme.colors.goldSoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: theme.radius.pill,
  },
  firstClaimText: {
    fontSize: 11,
    fontWeight: "800",
    color: theme.colors.gold,
  },
  coopChip: {
    backgroundColor: theme.colors.coopSoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: theme.radius.pill,
  },
  coopText: {
    fontSize: 11,
    fontWeight: "800",
    color: theme.colors.coop,
  },
  pinBtn: {
    padding: 4,
  },
  pinText: {
    fontSize: 18,
  },
  title: {
    fontSize: 16,
    fontWeight: "800",
    color: theme.colors.ink,
    marginBottom: 4,
  },
  desc: {
    fontSize: 13.5,
    color: theme.colors.inkMuted,
    lineHeight: 19,
    marginBottom: 8,
  },
  polaroidPreview: {
    borderRadius: theme.radius.sm,
    overflow: "hidden",
    backgroundColor: theme.colors.polaroidBg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    marginBottom: 10,
  },
  polaroidThumb: {
    width: "100%",
    height: 150,
    backgroundColor: "#EAE4D8",
  },
  polaroidCaption: {
    fontSize: 11.5,
    fontWeight: "700",
    color: theme.colors.inkMuted,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  typesRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginBottom: 10,
  },
  typePill: {
    backgroundColor: theme.colors.bg,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  typeText: {
    fontSize: 12,
    color: theme.colors.ink,
    fontWeight: "600",
  },
  footer: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    paddingTop: 10,
  },
  xpText: {
    fontSize: 13,
    fontWeight: "800",
    color: theme.colors.accent,
  },
  lockedText: {
    fontSize: 12,
    color: theme.colors.inkMuted,
    marginTop: 2,
  },
  completeBtn: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: theme.radius.pill,
  },
  completeBtnText: {
    color: "#FFFFFF",
    fontWeight: "800",
    fontSize: 13,
  },
  doneActions: {
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
  },
  secondaryBtn: {
    backgroundColor: theme.colors.surfaceAlt,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: theme.radius.pill,
  },
  secondaryBtnText: {
    color: theme.colors.ink,
    fontWeight: "700",
    fontSize: 12,
  },
  undoBtn: {
    backgroundColor: theme.colors.dangerSoft,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: theme.radius.pill,
  },
  undoBtnText: {
    fontSize: 13,
  },
  lockedBadge: {
    backgroundColor: theme.colors.surfaceAlt,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: theme.radius.pill,
  },
  lockedBadgeText: {
    color: theme.colors.inkMuted,
    fontWeight: "700",
    fontSize: 12,
  },
});
