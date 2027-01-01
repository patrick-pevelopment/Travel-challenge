import { useQuery, useQueryClient } from "@tanstack/react-query";
import React from "react";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { fetchFeed, toggleReactionApi } from "../api/client";
import { PolaroidCard } from "../components/PolaroidCard";
import { getCachedJson, setCachedJson } from "../offline/db";
import { flushSyncQueue } from "../offline/syncManager";
import { theme } from "../theme";
import type { FeedEventOut } from "../types/api";

interface Props {
  campaignId: string;
}

export const FeedScreen: React.FC<Props> = ({ campaignId }) => {
  const queryClient = useQueryClient();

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

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl refreshing={feedQuery.isRefetching} onRefresh={handleRefresh} />
      }
    >
      {feedQuery.isLoading ? (
        <ActivityIndicator style={{ marginTop: 36 }} color={theme.colors.primary} />
      ) : (feedQuery.data || []).length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyIcon}>📸</Text>
          <Text style={styles.emptyTitle}>Noch keine Polaroids im Feed</Text>
          <Text style={styles.emptyDesc}>
            Schließe deine erste Quest ab – mit oder ohne Foto – um das gemeinsame Reise-Tagebuch zu füllen!
          </Text>
        </View>
      ) : (
        (feedQuery.data || []).map((ev) => (
          <PolaroidCard
            key={ev.id}
            event={ev}
            onToggleReaction={handleToggleReaction}
          />
        ))
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.bg },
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
