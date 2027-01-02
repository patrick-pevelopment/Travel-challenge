import React from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { formatStepsNumber } from "../services/stepTracker";
import { theme } from "../theme";
import type { QuestOut } from "../types/api";

interface Props {
  quest: QuestOut;
  polaroidUri?: string | null;
  updatingProgress?: boolean;
  onTogglePin: (quest: QuestOut) => void;
  onPressComplete: (quest: QuestOut) => void;
  onPressProgress?: (quest: QuestOut, delta: number) => void;
  onPressSyncSteps?: (quest: QuestOut) => void;
  onPressEdit?: (quest: QuestOut) => void;
  onPressUndo?: (quest: QuestOut) => void;
  onPressPhoto?: (quest: QuestOut, uri: string) => void;
}

export const QuestCard: React.FC<Props> = ({
  quest,
  polaroidUri,
  updatingProgress = false,
  onTogglePin,
  onPressComplete,
  onPressProgress,
  onPressSyncSteps,
  onPressEdit,
  onPressUndo,
  onPressPhoto,
}) => {
  const isFirstClaim = quest.max_claims === 1;
  const hasPerk = quest.potential_perk_multiplier > 1;
  const isChapterCompleted = quest.chapter_status === "COMPLETED";
  const isChapterLocked = quest.chapter_status === "LOCKED";
  const isChapterDisabled = Boolean(quest.is_disabled_by_chapter) || isChapterCompleted || isChapterLocked;
  const targetCount = Math.max(1, quest.target_count || 1);
  const isStepQuest = Boolean(quest.step_goal_mode);
  const isProgressQuest = targetCount > 1 || isStepQuest;
  const currentProgress = quest.completed_by_me
    ? targetCount
    : Math.max(0, Math.min(targetCount, quest.my_progress || 0));
  const progressPct = Math.round((currentProgress / targetCount) * 100);
  const isFinalStep = !isStepQuest && isProgressQuest && currentProgress >= targetCount - 1;
  const isStepReady = isStepQuest && currentProgress >= targetCount;

  return (
    <View
      style={[
        styles.card,
        quest.is_pinned && styles.cardPinned,
        quest.completed_by_me && styles.cardDone,
        (quest.is_locked_by_first_claim || isChapterDisabled) && styles.cardLocked,
      ]}
    >
      <View style={styles.topRow}>
        <View style={styles.badgesRow}>
          {quest.chapter_title ? (
            <View
              style={[
                styles.chapterChip,
                isChapterCompleted && styles.chapterChipDone,
                isChapterLocked && styles.chapterChipLocked,
              ]}
            >
              <Text
                style={[
                  styles.chapterChipText,
                  isChapterCompleted && styles.chapterChipTextDone,
                  isChapterLocked && styles.chapterChipTextLocked,
                ]}
              >
                {isChapterCompleted ? "✓ " : isChapterLocked ? "🔒 " : "📖 "}
                {quest.chapter_title}
              </Text>
            </View>
          ) : null}
          {quest.location_ref ? (
            <View style={styles.locationChip}>
              <Text style={styles.locationText}>{quest.location_ref}</Text>
            </View>
          ) : null}
          {isFirstClaim ? (
            <View style={styles.firstClaimChip}>
              <Text style={styles.firstClaimText}>First-Claim</Text>
            </View>
          ) : null}
          {quest.is_coop ? (
            <View style={styles.coopChip}>
              <Text style={styles.coopText}>Co-op Boss</Text>
            </View>
          ) : null}
          {isStepQuest ? (
            <View style={styles.stepChip}>
              <Text style={styles.stepChipText}>
                👟 {quest.step_goal_mode === "daily" ? "Tagesziel" : "Reiseziel"} ·{" "}
                {formatStepsNumber(targetCount)}
              </Text>
            </View>
          ) : isProgressQuest ? (
            <View style={styles.progressChip}>
              <Text style={styles.progressChipText}>
                {targetCount}× {quest.progress_unit || "Zähler"}
              </Text>
            </View>
          ) : null}
        </View>

        <Pressable onPress={() => onTogglePin(quest)} hitSlop={8} style={styles.pinBtn}>
          <Text style={styles.pinText}>{quest.is_pinned ? "📌" : "📍"}</Text>
        </Pressable>
      </View>

      <Text style={styles.title}>{quest.title}</Text>
      {quest.description ? <Text style={styles.desc}>{quest.description}</Text> : null}

      {isProgressQuest ? (
        <View style={styles.progressBox}>
          <View style={styles.progressHeader}>
            <Text style={styles.progressLabel}>
              {quest.completed_by_me
                ? "✓ Ziel erreicht"
                : currentProgress >= targetCount
                  ? "Ziel erreicht – bereit zum Abschließen!"
                  : "Fortschritt"}
            </Text>
            <Text style={styles.progressCount}>
              {isStepQuest ? formatStepsNumber(currentProgress) : currentProgress} /{" "}
              {isStepQuest ? formatStepsNumber(targetCount) : targetCount}
              {quest.progress_unit ? ` ${quest.progress_unit}` : ""} ({progressPct}%)
            </Text>
          </View>
          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                { width: `${progressPct}%` },
                (quest.completed_by_me || currentProgress >= targetCount) &&
                  styles.progressFillDone,
              ]}
            />
          </View>
        </View>
      ) : null}

      {quest.completed_by_me && polaroidUri ? (
        <Pressable
          style={styles.polaroidPreview}
          onPress={() => onPressPhoto?.(quest, polaroidUri)}
        >
          <Image source={{ uri: polaroidUri }} style={styles.polaroidThumb} resizeMode="cover" />
          <Text style={styles.polaroidCaption}>Dein Polaroid antippen zum Anzeigen</Text>
        </Pressable>
      ) : null}

      <View style={styles.typesRow}>
        {quest.types.map((t) => (
          <View key={t.id} style={styles.typePill}>
            <Text style={styles.typeText}>{t.name}</Text>
          </View>
        ))}
      </View>

      <View style={styles.footer}>
        <View>
          <Text style={styles.xpText}>
            +{quest.potential_xp_for_me || quest.base_xp} XP
            {hasPerk ? ` (${Math.round((quest.potential_perk_multiplier - 1) * 100)}% Perk)` : ""}
          </Text>
          {quest.is_locked_by_first_claim && quest.claimed_by ? (
            <Text style={styles.lockedText}>
              Gesichert von {quest.claimed_by.character_name}
            </Text>
          ) : null}
        </View>

        {isChapterDisabled ? (
          <View style={styles.lockedBadge}>
            <Text style={styles.lockedBadgeText}>
              {isChapterCompleted
                ? quest.completed_by_me
                  ? "✓ Kapitel beendet"
                  : "Kapitel beendet"
                : "Kapitel gesperrt"}
            </Text>
          </View>
        ) : quest.completed_by_me ? (
          <View style={styles.doneActions}>
            {onPressEdit && (
              <Pressable style={styles.secondaryBtn} onPress={() => onPressEdit(quest)}>
                <Text style={styles.secondaryBtnText}>Bearbeiten</Text>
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
        ) : isStepQuest ? (
          isStepReady ? (
            <Pressable style={styles.completeBtn} onPress={() => onPressComplete(quest)}>
              <Text style={styles.completeBtnText}>Abschließen</Text>
            </Pressable>
          ) : (
            <Pressable
              style={styles.stepSyncBtn}
              onPress={() => onPressSyncSteps?.(quest)}
            >
              <Text style={styles.completeBtnText}>👟 Schritte syncen</Text>
            </Pressable>
          )
        ) : isProgressQuest ? (
          <View style={styles.progressActions}>
            {currentProgress > 0 && onPressProgress ? (
              <Pressable
                style={[styles.stepMinusBtn, updatingProgress && styles.btnDisabled]}
                disabled={updatingProgress}
                onPress={() => onPressProgress(quest, -1)}
              >
                <Text style={styles.stepMinusText}>−1</Text>
              </Pressable>
            ) : null}
            {isFinalStep ? (
              <Pressable
                style={[styles.completeBtn, updatingProgress && styles.btnDisabled]}
                disabled={updatingProgress}
                onPress={() => onPressComplete(quest)}
              >
                <Text style={styles.completeBtnText}>
                  {currentProgress >= targetCount ? "Abschließen" : "+1 & Abschließen"}
                </Text>
              </Pressable>
            ) : (
              <Pressable
                style={[styles.progressPlusBtn, updatingProgress && styles.btnDisabled]}
                disabled={updatingProgress}
                onPress={() => onPressProgress?.(quest, 1)}
              >
                <Text style={styles.completeBtnText}>
                  +1 ({currentProgress + 1}/{targetCount})
                </Text>
              </Pressable>
            )}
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
  chapterChip: {
    backgroundColor: "#E8F5F0",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: theme.radius.pill,
  },
  chapterChipDone: {
    backgroundColor: "#E2E8F0",
  },
  chapterChipLocked: {
    backgroundColor: "#EFECE6",
  },
  chapterChipText: {
    fontSize: 11,
    fontWeight: "800",
    color: theme.colors.accent,
  },
  chapterChipTextDone: {
    color: theme.colors.inkMuted,
  },
  chapterChipTextLocked: {
    color: theme.colors.inkMuted,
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
  stepChip: {
    backgroundColor: theme.colors.accentSoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: theme.radius.pill,
  },
  stepChipText: {
    fontSize: 11,
    fontWeight: "800",
    color: theme.colors.accent,
  },
  stepSyncBtn: {
    backgroundColor: theme.colors.accent,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: theme.radius.sm,
  },
  coopText: {
    fontSize: 11,
    fontWeight: "800",
    color: theme.colors.coop,
  },
  progressChip: {
    backgroundColor: theme.colors.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: theme.radius.pill,
  },
  progressChipText: {
    fontSize: 11,
    fontWeight: "800",
    color: theme.colors.primary,
  },
  progressBox: {
    backgroundColor: theme.colors.bg,
    borderRadius: theme.radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
    marginBottom: 10,
  },
  progressHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
    gap: 8,
  },
  progressLabel: {
    fontSize: 11.5,
    fontWeight: "700",
    color: theme.colors.inkMuted,
  },
  progressCount: {
    fontSize: 12,
    fontWeight: "800",
    color: theme.colors.ink,
  },
  progressTrack: {
    height: 9,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surfaceAlt,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.primary,
  },
  progressFillDone: {
    backgroundColor: theme.colors.accent,
  },
  progressActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  stepMinusBtn: {
    backgroundColor: theme.colors.surfaceAlt,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  stepMinusText: {
    color: theme.colors.ink,
    fontWeight: "800",
    fontSize: 13,
  },
  progressPlusBtn: {
    backgroundColor: theme.colors.accent,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: theme.radius.pill,
  },
  btnDisabled: {
    opacity: 0.6,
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
