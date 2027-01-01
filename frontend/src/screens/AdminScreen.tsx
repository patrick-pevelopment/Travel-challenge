import { useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useState } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  addLootPoolItem,
  createQuest,
  decideMember,
  deleteLootPoolItem,
  fetchCampaignDetail,
  fetchCampaignPackages,
  fetchLootPool,
  fetchQuestTypes,
  importCampaignPackages,
} from "../api/client";
import { theme } from "../theme";

interface Props {
  campaignId: string;
}

export const AdminScreen: React.FC<Props> = ({ campaignId }) => {
  const queryClient = useQueryClient();

  // New Quest form
  const [qTitle, setQTitle] = useState("");
  const [qDesc, setQDesc] = useState("");
  const [qLocation, setQLocation] = useState("Tokio");
  const [qXp, setQXp] = useState("120");
  const [isFirstClaim, setIsFirstClaim] = useState(false);
  const [isCoop, setIsCoop] = useState(false);
  const [selectedTypeIds, setSelectedTypeIds] = useState<string[]>(["foodie"]);

  // New Loot form
  const [lootTitle, setLootTitle] = useState("");
  const [lootDesc, setLootDesc] = useState("");

  const campaignQuery = useQuery({
    queryKey: ["campaign", campaignId],
    queryFn: () => fetchCampaignDetail(campaignId),
  });
  const packagesQuery = useQuery({
    queryKey: ["campaign-packages", campaignId],
    queryFn: () => fetchCampaignPackages(campaignId),
  });
  const lootPoolQuery = useQuery({
    queryKey: ["loot-pool", campaignId],
    queryFn: () => fetchLootPool(campaignId),
  });
  const typesQuery = useQuery({
    queryKey: ["quest-types"],
    queryFn: fetchQuestTypes,
  });

  const pendingMembers = (campaignQuery.data?.members || []).filter((m) => m.status === "PENDING");

  const handleDecision = async (userId: string, status: "ACTIVE" | "REJECTED") => {
    await decideMember(campaignId, userId, status);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["campaign", campaignId] }),
      queryClient.invalidateQueries({ queryKey: ["feed", campaignId] }),
    ]);
  };

  const handleImportPackage = async (pkgId: string, pkgName: string) => {
    const res = await importCampaignPackages(campaignId, [pkgId]);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["campaign-packages", campaignId] }),
      queryClient.invalidateQueries({ queryKey: ["quests", campaignId] }),
    ]);
    Alert.alert(
      `Paket „${pkgName}“ importiert`,
      `${res.imported_count} neue Quests hinzugefügt (${res.skipped_duplicates} Duplikate übersprungen).`
    );
  };

  const handleCreateQuest = async () => {
    if (!qTitle.trim()) {
      Alert.alert("Hinweis", "Bitte einen Quest-Titel eingeben.");
      return;
    }
    await createQuest(campaignId, {
      title: qTitle.trim(),
      description: qDesc.trim() || undefined,
      scope: qLocation.trim() ? "city" : "general",
      location_ref: qLocation.trim() || "Allgemein",
      base_xp: Math.max(10, parseInt(qXp, 10) || 100),
      max_claims: isFirstClaim ? 1 : null,
      is_coop: isCoop,
      type_ids: selectedTypeIds,
    });
    setQTitle("");
    setQDesc("");
    await queryClient.invalidateQueries({ queryKey: ["quests", campaignId] });
    Alert.alert("Erstellt", "Neue Quest wurde hinzugefügt!");
  };

  const handleAddLoot = async () => {
    if (!lootTitle.trim()) return;
    await addLootPoolItem(campaignId, {
      title: lootTitle.trim(),
      description: lootDesc.trim() || undefined,
      icon: "🎁",
    });
    setLootTitle("");
    setLootDesc("");
    await queryClient.invalidateQueries({ queryKey: ["loot-pool", campaignId] });
  };

  const toggleType = (id: string) => {
    setSelectedTypeIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Invite Code Box */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>🔑 Einladungscode teilen</Text>
        <Text style={styles.inviteCode}>{campaignQuery.data?.invite_code}</Text>
        <Text style={styles.hint}>
          Neue Spieler geben diesen Code ein und erscheinen unten zur Freigabe.
        </Text>
      </View>

      {/* Pending Approvals */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>
          ⏳ Beitrittsanfragen ({pendingMembers.length})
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
        <Text style={styles.cardTitle}>📦 Quest-Pakete nachladen</Text>
        {(packagesQuery.data || []).map((pkg) => {
          const fullyImported = pkg.already_imported_count >= pkg.quest_count;
          return (
            <View key={pkg.id} style={styles.pkgRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.bold}>
                  {pkg.icon} {pkg.name}
                </Text>
                <Text style={styles.hint}>
                  {pkg.already_imported_count}/{pkg.quest_count} Quests importiert
                </Text>
              </View>
              <Pressable
                style={[styles.importBtn, fullyImported && styles.importBtnDone]}
                disabled={fullyImported}
                onPress={() => handleImportPackage(pkg.id, pkg.name)}
              >
                <Text style={styles.btnText}>{fullyImported ? "Geladen" : "Import"}</Text>
              </Pressable>
            </View>
          );
        })}
      </View>

      {/* Create Quest */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>➕ Neue Quest anlegen</Text>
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
            placeholder="Ort (z. B. Tokio)"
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
          <Text style={styles.bold}>⚡ First-Claim (nur 1× abschließbar)</Text>
          <Switch value={isFirstClaim} onValueChange={setIsFirstClaim} />
        </View>
        <View style={styles.switchRow}>
          <Text style={styles.bold}>🤝 Co-op Boss-Quest</Text>
          <Switch value={isCoop} onValueChange={setIsCoop} />
        </View>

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
                  {t.icon} {t.name}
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
        <Text style={styles.cardTitle}>🎁 Belohnungspool (Loot)</Text>
        {(lootPoolQuery.data || []).map((item) => (
          <View key={item.id} style={styles.pkgRow}>
            <Text style={{ flex: 1, color: theme.colors.ink, fontWeight: "700" }}>
              {item.icon || "🎁"} {item.title}
            </Text>
            <Pressable
              onPress={async () => {
                await deleteLootPoolItem(campaignId, item.id);
                await queryClient.invalidateQueries({ queryKey: ["loot-pool", campaignId] });
              }}
            >
              <Text style={{ color: theme.colors.danger, fontWeight: "700" }}>Entfernen</Text>
            </Pressable>
          </View>
        ))}

        <TextInput
          style={styles.input}
          placeholder="Neue Belohnung (z. B. Ramen-Joker)"
          value={lootTitle}
          onChangeText={setLootTitle}
        />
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
  btnText: { color: "#FFFFFF", fontWeight: "800", fontSize: 13 },
});
