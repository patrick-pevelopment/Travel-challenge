import { useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { fetchChapterRecap, fetchFeed, toggleReactionApi } from "../api/client";
import { ChapterRecapModal } from "../components/ChapterRecapModal";
import { PolaroidCard } from "../components/PolaroidCard";
import { QuestMapView } from "../components/QuestMapView";
import { getCachedJson, setCachedJson } from "../offline/db";
import { flushSyncQueue } from "../offline/syncManager";
import { useAppStore } from "../store/useAppStore";
import { theme } from "../theme";
import type { ChapterRecapOut, FeedEventOut } from "../types/api";
import { useBackHandler } from "../utils/backNavigation";

interface Props {
  campaignId: string;
}

export const FeedScreen: React.FC<Props> = ({ campaignId }) => {
  const queryClient = useQueryClient();
  const currentUserId = useAppStore((s) => s.user?.id || null);
  const [viewMode, setViewMode] = useState<"list" | "map">("list");
  const [focusedMapEventId, setFocusedMapEventId] = useState<string | null>(null);
  const [recapModalOpen, setRecapModalOpen] = useState(false);
  const [recapData, setRecapData] = useState<ChapterRecapOut | null>(null);
  const [recapLoading, setRecapLoading] = useState(false);

  const handleOpenChapterRecap = async (chapterId: string) => {
    setRecapModalOpen(true);
    setRecapLoading(true);
    setRecapData(null);
    try {
      const data = await fetchChapterRecap(campaignId, chapterId);
      setRecapData(data);
    } catch (err: any) {
      setRecapModalOpen(false);
      Alert.alert(
        "Hinweis",
        err?.response?.data?.detail || "Kapitel-Recap konnte nicht geladen werden."
      );
    } finally {
      setRecapLoading(false);
    }
  };

  const feedQuery = useQuery({
    queryKey: ["feed", campaignId],
    queryFn: async () => {
      try {
        const data = await fetchFeed(campaignId);
        await setCachedJson(`feed_${campaignId}`, data);
        return data;
      } catch (err) {
        const cached = await getCachedJson<FeedEventOut[]>(`feed_${campaignId}`);
        if (cached) return cached;
        throw err;
      }
    },
  });

  const geoPinCount = useMemo(
    () =>
      (feedQuery.data || []).filter(
        (ev) =>
          ev.event_type === "quest_completed" &&
          typeof ev.completed_lat === "number" &&
          typeof ev.completed_lng === "number"
      ).length,
    [feedQuery.data]
  );

  const handleToggleReaction = async (eventId: string, emoji: string) => {
    try {
      await toggleReactionApi(campaignId, eventId, emoji);
      await queryClient.invalidateQueries({ queryKey: ["feed", campaignId] });
    } catch {
      // ignore when offline
    }
  };

  const handleRefresh = async () => {
    await flushSyncQueue();
    await feedQuery.refetch();
  };

  const handleFocusOnMap = (event: FeedEventOut) => {
    setFocusedMapEventId(event.id);
    setViewMode("map");
  };

  useBackHandler(() => {
    if (viewMode === "map") {
      setFocusedMapEventId(null);
      setViewMode("list");
      return true;
    }
    return false;
  }, viewMode === "map");

  return (
    <View style={styles.container}>
      <View style={styles.modeToggleWrap}>
        <View style={styles.modeToggle}>
          <Pressable
            style={[styles.modeBtn, viewMode === "list" && styles.modeBtnActive]}
            onPress={() => setViewMode("list")}
          >
            <Text style={[styles.modeBtnText, viewMode === "list" && styles.modeBtnTextActive]}>
              📰 Liste
            </Text>
          </Pressable>
          <Pressable
            style={[styles.modeBtn, viewMode === "map" && styles.modeBtnActive]}
            onPress={() => setViewMode("map")}
          >
            <Text style={[styles.modeBtnText, viewMode === "map" && styles.modeBtnTextActive]}>
              🗺️ Karte{geoPinCount > 0 ? ` (${geoPinCount})` : ""}
            </Text>
          </Pressable>
        </View>
      </View>

      {viewMode === "map" ? (
        feedQuery.isLoading ? (
          <ActivityIndicator style={{ marginTop: 36 }} color={theme.colors.primary} />
        ) : (
          <QuestMapView
            events={feedQuery.data || []}
            focusedEventId={focusedMapEventId}
            onClearFocus={() => setFocusedMapEventId(null)}
            onToggleReaction={handleToggleReaction}
            onOpenChapterRecap={handleOpenChapterRecap}
            onSwitchToList={() => setViewMode("list")}
          />
        )
      ) : (
        <ScrollView
          style={styles.listScroll}
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl refreshing={feedQuery.isRefetching} onRefresh={handleRefresh} />
          }
        >
          {feedQuery.isLoading ? (
            <ActivityIndicator style={{ marginTop: 36 }} color={theme.colors.primary} />
          ) : (feedQuery.data || []).length === 0 ? (
            <View style={styles.empty}>
              <Text style={styles.emptyIcon}>📰</Text>
              <Text style={styles.emptyTitle}>Noch keine Neuigkeiten im Reise-Feed</Text>
              <Text style={styles.emptyDesc}>
                Hier erscheinen alle Gruppen-News zur Reise – abgeschlossene Quests, Polaroids, Level-Ups und eingelöster Loot.
              </Text>
            </View>
          ) : (
            (feedQuery.data || []).map((ev) => (
              <PolaroidCard
                key={ev.id}
                event={ev}
                onToggleReaction={handleToggleReaction}
                onOpenChapterRecap={handleOpenChapterRecap}
                onFocusOnMap={handleFocusOnMap}
              />
            ))
          )}
        </ScrollView>
      )}

      <ChapterRecapModal
        visible={recapModalOpen}
        recap={recapData}
        loading={recapLoading}
        currentUserId={currentUserId}
        onClose={() => setRecapModalOpen(false)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.bg },
  modeToggleWrap: {
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 8,
    backgroundColor: theme.colors.bg,
    borderBottomWidth: 1,
    borderColor: theme.colors.border,
  },
  modeToggle: {
    flexDirection: "row",
    backgroundColor: theme.colors.surfaceAlt,
    borderRadius: theme.radius.pill,
    padding: 3,
    gap: 4,
  },
  modeBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: theme.radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  modeBtnActive: {
    backgroundColor: theme.colors.surface,
    shadowColor: "#18222F",
    shadowOpacity: 0.08,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  modeBtnText: {
    fontSize: 13.5,
    fontWeight: "700",
    color: theme.colors.inkMuted,
  },
  modeBtnTextActive: {
    color: theme.colors.primary,
    fontWeight: "800",
  },
  listScroll: { flex: 1 },
  content: { padding: 14, paddingBottom: 32 },
  empty: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    padding: 28,
    alignItems: "center",
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  emptyIcon: { fontSize: 42, marginBottom: 8 },
  emptyTitle: { fontSize: 17, fontWeight: "800", color: theme.colors.ink },
  emptyDesc: {
    fontSize: 13.5,
    color: theme.colors.inkMuted,
    textAlign: "center",
    marginTop: 6,
  },
});
