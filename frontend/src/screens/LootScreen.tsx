import { useQuery, useQueryClient } from "@tanstack/react-query";
import React from "react";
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
import { fetchCampaignDetail, fetchMyInventory, redeemInventoryItem } from "../api/client";
import { AvatarBadge } from "../components/AvatarBadge";
import { theme } from "../theme";

interface Props {
  campaignId: string;
}

export const LootScreen: React.FC<Props> = ({ campaignId }) => {
  const queryClient = useQueryClient();

  const campaignQuery = useQuery({
    queryKey: ["campaign", campaignId],
    queryFn: () => fetchCampaignDetail(campaignId),
  });

  const inventoryQuery = useQuery({
    queryKey: ["inventory", campaignId],
    queryFn: () => fetchMyInventory(campaignId),
  });

  const my = campaignQuery.data?.my_membership;
  const activeMembers = (campaignQuery.data?.members || []).filter((m) => m.status === "ACTIVE");

  const handleRedeem = (itemId: string, title: string) => {
    Alert.alert(
      "Gutschein einlösen?",
      `Möchtest du „${title}“ jetzt einlösen? Die Gruppe wird im Feed benachrichtigt!`,
      [
        { text: "Abbrechen", style: "cancel" },
        {
          text: "Jetzt einlösen 🎁",
          onPress: async () => {
            try {
              await redeemInventoryItem(campaignId, itemId);
              await Promise.all([
                queryClient.invalidateQueries({ queryKey: ["inventory", campaignId] }),
                queryClient.invalidateQueries({ queryKey: ["feed", campaignId] }),
              ]);
            } catch (err: any) {
              Alert.alert("Fehler", err?.response?.data?.detail || "Einlösen fehlgeschlagen.");
            }
          },
        },
      ]
    );
  };

  const progressRatio = (() => {
    if (!my) return 0;
    if (!my.next_level_xp) return 1;
    return Math.min(1, my.total_xp / my.next_level_xp);
  })();

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={campaignQuery.isRefetching || inventoryQuery.isRefetching}
          onRefresh={() => {
            campaignQuery.refetch();
            inventoryQuery.refetch();
          }}
        />
      }
    >
      {/* My RPG Hero Card */}
      {my && (
        <View style={styles.heroCard}>
          <AvatarBadge
            name={my.character_name || my.display_name}
            level={my.current_level}
            frameColor={my.frame_color}
            gearBadge={my.gear_badge}
            classIcon={my.class_icon}
            size={66}
          />
          <View style={{ flex: 1, marginLeft: 14 }}>
            <Text style={styles.heroName}>{my.character_name || my.display_name}</Text>
            <Text style={styles.heroSub}>
              {my.class_name || "Abenteurer"} · {my.level_title}
            </Text>
            <View style={styles.xpBarTrack}>
              <View style={[styles.xpBarFill, { width: `${Math.round(progressRatio * 100)}%` }]} />
            </View>
            <Text style={styles.xpLabel}>
              {my.total_xp} XP {my.next_level_xp ? `/ ${my.next_level_xp} XP bis Level ${my.current_level + 1}` : "(Max Level!)"}
            </Text>
          </View>
        </View>
      )}

      {/* Loot Inventory */}
      <Text style={styles.sectionTitle}>🎁 Mein Loot-Inventar</Text>
      {inventoryQuery.isLoading ? (
        <ActivityIndicator color={theme.colors.primary} />
      ) : (inventoryQuery.data || []).length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyText}>
            Noch keine Gutscheine. Bei jedem Level-Up landet automatisch ein echter Loot-Gutschein aus dem Gruppen-Pool hier!
          </Text>
        </View>
      ) : (
        (inventoryQuery.data || []).map((item) => (
          <View
            key={item.id}
            style={[styles.lootCard, item.is_redeemed && styles.lootCardRedeemed]}
          >
            <Text style={styles.lootIcon}>{item.loot_icon_snapshot || "🎁"}</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.lootTitle}>{item.loot_title_snapshot}</Text>
              {item.loot_description_snapshot ? (
                <Text style={styles.lootDesc}>{item.loot_description_snapshot}</Text>
              ) : null}
            </View>
            {item.is_redeemed ? (
              <View style={styles.redeemedPill}>
                <Text style={styles.redeemedText}>Eingelöst ✓</Text>
              </View>
            ) : (
              <Pressable
                style={styles.redeemBtn}
                onPress={() => handleRedeem(item.id, item.loot_title_snapshot)}
              >
                <Text style={styles.redeemBtnText}>Einlösen</Text>
              </Pressable>
            )}
          </View>
        ))
      )}

      {/* Group Overview / Leaderboard */}
      <Text style={[styles.sectionTitle, { marginTop: 18 }]}>🏆 Reisegruppe</Text>
      {activeMembers.map((m, idx) => (
        <View key={m.user_id} style={styles.memberRow}>
          <Text style={styles.rank}>#{idx + 1}</Text>
          <AvatarBadge
            name={m.character_name || m.display_name}
            level={m.current_level}
            frameColor={m.frame_color}
            gearBadge={m.gear_badge}
            classIcon={m.class_icon}
            size={42}
          />
          <View style={{ flex: 1, marginLeft: 10 }}>
            <Text style={styles.memberName}>{m.character_name || m.display_name}</Text>
            <Text style={styles.memberSub}>
              {m.class_name} · {m.level_title}
            </Text>
          </View>
          <Text style={styles.memberXp}>{m.total_xp} XP</Text>
        </View>
      ))}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.bg },
  content: { padding: 14, paddingBottom: 32 },
  heroCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
    marginBottom: 18,
  },
  heroName: { fontSize: 19, fontWeight: "900", color: theme.colors.ink },
  heroSub: { fontSize: 13, color: theme.colors.inkMuted, fontWeight: "600", marginBottom: 8 },
  xpBarTrack: {
    height: 9,
    borderRadius: 999,
    backgroundColor: theme.colors.surfaceAlt,
    overflow: "hidden",
    marginBottom: 4,
  },
  xpBarFill: {
    height: "100%",
    backgroundColor: theme.colors.accent,
    borderRadius: 999,
  },
  xpLabel: { fontSize: 12, fontWeight: "700", color: theme.colors.accent },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "900",
    color: theme.colors.ink,
    marginBottom: 10,
  },
  emptyCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  emptyText: { color: theme.colors.inkMuted, fontSize: 13.5, lineHeight: 19 },
  lootCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: theme.colors.gold,
  },
  lootCardRedeemed: {
    borderColor: theme.colors.border,
    opacity: 0.65,
  },
  lootIcon: { fontSize: 28 },
  lootTitle: { fontSize: 15, fontWeight: "800", color: theme.colors.ink },
  lootDesc: { fontSize: 12.5, color: theme.colors.inkMuted, marginTop: 2 },
  redeemBtn: {
    backgroundColor: theme.colors.gold,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: theme.radius.pill,
  },
  redeemBtnText: { color: "#FFFFFF", fontWeight: "800", fontSize: 12.5 },
  redeemedPill: {
    backgroundColor: theme.colors.surfaceAlt,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: theme.radius.pill,
  },
  redeemedText: { color: theme.colors.inkMuted, fontWeight: "700", fontSize: 12 },
  memberRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  rank: { width: 28, fontWeight: "900", color: theme.colors.inkMuted, fontSize: 14 },
  memberName: { fontSize: 15, fontWeight: "800", color: theme.colors.ink },
  memberSub: { fontSize: 12, color: theme.colors.inkMuted },
  memberXp: { fontSize: 14, fontWeight: "900", color: theme.colors.primary },
});
