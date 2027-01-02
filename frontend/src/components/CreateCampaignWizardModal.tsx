import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { buildInviteLinks, createCampaign } from "../api/client";
import { DraggableChapterList } from "./DraggableChapterList";
import { theme } from "../theme";
import type {
  CampaignDetailOut,
  LootTemplateOut,
  PlayerClassOut,
  QuestPackageOut,
  QuestTemplateOut,
} from "../types/api";

interface Props {
  visible: boolean;
  packages: QuestPackageOut[];
  packagesLoading?: boolean;
  lootCatalog: LootTemplateOut[];
  lootCatalogLoading?: boolean;
  lootCatalogError?: boolean;
  onRetryLootCatalog?: () => void;
  classes: PlayerClassOut[];
  defaultClassId?: string | null;
  onClose: () => void;
  onCampaignCreated: (campaign: CampaignDetailOut) => void;
  onFinished: (campaign: CampaignDetailOut) => void;
}

type WizardStep = 1 | 2 | 3 | 4;
type ScopeFilter = "all" | "matching" | "general" | "country" | "city";
type LootCategoryFilter = "all" | "genuss" | "entscheidung" | "komfort" | "erlebnis";

interface DraftChapter {
  draftId: string;
  title: string;
  location_ref: string;
}

const LOOT_CATEGORY_LABELS: Record<string, string> = {
  genuss: "🍽️ Genuss",
  entscheidung: "🎯 Entscheidung",
  komfort: "✨ Komfort",
  erlebnis: "🎟️ Erlebnis",
};

const DEFAULT_LOOT_IDS = new Set([
  "loot_coffee_dessert",
  "loot_snack_free",
  "loot_playlist_boss",
  "loot_day_veto",
  "loot_restaurant_king",
  "loot_souvenir_budget",
]);

const SCOPE_LABELS: Record<"general" | "country" | "city", string> = {
  general: "Allgemein",
  country: "Land",
  city: "Stadt",
};

function matchesLocationText(pkg: QuestPackageOut, locationText: string): boolean {
  const q = locationText.trim().toLowerCase();
  if (!q) return false;
  const tokens = q.split(/[\s,;&/+-]+/).filter((t) => t.length >= 2);
  const haystack = `${pkg.name} ${pkg.location_ref || ""} ${pkg.description || ""}`.toLowerCase();
  return tokens.some((tok) => haystack.includes(tok));
}

export const CreateCampaignWizardModal: React.FC<Props> = ({
  visible,
  packages,
  packagesLoading = false,
  lootCatalog,
  lootCatalogLoading = false,
  lootCatalogError = false,
  onRetryLootCatalog,
  classes,
  defaultClassId,
  onClose,
  onCampaignCreated,
  onFinished,
}) => {
  const [step, setStep] = useState<WizardStep>(1);
  const [title, setTitle] = useState("");
  const [location, setLocation] = useState("");
  const [selectedClassId, setSelectedClassId] = useState<string>(
    defaultClassId || classes[0]?.id || "map_ranger"
  );
  const [selectedTemplateIds, setSelectedTemplateIds] = useState<string[]>([]);
  const [hasEditedSelection, setHasEditedSelection] = useState(false);
  const [useChapters, setUseChapters] = useState(false);
  const [draftChapters, setDraftChapters] = useState<DraftChapter[]>([]);
  const [isDraggingChapter, setIsDraggingChapter] = useState(false);
  const [newChapterTitle, setNewChapterTitle] = useState("");
  const [newChapterLoc, setNewChapterLoc] = useState("");
  const [activeChapterTarget, setActiveChapterTarget] = useState<string>("global");
  const [chapterTemplateIds, setChapterTemplateIds] = useState<Record<string, string[]>>({});
  const [selectedLootIds, setSelectedLootIds] = useState<string[]>([]);
  const [hasEditedLootSelection, setHasEditedLootSelection] = useState(false);
  const [lootSearchQuery, setLootSearchQuery] = useState("");
  const [lootCategoryFilter, setLootCategoryFilter] = useState<LootCategoryFilter>("all");
  const [expandedPackages, setExpandedPackages] = useState<Record<string, boolean>>({});
  const [searchQuery, setSearchQuery] = useState("");
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>("all");
  const [submitting, setSubmitting] = useState(false);
  const [createdCampaign, setCreatedCampaign] = useState<CampaignDetailOut | null>(null);
  const [copiedFeedback, setCopiedFeedback] = useState<string | null>(null);

  // Reset wizard state whenever modal opens
  useEffect(() => {
    if (visible) {
      setStep(1);
      setTitle("");
      setLocation("");
      setSelectedClassId(defaultClassId || classes[0]?.id || "map_ranger");
      setSelectedTemplateIds([]);
      setHasEditedSelection(false);
      setUseChapters(false);
      setDraftChapters([]);
      setIsDraggingChapter(false);
      setNewChapterTitle("");
      setNewChapterLoc("");
      setActiveChapterTarget("global");
      setChapterTemplateIds({});
      setSelectedLootIds([]);
      setHasEditedLootSelection(false);
      setLootSearchQuery("");
      setLootCategoryFilter("all");
      setExpandedPackages({});
      setSearchQuery("");
      setScopeFilter("all");
      setSubmitting(false);
      setCreatedCampaign(null);
      setCopiedFeedback(null);
    }
  }, [visible, defaultClassId, classes]);

  const locationSuggestions = useMemo(() => {
    const seen = new Set<string>();
    const list: { label: string; icon: string }[] = [];
    for (const pkg of packages) {
      if (pkg.scope === "general" || !pkg.location_ref) continue;
      if (seen.has(pkg.location_ref)) continue;
      seen.add(pkg.location_ref);
      list.push({ label: pkg.location_ref, icon: pkg.icon || "📍" });
    }
    return list;
  }, [packages]);

  const availableChapterLocationSuggestions = useMemo(() => {
    const used = new Set<string>();
    for (const ch of draftChapters) {
      if (ch.title.trim()) used.add(ch.title.trim().toLowerCase());
      if (ch.location_ref.trim()) used.add(ch.location_ref.trim().toLowerCase());
    }
    return locationSuggestions.filter((s) => !used.has(s.label.trim().toLowerCase()));
  }, [locationSuggestions, draftChapters]);

  const chaptersActive = useChapters && draftChapters.length > 0;

  // Map templateId -> owner ("global" or chapter draftId)
  const templateOwnerMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const id of selectedTemplateIds) map.set(id, "global");
    if (chaptersActive) {
      for (const ch of draftChapters) {
        for (const id of chapterTemplateIds[ch.draftId] || []) {
          map.set(id, ch.draftId);
        }
      }
    }
    return map;
  }, [selectedTemplateIds, chaptersActive, draftChapters, chapterTemplateIds]);

  const currentTargetIds = useMemo(() => {
    if (!chaptersActive || activeChapterTarget === "global") {
      return selectedTemplateIds;
    }
    return chapterTemplateIds[activeChapterTarget] || [];
  }, [chaptersActive, activeChapterTarget, selectedTemplateIds, chapterTemplateIds]);

  const selectedSet = useMemo(() => new Set(currentTargetIds), [currentTargetIds]);

  const totalSelectedQuestCount = useMemo(() => {
    if (!chaptersActive) return selectedTemplateIds.length;
    let count = selectedTemplateIds.length;
    for (const ch of draftChapters) {
      count += (chapterTemplateIds[ch.draftId] || []).length;
    }
    return count;
  }, [chaptersActive, selectedTemplateIds, draftChapters, chapterTemplateIds]);

  const activeLocationHint = useMemo(() => {
    if (chaptersActive && activeChapterTarget !== "global") {
      const ch = draftChapters.find((c) => c.draftId === activeChapterTarget);
      if (ch) return ch.location_ref || ch.title;
    }
    return location;
  }, [chaptersActive, activeChapterTarget, draftChapters, location]);

  const addDraftChapter = (chTitle: string, chLoc?: string) => {
    const cleanTitle = chTitle.trim();
    if (!cleanTitle) return;
    const id = `ch_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setDraftChapters((prev) => [
      ...prev,
      { draftId: id, title: cleanTitle, location_ref: (chLoc ?? cleanTitle).trim() },
    ]);
    setNewChapterTitle("");
    setNewChapterLoc("");
  };

  const removeDraftChapter = (draftId: string) => {
    setDraftChapters((prev) => prev.filter((c) => c.draftId !== draftId));
    setChapterTemplateIds((prev) => {
      const next = { ...prev };
      delete next[draftId];
      return next;
    });
    if (activeChapterTarget === draftId) {
      setActiveChapterTarget("global");
    }
  };

  const reorderDraftChapter = (fromIndex: number, toIndex: number) => {
    setDraftChapters((prev) => {
      if (
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= prev.length ||
        toIndex >= prev.length ||
        fromIndex === toIndex
      ) {
        return prev;
      }
      const copy = [...prev];
      const [item] = copy.splice(fromIndex, 1);
      copy.splice(toIndex, 0, item);
      return copy;
    });
  };

  const moveDraftChapter = (index: number, delta: -1 | 1) => {
    reorderDraftChapter(index, index + delta);
  };

  const preselectForLocation = (loc: string) => {
    if (useChapters && draftChapters.length > 0) {
      const used = new Set<string>();
      const globalIds: string[] = [];
      const perChapter: Record<string, string[]> = {};

      // Put general packages into travel-wide (global)
      for (const pkg of packages) {
        if (pkg.scope === "general") {
          for (const tpl of pkg.templates || []) {
            if (!used.has(tpl.id)) {
              used.add(tpl.id);
              globalIds.push(tpl.id);
            }
          }
        }
      }

      // Match each chapter's location/title to packages
      for (const ch of draftChapters) {
        const chLoc = ch.location_ref || ch.title;
        const ids: string[] = [];
        for (const pkg of packages) {
          if (pkg.scope === "general") continue;
          if (matchesLocationText(pkg, chLoc)) {
            for (const tpl of pkg.templates || []) {
              if (!used.has(tpl.id)) {
                used.add(tpl.id);
                ids.push(tpl.id);
              }
            }
          }
        }
        perChapter[ch.draftId] = ids;
      }

      setSelectedTemplateIds(globalIds);
      setChapterTemplateIds(perChapter);
      setActiveChapterTarget(draftChapters[0].draftId);
      return;
    }

    const ids = new Set<string>();
    for (const pkg of packages) {
      const shouldInclude = pkg.scope === "general" || matchesLocationText(pkg, loc);
      if (shouldInclude) {
        for (const tpl of pkg.templates || []) {
          ids.add(tpl.id);
        }
      }
    }
    setSelectedTemplateIds(Array.from(ids));
  };

  const handleGoToStep2 = () => {
    if (title.trim().length < 2) {
      Alert.alert("Name fehlt", "Bitte gib deiner Reise-Challenge einen Namen (mind. 2 Zeichen).");
      return;
    }
    if (!hasEditedSelection) {
      preselectForLocation(location);
    }
    setStep(2);
  };

  const handleGoToStep3 = () => {
    if (!hasEditedLootSelection) {
      const defaults = lootCatalog.filter((l) => DEFAULT_LOOT_IDS.has(l.id)).map((l) => l.id);
      setSelectedLootIds(defaults.length > 0 ? defaults : lootCatalog.slice(0, 6).map((l) => l.id));
    }
    setStep(3);
  };

  useEffect(() => {
    if (step === 3 && !hasEditedLootSelection && selectedLootIds.length === 0 && lootCatalog.length > 0) {
      const defaults = lootCatalog.filter((l) => DEFAULT_LOOT_IDS.has(l.id)).map((l) => l.id);
      setSelectedLootIds(defaults.length > 0 ? defaults : lootCatalog.slice(0, 6).map((l) => l.id));
    }
  }, [step, hasEditedLootSelection, selectedLootIds.length, lootCatalog]);

  const selectedLootSet = useMemo(() => new Set(selectedLootIds), [selectedLootIds]);

  const toggleLootTemplate = (lootId: string) => {
    setHasEditedLootSelection(true);
    setSelectedLootIds((prev) =>
      prev.includes(lootId) ? prev.filter((id) => id !== lootId) : [...prev, lootId]
    );
  };

  const filteredLootCatalog = useMemo(() => {
    const q = lootSearchQuery.trim().toLowerCase();
    return lootCatalog.filter((item) => {
      if (lootCategoryFilter !== "all" && item.category !== lootCategoryFilter) {
        return false;
      }
      if (!q) return true;
      return `${item.title} ${item.description || ""} ${item.category}`.toLowerCase().includes(q);
    });
  }, [lootCatalog, lootCategoryFilter, lootSearchQuery]);

  const _assignTemplatesToTarget = (tplIds: string[], add: boolean) => {
    setHasEditedSelection(true);
    const idSet = new Set(tplIds);

    if (!chaptersActive || activeChapterTarget === "global") {
      if (add && chaptersActive) {
        // Remove from any chapter to avoid duplicates
        setChapterTemplateIds((prev) => {
          const next: Record<string, string[]> = {};
          for (const [cid, list] of Object.entries(prev)) {
            next[cid] = list.filter((id) => !idSet.has(id));
          }
          return next;
        });
      }
      setSelectedTemplateIds((prev) => {
        const next = new Set(prev);
        for (const id of tplIds) {
          if (add) next.add(id);
          else next.delete(id);
        }
        return Array.from(next);
      });
      return;
    }

    const targetId = activeChapterTarget;
    if (add) {
      // Remove from global and other chapters so each template lives in one chapter
      setSelectedTemplateIds((prev) => prev.filter((id) => !idSet.has(id)));
    }
    setChapterTemplateIds((prev) => {
      const next: Record<string, string[]> = {};
      for (const ch of draftChapters) {
        const existing = prev[ch.draftId] || [];
        if (ch.draftId === targetId) {
          const s = new Set(existing);
          for (const id of tplIds) {
            if (add) s.add(id);
            else s.delete(id);
          }
          next[ch.draftId] = Array.from(s);
        } else {
          next[ch.draftId] = add ? existing.filter((id) => !idSet.has(id)) : existing;
        }
      }
      return next;
    });
  };

  const togglePackageAll = (pkg: QuestPackageOut) => {
    const tplIds = (pkg.templates || []).map((t) => t.id);
    if (tplIds.length === 0) return;
    const allSelected = tplIds.every((id) => selectedSet.has(id));
    _assignTemplatesToTarget(tplIds, !allSelected);
  };

  const toggleSingleTemplate = (templateId: string) => {
    _assignTemplatesToTarget([templateId], !selectedSet.has(templateId));
  };

  const toggleExpand = (pkgId: string) => {
    setExpandedPackages((prev) => ({ ...prev, [pkgId]: !prev[pkgId] }));
  };

  const filteredPackages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return packages
      .filter((pkg) => {
        if (scopeFilter === "matching") {
          return pkg.scope === "general" || matchesLocationText(pkg, activeLocationHint);
        }
        if (scopeFilter !== "all" && pkg.scope !== scopeFilter) {
          return false;
        }
        if (!q) return true;
        const pkgMatch = `${pkg.name} ${pkg.location_ref || ""} ${pkg.description || ""}`
          .toLowerCase()
          .includes(q);
        const tplMatch = (pkg.templates || []).some((tpl) =>
          `${tpl.title} ${tpl.description || ""}`.toLowerCase().includes(q)
        );
        return pkgMatch || tplMatch;
      })
      .sort((a, b) => {
        const aMatch = matchesLocationText(a, activeLocationHint) ? 0 : a.scope === "general" ? 1 : 2;
        const bMatch = matchesLocationText(b, activeLocationHint) ? 0 : b.scope === "general" ? 1 : 2;
        return aMatch - bMatch;
      });
  }, [packages, scopeFilter, searchQuery, activeLocationHint]);

  const handleCreateCampaign = async () => {
    setSubmitting(true);
    try {
      const created = await createCampaign({
        title: title.trim(),
        location: location.trim() || undefined,
        class_id: selectedClassId,
        import_template_ids: selectedTemplateIds,
        import_loot_template_ids: selectedLootIds,
        seed_default_loot: false,
        chapters: chaptersActive
          ? draftChapters.map((ch) => ({
              title: ch.title,
              location_ref: ch.location_ref || undefined,
              import_template_ids: chapterTemplateIds[ch.draftId] || [],
            }))
          : undefined,
      });
      setCreatedCampaign(created);
      onCampaignCreated(created);
      setStep(4);
    } catch (err: any) {
      Alert.alert(
        "Fehler",
        err?.response?.data?.detail || "Reise-Challenge konnte nicht erstellt werden."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const inviteLinks = useMemo(
    () => (createdCampaign ? buildInviteLinks(createdCampaign.invite_code) : null),
    [createdCampaign]
  );

  const handleShareInvite = async () => {
    if (!createdCampaign || !inviteLinks) return;
    const locSuffix = createdCampaign.location ? ` (${createdCampaign.location})` : "";
    const message =
      `🗺️ Komm in meine Reise-Challenge „${createdCampaign.title}“${locSuffix} bei Travel Quest RPG!\n\n` +
      `Direkt beitreten:\n${inviteLinks.webUrl}\n\n` +
      `Oder Code in der App eingeben: ${inviteLinks.code}`;
    try {
      await Share.share({
        title: `Einladung: ${createdCampaign.title}`,
        message,
        url: inviteLinks.webUrl,
      });
    } catch {
      // User dismissed share sheet
    }
  };

  const handleCopyText = async (text: string, label: string) => {
    if (Platform.OS === "web" && typeof navigator !== "undefined" && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(text);
        setCopiedFeedback(`${label} kopiert!`);
        setTimeout(() => setCopiedFeedback(null), 2500);
        return;
      } catch {
        // Fallback to Share below
      }
    }
    try {
      await Share.share({ message: text });
    } catch {
      // ignore
    }
  };

  const handleRequestClose = () => {
    if (step === 4 && createdCampaign) {
      onFinished(createdCampaign);
      return;
    }
    onClose();
  };

  const renderTemplateRow = (tpl: QuestTemplateOut) => {
    const checked = selectedSet.has(tpl.id);
    const owner = templateOwnerMap.get(tpl.id);
    const otherOwnerLabel =
      chaptersActive && owner && owner !== activeChapterTarget
        ? owner === "global"
          ? "Reise-weit"
          : draftChapters.find((c) => c.draftId === owner)?.title || "Anderes Kapitel"
        : null;
    return (
      <Pressable
        key={tpl.id}
        onPress={() => toggleSingleTemplate(tpl.id)}
        style={[styles.tplRow, checked && styles.tplRowSelected]}
      >
        <View style={[styles.checkbox, checked && styles.checkboxChecked]}>
          {checked && <Text style={styles.checkboxMark}>✓</Text>}
        </View>
        <View style={{ flex: 1 }}>
          <View style={styles.tplTopRow}>
            <Text style={styles.tplTitle}>
              {tpl.title}
            </Text>
            <View style={styles.xpBadge}>
              <Text style={styles.xpBadgeText}>+{tpl.base_xp} XP</Text>
            </View>
          </View>
          {otherOwnerLabel ? (
            <Text style={styles.otherChapterHint}>
              Bereits in „{otherOwnerLabel}“ (tippen zum Verschieben)
            </Text>
          ) : null}
          {!!tpl.description && (
            <Text style={styles.tplDesc}>
              {tpl.description}
            </Text>
          )}
          <View style={styles.tplMetaRow}>
            {tpl.is_coop && (
              <View style={styles.coopPill}>
                <Text style={styles.coopPillText}>🤝 Coop</Text>
              </View>
            )}
            {tpl.max_claims === 1 && (
              <View style={styles.firstClaimPill}>
                <Text style={styles.firstClaimPillText}>⚡ First-Claim</Text>
              </View>
            )}
            {(tpl.target_count || 1) > 1 && (
              <View style={styles.progressPill}>
                <Text style={styles.progressPillText}>
                  🎯 {tpl.target_count}× {tpl.progress_unit || "Zähler"}
                </Text>
              </View>
            )}
            {tpl.types.map((t) => (
              <View key={t.id} style={styles.typeChip}>
                <Text style={styles.typeChipText}>
                  {t.icon ? `${t.icon} ` : ""}
                  {t.name}
                </Text>
              </View>
            ))}
          </View>
        </View>
      </Pressable>
    );
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={handleRequestClose}
    >
      <View style={styles.root}>
        {/* Wizard Header */}
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerKicker}>REISE-CHALLENGE WIZARD</Text>
            <Text style={styles.headerTitle}>
              {step === 1
                ? "Name & Reiseziel"
                : step === 2
                  ? "Quest-Store"
                  : step === 3
                    ? "Loot-Katalog"
                    : "Spieler einladen"}
            </Text>
          </View>
          <Pressable style={styles.closeBtn} onPress={handleRequestClose}>
            <Text style={styles.closeBtnText}>✕</Text>
          </Pressable>
        </View>

        {/* Step Indicator */}
        <View style={styles.stepper}>
          {(
            [
              { num: 1, label: "Reise" },
              { num: 2, label: "Quests" },
              { num: 3, label: "Loots" },
              { num: 4, label: "Einladen" },
            ] as const
          ).map((item, idx) => {
            const isActive = step === item.num;
            const isDone = step > item.num;
            return (
              <React.Fragment key={item.num}>
                <View style={styles.stepItem}>
                  <View
                    style={[
                      styles.stepDot,
                      isActive && styles.stepDotActive,
                      isDone && styles.stepDotDone,
                    ]}
                  >
                    <Text
                      style={[
                        styles.stepDotText,
                        (isActive || isDone) && styles.stepDotTextLight,
                      ]}
                    >
                      {isDone ? "✓" : item.num}
                    </Text>
                  </View>
                  <Text
                    style={[
                      styles.stepLabel,
                      isActive && styles.stepLabelActive,
                      isDone && styles.stepLabelDone,
                    ]}
                  >
                    {item.label}
                  </Text>
                </View>
                {idx < 3 && (
                  <View style={[styles.stepLine, step > item.num && styles.stepLineDone]} />
                )}
              </React.Fragment>
            );
          })}
        </View>

        {/* STEP 1: Name & Ort */}
        {step === 1 && (
          <View style={styles.body}>
            <ScrollView
              contentContainerStyle={styles.step1Content}
              keyboardShouldPersistTaps="handled"
              scrollEnabled={!isDraggingChapter}
            >
              <View style={styles.heroCard}>
                <Text style={styles.heroEmoji}>🧭</Text>
                <Text style={styles.heroTitle}>Wohin geht euer Abenteuer?</Text>
                <Text style={styles.heroDesc}>
                  Gib eurer Reise-Challenge einen Namen und ein Ziel. Im nächsten Schritt kannst du
                  im Quest-Store passende Pakete und einzelne Quests zusammenstellen.
                </Text>
              </View>

              <View style={styles.formCard}>
                <Text style={styles.fieldLabel}>Name der Reise-Challenge *</Text>
                <TextInput
                  style={styles.input}
                  placeholder="z. B. Japan 2026 – Kirschblüten-Crew"
                  placeholderTextColor={theme.colors.inkMuted}
                  value={title}
                  onChangeText={setTitle}
                  autoFocus
                />

                <Text style={[styles.fieldLabel, { marginTop: 14 }]}>Ort / Reiseziel</Text>
                <TextInput
                  style={styles.input}
                  placeholder="z. B. Japan, Tokio, Kyoto..."
                  placeholderTextColor={theme.colors.inkMuted}
                  value={location}
                  onChangeText={setLocation}
                />

                {locationSuggestions.length > 0 && (
                  <View style={styles.suggestionsBlock}>
                    <Text style={styles.suggestionsLabel}>Beliebte Ziele im Quest-Store</Text>
                    <View style={styles.chipsWrap}>
                      {locationSuggestions.map((s) => {
                        const active =
                          location.trim().toLowerCase() === s.label.toLowerCase();
                        return (
                          <Pressable
                            key={s.label}
                            style={[styles.locChip, active && styles.locChipActive]}
                            onPress={() => {
                              setLocation(s.label);
                              if (!title.trim()) {
                                setTitle(`${s.label} ${new Date().getFullYear()}`);
                              }
                            }}
                          >
                            <Text
                              style={[
                                styles.locChipText,
                                active && styles.locChipTextActive,
                              ]}
                            >
                              {s.icon} {s.label}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                )}
              </View>

              {/* Optional Story Chapters Setup */}
              <View style={styles.formCard}>
                <View style={styles.chapterToggleRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.fieldLabel}>📖 Story-Kapitel (optional)</Text>
                    <Text style={styles.classHint}>
                      Teile eine Rundreise in Stationen/Kapitel auf (z. B. Tokio → Kyoto → Osaka)
                      und wähle Quests pro Kapitel separat aus.
                    </Text>
                  </View>
                  <Switch value={useChapters} onValueChange={setUseChapters} />
                </View>

                {useChapters && (
                  <View style={styles.chapterBuilder}>
                    {draftChapters.length > 0 && (
                      <DraggableChapterList
                        items={draftChapters}
                        keyExtractor={(ch) => ch.draftId}
                        onReorder={reorderDraftChapter}
                        onDragStateChange={setIsDraggingChapter}
                        renderItem={({ item: ch, index: idx, isDragging, canDrag, dragHandleProps }) => (
                          <View
                            style={[
                              styles.draftChapterRow,
                              isDragging && styles.draftChapterRowDragging,
                            ]}
                          >
                            {canDrag && (
                              <View
                                {...dragHandleProps}
                                style={[styles.dragHandle, dragHandleProps.style]}
                              >
                                <Text style={styles.dragHandleText}>⋮⋮</Text>
                              </View>
                            )}
                            <View style={styles.draftChapterBadge}>
                              <Text style={styles.draftChapterBadgeText}>{idx + 1}</Text>
                            </View>
                            <View style={{ flex: 1 }}>
                              <Text style={styles.draftChapterTitle}>{ch.title}</Text>
                              {ch.location_ref && ch.location_ref !== ch.title ? (
                                <Text style={styles.draftChapterLoc}>📍 {ch.location_ref}</Text>
                              ) : null}
                            </View>
                            <View style={styles.draftChapterActions}>
                              {idx > 0 && (
                                <Pressable
                                  style={styles.draftChapterIconBtn}
                                  onPress={() => moveDraftChapter(idx, -1)}
                                >
                                  <Text style={styles.draftChapterIconText}>↑</Text>
                                </Pressable>
                              )}
                              {idx < draftChapters.length - 1 && (
                                <Pressable
                                  style={styles.draftChapterIconBtn}
                                  onPress={() => moveDraftChapter(idx, 1)}
                                >
                                  <Text style={styles.draftChapterIconText}>↓</Text>
                                </Pressable>
                              )}
                              <Pressable
                                style={styles.draftChapterRemoveBtn}
                                onPress={() => removeDraftChapter(ch.draftId)}
                              >
                                <Text style={styles.draftChapterRemoveText}>✕</Text>
                              </Pressable>
                            </View>
                          </View>
                        )}
                      />
                    )}

                    {draftChapters.length > 1 && (
                      <Text style={styles.dragHint}>
                        Tipp: Über ⋮⋮ per Drag & Drop ziehen oder mit ↑/↓ sortieren.
                      </Text>
                    )}

                    <View style={styles.draftAddRow}>
                      <TextInput
                        style={[styles.input, { flex: 1 }]}
                        placeholder="Kapitel / Station (z. B. Tokio)"
                        placeholderTextColor={theme.colors.inkMuted}
                        value={newChapterTitle}
                        onChangeText={setNewChapterTitle}
                        onSubmitEditing={() => addDraftChapter(newChapterTitle, newChapterLoc || newChapterTitle)}
                      />
                      <Pressable
                        style={styles.draftAddBtn}
                        onPress={() => addDraftChapter(newChapterTitle, newChapterLoc || newChapterTitle)}
                      >
                        <Text style={styles.draftAddBtnText}>＋</Text>
                      </Pressable>
                    </View>

                    {availableChapterLocationSuggestions.length > 0 && (
                      <View style={styles.chipsWrap}>
                        {availableChapterLocationSuggestions.map((s) => (
                          <Pressable
                            key={`ch_sug_${s.label}`}
                            style={styles.locChip}
                            onPress={() => addDraftChapter(s.label, s.label)}
                          >
                            <Text style={styles.locChipText}>
                              ＋ {s.icon} {s.label}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    )}
                  </View>
                )}
              </View>

              {classes.length > 0 && (
                <View style={styles.formCard}>
                  <Text style={styles.fieldLabel}>Deine Klasse für diese Reise</Text>
                  <Text style={styles.classHint}>
                    Standardmäßig wird deine Profil-Klasse gewählt. Optional kannst du für diese
                    Reise eine andere Klasse wählen.
                  </Text>
                  <View style={styles.classList}>
                    {classes.map((cls) => {
                      const active = selectedClassId === cls.id;
                      return (
                        <Pressable
                          key={cls.id}
                          onPress={() => setSelectedClassId(cls.id)}
                          style={[styles.classOption, active && styles.classOptionActive]}
                        >
                          <Text style={styles.classOptionIcon}>{cls.icon}</Text>
                          <View style={{ flex: 1 }}>
                            <View style={styles.classOptionTitleRow}>
                              <Text style={styles.classOptionTitle}>{cls.name}</Text>
                              {defaultClassId === cls.id && (
                                <View style={styles.profileDefaultPill}>
                                  <Text style={styles.profileDefaultPillText}>Profil-Standard</Text>
                                </View>
                              )}
                            </View>
                            <Text style={styles.classOptionPerks}>
                              {cls.perks
                                .map(
                                  (p) =>
                                    `+${Math.round((p.xp_multiplier - 1) * 100)}% ${p.quest_type_name}`
                                )
                                .join(" · ")}
                            </Text>
                          </View>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              )}

              <View style={styles.infoBanner}>
                <Text style={styles.infoBannerText}>
                  💡 Die Reise startet zunächst im Status „In Planung“. Bis zum Abschluss deiner
                  ersten Quest kannst du deine Klasse kostenlos wechseln – danach kostet ein Wechsel
                  200 XP.
                </Text>
              </View>
            </ScrollView>

            <View style={styles.footer}>
              <Pressable style={styles.secondaryBtn} onPress={onClose}>
                <Text style={styles.secondaryBtnText}>Abbrechen</Text>
              </Pressable>
              <Pressable style={styles.primaryBtn} onPress={handleGoToStep2}>
                <Text style={styles.primaryBtnText}>Weiter zum Quest-Store →</Text>
              </Pressable>
            </View>
          </View>
        )}

        {/* STEP 2: Quest-Store */}
        {step === 2 && (
          <View style={styles.body}>
            {chaptersActive && (
              <View style={styles.wizardChapterBar}>
                <Text style={styles.wizardChapterBarLabel}>
                  📖 Quests auswählen für:
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 6 }}
                >
                  <Pressable
                    style={[
                      styles.wizardChapterPill,
                      activeChapterTarget === "global" && styles.wizardChapterPillActive,
                    ]}
                    onPress={() => setActiveChapterTarget("global")}
                  >
                    <Text
                      style={[
                        styles.wizardChapterPillText,
                        activeChapterTarget === "global" && styles.wizardChapterPillTextActive,
                      ]}
                    >
                      🌍 Reise-weit ({selectedTemplateIds.length})
                    </Text>
                  </Pressable>
                  {draftChapters.map((ch, idx) => {
                    const count = (chapterTemplateIds[ch.draftId] || []).length;
                    const active = activeChapterTarget === ch.draftId;
                    return (
                      <Pressable
                        key={ch.draftId}
                        style={[
                          styles.wizardChapterPill,
                          active && styles.wizardChapterPillActive,
                        ]}
                        onPress={() => setActiveChapterTarget(ch.draftId)}
                      >
                        <Text
                          style={[
                            styles.wizardChapterPillText,
                            active && styles.wizardChapterPillTextActive,
                          ]}
                        >
                          {idx + 1}. {ch.title} ({count})
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
            )}
            <View style={styles.storeTopControls}>
              <TextInput
                style={styles.searchInput}
                placeholder="🔍 Pakete oder Quests durchsuchen..."
                placeholderTextColor={theme.colors.inkMuted}
                value={searchQuery}
                onChangeText={setSearchQuery}
              />
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.filterRow}
              >
                {(
                  [
                    { key: "all", label: "Alle" },
                    ...(location.trim()
                      ? [{ key: "matching" as const, label: `📍 Passend (${location.trim()})` }]
                      : []),
                    { key: "general", label: "🌍 Allgemein" },
                    { key: "country", label: "🗺️ Länder" },
                    { key: "city", label: "🏙️ Städte" },
                  ] as { key: ScopeFilter; label: string }[]
                ).map((f) => {
                  const active = scopeFilter === f.key;
                  return (
                    <Pressable
                      key={f.key}
                      onPress={() => setScopeFilter(f.key)}
                      style={[styles.filterPill, active && styles.filterPillActive]}
                    >
                      <Text
                        style={[styles.filterPillText, active && styles.filterPillTextActive]}
                      >
                        {f.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>

            <ScrollView contentContainerStyle={styles.storeList}>
              {packagesLoading ? (
                <ActivityIndicator style={{ marginTop: 40 }} color={theme.colors.primary} />
              ) : filteredPackages.length === 0 ? (
                <View style={styles.emptyStoreBox}>
                  <Text style={styles.emptyStoreTitle}>Keine passenden Pakete gefunden</Text>
                  <Text style={styles.emptyStoreDesc}>
                    Passe deine Suche oder den Filter an – du kannst auch eigene Quests später in
                    der Challenge erstellen.
                  </Text>
                </View>
              ) : (
                filteredPackages.map((pkg) => {
                  const templates = pkg.templates || [];
                  const selectedInPkg = templates.filter((t) => selectedSet.has(t.id)).length;
                  const allInPkg = templates.length > 0 && selectedInPkg === templates.length;
                  const someInPkg = selectedInPkg > 0 && !allInPkg;
                  const isExpanded = !!expandedPackages[pkg.id];
                  const isRecommended = matchesLocationText(pkg, activeLocationHint);

                  return (
                    <View
                      key={pkg.id}
                      style={[
                        styles.storeCard,
                        allInPkg && styles.storeCardSelected,
                        someInPkg && styles.storeCardPartial,
                      ]}
                    >
                      <View style={styles.storeCardHeader}>
                        <View style={styles.storeIconTile}>
                          <Text style={styles.storeIcon}>{pkg.icon || "🗺️"}</Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <View style={styles.storeBadgeRow}>
                            <View style={styles.scopeBadge}>
                              <Text style={styles.scopeBadgeText}>
                                {SCOPE_LABELS[pkg.scope]}
                              </Text>
                            </View>
                            {isRecommended && (
                              <View style={styles.recommendedBadge}>
                                <Text style={styles.recommendedBadgeText}>★ Passend</Text>
                              </View>
                            )}
                          </View>
                          <Text style={styles.storeCardTitle}>{pkg.name}</Text>
                          {!!pkg.description && (
                            <Text style={styles.storeCardDesc}>
                              {pkg.description}
                            </Text>
                          )}
                        </View>
                      </View>

                      <View style={styles.storeCardFooter}>
                        <Pressable
                          style={styles.expandBtn}
                          onPress={() => toggleExpand(pkg.id)}
                        >
                          <Text style={styles.expandBtnText}>
                            {isExpanded
                              ? `Quests ausblenden ▴`
                              : `Quests ansehen (${templates.length}) ▾`}
                          </Text>
                        </Pressable>

                        <Pressable
                          style={[
                            styles.cartBtn,
                            allInPkg && styles.cartBtnSelected,
                            someInPkg && styles.cartBtnPartial,
                          ]}
                          onPress={() => togglePackageAll(pkg)}
                        >
                          <Text
                            style={[
                              styles.cartBtnText,
                              (allInPkg || someInPkg) && styles.cartBtnTextLight,
                            ]}
                          >
                            {allInPkg
                              ? `✓ Im Gepäck (${selectedInPkg})`
                              : someInPkg
                                ? `${selectedInPkg}/${templates.length} gewählt`
                                : `+ Paket (${templates.length})`}
                          </Text>
                        </Pressable>
                      </View>

                      {isExpanded && (
                        <View style={styles.templatesList}>
                          {templates.map(renderTemplateRow)}
                        </View>
                      )}
                    </View>
                  );
                })
              )}
            </ScrollView>

            {/* Sticky Cart / Bag Summary + Footer */}
            <View style={styles.cartSummaryBar}>
              <View style={styles.cartSummaryRow}>
                <Text style={styles.cartSummaryText}>
                  🎒 {totalSelectedQuestCount}{" "}
                  {totalSelectedQuestCount === 1 ? "Quest" : "Quests"} ausgewählt
                  {chaptersActive ? ` (${draftChapters.length} Kapitel)` : ""}
                </Text>
                {currentTargetIds.length > 0 && (
                  <Pressable
                    onPress={() => {
                      setHasEditedSelection(true);
                      if (!chaptersActive || activeChapterTarget === "global") {
                        setSelectedTemplateIds([]);
                      } else {
                        setChapterTemplateIds((prev) => ({
                          ...prev,
                          [activeChapterTarget]: [],
                        }));
                      }
                    }}
                  >
                    <Text style={styles.clearCartText}>
                      {chaptersActive ? "Kapitel leeren" : "Alle abwählen"}
                    </Text>
                  </Pressable>
                )}
              </View>
              <View style={styles.footerInline}>
                <Pressable
                  style={styles.secondaryBtn}
                  onPress={() => setStep(1)}
                  disabled={submitting}
                >
                  <Text style={styles.secondaryBtnText}>← Zurück</Text>
                </Pressable>
                <Pressable
                  style={styles.primaryBtn}
                  onPress={handleGoToStep3}
                  disabled={submitting}
                >
                  <Text style={styles.primaryBtnText}>Weiter zum Loot-Katalog →</Text>
                </Pressable>
              </View>
            </View>
          </View>
        )}

        {/* STEP 3: Loot-Katalog */}
        {step === 3 && (
          <View style={styles.body}>
            <View style={styles.storeTopControls}>
              <TextInput
                style={styles.searchInput}
                placeholder="🔍 Loot-Katalog durchsuchen..."
                placeholderTextColor={theme.colors.inkMuted}
                value={lootSearchQuery}
                onChangeText={setLootSearchQuery}
              />
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.filterRow}
              >
                {(
                  [
                    { key: "all", label: "Alle" },
                    { key: "genuss", label: "🍽️ Genuss" },
                    { key: "entscheidung", label: "🎯 Entscheidung" },
                    { key: "komfort", label: "✨ Komfort" },
                    { key: "erlebnis", label: "🎟️ Erlebnis" },
                  ] as { key: LootCategoryFilter; label: string }[]
                ).map((f) => {
                  const active = lootCategoryFilter === f.key;
                  return (
                    <Pressable
                      key={f.key}
                      onPress={() => setLootCategoryFilter(f.key)}
                      style={[styles.filterPill, active && styles.filterPillActive]}
                    >
                      <Text
                        style={[styles.filterPillText, active && styles.filterPillTextActive]}
                      >
                        {f.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>

            <ScrollView contentContainerStyle={styles.storeList}>
              <View style={styles.infoBanner}>
                <Text style={styles.infoBannerText}>
                  🎁 Wähle die Belohnungen für eure Reise aus. Spieler können diese Loots später
                  mehrmals mit ihren gesammelten XP erwerben – zusätzlich zu ihrem persönlichen
                  Profil-Loot.
                </Text>
              </View>

              {lootCatalogLoading ? (
                <ActivityIndicator style={{ marginTop: 40 }} color={theme.colors.primary} />
              ) : lootCatalogError ? (
                <View style={styles.emptyStoreBox}>
                  <Text style={styles.emptyStoreTitle}>Loot-Katalog konnte nicht geladen werden</Text>
                  <Text style={styles.emptyStoreDesc}>
                    Bitte prüfe deine Verbindung oder versuche es erneut. Du kannst eigene
                    Belohnungen auch später im Admin-Tab hinzufügen.
                  </Text>
                  {onRetryLootCatalog && (
                    <Pressable
                      style={[styles.secondaryBtn, { marginTop: 12, paddingHorizontal: 18 }]}
                      onPress={onRetryLootCatalog}
                    >
                      <Text style={styles.secondaryBtnText}>↻ Erneut laden</Text>
                    </Pressable>
                  )}
                </View>
              ) : filteredLootCatalog.length === 0 ? (
                <View style={styles.emptyStoreBox}>
                  <Text style={styles.emptyStoreTitle}>Keine passenden Loots gefunden</Text>
                  <Text style={styles.emptyStoreDesc}>
                    Passe deine Suche oder Kategorie an – eigene Belohnungen kannst du später auch
                    im Admin-Tab hinzufügen.
                  </Text>
                </View>
              ) : (
                filteredLootCatalog.map((item) => {
                  const checked = selectedLootSet.has(item.id);
                  return (
                    <Pressable
                      key={item.id}
                      onPress={() => toggleLootTemplate(item.id)}
                      style={[styles.tplRow, checked && styles.tplRowSelected]}
                    >
                      <View style={[styles.checkbox, checked && styles.checkboxChecked]}>
                        {checked && <Text style={styles.checkboxMark}>✓</Text>}
                      </View>
                      <Text style={{ fontSize: 26, marginTop: 1 }}>{item.icon || "🎁"}</Text>
                      <View style={{ flex: 1 }}>
                        <View style={styles.tplTopRow}>
                          <Text style={styles.tplTitle}>
                            {item.title}
                          </Text>
                          <View style={styles.xpBadge}>
                            <Text style={[styles.xpBadgeText, { color: theme.colors.gold }]}>
                              {item.xp_cost} XP
                            </Text>
                          </View>
                        </View>
                        {!!item.description && (
                          <Text style={styles.tplDesc}>
                            {item.description}
                          </Text>
                        )}
                        <View style={styles.tplMetaRow}>
                          <View style={styles.typeChip}>
                            <Text style={styles.typeChipText}>
                              {LOOT_CATEGORY_LABELS[item.category] || item.category}
                            </Text>
                          </View>
                        </View>
                      </View>
                    </Pressable>
                  );
                })
              )}
            </ScrollView>

            <View style={styles.cartSummaryBar}>
              <View style={styles.cartSummaryRow}>
                <Text style={styles.cartSummaryText}>
                  🎁 {selectedLootIds.length}{" "}
                  {selectedLootIds.length === 1 ? "Loot" : "Loots"} ausgewählt
                </Text>
                <View style={{ flexDirection: "row", gap: 14 }}>
                  {selectedLootIds.length < lootCatalog.length && (
                    <Pressable
                      onPress={() => {
                        setHasEditedLootSelection(true);
                        setSelectedLootIds(lootCatalog.map((l) => l.id));
                      }}
                    >
                      <Text style={[styles.clearCartText, { color: theme.colors.accent }]}>
                        Alle wählen
                      </Text>
                    </Pressable>
                  )}
                  {selectedLootIds.length > 0 && (
                    <Pressable
                      onPress={() => {
                        setHasEditedLootSelection(true);
                        setSelectedLootIds([]);
                      }}
                    >
                      <Text style={styles.clearCartText}>Alle abwählen</Text>
                    </Pressable>
                  )}
                </View>
              </View>
              <View style={styles.footerInline}>
                <Pressable
                  style={styles.secondaryBtn}
                  onPress={() => setStep(2)}
                  disabled={submitting}
                >
                  <Text style={styles.secondaryBtnText}>← Zurück</Text>
                </Pressable>
                <Pressable
                  style={styles.primaryBtn}
                  onPress={handleCreateCampaign}
                  disabled={submitting}
                >
                  <Text style={styles.primaryBtnText}>
                    {submitting ? "Erstelle..." : "Erstellen & Einladen →"}
                  </Text>
                </Pressable>
              </View>
            </View>
          </View>
        )}

        {/* STEP 4: Invite & Shareable Deep Link */}
        {step === 4 && createdCampaign && inviteLinks && (
          <View style={styles.body}>
            <ScrollView contentContainerStyle={styles.step3Content}>
              <View style={styles.successHero}>
                <Text style={styles.successEmoji}>🎉</Text>
                <Text style={styles.successTitle}>{createdCampaign.title}</Text>
                {!!createdCampaign.location && (
                  <Text style={styles.successLoc}>📍 {createdCampaign.location}</Text>
                )}
                <Text style={styles.successDesc}>
                  Deine Reise-Challenge ist startklar mit {selectedTemplateIds.length}{" "}
                  {selectedTemplateIds.length === 1 ? "Quest" : "Quests"} und{" "}
                  {selectedLootIds.length} {selectedLootIds.length === 1 ? "Loot" : "Loots"}. Lade
                  jetzt deine Mitreisenden per Link oder Code ein!
                </Text>
              </View>

              <View style={styles.inviteCard}>
                <Text style={styles.inviteLabel}>EINLADUNGSCODE</Text>
                <Text style={styles.inviteCodeBig}>{inviteLinks.code}</Text>

                <View style={styles.linkBox}>
                  <Text style={styles.linkLabel}>Shareable Deep Link</Text>
                  <Text style={styles.linkUrl} selectable>
                    {inviteLinks.webUrl}
                  </Text>
                  <Text style={styles.linkSubUrl} selectable>
                    App-Link: {inviteLinks.appUrl}
                  </Text>
                </View>

                <Pressable style={styles.sharePrimaryBtn} onPress={handleShareInvite}>
                  <Text style={styles.sharePrimaryBtnText}>📤 Einladungslink teilen</Text>
                </Pressable>

                <View style={styles.copyRow}>
                  <Pressable
                    style={styles.copyBtn}
                    onPress={() => handleCopyText(inviteLinks.webUrl, "Link")}
                  >
                    <Text style={styles.copyBtnText}>🔗 Link kopieren</Text>
                  </Pressable>
                  <Pressable
                    style={styles.copyBtn}
                    onPress={() => handleCopyText(inviteLinks.code, "Code")}
                  >
                    <Text style={styles.copyBtnText}>📋 Code kopieren</Text>
                  </Pressable>
                </View>

                {!!copiedFeedback && (
                  <Text style={styles.copiedToast}>✓ {copiedFeedback}</Text>
                )}
              </View>

              <View style={styles.infoBanner}>
                <Text style={styles.infoBannerText}>
                  🛡️ Neue Spieler, die über den Link beitreten, erscheinen bei dir im Admin-Tab zur
                  kurzen Freigabe. Du kannst den Link dort auch jederzeit erneut teilen.
                </Text>
              </View>
            </ScrollView>

            <View style={styles.footer}>
              <Pressable
                style={styles.primaryBtn}
                onPress={() => onFinished(createdCampaign)}
              >
                <Text style={styles.primaryBtnText}>Ab ins Abenteuer →</Text>
              </Pressable>
            </View>
          </View>
        )}
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: theme.colors.bg,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 12,
    backgroundColor: theme.colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  headerKicker: {
    fontSize: 11,
    fontWeight: "800",
    color: theme.colors.primary,
    letterSpacing: 0.8,
  },
  headerTitle: {
    fontSize: 21,
    fontWeight: "900",
    color: theme.colors.ink,
    marginTop: 2,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: theme.colors.surfaceAlt,
    alignItems: "center",
    justifyContent: "center",
  },
  closeBtnText: {
    fontSize: 16,
    fontWeight: "800",
    color: theme.colors.ink,
  },
  stepper: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
    paddingVertical: 12,
    backgroundColor: theme.colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  stepItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  stepDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: theme.colors.surfaceAlt,
    alignItems: "center",
    justifyContent: "center",
  },
  stepDotActive: {
    backgroundColor: theme.colors.primary,
  },
  stepDotDone: {
    backgroundColor: theme.colors.accent,
  },
  stepDotText: {
    fontSize: 12,
    fontWeight: "800",
    color: theme.colors.inkMuted,
  },
  stepDotTextLight: {
    color: "#FFFFFF",
  },
  stepLabel: {
    fontSize: 12.5,
    fontWeight: "700",
    color: theme.colors.inkMuted,
  },
  stepLabelActive: {
    color: theme.colors.primary,
    fontWeight: "800",
  },
  stepLabelDone: {
    color: theme.colors.accent,
  },
  stepLine: {
    flex: 1,
    height: 2,
    backgroundColor: theme.colors.border,
    marginHorizontal: 8,
  },
  stepLineDone: {
    backgroundColor: theme.colors.accent,
  },
  body: {
    flex: 1,
  },
  step1Content: {
    padding: 16,
    gap: 14,
  },
  heroCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    padding: 18,
    alignItems: "center",
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  heroEmoji: {
    fontSize: 38,
    marginBottom: 6,
  },
  heroTitle: {
    fontSize: 18,
    fontWeight: "900",
    color: theme.colors.ink,
    textAlign: "center",
  },
  heroDesc: {
    fontSize: 13.5,
    color: theme.colors.inkMuted,
    textAlign: "center",
    marginTop: 6,
    lineHeight: 19,
  },
  formCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  fieldLabel: {
    fontSize: 12.5,
    fontWeight: "800",
    color: theme.colors.ink,
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: theme.colors.bg,
    color: theme.colors.ink,
    fontSize: 15,
  },
  suggestionsBlock: {
    marginTop: 14,
  },
  suggestionsLabel: {
    fontSize: 11.5,
    fontWeight: "700",
    color: theme.colors.inkMuted,
    textTransform: "uppercase",
    marginBottom: 8,
  },
  chipsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  locChip: {
    backgroundColor: theme.colors.bg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: theme.radius.pill,
  },
  locChipActive: {
    backgroundColor: theme.colors.primarySoft,
    borderColor: theme.colors.primary,
  },
  locChipText: {
    fontSize: 13,
    fontWeight: "700",
    color: theme.colors.ink,
  },
  locChipTextActive: {
    color: theme.colors.primary,
  },
  infoBanner: {
    backgroundColor: theme.colors.surfaceAlt,
    borderRadius: theme.radius.md,
    padding: 12,
  },
  infoBannerText: {
    fontSize: 12.5,
    color: theme.colors.inkMuted,
    lineHeight: 18,
  },
  // Step 2: Store
  storeTopControls: {
    backgroundColor: theme.colors.surface,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    gap: 10,
  },
  searchInput: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 9,
    backgroundColor: theme.colors.bg,
    color: theme.colors.ink,
    fontSize: 14,
  },
  filterRow: {
    flexDirection: "row",
    gap: 8,
    paddingBottom: 2,
  },
  filterPill: {
    backgroundColor: theme.colors.bg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: theme.radius.pill,
  },
  filterPillActive: {
    backgroundColor: theme.colors.ink,
    borderColor: theme.colors.ink,
  },
  filterPillText: {
    fontSize: 12.5,
    fontWeight: "700",
    color: theme.colors.ink,
  },
  filterPillTextActive: {
    color: "#FFFFFF",
  },
  storeList: {
    padding: 14,
    gap: 12,
    paddingBottom: 24,
  },
  emptyStoreBox: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    padding: 24,
    alignItems: "center",
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  emptyStoreTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: theme.colors.ink,
  },
  emptyStoreDesc: {
    fontSize: 13,
    color: theme.colors.inkMuted,
    textAlign: "center",
    marginTop: 6,
  },
  storeCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    padding: 14,
    borderWidth: 1.5,
    borderColor: theme.colors.border,
    gap: 12,
  },
  storeCardSelected: {
    borderColor: theme.colors.accent,
  },
  storeCardPartial: {
    borderColor: theme.colors.gold,
  },
  storeCardHeader: {
    flexDirection: "row",
    gap: 12,
    alignItems: "flex-start",
  },
  storeIconTile: {
    width: 54,
    height: 54,
    borderRadius: 14,
    backgroundColor: theme.colors.surfaceAlt,
    alignItems: "center",
    justifyContent: "center",
  },
  storeIcon: {
    fontSize: 28,
  },
  storeBadgeRow: {
    flexDirection: "row",
    gap: 6,
    marginBottom: 4,
  },
  scopeBadge: {
    backgroundColor: theme.colors.bg,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: theme.radius.pill,
  },
  scopeBadgeText: {
    fontSize: 11,
    fontWeight: "700",
    color: theme.colors.inkMuted,
  },
  recommendedBadge: {
    backgroundColor: theme.colors.goldSoft,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: theme.radius.pill,
  },
  recommendedBadgeText: {
    fontSize: 11,
    fontWeight: "800",
    color: theme.colors.gold,
  },
  storeCardTitle: {
    fontSize: 16.5,
    fontWeight: "900",
    color: theme.colors.ink,
  },
  storeCardDesc: {
    fontSize: 13,
    color: theme.colors.inkMuted,
    marginTop: 3,
    lineHeight: 18,
  },
  storeCardFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  expandBtn: {
    paddingVertical: 6,
    paddingHorizontal: 4,
  },
  expandBtnText: {
    fontSize: 13,
    fontWeight: "800",
    color: theme.colors.primary,
  },
  cartBtn: {
    backgroundColor: theme.colors.primarySoft,
    borderWidth: 1,
    borderColor: theme.colors.primary,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: theme.radius.pill,
  },
  cartBtnSelected: {
    backgroundColor: theme.colors.accent,
    borderColor: theme.colors.accent,
  },
  cartBtnPartial: {
    backgroundColor: theme.colors.gold,
    borderColor: theme.colors.gold,
  },
  cartBtnText: {
    fontSize: 12.5,
    fontWeight: "800",
    color: theme.colors.primary,
  },
  cartBtnTextLight: {
    color: "#FFFFFF",
  },
  templatesList: {
    gap: 8,
    paddingTop: 4,
  },
  tplRow: {
    flexDirection: "row",
    gap: 10,
    padding: 10,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.bg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: "flex-start",
  },
  tplRowSelected: {
    backgroundColor: theme.colors.accentSoft,
    borderColor: theme.colors.accent,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: theme.colors.inkMuted,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
    backgroundColor: "#FFFFFF",
  },
  checkboxChecked: {
    backgroundColor: theme.colors.accent,
    borderColor: theme.colors.accent,
  },
  checkboxMark: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "900",
  },
  tplTopRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 8,
  },
  tplTitle: {
    flex: 1,
    fontSize: 14,
    fontWeight: "800",
    color: theme.colors.ink,
  },
  xpBadge: {
    backgroundColor: theme.colors.surface,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  xpBadgeText: {
    fontSize: 11,
    fontWeight: "800",
    color: theme.colors.accent,
  },
  tplDesc: {
    fontSize: 12.5,
    color: theme.colors.inkMuted,
    marginTop: 3,
    lineHeight: 17,
  },
  tplMetaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 5,
    marginTop: 6,
  },
  coopPill: {
    backgroundColor: theme.colors.coopSoft,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: theme.radius.pill,
  },
  coopPillText: {
    fontSize: 10.5,
    fontWeight: "800",
    color: theme.colors.coop,
  },
  firstClaimPill: {
    backgroundColor: theme.colors.goldSoft,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: theme.radius.pill,
  },
  firstClaimPillText: {
    fontSize: 10.5,
    fontWeight: "800",
    color: theme.colors.gold,
  },
  progressPill: {
    backgroundColor: theme.colors.primarySoft,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: theme.radius.pill,
  },
  progressPillText: {
    fontSize: 10.5,
    fontWeight: "800",
    color: theme.colors.primary,
  },
  typeChip: {
    backgroundColor: theme.colors.surface,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: theme.radius.pill,
  },
  typeChipText: {
    fontSize: 10.5,
    fontWeight: "700",
    color: theme.colors.inkMuted,
  },
  cartSummaryBar: {
    backgroundColor: theme.colors.surface,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 16,
    gap: 10,
  },
  cartSummaryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  cartSummaryText: {
    fontSize: 13.5,
    fontWeight: "800",
    color: theme.colors.ink,
  },
  clearCartText: {
    fontSize: 12.5,
    fontWeight: "700",
    color: theme.colors.primary,
  },
  // Step 3: Invite
  step3Content: {
    padding: 16,
    gap: 14,
  },
  successHero: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    padding: 20,
    alignItems: "center",
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  successEmoji: {
    fontSize: 44,
    marginBottom: 6,
  },
  successTitle: {
    fontSize: 21,
    fontWeight: "900",
    color: theme.colors.ink,
    textAlign: "center",
  },
  successLoc: {
    fontSize: 14,
    fontWeight: "800",
    color: theme.colors.accent,
    marginTop: 4,
  },
  successDesc: {
    fontSize: 13.5,
    color: theme.colors.inkMuted,
    textAlign: "center",
    marginTop: 8,
    lineHeight: 19,
  },
  inviteCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    padding: 18,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: "center",
    gap: 12,
  },
  inviteLabel: {
    fontSize: 11.5,
    fontWeight: "800",
    color: theme.colors.inkMuted,
    letterSpacing: 1.2,
  },
  inviteCodeBig: {
    fontSize: 32,
    fontWeight: "900",
    color: theme.colors.primary,
    letterSpacing: 6,
  },
  linkBox: {
    width: "100%",
    backgroundColor: theme.colors.bg,
    borderRadius: theme.radius.md,
    padding: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    gap: 4,
  },
  linkLabel: {
    fontSize: 11,
    fontWeight: "800",
    color: theme.colors.inkMuted,
    textTransform: "uppercase",
  },
  linkUrl: {
    fontSize: 13.5,
    fontWeight: "700",
    color: theme.colors.ink,
  },
  linkSubUrl: {
    fontSize: 11.5,
    color: theme.colors.inkMuted,
    marginTop: 2,
  },
  sharePrimaryBtn: {
    width: "100%",
    backgroundColor: theme.colors.accent,
    paddingVertical: 14,
    borderRadius: theme.radius.pill,
    alignItems: "center",
  },
  sharePrimaryBtnText: {
    color: "#FFFFFF",
    fontWeight: "900",
    fontSize: 15,
  },
  copyRow: {
    flexDirection: "row",
    gap: 10,
    width: "100%",
  },
  copyBtn: {
    flex: 1,
    backgroundColor: theme.colors.surfaceAlt,
    paddingVertical: 11,
    borderRadius: theme.radius.pill,
    alignItems: "center",
  },
  copyBtnText: {
    fontSize: 13,
    fontWeight: "800",
    color: theme.colors.ink,
  },
  copiedToast: {
    fontSize: 12.5,
    fontWeight: "800",
    color: theme.colors.accent,
  },
  // Shared Footers & Buttons
  footer: {
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: theme.colors.surface,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  footerInline: {
    flexDirection: "row",
    gap: 10,
  },
  primaryBtn: {
    flex: 1.4,
    backgroundColor: theme.colors.primary,
    paddingVertical: 13,
    paddingHorizontal: 14,
    borderRadius: theme.radius.pill,
    alignItems: "center",
  },
  primaryBtnText: {
    color: "#FFFFFF",
    fontWeight: "800",
    fontSize: 14,
  },
  secondaryBtn: {
    flex: 1,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingVertical: 13,
    paddingHorizontal: 14,
    borderRadius: theme.radius.pill,
    alignItems: "center",
  },
  secondaryBtnText: {
    color: theme.colors.ink,
    fontWeight: "800",
    fontSize: 14,
  },
  classHint: {
    fontSize: 12,
    color: theme.colors.inkMuted,
    marginBottom: 8,
    lineHeight: 17,
  },
  classList: {
    gap: 8,
  },
  classOption: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 10,
    borderRadius: theme.radius.sm,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.bg,
  },
  classOptionActive: {
    borderColor: theme.colors.primary,
    backgroundColor: theme.colors.primarySoft,
  },
  classOptionIcon: {
    fontSize: 22,
  },
  classOptionTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexWrap: "wrap",
  },
  classOptionTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: theme.colors.ink,
  },
  profileDefaultPill: {
    backgroundColor: theme.colors.accentSoft,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: theme.radius.pill,
  },
  profileDefaultPillText: {
    fontSize: 10,
    fontWeight: "800",
    color: theme.colors.accent,
  },
  classOptionPerks: {
    fontSize: 11.5,
    color: theme.colors.inkMuted,
    marginTop: 2,
  },
  chapterToggleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  chapterBuilder: {
    marginTop: 12,
    gap: 8,
  },
  draftChapterRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: theme.colors.bg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  draftChapterRowDragging: {
    backgroundColor: theme.colors.surface,
    borderColor: theme.colors.accent,
    shadowColor: "#000",
    shadowOpacity: 0.16,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  dragHandle: {
    paddingHorizontal: 4,
    paddingVertical: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  dragHandleText: {
    fontSize: 16,
    fontWeight: "800",
    color: theme.colors.inkMuted,
    letterSpacing: -1,
  },
  dragHint: {
    fontSize: 11.5,
    color: theme.colors.inkMuted,
    fontStyle: "italic",
  },
  draftChapterBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: theme.colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  draftChapterBadgeText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "800",
  },
  draftChapterTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: theme.colors.ink,
  },
  draftChapterLoc: {
    fontSize: 11.5,
    color: theme.colors.inkMuted,
  },
  draftChapterActions: {
    flexDirection: "row",
    gap: 4,
  },
  draftChapterIconBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: theme.colors.surfaceAlt,
    alignItems: "center",
    justifyContent: "center",
  },
  draftChapterIconText: {
    fontSize: 13,
    fontWeight: "800",
    color: theme.colors.ink,
  },
  draftChapterRemoveBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: "#FDECE8",
    alignItems: "center",
    justifyContent: "center",
  },
  draftChapterRemoveText: {
    fontSize: 12,
    fontWeight: "800",
    color: theme.colors.primary,
  },
  draftAddRow: {
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
  },
  draftAddBtn: {
    width: 44,
    height: 44,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  draftAddBtnText: {
    color: "#FFFFFF",
    fontSize: 20,
    fontWeight: "800",
  },
  wizardChapterBar: {
    backgroundColor: "#E8F5F0",
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 6,
  },
  wizardChapterBarLabel: {
    fontSize: 11.5,
    fontWeight: "800",
    color: theme.colors.accent,
  },
  wizardChapterPill: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: theme.radius.pill,
  },
  wizardChapterPillActive: {
    backgroundColor: theme.colors.accent,
    borderColor: theme.colors.accent,
  },
  wizardChapterPillText: {
    fontSize: 12,
    fontWeight: "700",
    color: theme.colors.ink,
  },
  wizardChapterPillTextActive: {
    color: "#FFFFFF",
  },
  otherChapterHint: {
    fontSize: 11,
    fontWeight: "700",
    color: theme.colors.gold,
    marginTop: 2,
  },
});
