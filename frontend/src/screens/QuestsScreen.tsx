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
  completeChapterApi,
  fetchCampaignDetail,
  fetchChapterRecap,
  fetchFeed,
  fetchQuests,
  fetchQuestTypes,
  fetchStepSummary,
  togglePinQuest,
  undoCompletionApi,
  updateQuestProgressApi,
} from "../api/client";
import { ChapterRecapModal } from "../components/ChapterRecapModal";
import { CompleteQuestModal } from "../components/CompleteQuestModal";
import { ImageLightboxModal } from "../components/ImageLightboxModal";
import { QuestCard } from "../components/QuestCard";
import {
  DEFAULT_QUEST_FILTERS,
  GENERAL_LOCATION_KEY,
  LocationFilterOption,
  QuestFilterBar,
  QuestFilterState,
  SpecialFilterAvailability,
  TypeFilterOption,
} from "../components/QuestFilterBar";
import { StepSyncModal } from "../components/StepSyncModal";
import { getCachedJson, setCachedJson } from "../offline/db";
import { flushSyncQueue } from "../offline/syncManager";
import { formatStepsNumber, getLocalDateKey } from "../services/stepTracker";
import { useAppStore } from "../store/useAppStore";
import { theme } from "../theme";
import type { ChapterOut, ChapterRecapOut, FeedEventOut, QuestOut } from "../types/api";

interface Props {
  campaignId: string;
}

type QuestStatusFilter = "open" | "closed";

const isClosedQuest = (q: QuestOut) => q.completed_by_me || q.is_locked_by_first_claim;

export const QuestsScreen: React.FC<Props> = ({ campaignId }) => {
  const queryClient = useQueryClient();
  const pendingSyncCount = useAppStore((s) => s.pendingSyncCount);

  const [statusFilter, setStatusFilter] = useState<QuestStatusFilter>("open");
  const [selectedChapterFilter, setSelectedChapterFilter] = useState<string>("current");
  const [filters, setFilters] = useState<QuestFilterState>(DEFAULT_QUEST_FILTERS);
  const [search, setSearch] = useState("");

  const [recapModalOpen, setRecapModalOpen] = useState(false);
  const [recapData, setRecapData] = useState<ChapterRecapOut | null>(null);
  const [recapLoading, setRecapLoading] = useState(false);
  const [completingChapter, setCompletingChapter] = useState(false);

  const [modalQuest, setModalQuest] = useState<QuestOut | null>(null);
  const [modalMode, setModalMode] = useState<"complete" | "edit">("complete");
  const [updatingProgressId, setUpdatingProgressId] = useState<string | null>(null);
  const [stepModalOpen, setStepModalOpen] = useState(false);
  const [lightboxState, setLightboxState] = useState<{
    uri: string;
    title: string;
    note?: string | null;
  } | null>(null);

  const campaignQuery = useQuery({
    queryKey: ["campaign", campaignId],
    queryFn: () => fetchCampaignDetail(campaignId),
  });

  const typesQuery = useQuery({
    queryKey: ["quest-types"],
    queryFn: fetchQuestTypes,
  });

  const stepSummaryQuery = useQuery({
    queryKey: ["step-summary", campaignId],
    queryFn: () => fetchStepSummary(campaignId, getLocalDateKey()),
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

  const chapters = useMemo(
    () =>
      [...(campaignQuery.data?.chapters || [])].sort((a, b) => a.order_index - b.order_index),
    [campaignQuery.data?.chapters]
  );
  const hasChapters = chapters.length > 0;
  const activeChapter = useMemo(
    () => chapters.find((c) => c.status === "ACTIVE") || null,
    [chapters]
  );
  const focusedChapter: ChapterOut | null = useMemo(() => {
    if (!hasChapters) return null;
    if (selectedChapterFilter === "current") return activeChapter;
    if (selectedChapterFilter === "global" || selectedChapterFilter === "all") return null;
    return chapters.find((c) => c.id === selectedChapterFilter) || null;
  }, [hasChapters, selectedChapterFilter, activeChapter, chapters]);

  const isAdmin = campaignQuery.data?.my_membership.role === "ADMIN";
  const myUserId = campaignQuery.data?.my_membership.user_id || null;

  const openChapterRecap = async (chapterId: string) => {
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

  const handleCompleteChapter = (chapter: ChapterOut) => {
    Alert.alert(
      `Kapitel „${chapter.title}“ abschließen?`,
      "Alle offenen Quests in diesem Kapitel werden dadurch deaktiviert und können nicht mehr abgeschlossen werden. Das nächste Kapitel wird automatisch freigeschaltet und ihr erhaltet das Kapitel-Recap mit Gruppen-Leaderboard.",
      [
        { text: "Abbrechen", style: "cancel" },
        {
          text: "Kapitel abschließen",
          style: "destructive",
          onPress: async () => {
            setCompletingChapter(true);
            try {
              const recap = await completeChapterApi(campaignId, chapter.id);
              await refreshAll();
              setSelectedChapterFilter("current");
              setRecapData(recap);
              setRecapModalOpen(true);
            } catch (err: any) {
              Alert.alert(
                "Fehler",
                err?.response?.data?.detail || "Kapitel konnte nicht abgeschlossen werden."
              );
            } finally {
              setCompletingChapter(false);
            }
          },
        },
      ]
    );
  };

  const chapterScopedQuests = useMemo(() => {
    const list = questsQuery.data || [];
    if (!hasChapters) return list;
    return list.filter((q) => {
      if (selectedChapterFilter === "current") {
        // Show active chapter quests + travel-wide quests (chapter_id == null)
        return !q.chapter_id || (activeChapter ? q.chapter_id === activeChapter.id : false);
      }
      if (selectedChapterFilter === "global") {
        return !q.chapter_id;
      }
      if (selectedChapterFilter !== "all") {
        return q.chapter_id === selectedChapterFilter;
      }
      return true;
    });
  }, [questsQuery.data, hasChapters, selectedChapterFilter, activeChapter]);

  const statusScopedQuests = useMemo(
    () =>
      chapterScopedQuests.filter((q) =>
        statusFilter === "closed" ? isClosedQuest(q) : !isClosedQuest(q)
      ),
    [chapterScopedQuests, statusFilter]
  );

  const locationOptions = useMemo<LocationFilterOption[]>(() => {
    const map = new Map<string, LocationFilterOption>();
    for (const q of statusScopedQuests) {
      const isGeneral = q.scope === "general" || !q.location_ref;
      const key = isGeneral ? GENERAL_LOCATION_KEY : q.location_ref!;
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(key, {
          key,
          label: isGeneral ? "Allgemein" : q.location_ref!,
          scope: isGeneral ? "general" : q.scope === "country" ? "country" : "city",
          count: 1,
        });
      }
    }
    // Keep currently selected locations visible so user can always unselect them
    for (const selectedKey of filters.locations) {
      if (!map.has(selectedKey)) {
        map.set(selectedKey, {
          key: selectedKey,
          label: selectedKey === GENERAL_LOCATION_KEY ? "Allgemein" : selectedKey,
          scope: selectedKey === GENERAL_LOCATION_KEY ? "general" : "city",
          count: 0,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label, "de"));
  }, [statusScopedQuests, filters.locations]);

  const typeOptions = useMemo<TypeFilterOption[]>(() => {
    const counts = new Map<string, number>();
    for (const q of statusScopedQuests) {
      for (const t of q.types) {
        counts.set(t.id, (counts.get(t.id) || 0) + 1);
      }
    }
    return (typesQuery.data || [])
      .map((t) => ({
        id: t.id,
        name: t.name,
        icon: t.icon,
        color: t.color,
        count: counts.get(t.id) || 0,
      }))
      .filter((t) => t.count > 0 || filters.typeIds.includes(t.id));
  }, [typesQuery.data, statusScopedQuests, filters.typeIds]);

  const specialAvailability = useMemo<SpecialFilterAvailability>(() => {
    let hasPerk = filters.perkOnly;
    let hasFirstClaim = filters.firstClaimOnly;
    let hasCoop = filters.coopOnly;
    let hasStep = filters.stepOnly;
    let hasInProgress = filters.inProgressOnly;
    for (const q of chapterScopedQuests) {
      if (q.potential_perk_multiplier > 1) hasPerk = true;
      if (q.max_claims === 1) hasFirstClaim = true;
      if (q.is_coop) hasCoop = true;
      if (q.step_goal_mode) hasStep = true;
      if ((q.target_count || 1) > 1 && (q.my_progress || 0) > 0 && !q.completed_by_me) {
        hasInProgress = true;
      }
    }
    return { hasPerk, hasFirstClaim, hasCoop, hasStep, hasInProgress };
  }, [chapterScopedQuests, filters]);

  const baseFilteredQuests = useMemo(() => {
    const s = search.trim().toLowerCase();
    return chapterScopedQuests.filter((q) => {
      if (filters.pinnedOnly && !q.is_pinned) return false;
      if (filters.perkOnly && q.potential_perk_multiplier <= 1) return false;
      if (filters.firstClaimOnly && q.max_claims !== 1) return false;
      if (filters.coopOnly && !q.is_coop) return false;
      if (filters.stepOnly && !q.step_goal_mode) return false;
      if (
        filters.inProgressOnly &&
        !((q.target_count || 1) > 1 && (q.my_progress || 0) > 0 && !q.completed_by_me)
      ) {
        return false;
      }
      if (filters.locations.length > 0) {
        const questLocKey =
          q.scope === "general" || !q.location_ref ? GENERAL_LOCATION_KEY : q.location_ref;
        if (!filters.locations.includes(questLocKey)) return false;
      }
      if (
        filters.typeIds.length > 0 &&
        !q.types.some((t) => filters.typeIds.includes(t.id))
      ) {
        return false;
      }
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
  }, [chapterScopedQuests, filters, search]);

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
    const sortList = (arr: QuestOut[]) => {
      if (filters.sortBy === "xp_desc") {
        return [...arr].sort((a, b) => {
          const diff = (b.potential_xp_for_me || 0) - (a.potential_xp_for_me || 0);
          if (diff !== 0) return diff;
          return Number(b.is_pinned) - Number(a.is_pinned);
        });
      }
      if (filters.sortBy === "progress_desc") {
        const ratio = (q: QuestOut) => {
          const target = Math.max(1, q.target_count || 1);
          if (q.completed_by_me) return 1;
          return Math.min(1, (q.my_progress || 0) / target);
        };
        return [...arr].sort((a, b) => {
          const diff = ratio(b) - ratio(a);
          if (diff !== 0) return diff;
          return Number(b.is_pinned) - Number(a.is_pinned);
        });
      }
      return arr;
    };
    return { openQuests: sortList(open), closedQuests: sortList(closed) };
  }, [baseFilteredQuests, filters.sortBy]);

  const filteredQuests = statusFilter === "closed" ? closedQuests : openQuests;
  const hasStepQuests = useMemo(
    () => (questsQuery.data || []).some((q) => Boolean(q.step_goal_mode)),
    [questsQuery.data]
  );

  const refreshAll = async () => {
    await flushSyncQueue();
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["quests", campaignId] }),
      queryClient.invalidateQueries({ queryKey: ["feed", campaignId] }),
      queryClient.invalidateQueries({ queryKey: ["campaign", campaignId] }),
      queryClient.invalidateQueries({ queryKey: ["inventory", campaignId] }),
      queryClient.invalidateQueries({ queryKey: ["loot-overview", campaignId] }),
      queryClient.invalidateQueries({ queryKey: ["step-summary", campaignId] }),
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

  const handleUpdateProgress = async (quest: QuestOut, delta: number) => {
    if (campaignQuery.data?.status === "PLANNED") {
      Alert.alert(
        "Reise noch in Planung",
        "Der Admin muss die Reise zuerst starten, bevor Fortschritt eingetragen werden kann."
      );
      return;
    }
    if (campaignQuery.data?.status === "COMPLETED") {
      Alert.alert("Reise abgeschlossen", "Diese Reise ist bereits abgeschlossen.");
      return;
    }
    setUpdatingProgressId(quest.id);
    try {
      const updated = await updateQuestProgressApi(campaignId, quest.id, { delta });
      queryClient.setQueryData<QuestOut[]>(["quests", campaignId], (prev) =>
        prev
          ? prev.map((item) =>
              item.id === quest.id
                ? { ...item, my_progress: updated.current_count }
                : item
            )
          : prev
      );
    } catch (err: any) {
      const msg =
        err?.response?.data?.detail || "Fortschritt konnte nicht gespeichert werden (nur online möglich).";
      Alert.alert("Hinweis", msg);
    } finally {
      setUpdatingProgressId(null);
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
      {campaignQuery.data?.status === "PLANNED" && (
        <View style={styles.plannedBanner}>
          <Text style={styles.plannedBannerText}>
            📝 Reise noch in Planung – sobald der Admin die Reise startet, kannst du Quests
            abschließen. Bis dahin kannst du deine Klasse frei unter „Loot & XP“ anpassen.
          </Text>
        </View>
      )}

      {pendingSyncCount > 0 && (
        <Pressable style={styles.syncBanner} onPress={refreshAll}>
          <Text style={styles.syncBannerText}>
            {pendingSyncCount} Offline-Abschluss(e) warten auf Sync – tippen zum Synchronisieren
          </Text>
        </Pressable>
      )}

      {/* Optional Story Chapters Bar */}
      {hasChapters && (
        <View style={styles.chapterSection}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 6 }}
          >
            <Pressable
              style={[
                styles.chapterPill,
                selectedChapterFilter === "current" && styles.chapterPillActive,
              ]}
              onPress={() => setSelectedChapterFilter("current")}
            >
              <Text
                style={[
                  styles.chapterPillText,
                  selectedChapterFilter === "current" && styles.chapterPillTextActive,
                ]}
              >
                ▶ Aktuell
              </Text>
            </Pressable>
            {chapters.map((ch) => {
              const icon =
                ch.status === "COMPLETED" ? "✓" : ch.status === "ACTIVE" ? "▶" : "🔒";
              const isSelected = selectedChapterFilter === ch.id;
              return (
                <Pressable
                  key={ch.id}
                  style={[
                    styles.chapterPill,
                    ch.status === "COMPLETED" && styles.chapterPillDone,
                    ch.status === "LOCKED" && styles.chapterPillLocked,
                    isSelected && styles.chapterPillActive,
                  ]}
                  onPress={() => setSelectedChapterFilter(ch.id)}
                >
                  <Text
                    style={[
                      styles.chapterPillText,
                      isSelected && styles.chapterPillTextActive,
                    ]}
                  >
                    {icon} {ch.order_index + 1}. {ch.title}
                  </Text>
                </Pressable>
              );
            })}
            <Pressable
              style={[
                styles.chapterPill,
                selectedChapterFilter === "global" && styles.chapterPillActive,
              ]}
              onPress={() => setSelectedChapterFilter("global")}
            >
              <Text
                style={[
                  styles.chapterPillText,
                  selectedChapterFilter === "global" && styles.chapterPillTextActive,
                ]}
              >
                🌍 Reise-weit
              </Text>
            </Pressable>
            <Pressable
              style={[
                styles.chapterPill,
                selectedChapterFilter === "all" && styles.chapterPillActive,
              ]}
              onPress={() => setSelectedChapterFilter("all")}
            >
              <Text
                style={[
                  styles.chapterPillText,
                  selectedChapterFilter === "all" && styles.chapterPillTextActive,
                ]}
              >
                Alle
              </Text>
            </Pressable>
          </ScrollView>

          {focusedChapter && (
            <View
              style={[
                styles.chapterBanner,
                focusedChapter.status === "COMPLETED" && styles.chapterBannerDone,
                focusedChapter.status === "LOCKED" && styles.chapterBannerLocked,
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.chapterBannerTitle}>
                  Kapitel {focusedChapter.order_index + 1}: {focusedChapter.title}
                  {focusedChapter.location_ref ? ` · ${focusedChapter.location_ref}` : ""}
                </Text>
                <Text style={styles.chapterBannerSub}>
                  {focusedChapter.status === "COMPLETED"
                    ? "Abgeschlossen – Quests in diesem Kapitel sind deaktiviert."
                    : focusedChapter.status === "LOCKED"
                      ? "Noch gesperrt – wird freigeschaltet, sobald das vorherige Kapitel abgeschlossen ist."
                      : `Aktives Kapitel · ${focusedChapter.my_completed_quest_count}/${focusedChapter.quest_count} Quests von dir erledigt`}
                </Text>
              </View>
              <View style={styles.chapterBannerActions}>
                {focusedChapter.status !== "LOCKED" && (
                  <Pressable
                    style={styles.recapBtn}
                    onPress={() => openChapterRecap(focusedChapter.id)}
                  >
                    <Text style={styles.recapBtnText}>
                      {focusedChapter.status === "COMPLETED" ? "🏆 Recap" : "📊 Stand"}
                    </Text>
                  </Pressable>
                )}
                {isAdmin &&
                  focusedChapter.status === "ACTIVE" &&
                  campaignQuery.data?.status === "ACTIVE" && (
                    <Pressable
                      style={[
                        styles.completeChapterBtn,
                        completingChapter && { opacity: 0.6 },
                      ]}
                      disabled={completingChapter}
                      onPress={() => handleCompleteChapter(focusedChapter)}
                    >
                      <Text style={styles.completeChapterBtnText}>
                        {completingChapter ? "…" : "🏁 Abschließen"}
                      </Text>
                    </Pressable>
                  )}
              </View>
            </View>
          )}
        </View>
      )}

      {/* Step Sync Banner (shown when campaign has step quests or synced steps) */}
      {(hasStepQuests || (stepSummaryQuery.data?.total_steps ?? 0) > 0) && (
        <Pressable style={styles.stepBanner} onPress={() => setStepModalOpen(true)}>
          <View style={{ flex: 1 }}>
            <Text style={styles.stepBannerTitle}>
              👟 Schritte · Heute {formatStepsNumber(stepSummaryQuery.data?.today_steps ?? 0)} · Reise{" "}
              {formatStepsNumber(stepSummaryQuery.data?.total_steps ?? 0)}
            </Text>
            <Text style={styles.stepBannerSub}>
              {(stepSummaryQuery.data?.step_quests_ready_count ?? 0) > 0
                ? `${stepSummaryQuery.data?.step_quests_ready_count} Schritt-Quest(s) bereit zum Abschließen!`
                : "Tippen zum Auslesen (Health Connect / Apple Health) oder manuell übernehmen"}
            </Text>
          </View>
          <View style={styles.stepBannerBtn}>
            <Text style={styles.stepBannerBtnText}>Sync</Text>
          </View>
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

      <View style={styles.searchWrap}>
        <TextInput
          style={styles.searchInput}
          placeholder="Quests durchsuchen..."
          placeholderTextColor={theme.colors.inkMuted}
          value={search}
          onChangeText={setSearch}
        />
        {search.length > 0 && (
          <Pressable
            style={styles.searchClearBtn}
            onPress={() => setSearch("")}
            hitSlop={8}
          >
            <Text style={styles.searchClearText}>✕</Text>
          </Pressable>
        )}
      </View>

      {/* Grouped Filter Dropdown Pills: Location, Type, More & Pinned */}
      <QuestFilterBar
        filters={filters}
        onChange={setFilters}
        locationOptions={locationOptions}
        typeOptions={typeOptions}
        specialAvailability={specialAvailability}
        resultCount={filteredQuests.length}
      />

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
                : "Keine offenen Quests für diesen Filter."}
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
                updatingProgress={updatingProgressId === q.id}
                onTogglePin={handleTogglePin}
                onPressProgress={handleUpdateProgress}
                onPressSyncSteps={() => setStepModalOpen(true)}
                onPressComplete={(quest) => {
                  if (campaignQuery.data?.status === "PLANNED") {
                    Alert.alert(
                      "Reise noch in Planung",
                      "Der Admin muss die Reise zuerst starten, bevor Quests abgeschlossen werden können."
                    );
                    return;
                  }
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
              "Offline gespeichert",
              "Kein Netz – dein Abschluss inkl. Polaroid liegt in der Sync-Queue und wird automatisch hochgeladen."
            );
          } else if (res?.leveled_up) {
            const lootNames = res.awarded_loot.map((l) => l.loot_title_snapshot).join(", ");
            Alert.alert(
              `Level ${res.new_level} erreicht!`,
              lootNames
                ? `Neuer Loot im Inventar: ${lootNames}`
                : "Stark gemacht – weiter so!"
            );
          } else if (res?.was_late_first_claim) {
            Alert.alert(
              "Als Erinnerung gespeichert",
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

      <ChapterRecapModal
        visible={recapModalOpen}
        recap={recapData}
        loading={recapLoading}
        currentUserId={myUserId}
        onClose={() => setRecapModalOpen(false)}
      />

      <StepSyncModal
        visible={stepModalOpen}
        campaignId={campaignId}
        campaignStatus={campaignQuery.data?.status}
        campaignStartedAt={campaignQuery.data?.started_at}
        summary={stepSummaryQuery.data}
        onClose={() => setStepModalOpen(false)}
        onSynced={async () => {
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: ["quests", campaignId] }),
            queryClient.invalidateQueries({ queryKey: ["step-summary", campaignId] }),
          ]);
        }}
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
  stepBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: theme.colors.accentSoft,
    borderWidth: 1,
    borderColor: theme.colors.accent,
    borderRadius: theme.radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 8,
  },
  stepBannerTitle: {
    fontSize: 13,
    fontWeight: "800",
    color: theme.colors.ink,
  },
  stepBannerSub: {
    fontSize: 11.5,
    color: theme.colors.inkMuted,
    marginTop: 2,
  },
  stepBannerBtn: {
    backgroundColor: theme.colors.accent,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: theme.radius.pill,
  },
  stepBannerBtnText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "800",
  },
  plannedBanner: {
    backgroundColor: theme.colors.goldSoft,
    borderWidth: 1,
    borderColor: theme.colors.gold,
    padding: 10,
    borderRadius: theme.radius.sm,
    marginBottom: 8,
  },
  plannedBannerText: {
    fontSize: 12.5,
    fontWeight: "700",
    color: theme.colors.ink,
    lineHeight: 17,
  },
  syncBannerText: { color: theme.colors.gold, fontWeight: "700", fontSize: 12.5 },
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.pill,
    paddingHorizontal: 14,
    marginBottom: 8,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 9,
    color: theme.colors.ink,
  },
  searchClearBtn: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: theme.colors.surfaceAlt,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 6,
  },
  searchClearText: {
    fontSize: 11,
    fontWeight: "800",
    color: theme.colors.inkMuted,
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
  list: { paddingBottom: 30 },
  empty: { padding: 32, alignItems: "center" },
  emptyText: { color: theme.colors.inkMuted, fontWeight: "600" },
  chapterSection: {
    marginBottom: 8,
    gap: 8,
  },
  chapterPill: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: theme.radius.pill,
  },
  chapterPillDone: {
    backgroundColor: "#EEF3F1",
  },
  chapterPillLocked: {
    opacity: 0.72,
  },
  chapterPillActive: {
    backgroundColor: theme.colors.accent,
    borderColor: theme.colors.accent,
  },
  chapterPillText: {
    fontSize: 12,
    fontWeight: "700",
    color: theme.colors.ink,
  },
  chapterPillTextActive: {
    color: "#FFFFFF",
  },
  chapterBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#E8F5F0",
    borderWidth: 1,
    borderColor: theme.colors.accent,
    borderRadius: theme.radius.md,
    padding: 10,
  },
  chapterBannerDone: {
    backgroundColor: "#F3F1EC",
    borderColor: theme.colors.border,
  },
  chapterBannerLocked: {
    backgroundColor: "#F6F3EC",
    borderColor: theme.colors.border,
  },
  chapterBannerTitle: {
    fontSize: 13,
    fontWeight: "800",
    color: theme.colors.ink,
  },
  chapterBannerSub: {
    fontSize: 11.5,
    color: theme.colors.inkMuted,
    marginTop: 2,
  },
  chapterBannerActions: {
    flexDirection: "row",
    gap: 6,
    alignItems: "center",
  },
  recapBtn: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: theme.radius.pill,
  },
  recapBtnText: {
    fontSize: 11.5,
    fontWeight: "800",
    color: theme.colors.ink,
  },
  completeChapterBtn: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: theme.radius.pill,
  },
  completeChapterBtnText: {
    fontSize: 11.5,
    fontWeight: "800",
    color: "#FFFFFF",
  },
});
