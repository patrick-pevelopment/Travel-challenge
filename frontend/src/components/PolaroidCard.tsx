import React, { useEffect, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { theme } from "../theme";
import type { FeedEventOut } from "../types/api";
import { AvatarBadge } from "./AvatarBadge";
import { ImageLightboxModal } from "./ImageLightboxModal";

const QUICK_EMOJIS = ["🔥", "😂", "👏", "❤️"];

interface Props {
  event: FeedEventOut;
  onToggleReaction: (eventId: string, emoji: string) => void;
  onOpenChapterRecap?: (chapterId: string) => void;
  onFocusOnMap?: (event: FeedEventOut) => void;
}

function formatTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleString("de-DE", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export const PolaroidCard: React.FC<Props> = ({
  event,
  onToggleReaction,
  onOpenChapterRecap,
  onFocusOnMap,
}) => {
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [imageLoadFailed, setImageLoadFailed] = useState(false);

  const imageUri = event.polaroid_url || event.original_local_uri;

  useEffect(() => {
    setImageLoadFailed(false);
  }, [imageUri]);

  // System Events (Chapter Completed, Level-Up, Loot Redeemed, Member Joined)
  if (event.event_type === "chapter_completed") {
    return (
      <View style={styles.chapterEventCard}>
        <View style={styles.chapterEventTop}>
          <Text style={styles.systemIcon}>🏁</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.chapterEventKicker}>
              KAPITEL ABGESCHLOSSEN · {formatTime(event.synced_at)}
            </Text>
            {event.chapter_title ? (
              <Text style={styles.chapterEventTitle}>{event.chapter_title}</Text>
            ) : null}
          </View>
        </View>
        {event.note ? <Text style={styles.chapterEventBody}>{event.note}</Text> : null}
        {event.chapter_id && onOpenChapterRecap ? (
          <Pressable
            style={styles.chapterRecapBtn}
            onPress={() => onOpenChapterRecap(event.chapter_id!)}
          >
            <Text style={styles.chapterRecapBtnText}>🏆 Statistik & Gruppen-Leaderboard ansehen</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  if (event.event_type !== "quest_completed" && event.event_type !== "loot_redeemed") {
    const icon = event.event_type === "level_up" ? "⬆️" : "👋";

    return (
      <View style={styles.systemCard}>
        <Text style={styles.systemIcon}>{icon}</Text>
        <View style={{ flex: 1 }}>
          <Text style={styles.systemTitle}>
            {event.character_name} · {formatTime(event.synced_at)}
          </Text>
          <Text style={styles.systemBody}>{event.note}</Text>
        </View>
      </View>
    );
  }

  const isLootRedemption = event.event_type === "loot_redeemed";
  const cardTitle = isLootRedemption
    ? event.loot_title
      ? `${event.loot_icon ? `${event.loot_icon} ` : "🎁 "}${event.loot_title}`
      : event.note || "🎁 Loot eingelöst"
    : event.quest_title || "Quest abgeschlossen";
  const displayNote =
    isLootRedemption && !event.loot_title ? null : event.note;

  const reactionsByEmoji = new Map(event.reactions.map((r) => [r.emoji, r]));

  return (
    <View
      style={[
        styles.card,
        imageUri ? styles.polaroidFrame : null,
        isLootRedemption ? styles.lootCardAccent : null,
      ]}
    >
      <View style={styles.header}>
        <AvatarBadge
          name={event.character_name}
          level={event.user_level}
          frameColor={event.frame_color}
          classIcon={event.class_icon}
          avatarConfig={event.avatar_config}
          size={42}
        />
        <View style={styles.headerMeta}>
          <Text style={styles.author}>{event.character_name}</Text>
          <Text style={styles.timestamp}>{formatTime(event.synced_at)}</Text>
        </View>
        <View style={styles.badgesCol}>
          {isLootRedemption ? (
            <>
              <View style={styles.lootBadge}>
                <Text style={styles.lootBadgeText}>🎁 Loot eingelöst</Text>
              </View>
              {event.loot_xp_cost && event.loot_xp_cost > 0 ? (
                <View style={styles.memoryBadge}>
                  <Text style={styles.memoryText}>{event.loot_xp_cost} XP</Text>
                </View>
              ) : null}
            </>
          ) : (
            <>
              {event.xp_awarded > 0 && (
                <View style={styles.xpBadge}>
                  <Text style={styles.xpBadgeText}>+{event.xp_awarded} XP</Text>
                </View>
              )}
              {event.is_first_claim_winner && (
                <View style={styles.firstClaimBadge}>
                  <Text style={styles.firstClaimText}>First-Claim</Text>
                </View>
              )}
              {event.is_late_first_claim && (
                <View style={styles.memoryBadge}>
                  <Text style={styles.memoryText}>Erinnerung</Text>
                </View>
              )}
            </>
          )}
        </View>
      </View>

      {imageUri ? (
        imageLoadFailed ? (
          <View style={styles.photoFallback}>
            <Text style={styles.photoFallbackText}>
              Foto konnte nicht geladen werden – zum Aktualisieren nach unten ziehen
            </Text>
          </View>
        ) : (
          <Pressable
            style={styles.photoWrapper}
            onPress={() => setLightboxOpen(true)}
            accessibilityLabel="Polaroid vergrößern"
          >
            <Image
              source={{ uri: imageUri }}
              style={styles.photo}
              resizeMode="cover"
              onError={() => setImageLoadFailed(true)}
            />
          </Pressable>
        )
      ) : null}

      <ImageLightboxModal
        visible={lightboxOpen}
        imageUri={imageUri || null}
        title={cardTitle}
        subtitle={`${event.character_name} · ${formatTime(event.synced_at)}`}
        note={displayNote}
        onClose={() => setLightboxOpen(false)}
      />

      <View style={styles.body}>
        <Text style={styles.questTitle}>{cardTitle}</Text>

        {isLootRedemption && event.loot_description ? (
          <Text style={styles.lootDesc}>{event.loot_description}</Text>
        ) : null}

        {!isLootRedemption && (event.quest_types.length > 0 || (event.applied_perk_multiplier && event.applied_perk_multiplier > 1)) ? (
          <View style={styles.typeRow}>
            {event.quest_types.map((t) => (
              <View key={t.id} style={styles.typePill}>
                <Text style={styles.typePillText}>{t.name}</Text>
              </View>
            ))}
            {event.applied_perk_multiplier && event.applied_perk_multiplier > 1 ? (
              <View style={styles.perkPill}>
                <Text style={styles.perkPillText}>
                  {Math.round((event.applied_perk_multiplier - 1) * 100)}% Klassen-Perk
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {displayNote ? <Text style={styles.note}>„{displayNote}“</Text> : null}

        {!isLootRedemption &&
        typeof event.completed_lat === "number" &&
        typeof event.completed_lng === "number" &&
        onFocusOnMap ? (
          <Pressable
            style={styles.mapJumpBtn}
            onPress={() => onFocusOnMap(event)}
          >
            <Text style={styles.mapJumpBtnText}>📍 Auf der Karte anzeigen</Text>
          </Pressable>
        ) : null}

        <View style={styles.reactionBar}>
          {QUICK_EMOJIS.map((emoji) => {
            const existing = reactionsByEmoji.get(emoji);
            const active = existing?.reacted_by_me ?? false;
            return (
              <Pressable
                key={emoji}
                onPress={() => onToggleReaction(event.id, emoji)}
                style={[styles.reactionBtn, active && styles.reactionBtnActive]}
              >
                <Text style={styles.reactionText}>
                  {emoji} {existing && existing.count > 0 ? existing.count : ""}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: theme.colors.polaroidBg,
    borderRadius: theme.radius.md,
    padding: 14,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: theme.colors.border,
    shadowColor: "#18222F",
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  polaroidFrame: {
    paddingBottom: 18,
  },
  lootCardAccent: {
    borderColor: theme.colors.gold,
    borderWidth: 1.5,
  },
  lootBadge: {
    backgroundColor: theme.colors.goldSoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: theme.radius.pill,
  },
  lootBadgeText: {
    color: theme.colors.gold,
    fontWeight: "800",
    fontSize: 12,
  },
  mapJumpBtn: {
    alignSelf: "flex-start",
    backgroundColor: theme.colors.accentSoft,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: theme.radius.pill,
    marginTop: 4,
  },
  mapJumpBtnText: {
    color: theme.colors.accent,
    fontWeight: "700",
    fontSize: 12,
  },
  lootDesc: {
    fontSize: 13,
    color: theme.colors.inkMuted,
    lineHeight: 18,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 10,
  },
  headerMeta: {
    flex: 1,
    marginLeft: 10,
  },
  author: {
    fontSize: 15,
    fontWeight: "700",
    color: theme.colors.ink,
  },
  timestamp: {
    fontSize: 12,
    color: theme.colors.inkMuted,
  },
  badgesCol: {
    alignItems: "flex-end",
    gap: 4,
  },
  xpBadge: {
    backgroundColor: theme.colors.accentSoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: theme.radius.pill,
  },
  xpBadgeText: {
    color: theme.colors.accent,
    fontWeight: "800",
    fontSize: 12,
  },
  firstClaimBadge: {
    backgroundColor: theme.colors.goldSoft,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: theme.radius.pill,
  },
  firstClaimText: {
    color: theme.colors.gold,
    fontWeight: "700",
    fontSize: 11,
  },
  memoryBadge: {
    backgroundColor: theme.colors.surfaceAlt,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: theme.radius.pill,
  },
  memoryText: {
    color: theme.colors.inkMuted,
    fontWeight: "600",
    fontSize: 11,
  },
  photoWrapper: {
    borderRadius: theme.radius.sm,
    overflow: "hidden",
    backgroundColor: "#EAE4D8",
    marginBottom: 12,
  },
  photo: {
    width: "100%",
    aspectRatio: 4 / 3,
  },
  photoFallback: {
    borderRadius: theme.radius.sm,
    backgroundColor: "#EAE4D8",
    paddingVertical: 28,
    paddingHorizontal: 16,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  photoFallbackText: {
    color: theme.colors.inkMuted,
    fontSize: 12.5,
    fontWeight: "600",
    textAlign: "center",
  },
  body: {
    gap: 8,
  },
  questTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: theme.colors.ink,
  },
  typeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  typePill: {
    backgroundColor: theme.colors.surfaceAlt,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: theme.radius.pill,
  },
  typePillText: {
    fontSize: 12,
    color: theme.colors.ink,
    fontWeight: "600",
  },
  perkPill: {
    backgroundColor: theme.colors.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: theme.radius.pill,
  },
  perkPillText: {
    fontSize: 12,
    color: theme.colors.primary,
    fontWeight: "700",
  },
  note: {
    fontSize: 15,
    fontStyle: "italic",
    color: theme.colors.ink,
    lineHeight: 21,
  },
  reactionBar: {
    flexDirection: "row",
    gap: 8,
    marginTop: 4,
  },
  reactionBtn: {
    backgroundColor: theme.colors.surfaceAlt,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    borderColor: "transparent",
  },
  reactionBtnActive: {
    backgroundColor: theme.colors.primarySoft,
    borderColor: theme.colors.primary,
  },
  reactionText: {
    fontSize: 13,
    fontWeight: "600",
    color: theme.colors.ink,
  },
  systemCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.colors.surfaceAlt,
    borderRadius: theme.radius.md,
    padding: 12,
    marginBottom: 10,
    gap: 10,
  },
  systemIcon: {
    fontSize: 22,
  },
  systemTitle: {
    fontSize: 12,
    fontWeight: "700",
    color: theme.colors.inkMuted,
  },
  systemBody: {
    fontSize: 14,
    fontWeight: "600",
    color: theme.colors.ink,
  },
  chapterEventCard: {
    backgroundColor: "#FFF9EA",
    borderRadius: theme.radius.md,
    borderWidth: 1.5,
    borderColor: theme.colors.gold,
    padding: 14,
    marginBottom: 12,
    gap: 8,
  },
  chapterEventTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  chapterEventKicker: {
    fontSize: 11,
    fontWeight: "800",
    color: theme.colors.gold,
    letterSpacing: 0.4,
  },
  chapterEventTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: theme.colors.ink,
  },
  chapterEventBody: {
    fontSize: 13.5,
    color: theme.colors.ink,
    lineHeight: 19,
  },
  chapterRecapBtn: {
    backgroundColor: theme.colors.ink,
    borderRadius: theme.radius.pill,
    paddingVertical: 9,
    paddingHorizontal: 14,
    alignItems: "center",
    alignSelf: "flex-start",
  },
  chapterRecapBtnText: {
    color: "#FFFFFF",
    fontSize: 12.5,
    fontWeight: "800",
  },
});
