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
  TextInput,
  View,
} from "react-native";
import {
  fetchFeed,
  fetchQuests,
  fetchQuestTypes,
  togglePinQuest,
  undoCompletionApi,
} from "../api/client";
import { CompleteQuestModal } from "../components/CompleteQuestModal";
import { ImageLightboxModal } from "../components/ImageLightboxModal";
import { QuestCard } from "../components/QuestCard";
import { getCachedJson, setCachedJson } from "../offline/db";
import { flushSyncQueue } from "../offline/syncManager";
import { useAppStore } from "../store/useAppStore";
import { theme } from "../theme";
import type { FeedEventOut, QuestOut } from "../types/api";

interface Props {
  campaignId: string;
}

type QuestStatusFilter = "open" | "closed";

const isClosedQuest = (q: QuestOut) => q.completed_by_me || q.is_locked_by_first_claim;

export const QuestsScreen: React.FC<Props> = ({ campaignId }) => {
  const queryClient = useQueryClient();
  const pendingSyncCount = useAppStore((s) => s.pendingSyncCount);

  const [statusFilter, setStatusFilter] = useState<QuestStatusFilter>("open");
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [selectedLocation, setSelectedLocation] = useState<string | null>(null);
  const [selectedType, setSelectedType] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const [modalQuest, setModalQuest] = useState<QuestOut | null>(null);
  const [modalMode, setModalMode] = useState<"complete" | "edit">("complete");
  const [lightboxState, setLightboxState] = useState<{
    uri: string;
    title: string;
    note?: string | null;
  } | null>(null);

  const typesQuery = useQuery({
    queryKey: ["quest-types"],
    queryFn: fetchQuestTypes,
  });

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

  const myCompletionByEventId = useMemo(() => {
    const map = new Map<string, FeedEventOut>();
    for (const ev of feedQuery.data || []) {
      if (ev.event_type === "quest_completed") {
        map.set(ev.id, ev);
      }
    }
    return map;
  }, [feedQuery.data]);

  const questsQuery = useQuery({
    queryKey: ["quests", campaignId],
    queryFn: async () => {
      try {
        const data = await fetchQuests(campaignId, {
          include_completed: true,
        });
        await setCachedJson(`quests_${campaignId}`, data);
        return data;
      } catch (err) {
        const cached = await getCachedJson<QuestOut[]>(`quests_${campaignId}`);
        if (cached) return cached;
        throw err;
      }
    },
  });

  const locations = useMemo(() => {
    const set = new Set<string>();
    (questsQuery.data || []).forEach((q) => {
      if (q.location_ref) set.add(q.location_ref);
    });
    return Array.from(set).sort();
  }, [questsQuery.data]);

  const baseFilteredQuests = useMemo(() => {
    const list = questsQuery.data || [];
    const s = search.trim().toLowerCase();
    return list.filter((q) => {
      if (pinnedOnly && !q.is_pinned) return false;
      if (selectedLocation && q.location_ref !== selectedLocation) return false;
      if (selectedType && !q.types.some((t) => t.id === selectedType)) return false;
      if (
        s &&
        !q.title.toLowerCase().includes(s) &&
        !(q.description || "").toLowerCase().includes(s) &&
        !(q.location_ref || "").toLowerCase().includes(s)
      ) {
        return false;
      }
      return true;
    });
  }, [questsQuery.data, pinnedOnly, selectedLocation, selectedType, search]);

  const { openQuests, closedQuests } = useMemo(() => {
    const open: QuestOut[] = [];
    const closed: QuestOut[] = [];
    for (const q of baseFilteredQuests) {
      if (isClosedQuest(q)) {
        closed.push(q);
      } else {
        open.push(q);
      }
    }
    return { openQuests: open, closedQuests: closed };
  }, [baseFilteredQuests]);

  const filteredQuests = statusFilter === "closed" ? closedQuests : openQuests;

  const refreshAll = async () => {
    await flushSyncQueue();
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["quests", campaignId] }),
      queryClient.invalidateQueries({ queryKey: ["feed", campaignId] }),
      queryClient.invalidateQueries({ queryKey: ["campaign", campaignId] }),
      queryClient.invalidateQueries({ queryKey: ["inventory", campaignId] }),
    ]);
  };

  const handleTogglePin = async (quest: QuestOut) => {
    try {
      await togglePinQuest(campaignId, quest.id, !quest.is_pinned);
      await queryClient.invalidateQueries({ queryKey: ["quests", campaignId] });
    } catch {
      Alert.alert("Hinweis", "Anpinnen ist aktuell nur online möglich.");
    }
  };

  const handleUndo = (quest: QuestOut) => {
    Alert.alert(
      "Abschluss rückgängig machen?",
      `Möchtest du „${quest.title}“ wirklich wieder öffnen? Die erhaltenen XP werden neu berechnet.`,
      [
        { text: "Abbrechen", style: "cancel" },
        {
          text: "Rückgängig",
          style: "destructive",
          onPress: async () => {
            await undoCompletionApi(campaignId, quest.id);
            await refreshAll();
          },
        },
      ]
    );
  };

  return (
    <View style={styles.container}>
      {pendingSyncCount > 0 && (
        <Pressable style={styles.syncBanner} onPress={refreshAll}>
          <Text style={styles.syncBannerText}>
            📡 {pendingSyncCount} Offline-Abschluss(e) warten auf Sync – tippen zum Synchronisieren
          </Text>
        </Pressable>
      )}

      {/* Status Quick Filter: Open vs. Completed/Closed */}
      <View style={styles.segmentedControl}>
        <Pressable
          style={[styles.segmentBtn, statusFilter === "open" && styles.segmentBtnActive]}
          onPress={() => setStatusFilter("open")}
        >
          <Text style={[styles.segmentText, statusFilter === "open" && styles.segmentTextActive]}>
            Offen ({openQuests.length})
          </Text>
        </Pressable>

        <Pressable
          style={[styles.segmentBtn, statusFilter === "closed" && styles.segmentBtnActive]}
          onPress={() => setStatusFilter("closed")}
        >
          <Text style={[styles.segmentText, statusFilter === "closed" && styles.segmentTextActive]}>
            ✓ Abgeschlossen ({closedQuests.length})
          </Text>
        </Pressable>
      </View>

      <TextInput
        style={styles.searchInput}
        placeholder="Quests durchsuchen..."
        placeholderTextColor={theme.colors.inkMuted}
        value={search}
        onChangeText={setSearch}
      />

      {/* Quick Filter Chips: Pinned, Locations & Types */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.chipScroll}
        contentContainerStyle={{ gap: 6 }}
      >
        <Pressable
          style={[styles.smallChip, pinnedOnly && styles.smallChipPinnedActive]}
          onPress={() => setPinnedOnly((v) => !v)}
        >
          <Text style={[styles.smallChipText, pinnedOnly && styles.smallChipTextActive]}>
            📌 Gepinnt
          </Text>
        </Pressable>
        <Pressable
          style={[styles.smallChip, !selectedLocation && styles.smallChipActive]}
          onPress={() => setSelectedLocation(null)}
        >
          <Text style={[styles.smallChipText, !selectedLocation && styles.smallChipTextActive]}>
            Alle Orte
          </Text>
        </Pressable>
        {locations.map((loc) => (
          <Pressable
            key={loc}
            style={[styles.smallChip, selectedLocation === loc && styles.smallChipActive]}
            onPress={() => setSelectedLocation(selectedLocation === loc ? null : loc)}
          >
            <Text
              style={[styles.smallChipText, selectedLocation === loc && styles.smallChipTextActive]}
            >
              📍 {loc}
            </Text>
          </Pressable>
        ))}
        {(typesQuery.data || []).map((t) => (
          <Pressable
            key={t.id}
            style={[styles.smallChip, selectedType === t.id && styles.smallChipActive]}
            onPress={() => setSelectedType(selectedType === t.id ? null : t.id)}
          >
            <Text
              style={[styles.smallChipText, selectedType === t.id && styles.smallChipTextActive]}
            >
              {t.icon} {t.name}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      <ScrollView
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl refreshing={questsQuery.isRefetching} onRefresh={refreshAll} />
        }
      >
        {questsQuery.isLoading ? (
          <ActivityIndicator style={{ marginTop: 32 }} color={theme.colors.primary} />
        ) : filteredQuests.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>
              {statusFilter === "closed"
                ? "Noch keine abgeschlossenen Quests für diesen Filter."
                : "Keine offenen Quests für diesen Filter. 🎉"}
            </Text>
          </View>
        ) : (
          filteredQuests.map((q) => {
            const myCompletion = q.my_completion_event_id
              ? myCompletionByEventId.get(q.my_completion_event_id)
              : undefined;
            const polaroidUri = myCompletion?.polaroid_url || myCompletion?.original_local_uri || null;
            return (
              <QuestCard
                key={q.id}
                quest={q}
                polaroidUri={polaroidUri}
                onTogglePin={handleTogglePin}
                onPressComplete={(quest) => {
                  setModalMode("complete");
                  setModalQuest(quest);
                }}
                onPressEdit={(quest) => {
                  setModalMode("edit");
                  setModalQuest(quest);
                }}
                onPressUndo={handleUndo}
                onPressPhoto={(quest, uri) => {
                  setLightboxState({
                    uri,
                    title: quest.title,
                    note: myCompletion?.note,
                  });
                }}
              />
            );
          })
        )}
      </ScrollView>

      <CompleteQuestModal
        visible={modalQuest !== null}
        campaignId={campaignId}
        quest={modalQuest}
        mode={modalMode}
        initialNote={
          modalQuest?.my_completion_event_id
            ? myCompletionByEventId.get(modalQuest.my_completion_event_id)?.note
            : null
        }
        initialPolaroidUrl={
          modalQuest?.my_completion_event_id
            ? myCompletionByEventId.get(modalQuest.my_completion_event_id)?.polaroid_url ||
              myCompletionByEventId.get(modalQuest.my_completion_event_id)?.original_local_uri
            : null
        }
        onClose={() => setModalQuest(null)}
        onSuccess={(res, queuedOffline) => {
          if (queuedOffline) {
            Alert.alert(
              "Offline gespeichert 📡",
              "Kein Netz – dein Abschluss inkl. Polaroid liegt in der Sync-Queue und wird automatisch hochgeladen."
            );
          } else if (res?.leveled_up) {
            const lootNames = res.awarded_loot.map((l) => l.loot_title_snapshot).join(", ");
            Alert.alert(
              `Level ${res.new_level} erreicht! 🎉`,
              lootNames
                ? `Neuer Loot im Inventar: ${lootNames}`
                : "Stark gemacht – weiter so!"
            );
          } else if (res?.was_late_first_claim) {
            Alert.alert(
              "Als Erinnerung gespeichert 📷",
              "Jemand war bei dieser First-Claim-Quest schneller – dein Polaroid wurde aber im Feed verewigt!"
            );
          }
          refreshAll();
        }}
      />

      <ImageLightboxModal
        visible={lightboxState !== null}
        imageUri={lightboxState?.uri ?? null}
        title={lightboxState?.title}
        note={lightboxState?.note}
        onClose={() => setLightboxState(null)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.bg, paddingHorizontal: 14, paddingTop: 10 },
  syncBanner: {
    backgroundColor: theme.colors.goldSoft,
    padding: 10,
    borderRadius: theme.radius.sm,
    marginBottom: 8,
  },
  syncBannerText: { color: theme.colors.gold, fontWeight: "700", fontSize: 12.5 },
  searchInput: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 9,
    color: theme.colors.ink,
    marginBottom: 8,
  },
  segmentedControl: {
    flexDirection: "row",
    backgroundColor: theme.colors.surfaceAlt,
    borderRadius: theme.radius.pill,
    padding: 3,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: theme.radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  segmentBtnActive: {
    backgroundColor: theme.colors.ink,
  },
  segmentText: {
    fontSize: 13,
    fontWeight: "800",
    color: theme.colors.inkMuted,
  },
  segmentTextActive: {
    color: "#FFFFFF",
  },
  chipScroll: { maxHeight: 38, marginBottom: 10 },
  smallChip: {
    backgroundColor: theme.colors.surfaceAlt,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: theme.radius.pill,
    justifyContent: "center",
  },
  smallChipActive: { backgroundColor: theme.colors.primary },
  smallChipPinnedActive: { backgroundColor: theme.colors.ink },
  smallChipText: { fontSize: 12, fontWeight: "700", color: theme.colors.ink },
  smallChipTextActive: { color: "#FFFFFF" },
  list: { paddingBottom: 30 },
  empty: { padding: 32, alignItems: "center" },
  emptyText: { color: theme.colors.inkMuted, fontWeight: "600" },
});
