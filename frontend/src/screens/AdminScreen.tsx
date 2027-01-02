import { useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useMemo, useState } from "react";
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  addLootPoolItem,
  buildInviteLinks,
  completeChapterApi,
  createChapter,
  createQuest,
  decideMember,
  deleteChapter,
  deleteLootPoolItem,
  fetchCampaignDetail,
  fetchCampaignLootPackages,
  fetchCampaignPackages,
  fetchChapterRecap,
  fetchLootCatalog,
  fetchLootPool,
  fetchQuestTypes,
  importCampaignLootPackages,
  importCampaignPackages,
  importCampaignQuestTemplates,
  importLootPoolTemplates,
  reorderChapters,
  startCampaign,
} from "../api/client";
import { ChapterRecapModal } from "../components/ChapterRecapModal";
import { DraggableChapterList } from "../components/DraggableChapterList";
import { theme } from "../theme";
import type {
  ChapterOut,
  ChapterRecapOut,
  LootScope,
  LootTemplateOut,
  QuestTemplateOut,
  StepGoalMode,
} from "../types/api";

const LOOT_SCOPE_LABELS: Record<LootScope, string> = {
  general: "🌍 Allgemein",
  country: "🗺️ Land",
  city: "🏙️ Stadt",
  place: "📍 Ort",
};

interface Props {
  campaignId: string;
}

export const AdminScreen: React.FC<Props> = ({ campaignId }) => {
  const queryClient = useQueryClient();

  // New Quest form
  const [qTitle, setQTitle] = useState("");
  const [qDesc, setQDesc] = useState("");
  const [qLocation, setQLocation] = useState("");
  const [qChapterId, setQChapterId] = useState<string | null>(null);
  const [qXp, setQXp] = useState("120");
  const [isFirstClaim, setIsFirstClaim] = useState(false);
  const [isCoop, setIsCoop] = useState(false);
  const [isProgressQuest, setIsProgressQuest] = useState(false);
  const [qTargetCount, setQTargetCount] = useState("3");
  const [qProgressUnit, setQProgressUnit] = useState("");
  const [isStepQuest, setIsStepQuest] = useState(false);
  const [qStepMode, setQStepMode] = useState<StepGoalMode>("daily");
  const [qStepTarget, setQStepTarget] = useState("10000");
  const [selectedTypeIds, setSelectedTypeIds] = useState<string[]>(["foodie"]);

  // Chapters management
  const [newChapterTitle, setNewChapterTitle] = useState("");
  const [newChapterLocation, setNewChapterLocation] = useState("");
  const [savingChapter, setSavingChapter] = useState(false);
  const [isDraggingChapter, setIsDraggingChapter] = useState(false);
  const [optimisticChapterOrder, setOptimisticChapterOrder] = useState<string[] | null>(null);
  const [importTargetChapterId, setImportTargetChapterId] = useState<string | null>(null);
  const [recapModalOpen, setRecapModalOpen] = useState(false);
  const [recapData, setRecapData] = useState<ChapterRecapOut | null>(null);
  const [recapLoading, setRecapLoading] = useState(false);

  // New Loot form
  const [lootTitle, setLootTitle] = useState("");
  const [lootDesc, setLootDesc] = useState("");
  const [lootXpCost, setLootXpCost] = useState("250");
  const [lootScope, setLootScope] = useState<LootScope>("general");
  const [lootLocationRef, setLootLocationRef] = useState("");
  const [lootCatalogOpen, setLootCatalogOpen] = useState(false);
  const [lootCatalogScopeFilter, setLootCatalogScopeFilter] = useState<"all" | LootScope>("all");
  const [lootCatalogSearch, setLootCatalogSearch] = useState("");
  const [selectedCatalogIds, setSelectedCatalogIds] = useState<string[]>([]);
  const [importingLoot, setImportingLoot] = useState(false);
  const [expandedQuestPackageIds, setExpandedQuestPackageIds] = useState<string[]>([]);
  const [importingQuestPackageId, setImportingQuestPackageId] = useState<string | null>(null);
  const [importingSingleQuestId, setImportingSingleQuestId] = useState<string | null>(null);
  const [expandedLootPackageIds, setExpandedLootPackageIds] = useState<string[]>([]);
  const [importingLootPackageId, setImportingLootPackageId] = useState<string | null>(null);
  const [importingSingleLootId, setImportingSingleLootId] = useState<string | null>(null);
  const [importResult, setImportResult] = useState<{
    title: string;
    subtitle: string;
    emptyText: string;
    items: Array<{
      id: string;
      icon?: string | null;
      title: string;
      xpLabel: string;
      meta?: string | null;
      description?: string | null;
    }>;
  } | null>(null);
  const [startingTrip, setStartingTrip] = useState(false);

  const campaignQuery = useQuery({
    queryKey: ["campaign", campaignId],
    queryFn: () => fetchCampaignDetail(campaignId),
  });
  const packagesQuery = useQuery({
    queryKey: ["campaign-packages", campaignId],
    queryFn: () => fetchCampaignPackages(campaignId),
  });
  const lootPackagesQuery = useQuery({
    queryKey: ["campaign-loot-packages", campaignId],
    queryFn: () => fetchCampaignLootPackages(campaignId),
  });
  const lootPoolQuery = useQuery({
    queryKey: ["loot-pool", campaignId],
    queryFn: () => fetchLootPool(campaignId),
  });
  const lootCatalogQuery = useQuery({
    queryKey: ["rpg-loot-catalog"],
    queryFn: () => fetchLootCatalog(),
  });
  const typesQuery = useQuery({
    queryKey: ["quest-types"],
    queryFn: fetchQuestTypes,
  });

  const pendingMembers = (campaignQuery.data?.members || []).filter((m) => m.status === "PENDING");
  const campaignStatus = campaignQuery.data?.status;
  const chapters = useMemo(() => {
    const base = [...(campaignQuery.data?.chapters || [])].sort(
      (a, b) => a.order_index - b.order_index
    );
    if (!optimisticChapterOrder || optimisticChapterOrder.length !== base.length) {
      return base;
    }
    const byId = new Map(base.map((c) => [c.id, c]));
    const ordered = optimisticChapterOrder
      .map((id) => byId.get(id))
      .filter((c): c is ChapterOut => Boolean(c));
    return ordered.length === base.length ? ordered : base;
  }, [campaignQuery.data?.chapters, optimisticChapterOrder]);
  const assignableChapters = useMemo(
    () => chapters.filter((c) => c.status !== "COMPLETED"),
    [chapters]
  );

  const isChapterDraggable = (ch: ChapterOut) =>
    campaignStatus !== "COMPLETED" && ch.status === "LOCKED";

  const handleReorderChapters = async (fromIndex: number, toIndex: number) => {
    if (
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= chapters.length ||
      toIndex >= chapters.length ||
      fromIndex === toIndex
    ) {
      return;
    }
    const copy = [...chapters];
    const [moved] = copy.splice(fromIndex, 1);
    copy.splice(toIndex, 0, moved);
    const nextIds = copy.map((c) => c.id);
    setOptimisticChapterOrder(nextIds);
    try {
      await reorderChapters(campaignId, nextIds);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["campaign", campaignId] }),
        queryClient.invalidateQueries({ queryKey: ["quests", campaignId] }),
      ]);
      setOptimisticChapterOrder(null);
    } catch (err: any) {
      setOptimisticChapterOrder(null);
      Alert.alert(
        "Fehler",
        err?.response?.data?.detail || "Kapitel-Reihenfolge konnte nicht gespeichert werden."
      );
    }
  };

  const handleCreateChapter = async () => {
    if (!newChapterTitle.trim()) {
      Alert.alert("Hinweis", "Bitte gib einen Kapitel-Titel ein (z. B. Tokio).");
      return;
    }
    setSavingChapter(true);
    try {
      await createChapter(campaignId, {
        title: newChapterTitle.trim(),
        location_ref: newChapterLocation.trim() || undefined,
      });
      setNewChapterTitle("");
      setNewChapterLocation("");
      await queryClient.invalidateQueries({ queryKey: ["campaign", campaignId] });
    } catch (err: any) {
      Alert.alert(
        "Fehler",
        err?.response?.data?.detail || "Kapitel konnte nicht angelegt werden."
      );
    } finally {
      setSavingChapter(false);
    }
  };

  const handleDeleteChapter = (chapter: ChapterOut) => {
    Alert.alert(
      `Kapitel „${chapter.title}“ löschen?`,
      "Quests aus diesem Kapitel gehen nicht verloren, sondern werden automatisch zu reise-weiten Quests.",
      [
        { text: "Abbrechen", style: "cancel" },
        {
          text: "Löschen",
          style: "destructive",
          onPress: async () => {
            try {
              await deleteChapter(campaignId, chapter.id);
              if (qChapterId === chapter.id) setQChapterId(null);
              if (importTargetChapterId === chapter.id) setImportTargetChapterId(null);
              await Promise.all([
                queryClient.invalidateQueries({ queryKey: ["campaign", campaignId] }),
                queryClient.invalidateQueries({ queryKey: ["quests", campaignId] }),
              ]);
            } catch (err: any) {
              Alert.alert(
                "Fehler",
                err?.response?.data?.detail || "Kapitel konnte nicht gelöscht werden."
              );
            }
          },
        },
      ]
    );
  };

  const handleCompleteChapter = (chapter: ChapterOut) => {
    Alert.alert(
      `Kapitel „${chapter.title}“ abschließen?`,
      "Alle offenen Quests dieses Kapitels werden deaktiviert und können nicht mehr abgeschlossen werden. Das nächste Kapitel wird freigeschaltet.",
      [
        { text: "Abbrechen", style: "cancel" },
        {
          text: "Abschließen",
          style: "destructive",
          onPress: async () => {
            try {
              const recap = await completeChapterApi(campaignId, chapter.id);
              await Promise.all([
                queryClient.invalidateQueries({ queryKey: ["campaign", campaignId] }),
                queryClient.invalidateQueries({ queryKey: ["quests", campaignId] }),
                queryClient.invalidateQueries({ queryKey: ["feed", campaignId] }),
              ]);
              setRecapData(recap);
              setRecapModalOpen(true);
            } catch (err: any) {
              Alert.alert(
                "Fehler",
                err?.response?.data?.detail || "Kapitel konnte nicht abgeschlossen werden."
              );
            }
          },
        },
      ]
    );
  };

  const handleOpenChapterRecap = async (chapterId: string) => {
    setRecapModalOpen(true);
    setRecapLoading(true);
    setRecapData(null);
    try {
      const recap = await fetchChapterRecap(campaignId, chapterId);
      setRecapData(recap);
    } catch (err: any) {
      setRecapModalOpen(false);
      Alert.alert(
        "Fehler",
        err?.response?.data?.detail || "Kapitel-Recap konnte nicht geladen werden."
      );
    } finally {
      setRecapLoading(false);
    }
  };

  const handleStartCampaign = () => {
    Alert.alert(
      "Reise jetzt starten?",
      "Alle Spieler erhalten eine Benachrichtigung und können ab sofort Quests abschließen. Bis zum Abschluss ihrer ersten Quest können sie ihre Klasse noch kostenlos wechseln – danach kostet ein Wechsel 200 XP.",
      [
        { text: "Abbrechen", style: "cancel" },
        {
          text: "Reise starten",
          onPress: async () => {
            setStartingTrip(true);
            try {
              await startCampaign(campaignId);
              await Promise.all([
                queryClient.invalidateQueries({ queryKey: ["campaign", campaignId] }),
                queryClient.invalidateQueries({ queryKey: ["campaigns"] }),
              ]);
              Alert.alert("Reise gestartet! 🚀", "Alle Spieler wurden benachrichtigt.");
            } catch (err: any) {
              Alert.alert(
                "Fehler",
                err?.response?.data?.detail || "Reise konnte nicht gestartet werden."
              );
            } finally {
              setStartingTrip(false);
            }
          },
        },
      ]
    );
  };

  const handleDecision = async (userId: string, status: "ACTIVE" | "REJECTED") => {
    await decideMember(campaignId, userId, status);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["campaign", campaignId] }),
      queryClient.invalidateQueries({ queryKey: ["feed", campaignId] }),
    ]);
  };

  const toggleExpandQuestPackage = (pkgId: string) => {
    setExpandedQuestPackageIds((prev) =>
      prev.includes(pkgId) ? prev.filter((id) => id !== pkgId) : [...prev, pkgId]
    );
  };

  const formatQuestMeta = (q: {
    location_ref?: string | null;
    scope?: string;
    max_claims?: number | null;
    is_coop?: boolean;
    target_count?: number;
    progress_unit?: string | null;
    step_goal_mode?: StepGoalMode | null;
  }) => {
    const parts: string[] = [];
    if (q.location_ref && q.scope !== "general") parts.push(q.location_ref);
    if (q.max_claims === 1) parts.push("⚡ First-Claim");
    if (q.is_coop) parts.push("🤝 Co-op");
    if (q.step_goal_mode) {
      parts.push(
        q.step_goal_mode === "daily"
          ? `👟 ${(q.target_count || 0).toLocaleString("de-DE")} Schritte/Tag`
          : `👟 ${(q.target_count || 0).toLocaleString("de-DE")} Schritte gesamt`
      );
    } else if ((q.target_count || 1) > 1) {
      parts.push(`🎯 ${q.target_count}×${q.progress_unit ? ` ${q.progress_unit}` : ""}`);
    }
    return parts.join(" · ");
  };

  const handleImportPackage = async (pkgId: string, pkgName: string) => {
    setImportingQuestPackageId(pkgId);
    try {
      const res = await importCampaignPackages(campaignId, [pkgId], importTargetChapterId);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["campaign-packages", campaignId] }),
        queryClient.invalidateQueries({ queryKey: ["campaign", campaignId] }),
        queryClient.invalidateQueries({ queryKey: ["quests", campaignId] }),
        queryClient.invalidateQueries({ queryKey: ["step-summary", campaignId] }),
      ]);
      const targetName =
        chapters.find((c) => c.id === importTargetChapterId)?.title || "Reise-weit";
      setImportResult({
        title: `Quest-Paket „${pkgName}“ importiert`,
        subtitle: `${res.imported_count} ${
          res.imported_count === 1 ? "neue Quest" : "neue Quests"
        } (${targetName}) hinzugefügt${
          res.skipped_duplicates > 0
            ? ` (${res.skipped_duplicates} Duplikate übersprungen)`
            : ""
        }.`,
        emptyText: "Alle Quests aus diesem Paket waren bereits in der Reise vorhanden.",
        items: (res.imported_items || []).map((q) => ({
          id: q.id,
          icon: q.is_coop ? "🤝" : q.max_claims === 1 ? "⚡" : q.step_goal_mode ? "👟" : "🧭",
          title: q.title,
          xpLabel: `+${q.base_xp} XP`,
          meta: formatQuestMeta(q) || null,
          description: q.description,
        })),
      });
    } catch (err: any) {
      Alert.alert(
        "Fehler",
        err?.response?.data?.detail || "Quest-Paket konnte nicht importiert werden."
      );
    } finally {
      setImportingQuestPackageId(null);
    }
  };

  const handleImportSinglePackageQuest = async (tpl: QuestTemplateOut) => {
    setImportingSingleQuestId(tpl.id);
    try {
      await importCampaignQuestTemplates(campaignId, [tpl.id], importTargetChapterId);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["campaign-packages", campaignId] }),
        queryClient.invalidateQueries({ queryKey: ["campaign", campaignId] }),
        queryClient.invalidateQueries({ queryKey: ["quests", campaignId] }),
        queryClient.invalidateQueries({ queryKey: ["step-summary", campaignId] }),
      ]);
    } catch (err: any) {
      Alert.alert(
        "Fehler",
        err?.response?.data?.detail || "Quest konnte nicht importiert werden."
      );
    } finally {
      setImportingSingleQuestId(null);
    }
  };

  const handleCreateQuest = async () => {
    if (!qTitle.trim()) {
      Alert.alert("Hinweis", "Bitte einen Quest-Titel eingeben.");
      return;
    }
    const targetCount = isStepQuest
      ? Math.max(100, parseInt(qStepTarget.replace(/[^\d]/g, ""), 10) || 10000)
      : isProgressQuest
        ? Math.max(2, parseInt(qTargetCount, 10) || 3)
        : 1;
    await createQuest(campaignId, {
      title: qTitle.trim(),
      description: qDesc.trim() || undefined,
      scope: qLocation.trim() ? "city" : "general",
      location_ref: qLocation.trim() || "Allgemein",
      chapter_id: qChapterId,
      base_xp: Math.max(10, parseInt(qXp, 10) || 100),
      max_claims: isFirstClaim ? 1 : null,
      is_coop: isCoop,
      target_count: targetCount,
      progress_unit: isStepQuest
        ? "Schritte"
        : isProgressQuest
          ? qProgressUnit.trim() || undefined
          : undefined,
      step_goal_mode: isStepQuest ? qStepMode : null,
      type_ids: selectedTypeIds,
    });
    setQTitle("");
    setQDesc("");
    setIsProgressQuest(false);
    setQTargetCount("3");
    setQProgressUnit("");
    setIsStepQuest(false);
    setQStepMode("daily");
    setQStepTarget("10000");
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["quests", campaignId] }),
      queryClient.invalidateQueries({ queryKey: ["campaign", campaignId] }),
      queryClient.invalidateQueries({ queryKey: ["step-summary", campaignId] }),
    ]);
    Alert.alert("Erstellt", "Neue Quest wurde hinzugefügt!");
  };

  const handleAddLoot = async () => {
    if (!lootTitle.trim()) return;
    await addLootPoolItem(campaignId, {
      title: lootTitle.trim(),
      description: lootDesc.trim() || undefined,
      icon: "🎁",
      xp_cost: Math.max(10, parseInt(lootXpCost, 10) || 250),
      scope: lootScope,
      location_ref: lootLocationRef.trim() || (lootScope === "general" ? "Allgemein" : undefined),
    });
    setLootTitle("");
    setLootDesc("");
    setLootXpCost("250");
    setLootScope("general");
    setLootLocationRef("");
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["loot-pool", campaignId] }),
      queryClient.invalidateQueries({ queryKey: ["loot-overview", campaignId] }),
    ]);
  };

  const toggleExpandLootPackage = (pkgId: string) => {
    setExpandedLootPackageIds((prev) =>
      prev.includes(pkgId) ? prev.filter((id) => id !== pkgId) : [...prev, pkgId]
    );
  };

  const handleImportLootPackage = async (pkgId: string, pkgName: string) => {
    setImportingLootPackageId(pkgId);
    try {
      const res = await importCampaignLootPackages(campaignId, [pkgId]);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["campaign-loot-packages", campaignId] }),
        queryClient.invalidateQueries({ queryKey: ["loot-pool", campaignId] }),
        queryClient.invalidateQueries({ queryKey: ["loot-overview", campaignId] }),
      ]);
      setImportResult({
        title: `Loot-Paket „${pkgName}“ importiert`,
        subtitle: `${res.imported_count} ${
          res.imported_count === 1 ? "neuer Loot" : "neue Loots"
        } hinzugefügt${
          res.skipped_duplicates > 0
            ? ` (${res.skipped_duplicates} Duplikate übersprungen)`
            : ""
        }.`,
        emptyText: "Alle Loots aus diesem Paket waren bereits im Belohnungspool vorhanden.",
        items: (res.imported_items || []).map((item) => ({
          id: item.id,
          icon: item.icon || "🎁",
          title: item.title,
          xpLabel: `${item.xp_cost} XP`,
          meta:
            item.location_ref && item.scope !== "general" ? item.location_ref : null,
          description: item.description,
        })),
      });
    } catch (err: any) {
      Alert.alert("Fehler", err?.response?.data?.detail || "Loot-Paket konnte nicht importiert werden.");
    } finally {
      setImportingLootPackageId(null);
    }
  };

  const handleImportSinglePackageLoot = async (tpl: LootTemplateOut) => {
    setImportingSingleLootId(tpl.id);
    try {
      await importLootPoolTemplates(campaignId, [tpl.id]);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["campaign-loot-packages", campaignId] }),
        queryClient.invalidateQueries({ queryKey: ["loot-pool", campaignId] }),
        queryClient.invalidateQueries({ queryKey: ["loot-overview", campaignId] }),
      ]);
    } catch (err: any) {
      Alert.alert("Fehler", err?.response?.data?.detail || "Loot konnte nicht importiert werden.");
    } finally {
      setImportingSingleLootId(null);
    }
  };

  const filteredLootCatalog = useMemo(() => {
    const q = lootCatalogSearch.trim().toLowerCase();
    return (lootCatalogQuery.data || []).filter((tpl) => {
      if (lootCatalogScopeFilter !== "all" && tpl.scope !== lootCatalogScopeFilter) {
        return false;
      }
      if (!q) return true;
      return (
        tpl.title.toLowerCase().includes(q) ||
        (tpl.description || "").toLowerCase().includes(q) ||
        (tpl.location_ref || "").toLowerCase().includes(q)
      );
    });
  }, [lootCatalogQuery.data, lootCatalogScopeFilter, lootCatalogSearch]);

  const existingLootTemplateKeys = new Set(
    (lootPoolQuery.data || []).map((i) => i.template_key).filter(Boolean) as string[]
  );

  const toggleCatalogLoot = (id: string) => {
    setSelectedCatalogIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleImportCatalogLoots = async () => {
    if (selectedCatalogIds.length === 0) return;
    setImportingLoot(true);
    try {
      const res = await importLootPoolTemplates(campaignId, selectedCatalogIds);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["campaign-loot-packages", campaignId] }),
        queryClient.invalidateQueries({ queryKey: ["loot-pool", campaignId] }),
        queryClient.invalidateQueries({ queryKey: ["loot-overview", campaignId] }),
      ]);
      setSelectedCatalogIds([]);
      setLootCatalogOpen(false);
      setImportResult({
        title: "Loots hinzugefügt",
        subtitle: `${res.imported_count} ${
          res.imported_count === 1 ? "neuer Loot" : "neue Loots"
        } hinzugefügt${
          res.skipped_duplicates > 0
            ? ` (${res.skipped_duplicates} Duplikate übersprungen)`
            : ""
        }.`,
        emptyText: "Alle ausgewählten Loots waren bereits im Belohnungspool vorhanden.",
        items: (res.imported_items || []).map((item) => ({
          id: item.id,
          icon: item.icon || "🎁",
          title: item.title,
          xpLabel: `${item.xp_cost} XP`,
          meta:
            item.location_ref && item.scope !== "general" ? item.location_ref : null,
          description: item.description,
        })),
      });
    } catch (err: any) {
      Alert.alert("Fehler", err?.response?.data?.detail || "Import fehlgeschlagen.");
    } finally {
      setImportingLoot(false);
    }
  };

  const toggleType = (id: string) => {
    setSelectedTypeIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      scrollEnabled={!isDraggingChapter}
    >
      {/* Campaign Lifecycle / Start Box */}
      <View style={styles.card}>
        <View style={styles.statusHeaderRow}>
          <Text style={styles.cardTitle}>Reise-Status</Text>
          <View
            style={[
              styles.statusBadge,
              campaignStatus === "PLANNED"
                ? styles.statusBadgePlanned
                : campaignStatus === "COMPLETED"
                  ? styles.statusBadgeCompleted
                  : styles.statusBadgeActive,
            ]}
          >
            <Text style={styles.statusBadgeText}>
              {campaignStatus === "PLANNED"
                ? "📝 In Planung"
                : campaignStatus === "COMPLETED"
                  ? "🏁 Abgeschlossen"
                  : "🚀 Aktiv"}
            </Text>
          </View>
        </View>
        {campaignStatus === "PLANNED" ? (
          <>
            <Text style={styles.hint}>
              Solange die Reise in Planung ist, können Spieler ihre Klasse frei wählen und noch
              keine Quests abschließen. Starte die Reise, sobald es losgeht!
            </Text>
            <Pressable
              style={[styles.startBtn, startingTrip && { opacity: 0.65 }]}
              onPress={handleStartCampaign}
              disabled={startingTrip}
            >
              <Text style={styles.btnText}>
                {startingTrip ? "Starte Reise..." : "🚀 Reise jetzt starten"}
              </Text>
            </Pressable>
          </>
        ) : campaignStatus === "ACTIVE" ? (
          <Text style={styles.hint}>
            Die Reise läuft! Spieler können bis zum Abschluss ihrer ersten Quest noch kostenlos die
            Klasse wechseln – danach kostet ein Wechsel 200 XP.
          </Text>
        ) : (
          <Text style={styles.hint}>Diese Reise wurde abgeschlossen.</Text>
        )}
      </View>

      {/* Story Chapters */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>📖 Story-Kapitel (Stationen)</Text>
        <Text style={styles.hint}>
          Optional: Teile eure Rundreise in sequentielle Kapitel (z. B. Tokio → Kyoto → Osaka).
          Wird ein Kapitel abgeschlossen, werden dessen Quests deaktiviert, das nächste Kapitel
          startet und es gibt ein Kapitel-Recap mit Gruppen-Leaderboard.
        </Text>

        {chapters.length === 0 ? (
          <Text style={styles.hint}>Noch keine Kapitel angelegt – alle Quests sind reise-weit aktiv.</Text>
        ) : (
          <>
            <DraggableChapterList
              items={chapters}
              keyExtractor={(ch) => ch.id}
              isItemDraggable={(ch) => isChapterDraggable(ch)}
              onReorder={handleReorderChapters}
              onDragStateChange={setIsDraggingChapter}
              gap={6}
              renderItem={({ item: ch, index: idx, isDragging, canDrag, dragHandleProps }) => {
                const statusLabel =
                  ch.status === "COMPLETED"
                    ? "✓ Abgeschlossen"
                    : ch.status === "ACTIVE"
                      ? "▶ Aktiv"
                      : "🔒 Gesperrt";
                const canMoveUp = canDrag && idx > 0 && isChapterDraggable(chapters[idx - 1]);
                const canMoveDown =
                  canDrag && idx < chapters.length - 1 && isChapterDraggable(chapters[idx + 1]);
                return (
                  <View
                    style={[
                      styles.chapterAdminRow,
                      isDragging && styles.chapterAdminRowDragging,
                    ]}
                  >
                    {canDrag && (
                      <View
                        {...dragHandleProps}
                        style={[styles.chapterDragHandle, dragHandleProps.style]}
                      >
                        <Text style={styles.chapterDragHandleText}>⋮⋮</Text>
                      </View>
                    )}
                    <View style={{ flex: 1 }}>
                      <Text style={styles.bold}>
                        {idx + 1}. {ch.title}
                        {ch.location_ref ? ` (${ch.location_ref})` : ""}
                      </Text>
                      <Text style={styles.hint}>
                        {statusLabel} · {ch.quest_count} Quest{ch.quest_count === 1 ? "" : "s"}
                      </Text>
                    </View>
                    <View style={styles.chapterAdminActions}>
                      {canMoveUp && (
                        <Pressable
                          style={styles.chapterSmallBtn}
                          onPress={() => handleReorderChapters(idx, idx - 1)}
                        >
                          <Text style={styles.chapterSmallBtnText}>↑</Text>
                        </Pressable>
                      )}
                      {canMoveDown && (
                        <Pressable
                          style={styles.chapterSmallBtn}
                          onPress={() => handleReorderChapters(idx, idx + 1)}
                        >
                          <Text style={styles.chapterSmallBtnText}>↓</Text>
                        </Pressable>
                      )}
                      {ch.status !== "LOCKED" && (
                        <Pressable
                          style={styles.chapterSmallBtn}
                          onPress={() => handleOpenChapterRecap(ch.id)}
                        >
                          <Text style={styles.chapterSmallBtnText}>🏆</Text>
                        </Pressable>
                      )}
                      {ch.status === "ACTIVE" && campaignStatus === "ACTIVE" && (
                        <Pressable
                          style={styles.chapterCompleteBtn}
                          onPress={() => handleCompleteChapter(ch)}
                        >
                          <Text style={styles.btnText}>🏁 Beenden</Text>
                        </Pressable>
                      )}
                      {ch.status !== "COMPLETED" && (
                        <Pressable
                          style={styles.rejectBtn}
                          onPress={() => handleDeleteChapter(ch)}
                        >
                          <Text style={styles.btnText}>✕</Text>
                        </Pressable>
                      )}
                    </View>
                  </View>
                );
              }}
            />
            {chapters.filter(isChapterDraggable).length > 1 && (
              <Text style={styles.hint}>
                Tipp: Kommende Kapitel per ⋮⋮ Drag & Drop oder ↑/↓ umsortieren.
              </Text>
            )}
          </>
        )}

        {campaignStatus !== "COMPLETED" && (
          <View style={styles.chapterAddBox}>
            <View style={styles.rowGap}>
              <TextInput
                style={[styles.input, { flex: 1 }]}
                placeholder="Kapitel-Name (z. B. Tokio)"
                value={newChapterTitle}
                onChangeText={setNewChapterTitle}
              />
              <TextInput
                style={[styles.input, { flex: 1 }]}
                placeholder="Ort (optional)"
                value={newChapterLocation}
                onChangeText={setNewChapterLocation}
              />
            </View>
            <Pressable
              style={[styles.primaryBtn, savingChapter && { opacity: 0.6 }]}
              disabled={savingChapter}
              onPress={handleCreateChapter}
            >
              <Text style={styles.btnText}>
                {savingChapter ? "Speichere…" : "＋ Kapitel hinzufügen"}
              </Text>
            </Pressable>
          </View>
        )}
      </View>

      {/* Invite Code Box */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Einladungscode & Link teilen</Text>
        <Text style={styles.inviteCode}>{campaignQuery.data?.invite_code}</Text>
        {campaignQuery.data?.invite_code && (
          <Pressable
            style={styles.shareLinkBtn}
            onPress={() => {
              const c = campaignQuery.data;
              if (!c) return;
              const links = buildInviteLinks(c.invite_code);
              const locSuffix = c.location ? ` (${c.location})` : "";
              Share.share({
                title: `Einladung: ${c.title}`,
                message:
                  `🗺️ Komm in meine Reise-Challenge „${c.title}“${locSuffix} bei Travel Quest RPG!\n\n` +
                  `Direkt beitreten:\n${links.webUrl}\n\n` +
                  `Oder Code in der App eingeben: ${links.code}`,
                url: links.webUrl,
              }).catch(() => {});
            }}
          >
            <Text style={styles.btnText}>📤 Einladungslink teilen</Text>
          </Pressable>
        )}
        <Text style={styles.hint}>
          Neue Spieler öffnen den Link oder geben diesen Code ein und erscheinen unten zur Freigabe.
        </Text>
      </View>

      {/* Pending Approvals */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>
          Beitrittsanfragen ({pendingMembers.length})
        </Text>
        {pendingMembers.length === 0 ? (
          <Text style={styles.hint}>Aktuell keine offenen Anfragen.</Text>
        ) : (
          pendingMembers.map((m) => (
            <View key={m.user_id} style={styles.pendingRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.bold}>{m.character_name || m.display_name}</Text>
                <Text style={styles.hint}>{m.email}</Text>
              </View>
              <Pressable
                style={styles.approveBtn}
                onPress={() => handleDecision(m.user_id, "ACTIVE")}
              >
                <Text style={styles.btnText}>✓ OK</Text>
              </Pressable>
              <Pressable
                style={styles.rejectBtn}
                onPress={() => handleDecision(m.user_id, "REJECTED")}
              >
                <Text style={styles.btnText}>✕</Text>
              </Pressable>
            </View>
          ))
        )}
      </View>

      {/* Duplicate-free Quest Packages */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Quest-Pakete nachladen</Text>
        <Text style={styles.hint}>
          Tippe auf ein Paket, um die enthaltenen Quests anzusehen oder einzeln zu importieren.
        </Text>
        {assignableChapters.length > 0 && (
          <View style={styles.chapterTargetWrap}>
            <Text style={styles.hint}>Ziel-Kapitel für Import:</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              <Pressable
                style={[styles.typeChip, importTargetChapterId === null && styles.typeChipActive]}
                onPress={() => setImportTargetChapterId(null)}
              >
                <Text style={[styles.typeChipText, importTargetChapterId === null && { color: "#FFF" }]}>
                  🌍 Reise-weit
                </Text>
              </Pressable>
              {assignableChapters.map((ch) => (
                <Pressable
                  key={ch.id}
                  style={[styles.typeChip, importTargetChapterId === ch.id && styles.typeChipActive]}
                  onPress={() => setImportTargetChapterId(ch.id)}
                >
                  <Text style={[styles.typeChipText, importTargetChapterId === ch.id && { color: "#FFF" }]}>
                    {ch.order_index + 1}. {ch.title}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        )}
        {(packagesQuery.data || []).map((pkg) => {
          const fullyImported = pkg.already_imported_count >= pkg.quest_count;
          const isExpanded = expandedQuestPackageIds.includes(pkg.id);
          const templates = pkg.templates || [];
          const isImportingPkg = importingQuestPackageId === pkg.id;
          return (
            <View key={pkg.id} style={styles.lootPkgContainer}>
              <View style={styles.lootPkgHeaderRow}>
                <Pressable
                  style={styles.lootPkgHeaderToggle}
                  onPress={() => toggleExpandQuestPackage(pkg.id)}
                >
                  <Text style={{ fontSize: 20 }}>{pkg.icon || "🗺️"}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.bold}>{pkg.name}</Text>
                    <Text style={styles.hint}>
                      {pkg.already_imported_count}/{pkg.quest_count} Quests importiert ·{" "}
                      {isExpanded ? "Ausblenden ▴" : "Quests anzeigen ▾"}
                    </Text>
                  </View>
                </Pressable>
                <Pressable
                  style={[
                    styles.importBtn,
                    fullyImported && styles.importBtnDone,
                    isImportingPkg && { opacity: 0.65 },
                  ]}
                  disabled={fullyImported || isImportingPkg}
                  onPress={() => handleImportPackage(pkg.id, pkg.name)}
                >
                  <Text style={styles.btnText}>
                    {fullyImported ? "Geladen" : isImportingPkg ? "Lädt…" : "Import"}
                  </Text>
                </Pressable>
              </View>

              {isExpanded && (
                <View style={styles.lootPkgItemsBox}>
                  {!!pkg.description && <Text style={styles.hint}>{pkg.description}</Text>}
                  {templates.length === 0 ? (
                    <Text style={styles.hint}>Keine Quests in diesem Paket hinterlegt.</Text>
                  ) : (
                    templates.map((tpl) => {
                      const alreadyInCampaign = Boolean(tpl.already_imported);
                      const isImportingSingle = importingSingleQuestId === tpl.id;
                      const meta = formatQuestMeta(tpl);
                      const typeLabels = (tpl.types || []).map((t) => t.name).join(", ");
                      return (
                        <View
                          key={tpl.id}
                          style={[
                            styles.lootPkgItemRow,
                            alreadyInCampaign && styles.lootPkgItemRowImported,
                          ]}
                        >
                          <Text style={{ fontSize: 18 }}>
                            {tpl.is_coop
                              ? "🤝"
                              : tpl.max_claims === 1
                                ? "⚡"
                                : tpl.step_goal_mode
                                  ? "👟"
                                  : "🧭"}
                          </Text>
                          <View style={{ flex: 1, gap: 2 }}>
                            <Text style={styles.lootPkgItemTitle}>{tpl.title}</Text>
                            <Text style={styles.lootPkgItemMeta}>
                              +{tpl.base_xp} XP
                              {meta ? ` · ${meta}` : ""}
                            </Text>
                            {!!typeLabels && (
                              <Text style={styles.hint}>{typeLabels}</Text>
                            )}
                            {!!tpl.description && (
                              <Text style={styles.hint}>{tpl.description}</Text>
                            )}
                          </View>
                          {alreadyInCampaign ? (
                            <View style={styles.lootPkgItemDoneBadge}>
                              <Text style={styles.lootPkgItemDoneText}>✓ Geladen</Text>
                            </View>
                          ) : (
                            <Pressable
                              style={[
                                styles.lootPkgSingleImportBtn,
                                (isImportingSingle || isImportingPkg) && { opacity: 0.6 },
                              ]}
                              disabled={isImportingSingle || isImportingPkg}
                              onPress={() => handleImportSinglePackageQuest(tpl)}
                            >
                              <Text style={styles.lootPkgSingleImportText}>
                                {isImportingSingle ? "…" : "＋ Import"}
                              </Text>
                            </Pressable>
                          )}
                        </View>
                      );
                    })
                  )}
                </View>
              )}
            </View>
          );
        })}
      </View>

      {/* Create Quest */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Neue Quest anlegen</Text>
        <TextInput
          style={styles.input}
          placeholder="Quest-Titel"
          value={qTitle}
          onChangeText={setQTitle}
        />
        <TextInput
          style={styles.input}
          placeholder="Beschreibung (optional)"
          value={qDesc}
          onChangeText={setQDesc}
        />
        <View style={styles.rowGap}>
          <TextInput
            style={[styles.input, { flex: 1 }]}
            placeholder="Ort (optional, z. B. Altstadt)"
            value={qLocation}
            onChangeText={setQLocation}
          />
          <TextInput
            style={[styles.input, { width: 90 }]}
            placeholder="XP"
            keyboardType="numeric"
            value={qXp}
            onChangeText={setQXp}
          />
        </View>

        <View style={styles.switchRow}>
          <Text style={styles.bold}>First-Claim (nur 1× abschließbar)</Text>
          <Switch value={isFirstClaim} onValueChange={setIsFirstClaim} />
        </View>
        <View style={styles.switchRow}>
          <Text style={styles.bold}>Co-op Boss-Quest</Text>
          <Switch value={isCoop} onValueChange={setIsCoop} />
        </View>
        <View style={styles.switchRow}>
          <Text style={styles.bold}>Fortschritts-Quest (Zähler)</Text>
          <Switch
            value={isProgressQuest}
            onValueChange={(val) => {
              setIsProgressQuest(val);
              if (val) setIsStepQuest(false);
            }}
          />
        </View>
        {isProgressQuest ? (
          <View style={styles.rowGap}>
            <TextInput
              style={[styles.input, { width: 100 }]}
              placeholder="Ziel (z. B. 5)"
              keyboardType="numeric"
              value={qTargetCount}
              onChangeText={setQTargetCount}
            />
            <TextInput
              style={[styles.input, { flex: 1 }]}
              placeholder="Einheit (optional, z. B. Gerichte, Mal)"
              value={qProgressUnit}
              onChangeText={setQProgressUnit}
            />
          </View>
        ) : null}

        <View style={styles.switchRow}>
          <Text style={styles.bold}>👟 Schritt-Quest (Health / Schritte)</Text>
          <Switch
            value={isStepQuest}
            onValueChange={(val) => {
              setIsStepQuest(val);
              if (val) setIsProgressQuest(false);
            }}
          />
        </View>
        {isStepQuest ? (
          <View style={styles.stepConfigBox}>
            <View style={styles.stepModeRow}>
              <Pressable
                style={[styles.typeChip, qStepMode === "daily" && styles.typeChipActive]}
                onPress={() => setQStepMode("daily")}
              >
                <Text style={[styles.typeChipText, qStepMode === "daily" && { color: "#FFF" }]}>
                  Tagesziel
                </Text>
              </Pressable>
              <Pressable
                style={[styles.typeChip, qStepMode === "campaign_total" && styles.typeChipActive]}
                onPress={() => setQStepMode("campaign_total")}
              >
                <Text
                  style={[
                    styles.typeChipText,
                    qStepMode === "campaign_total" && { color: "#FFF" },
                  ]}
                >
                  Reise-Gesamtziel
                </Text>
              </Pressable>
            </View>
            <TextInput
              style={styles.input}
              placeholder="Schrittziel (z. B. 10000)"
              keyboardType="numeric"
              value={qStepTarget}
              onChangeText={setQStepTarget}
            />
            <View style={styles.stepPresetRow}>
              {["5000", "10000", "15000", "25000", "50000"].map((preset) => (
                <Pressable
                  key={preset}
                  style={[styles.typeChip, qStepTarget === preset && styles.typeChipActive]}
                  onPress={() => setQStepTarget(preset)}
                >
                  <Text
                    style={[styles.typeChipText, qStepTarget === preset && { color: "#FFF" }]}
                  >
                    {parseInt(preset, 10).toLocaleString("de-DE")}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}

        {assignableChapters.length > 0 && (
          <View style={styles.chapterTargetWrap}>
            <Text style={styles.hint}>Kapitel zuordnen:</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              <Pressable
                style={[styles.typeChip, qChapterId === null && styles.typeChipActive]}
                onPress={() => setQChapterId(null)}
              >
                <Text style={[styles.typeChipText, qChapterId === null && { color: "#FFF" }]}>
                  🌍 Reise-weit
                </Text>
              </Pressable>
              {assignableChapters.map((ch) => (
                <Pressable
                  key={ch.id}
                  style={[styles.typeChip, qChapterId === ch.id && styles.typeChipActive]}
                  onPress={() => setQChapterId(ch.id)}
                >
                  <Text style={[styles.typeChipText, qChapterId === ch.id && { color: "#FFF" }]}>
                    {ch.order_index + 1}. {ch.title}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        )}

        <View style={styles.typesWrap}>
          {(typesQuery.data || []).map((t) => {
            const active = selectedTypeIds.includes(t.id);
            return (
              <Pressable
                key={t.id}
                onPress={() => toggleType(t.id)}
                style={[styles.typeChip, active && styles.typeChipActive]}
              >
                <Text style={[styles.typeChipText, active && { color: "#FFF" }]}>
                  {t.name}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Pressable style={styles.primaryBtn} onPress={handleCreateQuest}>
          <Text style={styles.btnText}>Quest speichern</Text>
        </Pressable>
      </View>

      {/* Loot Pool */}
      <View style={styles.card}>
        <View style={styles.statusHeaderRow}>
          <Text style={styles.cardTitle}>Belohnungspool (Loot)</Text>
          <Pressable
            style={styles.importBtn}
            onPress={() => {
              setSelectedCatalogIds([]);
              setLootCatalogScopeFilter("all");
              setLootCatalogSearch("");
              setLootCatalogOpen(true);
            }}
          >
            <Text style={styles.btnText}>＋ Aus Katalog</Text>
          </Pressable>
        </View>
        {(lootPoolQuery.data || []).length === 0 ? (
          <Text style={styles.hint}>
            Noch keine Loots im Reise-Pool. Wähle Vorlagen aus dem Loot-Katalog oder lege eigene
            Belohnungen an.
          </Text>
        ) : (
          (lootPoolQuery.data || []).map((item) => (
            <View key={item.id} style={styles.pkgRow}>
              <Text style={{ fontSize: 20 }}>{item.icon || "🎁"}</Text>
              <View style={{ flex: 1 }}>
                <Text style={{ color: theme.colors.ink, fontWeight: "700" }}>{item.title}</Text>
                <Text style={styles.hint}>
                  {item.xp_cost} XP · {item.location_ref || LOOT_SCOPE_LABELS[item.scope || "general"]}
                </Text>
              </View>
              <Pressable
                onPress={async () => {
                  await deleteLootPoolItem(campaignId, item.id);
                  await Promise.all([
                    queryClient.invalidateQueries({ queryKey: ["campaign-loot-packages", campaignId] }),
                    queryClient.invalidateQueries({ queryKey: ["loot-pool", campaignId] }),
                    queryClient.invalidateQueries({ queryKey: ["loot-overview", campaignId] }),
                  ]);
                }}
              >
                <Text style={{ color: theme.colors.danger, fontWeight: "700" }}>Entfernen</Text>
              </Pressable>
            </View>
          ))
        )}

        <Text style={[styles.hint, { marginTop: 4, fontWeight: "700" }]}>
          Eigene Belohnung anlegen
        </Text>
        <View style={styles.rowGap}>
          <TextInput
            style={[styles.input, { flex: 1 }]}
            placeholder="Neue Belohnung (z. B. Dessert-Joker)"
            value={lootTitle}
            onChangeText={setLootTitle}
          />
          <TextInput
            style={[styles.input, { width: 90 }]}
            placeholder="XP"
            keyboardType="numeric"
            value={lootXpCost}
            onChangeText={setLootXpCost}
          />
        </View>

        <View style={styles.typesWrap}>
          {(["general", "country", "city", "place"] as LootScope[]).map((sc) => {
            const active = lootScope === sc;
            return (
              <Pressable
                key={sc}
                onPress={() => setLootScope(sc)}
                style={[styles.typeChip, active && styles.typeChipActive]}
              >
                <Text style={[styles.typeChipText, active && { color: "#FFF" }]}>
                  {LOOT_SCOPE_LABELS[sc]}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {lootScope !== "general" && (
          <TextInput
            style={styles.input}
            placeholder={
              lootScope === "country"
                ? "Land (z. B. Japan)"
                : lootScope === "city"
                  ? "Stadt (z. B. Tokio)"
                  : "Ort / Spot (z. B. Akihabara)"
            }
            value={lootLocationRef}
            onChangeText={setLootLocationRef}
          />
        )}
        <TextInput
          style={styles.input}
          placeholder="Beschreibung (optional)"
          value={lootDesc}
          onChangeText={setLootDesc}
        />
        <Pressable style={styles.primaryBtn} onPress={handleAddLoot}>
          <Text style={styles.btnText}>Zum Pool hinzufügen</Text>
        </Pressable>
      </View>

      {/* Duplicate-free Loot Packages */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Loot-Pakete nachladen</Text>
        <Text style={styles.hint}>
          Tippe auf ein Paket, um die enthaltenen Loots anzusehen oder einzeln zu importieren.
        </Text>
        {(lootPackagesQuery.data || []).map((pkg) => {
          const fullyImported = pkg.already_imported_count >= pkg.loot_count;
          const isExpanded = expandedLootPackageIds.includes(pkg.id);
          const templates = pkg.templates || [];
          const isImportingPkg = importingLootPackageId === pkg.id;
          return (
            <View key={pkg.id} style={styles.lootPkgContainer}>
              <View style={styles.lootPkgHeaderRow}>
                <Pressable
                  style={styles.lootPkgHeaderToggle}
                  onPress={() => toggleExpandLootPackage(pkg.id)}
                >
                  <Text style={{ fontSize: 20 }}>{pkg.icon || "🎁"}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.bold}>{pkg.name}</Text>
                    <Text style={styles.hint}>
                      {pkg.already_imported_count}/{pkg.loot_count} Loots importiert ·{" "}
                      {isExpanded ? "Ausblenden ▴" : "Loots anzeigen ▾"}
                    </Text>
                  </View>
                </Pressable>
                <Pressable
                  style={[
                    styles.importBtn,
                    fullyImported && styles.importBtnDone,
                    isImportingPkg && { opacity: 0.65 },
                  ]}
                  disabled={fullyImported || isImportingPkg}
                  onPress={() => handleImportLootPackage(pkg.id, pkg.name)}
                >
                  <Text style={styles.btnText}>
                    {fullyImported ? "Geladen" : isImportingPkg ? "Lädt…" : "Import"}
                  </Text>
                </Pressable>
              </View>

              {isExpanded && (
                <View style={styles.lootPkgItemsBox}>
                  {!!pkg.description && <Text style={styles.hint}>{pkg.description}</Text>}
                  {templates.length === 0 ? (
                    <Text style={styles.hint}>Keine Loots in diesem Paket hinterlegt.</Text>
                  ) : (
                    templates.map((tpl) => {
                      const alreadyInPool = existingLootTemplateKeys.has(tpl.id);
                      const isImportingSingle = importingSingleLootId === tpl.id;
                      return (
                        <View
                          key={tpl.id}
                          style={[
                            styles.lootPkgItemRow,
                            alreadyInPool && styles.lootPkgItemRowImported,
                          ]}
                        >
                          <Text style={{ fontSize: 18 }}>{tpl.icon || "🎁"}</Text>
                          <View style={{ flex: 1, gap: 2 }}>
                            <Text style={styles.lootPkgItemTitle}>{tpl.title}</Text>
                            <Text style={styles.lootPkgItemMeta}>
                              {tpl.xp_cost} XP
                              {tpl.location_ref && tpl.scope !== "general"
                                ? ` · ${tpl.location_ref}`
                                : ""}
                            </Text>
                            {!!tpl.description && (
                              <Text style={styles.hint}>{tpl.description}</Text>
                            )}
                          </View>
                          {alreadyInPool ? (
                            <View style={styles.lootPkgItemDoneBadge}>
                              <Text style={styles.lootPkgItemDoneText}>✓ Geladen</Text>
                            </View>
                          ) : (
                            <Pressable
                              style={[
                                styles.lootPkgSingleImportBtn,
                                (isImportingSingle || isImportingPkg) && { opacity: 0.6 },
                              ]}
                              disabled={isImportingSingle || isImportingPkg}
                              onPress={() => handleImportSinglePackageLoot(tpl)}
                            >
                              <Text style={styles.lootPkgSingleImportText}>
                                {isImportingSingle ? "…" : "＋ Import"}
                              </Text>
                            </Pressable>
                          )}
                        </View>
                      );
                    })
                  )}
                </View>
              )}
            </View>
          );
        })}
      </View>

      {/* Package / Catalog Import Result Modal (Quests & Loots) */}
      <Modal
        visible={importResult !== null}
        animationType="fade"
        transparent
        onRequestClose={() => setImportResult(null)}
      >
        <View style={styles.importResultBackdrop}>
          <View style={styles.importResultCard}>
            <Text style={styles.cardTitle}>{importResult?.title}</Text>
            <Text style={styles.hint}>{importResult?.subtitle}</Text>

            {importResult && importResult.items.length > 0 ? (
              <ScrollView
                style={styles.importResultList}
                contentContainerStyle={{ gap: 8 }}
              >
                {importResult.items.map((item) => (
                  <View key={item.id} style={styles.importResultItemRow}>
                    <Text style={{ fontSize: 20 }}>{item.icon || "🎁"}</Text>
                    <View style={{ flex: 1, gap: 2 }}>
                      <View style={styles.statusHeaderRow}>
                        <Text style={[styles.bold, { flex: 1 }]}>{item.title}</Text>
                        <Text style={styles.catalogXp}>{item.xpLabel}</Text>
                      </View>
                      {!!item.meta && (
                        <Text style={styles.hint}>{item.meta}</Text>
                      )}
                      {!!item.description && (
                        <Text style={styles.hint}>{item.description}</Text>
                      )}
                    </View>
                  </View>
                ))}
              </ScrollView>
            ) : (
              <Text style={styles.hint}>{importResult?.emptyText}</Text>
            )}

            <Pressable
              style={styles.primaryBtn}
              onPress={() => setImportResult(null)}
            >
              <Text style={styles.btnText}>OK</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Loot Catalog Import Modal */}
      <Modal
        visible={lootCatalogOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setLootCatalogOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.statusHeaderRow}>
              <Text style={styles.cardTitle}>🎁 Loot-Katalog ({filteredLootCatalog.length})</Text>
              <Pressable onPress={() => setLootCatalogOpen(false)}>
                <Text style={{ fontWeight: "800", color: theme.colors.inkMuted }}>Schließen</Text>
              </Pressable>
            </View>
            <TextInput
              style={styles.input}
              placeholder="🔍 Nach Titel, Beschreibung oder Ort suchen..."
              value={lootCatalogSearch}
              onChangeText={setLootCatalogSearch}
            />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {(["all", "general", "country", "city", "place"] as const).map((sc) => {
                const active = lootCatalogScopeFilter === sc;
                return (
                  <Pressable
                    key={sc}
                    onPress={() => setLootCatalogScopeFilter(sc)}
                    style={[styles.typeChip, active && styles.typeChipActive]}
                  >
                    <Text style={[styles.typeChipText, active && { color: "#FFF" }]}>
                      {sc === "all" ? "Alle" : LOOT_SCOPE_LABELS[sc]}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <ScrollView style={{ maxHeight: 360 }} contentContainerStyle={{ gap: 8 }}>
              {filteredLootCatalog.map((tpl) => {
                const alreadyInPool = existingLootTemplateKeys.has(tpl.id);
                const selected = selectedCatalogIds.includes(tpl.id);
                return (
                  <Pressable
                    key={tpl.id}
                    disabled={alreadyInPool}
                    onPress={() => toggleCatalogLoot(tpl.id)}
                    style={[
                      styles.catalogRow,
                      selected && styles.catalogRowSelected,
                      alreadyInPool && styles.catalogRowExisting,
                    ]}
                  >
                    <Text style={{ fontSize: 22 }}>{tpl.icon || "🎁"}</Text>
                    <View style={{ flex: 1 }}>
                      <View style={styles.statusHeaderRow}>
                        <Text style={styles.bold}>{tpl.title}</Text>
                        <Text style={styles.catalogXp}>{tpl.xp_cost} XP</Text>
                      </View>
                      <Text style={styles.hint}>
                        {LOOT_SCOPE_LABELS[tpl.scope || "general"]}
                        {tpl.location_ref && tpl.scope !== "general" ? ` · ${tpl.location_ref}` : ""}
                      </Text>
                      {!!tpl.description && (
                        <Text style={styles.hint}>
                          {tpl.description}
                        </Text>
                      )}
                    </View>
                    {alreadyInPool ? (
                      <Text style={styles.catalogAddedTag}>✓ Im Pool</Text>
                    ) : selected ? (
                      <Text style={styles.catalogSelectedTag}>✓</Text>
                    ) : null}
                  </Pressable>
                );
              })}
            </ScrollView>
            <Pressable
              style={[
                styles.primaryBtn,
                (selectedCatalogIds.length === 0 || importingLoot) && { opacity: 0.5 },
              ]}
              disabled={selectedCatalogIds.length === 0 || importingLoot}
              onPress={handleImportCatalogLoots}
            >
              <Text style={styles.btnText}>
                {importingLoot
                  ? "Füge hinzu..."
                  : `${selectedCatalogIds.length} ${
                      selectedCatalogIds.length === 1 ? "Loot" : "Loots"
                    } hinzufügen`}
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <ChapterRecapModal
        visible={recapModalOpen}
        recap={recapData}
        loading={recapLoading}
        currentUserId={campaignQuery.data?.my_membership.user_id || null}
        onClose={() => setRecapModalOpen(false)}
      />
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.bg },
  content: { padding: 14, paddingBottom: 40, gap: 14 },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    padding: 15,
    borderWidth: 1,
    borderColor: theme.colors.border,
    gap: 10,
  },
  cardTitle: { fontSize: 16, fontWeight: "900", color: theme.colors.ink },
  statusHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: theme.radius.pill,
  },
  statusBadgePlanned: { backgroundColor: theme.colors.goldSoft },
  statusBadgeActive: { backgroundColor: theme.colors.accentSoft },
  statusBadgeCompleted: { backgroundColor: theme.colors.surfaceAlt },
  statusBadgeText: { fontSize: 12, fontWeight: "800", color: theme.colors.ink },
  startBtn: {
    backgroundColor: theme.colors.accent,
    paddingVertical: 12,
    borderRadius: theme.radius.pill,
    alignItems: "center",
  },
  inviteCode: {
    fontSize: 28,
    fontWeight: "900",
    letterSpacing: 6,
    color: theme.colors.primary,
    textAlign: "center",
    backgroundColor: theme.colors.primarySoft,
    paddingVertical: 10,
    borderRadius: theme.radius.sm,
  },
  hint: { fontSize: 12.5, color: theme.colors.inkMuted },
  bold: { fontSize: 14, fontWeight: "700", color: theme.colors.ink },
  pendingRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  approveBtn: {
    backgroundColor: theme.colors.accent,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: theme.radius.pill,
  },
  rejectBtn: {
    backgroundColor: theme.colors.danger,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: theme.radius.pill,
  },
  pkgRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.bg,
  },
  importBtn: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: theme.radius.pill,
  },
  importBtnDone: { backgroundColor: theme.colors.inkMuted },
  lootPkgContainer: {
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.bg,
    paddingVertical: 4,
    gap: 8,
  },
  lootPkgHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  lootPkgHeaderToggle: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  lootPkgItemsBox: {
    backgroundColor: theme.colors.bg,
    borderRadius: theme.radius.sm,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 10,
    gap: 8,
  },
  lootPkgItemRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  lootPkgItemRowImported: {
    opacity: 0.72,
    backgroundColor: theme.colors.surfaceAlt,
  },
  lootPkgItemTitle: {
    fontSize: 13.5,
    fontWeight: "700",
    color: theme.colors.ink,
  },
  lootPkgItemMeta: {
    fontSize: 12,
    fontWeight: "700",
    color: theme.colors.gold,
  },
  lootPkgSingleImportBtn: {
    backgroundColor: theme.colors.accent,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: theme.radius.pill,
  },
  lootPkgSingleImportText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "800",
  },
  lootPkgItemDoneBadge: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: theme.radius.pill,
  },
  lootPkgItemDoneText: {
    fontSize: 11.5,
    fontWeight: "800",
    color: theme.colors.inkMuted,
  },
  importResultBackdrop: {
    flex: 1,
    backgroundColor: "rgba(24, 34, 47, 0.55)",
    justifyContent: "center",
    padding: 20,
  },
  importResultCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    padding: 18,
    gap: 12,
    maxHeight: "80%",
  },
  importResultList: {
    maxHeight: 340,
  },
  importResultItemRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    padding: 10,
    borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.bg,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  input: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.sm,
    paddingHorizontal: 11,
    paddingVertical: 9,
    backgroundColor: theme.colors.bg,
    color: theme.colors.ink,
  },
  rowGap: { flexDirection: "row", gap: 8 },
  switchRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  typesWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  stepConfigBox: {
    backgroundColor: theme.colors.bg,
    borderRadius: theme.radius.sm,
    padding: 10,
    borderWidth: 1,
    borderColor: theme.colors.border,
    gap: 8,
  },
  stepModeRow: { flexDirection: "row", gap: 8 },
  stepPresetRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  typeChip: {
    backgroundColor: theme.colors.surfaceAlt,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: theme.radius.pill,
  },
  typeChipActive: { backgroundColor: theme.colors.ink },
  typeChipText: { fontSize: 12, fontWeight: "700", color: theme.colors.ink },
  primaryBtn: {
    backgroundColor: theme.colors.primary,
    paddingVertical: 12,
    borderRadius: theme.radius.pill,
    alignItems: "center",
  },
  shareLinkBtn: {
    backgroundColor: theme.colors.accent,
    paddingVertical: 11,
    borderRadius: theme.radius.pill,
    alignItems: "center",
  },
  btnText: { color: "#FFFFFF", fontWeight: "800", fontSize: 13 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(24, 34, 47, 0.55)",
    justifyContent: "flex-end",
  },
  modalSheet: {
    backgroundColor: theme.colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    gap: 12,
  },
  catalogRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 10,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.bg,
  },
  catalogRowSelected: {
    borderColor: theme.colors.accent,
    backgroundColor: theme.colors.accentSoft,
  },
  catalogRowExisting: {
    opacity: 0.65,
  },
  catalogXp: {
    fontSize: 12,
    fontWeight: "800",
    color: theme.colors.gold,
  },
  catalogAddedTag: {
    fontSize: 11,
    fontWeight: "800",
    color: theme.colors.inkMuted,
  },
  catalogSelectedTag: {
    fontSize: 16,
    fontWeight: "900",
    color: theme.colors.accent,
  },
  chapterAdminRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.bg,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  chapterAdminRowDragging: {
    backgroundColor: theme.colors.surface,
    borderColor: theme.colors.accent,
    shadowColor: "#000",
    shadowOpacity: 0.16,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  chapterDragHandle: {
    paddingHorizontal: 4,
    paddingVertical: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  chapterDragHandleText: {
    fontSize: 16,
    fontWeight: "800",
    color: theme.colors.inkMuted,
    letterSpacing: -1,
  },
  chapterAdminActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  chapterSmallBtn: {
    backgroundColor: theme.colors.surfaceAlt,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: theme.radius.sm,
  },
  chapterSmallBtnText: {
    fontSize: 13,
    fontWeight: "800",
  },
  chapterCompleteBtn: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: theme.radius.sm,
  },
  chapterAddBox: {
    marginTop: 8,
    gap: 8,
  },
  chapterTargetWrap: {
    gap: 6,
    marginBottom: 4,
  },
});
