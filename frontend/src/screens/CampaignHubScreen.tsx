import { useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  fetchAllPackages,
  fetchLootCatalog,
  fetchMyCampaigns,
  fetchPlayerClasses,
  joinCampaign,
} from "../api/client";
import { AvatarBuilderModal } from "../components/AvatarBuilderModal";
import { CharacterAvatar } from "../components/CharacterAvatar";
import { CreateCampaignWizardModal } from "../components/CreateCampaignWizardModal";
import { useAppStore } from "../store/useAppStore";
import { theme } from "../theme";

export const CampaignHubScreen: React.FC = () => {
  const user = useAppStore((s) => s.user);
  const setActiveCampaignId = useAppStore((s) => s.setActiveCampaignId);
  const pendingInviteCode = useAppStore((s) => s.pendingInviteCode);
  const setPendingInviteCode = useAppStore((s) => s.setPendingInviteCode);
  const setSettingsOpen = useAppStore((s) => s.setSettingsOpen);
  const logout = useAppStore((s) => s.logout);
  const queryClient = useQueryClient();

  const [createOpen, setCreateOpen] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);
  const [avatarBuilderOpen, setAvatarBuilderOpen] = useState(false);

  const [charName, setCharName] = useState(user?.display_name || "");
  const [selectedClass, setSelectedClass] = useState(user?.default_class_id || "map_ranger");
  const [inviteCode, setInviteCode] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const campaignsQuery = useQuery({
    queryKey: ["campaigns"],
    queryFn: fetchMyCampaigns,
  });

  const classesQuery = useQuery({
    queryKey: ["rpg-classes"],
    queryFn: fetchPlayerClasses,
  });

  const packagesQuery = useQuery({
    queryKey: ["rpg-packages"],
    queryFn: fetchAllPackages,
  });

  const lootCatalogQuery = useQuery({
    queryKey: ["rpg-loot-catalog"],
    queryFn: fetchLootCatalog,
  });

  const resolveDefaultClassId = () =>
    user?.default_class_id || classesQuery.data?.[0]?.id || "map_ranger";

  const openJoinModal = () => {
    setCharName(user?.display_name || "");
    setSelectedClass(resolveDefaultClassId());
    setJoinOpen(true);
  };

  useEffect(() => {
    if (pendingInviteCode) {
      setInviteCode(pendingInviteCode);
      setCharName(user?.display_name || "");
      setSelectedClass(user?.default_class_id || classesQuery.data?.[0]?.id || "map_ranger");
      setJoinOpen(true);
      setPendingInviteCode(null);
    }
  }, [pendingInviteCode, setPendingInviteCode, user?.default_class_id, user?.display_name, classesQuery.data]);

  const handleJoin = async () => {
    if (inviteCode.trim().length !== 6) {
      Alert.alert("Hinweis", "Der Einladungscode besteht aus genau 6 Zeichen.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await joinCampaign({
        invite_code: inviteCode.trim().toUpperCase(),
        character_name: charName.trim() || user?.display_name,
        class_id: selectedClass,
      });
      await queryClient.invalidateQueries({ queryKey: ["campaigns"] });
      setJoinOpen(false);
      setInviteCode("");
      if (res.my_status === "ACTIVE") {
        setActiveCampaignId(res.id);
      } else {
        Alert.alert(
          "Anfrage gesendet!",
          "Der Reiseleiter (Admin) wurde benachrichtigt und schaltet dich gleich frei."
        );
      }
    } catch (err: any) {
      Alert.alert("Fehler", err?.response?.data?.detail || "Beitritt fehlgeschlagen.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.topBar}>
        <Pressable
          style={styles.hubAvatarBtn}
          onPress={() => setAvatarBuilderOpen(true)}
          accessibilityLabel="Charakter-Avatar bearbeiten"
        >
          <CharacterAvatar
            config={user?.avatar_config}
            mode="portrait"
            width={44}
            height={44}
          />
        </Pressable>
        <View style={{ flex: 1, paddingRight: 8 }}>
          <Text style={styles.greeting}>Hallo, {user?.display_name}</Text>
          <Text style={styles.title}>Deine Reise-Kampagnen</Text>
        </View>
        <View style={styles.topBarActions}>
          <Pressable
            style={styles.iconBtn}
            onPress={() => setSettingsOpen(true)}
            accessibilityLabel="Einstellungen öffnen"
          >
            <Text style={styles.iconBtnText}>⚙️</Text>
          </Pressable>
          <Pressable style={styles.logoutBtn} onPress={logout}>
            <Text style={styles.logoutText}>Abmelden</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.actionRow}>
        <Pressable style={styles.primaryBtn} onPress={() => setCreateOpen(true)}>
          <Text style={styles.primaryBtnText}>＋ Neue Reise</Text>
        </Pressable>
        <Pressable style={styles.secondaryBtn} onPress={openJoinModal}>
          <Text style={styles.secondaryBtnText}>Code eingeben</Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl
            refreshing={campaignsQuery.isRefetching}
            onRefresh={() => campaignsQuery.refetch()}
          />
        }
      >
        {campaignsQuery.isLoading ? (
          <ActivityIndicator style={{ marginTop: 30 }} color={theme.colors.primary} />
        ) : (campaignsQuery.data || []).length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyIcon}>🗺️</Text>
            <Text style={styles.emptyTitle}>Noch keine Kampagne</Text>
            <Text style={styles.emptyDesc}>
              Starte deine nächste Reise als Admin oder tritt mit einem 6-stelligen Code bei.
            </Text>
          </View>
        ) : (
          (campaignsQuery.data || []).map((c) => (
            <Pressable
              key={c.id}
              style={styles.campaignCard}
              onPress={() => {
                if (c.my_status === "ACTIVE") {
                  setActiveCampaignId(c.id);
                } else {
                  Alert.alert(
                    "Warte auf Freigabe",
                    "Dein Beitritt steht noch auf PENDING. Der Admin muss dich erst bestätigen."
                  );
                }
              }}
            >
              <View style={styles.campaignTop}>
                <Text style={styles.campaignTitle}>{c.title}</Text>
                <View style={styles.pillRow}>
                  <View
                    style={[
                      styles.statusPill,
                      c.status === "PLANNED"
                        ? styles.plannedPill
                        : c.status === "COMPLETED"
                          ? styles.completedPill
                          : styles.activePill,
                    ]}
                  >
                    <Text style={styles.statusPillText}>
                      {c.status === "PLANNED"
                        ? "In Planung"
                        : c.status === "COMPLETED"
                          ? "Beendet"
                          : "Läuft"}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.statusPill,
                      c.my_status === "PENDING" && styles.pendingPill,
                    ]}
                  >
                    <Text style={styles.statusPillText}>
                      {c.my_status === "PENDING"
                        ? "Wartend"
                        : c.my_role === "ADMIN"
                          ? "Admin"
                          : "Spieler"}
                    </Text>
                  </View>
                </View>
              </View>
              <Text style={styles.campaignMeta}>
                {c.location ? `📍 ${c.location} · ` : ""}Code: {c.invite_code} · {c.member_count}{" "}
                Spieler
                {c.my_role === "ADMIN" && c.pending_count > 0
                  ? ` · ${c.pending_count} offen`
                  : ""}
              </Text>
            </Pressable>
          ))
        )}
      </ScrollView>

      {/* Create Campaign Wizard */}
      <CreateCampaignWizardModal
        visible={createOpen}
        packages={packagesQuery.data || []}
        packagesLoading={packagesQuery.isLoading}
        lootCatalog={lootCatalogQuery.data || []}
        lootCatalogLoading={lootCatalogQuery.isLoading}
        lootCatalogError={lootCatalogQuery.isError}
        onRetryLootCatalog={() => {
          lootCatalogQuery.refetch();
        }}
        onClose={() => setCreateOpen(false)}
        onCampaignCreated={() => {
          queryClient.invalidateQueries({ queryKey: ["campaigns"] });
        }}
        onFinished={(created) => {
          setCreateOpen(false);
          setActiveCampaignId(created.id);
        }}
      />

      {/* Join Campaign Modal */}
      <Modal
        visible={joinOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setJoinOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <ScrollView contentContainerStyle={styles.modalSheet}>
            <Text style={styles.modalTitle}>Kampagne beitreten</Text>
            <TextInput
              style={styles.input}
              placeholder="6-stelliger Einladungscode (z. B. TR26AB)"
              value={inviteCode}
              onChangeText={(t) => setInviteCode(t.toUpperCase())}
              maxLength={6}
              autoCapitalize="characters"
            />
            <TextInput
              style={styles.input}
              placeholder="Dein RPG-Charaktername"
              value={charName}
              onChangeText={setCharName}
            />

            <Text style={styles.sectionLabel}>
              Klasse für diese Reise (Standard: Profil-Klasse)
            </Text>
            {(classesQuery.data || []).map((cls) => (
              <Pressable
                key={cls.id}
                onPress={() => setSelectedClass(cls.id)}
                style={[
                  styles.optionRow,
                  selectedClass === cls.id && styles.optionRowActive,
                ]}
              >
                <Text style={styles.optionIcon}>{cls.icon}</Text>
                <View style={{ flex: 1 }}>
                  <View style={styles.optionTitleRow}>
                    <Text style={styles.optionTitle}>{cls.name}</Text>
                    {user?.default_class_id === cls.id && (
                      <View style={styles.profileTag}>
                        <Text style={styles.profileTagText}>Profil-Standard</Text>
                      </View>
                    )}
                  </View>
                  <Text style={styles.optionDesc}>
                    {cls.perks
                      .map((p) => `+${Math.round((p.xp_multiplier - 1) * 100)}% ${p.quest_type_name}`)
                      .join(" · ")}
                  </Text>
                </View>
              </Pressable>
            ))}

            <View style={styles.modalActions}>
              <Pressable style={styles.secondaryBtn} onPress={() => setJoinOpen(false)}>
                <Text style={styles.secondaryBtnText}>Abbrechen</Text>
              </Pressable>
              <Pressable style={styles.primaryBtn} onPress={handleJoin} disabled={submitting}>
                <Text style={styles.primaryBtnText}>
                  {submitting ? "Sende..." : "Beitritt anfragen"}
                </Text>
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </Modal>

      <AvatarBuilderModal
        visible={avatarBuilderOpen}
        initialConfig={user?.avatar_config}
        characterName={user?.display_name}
        onClose={() => setAvatarBuilderOpen(false)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.bg, padding: 16 },
  topBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
    gap: 10,
  },
  hubAvatarBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: theme.colors.surface,
    borderWidth: 2,
    borderColor: theme.colors.primary,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  greeting: { fontSize: 13, color: theme.colors.inkMuted, fontWeight: "600" },
  title: { fontSize: 22, fontWeight: "900", color: theme.colors.ink },
  topBarActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  iconBtn: {
    backgroundColor: theme.colors.surfaceAlt,
    width: 34,
    height: 34,
    borderRadius: theme.radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  iconBtnText: { fontSize: 16 },
  logoutBtn: {
    backgroundColor: theme.colors.surfaceAlt,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: theme.radius.pill,
  },
  logoutText: { color: theme.colors.ink, fontWeight: "700", fontSize: 12 },
  actionRow: { flexDirection: "row", gap: 10, marginBottom: 16 },
  primaryBtn: {
    flex: 1,
    backgroundColor: theme.colors.primary,
    paddingVertical: 13,
    paddingHorizontal: 14,
    borderRadius: theme.radius.pill,
    alignItems: "center",
  },
  primaryBtnText: { color: "#FFFFFF", fontWeight: "800", fontSize: 14 },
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
  secondaryBtnText: { color: theme.colors.ink, fontWeight: "800", fontSize: 14 },
  list: { paddingBottom: 40 },
  emptyBox: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    padding: 28,
    alignItems: "center",
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  emptyIcon: { fontSize: 44, marginBottom: 8 },
  emptyTitle: { fontSize: 18, fontWeight: "800", color: theme.colors.ink },
  emptyDesc: {
    fontSize: 13.5,
    color: theme.colors.inkMuted,
    textAlign: "center",
    marginTop: 4,
  },
  campaignCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  campaignTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  campaignTitle: { fontSize: 17, fontWeight: "800", color: theme.colors.ink, flex: 1 },
  pillRow: { flexDirection: "row", gap: 6, alignItems: "center" },
  statusPill: {
    backgroundColor: theme.colors.accentSoft,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: theme.radius.pill,
  },
  plannedPill: { backgroundColor: theme.colors.goldSoft },
  activePill: { backgroundColor: theme.colors.accentSoft },
  completedPill: { backgroundColor: theme.colors.surfaceAlt },
  pendingPill: { backgroundColor: theme.colors.goldSoft },
  statusPillText: { fontSize: 12, fontWeight: "700", color: theme.colors.ink },
  campaignMeta: { fontSize: 13, color: theme.colors.inkMuted, fontWeight: "600" },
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
    gap: 10,
    marginTop: 60,
  },
  modalTitle: { fontSize: 20, fontWeight: "900", color: theme.colors.ink, marginBottom: 4 },
  input: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 11,
    backgroundColor: theme.colors.bg,
    color: theme.colors.ink,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: "800",
    color: theme.colors.inkMuted,
    textTransform: "uppercase",
    marginTop: 6,
  },
  optionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 10,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.bg,
  },
  optionRowActive: {
    borderColor: theme.colors.primary,
    backgroundColor: theme.colors.primarySoft,
  },
  optionIcon: { fontSize: 24 },
  optionTitleRow: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" },
  optionTitle: { fontSize: 14, fontWeight: "800", color: theme.colors.ink },
  profileTag: {
    backgroundColor: theme.colors.accentSoft,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: theme.radius.pill,
  },
  profileTagText: { fontSize: 10, fontWeight: "800", color: theme.colors.accent },
  optionDesc: { fontSize: 12, color: theme.colors.inkMuted },
  chipsWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  pkgChip: {
    backgroundColor: theme.colors.bg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: theme.radius.pill,
  },
  pkgChipActive: {
    backgroundColor: theme.colors.accent,
    borderColor: theme.colors.accent,
  },
  pkgChipText: { fontSize: 12, fontWeight: "700", color: theme.colors.ink },
  pkgChipTextActive: { color: "#FFFFFF" },
  modalActions: { flexDirection: "row", gap: 10, marginTop: 10 },
});
