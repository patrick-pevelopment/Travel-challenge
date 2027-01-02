import { useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  fetchCampaignDetail,
  fetchLootOverview,
  fetchPlayerClasses,
  purchaseLoot,
  updateMyCampaignProfile,
} from "../api/client";
import { AvatarBadge } from "../components/AvatarBadge";
import { AvatarBuilderModal } from "../components/AvatarBuilderModal";
import { CharacterAvatar } from "../components/CharacterAvatar";
import { ImageLightboxModal } from "../components/ImageLightboxModal";
import { RedeemLootModal } from "../components/RedeemLootModal";
import { useAppStore } from "../store/useAppStore";
import { theme } from "../theme";
import type { AvailableLootOut, InventoryItemOut } from "../types/api";

interface Props {
  campaignId: string;
}

function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleString("de-DE", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export const LootScreen: React.FC<Props> = ({ campaignId }) => {
  const queryClient = useQueryClient();
  const user = useAppStore((s) => s.user);
  const setSettingsOpen = useAppStore((s) => s.setSettingsOpen);

  const [classModalOpen, setClassModalOpen] = useState(false);
  const [avatarBuilderOpen, setAvatarBuilderOpen] = useState(false);
  const [selectedClassId, setSelectedClassId] = useState<string | null>(null);
  const [savingClass, setSavingClass] = useState(false);
  const [purchasingKey, setPurchasingKey] = useState<string | null>(null);
  const [redeemModalItem, setRedeemModalItem] = useState<InventoryItemOut | null>(null);
  const [redeemModalMode, setRedeemModalMode] = useState<"redeem" | "edit">("redeem");
  const [lightboxState, setLightboxState] = useState<{
    uri: string;
    title: string;
    note?: string | null;
  } | null>(null);

  const campaignQuery = useQuery({
    queryKey: ["campaign", campaignId],
    queryFn: () => fetchCampaignDetail(campaignId),
  });

  const overviewQuery = useQuery({
    queryKey: ["loot-overview", campaignId],
    queryFn: () => fetchLootOverview(campaignId),
  });

  const classesQuery = useQuery({
    queryKey: ["rpg-classes"],
    queryFn: fetchPlayerClasses,
    enabled: classModalOpen,
  });

  const campaignStatus = campaignQuery.data?.status;
  const my = campaignQuery.data?.my_membership;
  const activeMembers = (campaignQuery.data?.members || []).filter((m) => m.status === "ACTIVE");

  const overview = overviewQuery.data;
  const availableLoots = overview?.available_loots || [];
  const inventory = overview?.inventory || [];

  const openVouchers = useMemo(
    () => inventory.filter((i) => !i.is_redeemed),
    [inventory]
  );
  const redeemedVouchers = useMemo(
    () => inventory.filter((i) => i.is_redeemed),
    [inventory]
  );
  const totalLootXpSpent = useMemo(
    () => inventory.reduce((sum, i) => sum + (i.xp_cost_snapshot || 0), 0),
    [inventory]
  );

  const openClassModal = () => {
    setSelectedClassId(my?.class_id || null);
    setClassModalOpen(true);
  };

  const executeClassChange = async (nextClassId: string) => {
    setSavingClass(true);
    try {
      await updateMyCampaignProfile(campaignId, { class_id: nextClassId });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["campaign", campaignId] }),
        queryClient.invalidateQueries({ queryKey: ["loot-overview", campaignId] }),
        queryClient.invalidateQueries({ queryKey: ["quests", campaignId] }),
        queryClient.invalidateQueries({ queryKey: ["feed", campaignId] }),
      ]);
      setClassModalOpen(false);
    } catch (err: any) {
      Alert.alert(
        "Klassenwechsel fehlgeschlagen",
        err?.response?.data?.detail || "Bitte versuche es erneut."
      );
    } finally {
      setSavingClass(false);
    }
  };

  const handleConfirmClassChange = () => {
    if (!my || !selectedClassId || selectedClassId === my.class_id) {
      setClassModalOpen(false);
      return;
    }
    const targetCls = (classesQuery.data || []).find((c) => c.id === selectedClassId);
    if (my.can_change_class_free) {
      executeClassChange(selectedClassId);
      return;
    }
    const cost = my.class_change_xp_cost;
    if (my.total_xp < cost) {
      Alert.alert(
        "Nicht genug XP",
        `Für einen Klassenwechsel benötigst du mindestens ${cost} XP (aktuell: ${my.total_xp} XP).`
      );
      return;
    }
    Alert.alert(
      `Für ${cost} XP wechseln?`,
      `Möchtest du ${cost} XP einsetzen, um zu „${targetCls?.name || selectedClassId}“ zu wechseln? Deine bereits gewonnenen Loot-Gutscheine bleiben erhalten.`,
      [
        { text: "Abbrechen", style: "cancel" },
        {
          text: `${cost} XP einsetzen`,
          onPress: () => executeClassChange(selectedClassId),
        },
      ]
    );
  };

  const handlePurchase = (loot: AvailableLootOut) => {
    if (!loot.can_afford || purchasingKey) return;
    if (campaignStatus === "PLANNED") {
      Alert.alert(
        "Reise noch in Planung",
        "Loots können erst erworben werden, sobald der Admin die Reise gestartet hat."
      );
      return;
    }
    if (campaignStatus === "COMPLETED") {
      Alert.alert("Reise abgeschlossen", "In abgeschlossenen Reisen können keine Loots mehr erworben werden.");
      return;
    }

    Alert.alert(
      `Loot für ${loot.xp_cost} XP erwerben?`,
      `Möchtest du ${loot.xp_cost} XP einsetzen, um „${loot.title}“ zu erwerben? Du kannst diesen Loot auch später erneut erwerben.`,
      [
        { text: "Abbrechen", style: "cancel" },
        {
          text: `Für ${loot.xp_cost} XP erwerben`,
          onPress: async () => {
            setPurchasingKey(loot.key);
            try {
              await purchaseLoot(campaignId, {
                source: loot.source,
                loot_pool_id: loot.loot_pool_id || undefined,
                template_key: loot.template_key || undefined,
              });
              await Promise.all([
                queryClient.invalidateQueries({ queryKey: ["loot-overview", campaignId] }),
                queryClient.invalidateQueries({ queryKey: ["campaign", campaignId] }),
                queryClient.invalidateQueries({ queryKey: ["inventory", campaignId] }),
              ]);
            } catch (err: any) {
              Alert.alert(
                "Erwerb fehlgeschlagen",
                err?.response?.data?.detail || "Loot konnte nicht erworben werden."
              );
            } finally {
              setPurchasingKey(null);
            }
          },
        },
      ]
    );
  };

  const openRedeemModal = (item: InventoryItemOut, mode: "redeem" | "edit") => {
    setRedeemModalItem(item);
    setRedeemModalMode(mode);
  };

  const handleRedeemSuccess = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["loot-overview", campaignId] }),
      queryClient.invalidateQueries({ queryKey: ["inventory", campaignId] }),
      queryClient.invalidateQueries({ queryKey: ["feed", campaignId] }),
      queryClient.invalidateQueries({ queryKey: ["campaign", campaignId] }),
    ]);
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
          refreshing={campaignQuery.isRefetching || overviewQuery.isRefetching}
          onRefresh={() => {
            campaignQuery.refetch();
            overviewQuery.refetch();
          }}
        />
      }
    >
      {/* My RPG Hero Card */}
      {my && (
        <View style={styles.heroCard}>
          <Pressable
            style={[styles.heroAvatarFrame, { borderColor: my.frame_color || theme.colors.border }]}
            onPress={() => setAvatarBuilderOpen(true)}
            accessibilityLabel="Charakter-Avatar bearbeiten"
          >
            <CharacterAvatar
              config={my.avatar_config || user?.avatar_config}
              mode="full"
              width={74}
              height={106}
            />
            <View style={[styles.heroLevelPill, { backgroundColor: my.frame_color || theme.colors.primary }]}>
              <Text style={styles.heroLevelText}>Lv.{my.current_level}</Text>
            </View>
          </Pressable>
          <View style={{ flex: 1, marginLeft: 14 }}>
            <Text style={styles.heroName}>{my.character_name || my.display_name}</Text>
            <Text style={styles.heroSub}>
              {my.class_icon ? `${my.class_icon} ` : ""}
              {my.class_name || "Abenteurer"} · {my.level_title}
            </Text>
            <View style={styles.xpBarTrack}>
              <View style={[styles.xpBarFill, { width: `${Math.round(progressRatio * 100)}%` }]} />
            </View>
            <Text style={styles.xpLabel}>
              {my.total_xp} XP verfügbar{" "}
              {my.next_level_xp
                ? `· Level ${my.current_level + 1} ab ${my.next_level_xp} XP`
                : "(Max Level!)"}
            </Text>
            <View style={styles.heroActionsRow}>
              <Pressable
                style={[styles.changeClassBtn, styles.editAvatarBtn]}
                onPress={() => setAvatarBuilderOpen(true)}
              >
                <Text style={styles.editAvatarBtnText}>🎨 Avatar</Text>
              </Pressable>
              {campaignStatus !== "COMPLETED" && (
                <Pressable style={styles.changeClassBtn} onPress={openClassModal}>
                  <Text style={styles.changeClassBtnText}>
                    {my.can_change_class_free
                      ? "🔄 Klasse wechseln"
                      : `⚔️ Klasse (${my.class_change_xp_cost} XP)`}
                  </Text>
                </Pressable>
              )}
            </View>
          </View>
        </View>
      )}

      {/* Loot Stats Summary Bar */}
      <View style={styles.statsStrip}>
        <View style={styles.statBox}>
          <Text style={styles.statValue}>{overview?.available_xp ?? my?.total_xp ?? 0}</Text>
          <Text style={styles.statLabel}>XP verfügbar</Text>
        </View>
        <View style={styles.statDivider} />
        <View style={styles.statBox}>
          <Text style={styles.statValue}>{openVouchers.length}</Text>
          <Text style={styles.statLabel}>Bereit</Text>
        </View>
        <View style={styles.statDivider} />
        <View style={styles.statBox}>
          <Text style={styles.statValue}>{redeemedVouchers.length}</Text>
          <Text style={styles.statLabel}>Eingesetzt</Text>
        </View>
        <View style={styles.statDivider} />
        <View style={styles.statBox}>
          <Text style={styles.statValue}>{totalLootXpSpent}</Text>
          <Text style={styles.statLabel}>Loot-XP</Text>
        </View>
      </View>

      {/* Personal Profile Loot Hint (if none selected yet) */}
      {(user?.personal_loots?.length ?? (user?.personal_loot ? 1 : 0)) === 0 && (
        <Pressable
          style={styles.personalHintCard}
          onPress={() => setSettingsOpen(true)}
        >
          <Text style={{ fontSize: 22 }}>⭐</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.personalHintTitle}>Persönliche Profil-Loots wählen</Text>
            <Text style={styles.personalHintDesc}>
              Lege im Profil bis zu 3 eigene Lieblings-Loots aus dem Katalog fest – sie erscheinen
              dann hier zusätzlich zum Reise-Pool.
            </Text>
          </View>
          <Text style={styles.personalHintArrow}>→</Text>
        </Pressable>
      )}

      {/* Available Loots (XP Shop) */}
      <View style={styles.sectionHeaderRow}>
        <Text style={styles.sectionTitle}>Verfügbare Loots</Text>
        <Text style={styles.sectionMeta}>Mehrfach mit XP erwerbbar</Text>
      </View>

      {overviewQuery.isLoading ? (
        <ActivityIndicator color={theme.colors.primary} />
      ) : availableLoots.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyText}>
            Für diese Reise wurden noch keine Loots konfiguriert. Der Reiseleiter kann im Admin-Tab
            Loots aus dem Katalog hinzufügen – oder du wählst deinen persönlichen Profil-Loot!
          </Text>
        </View>
      ) : (
        availableLoots.map((loot) => {
          const affordable = loot.can_afford && campaignStatus === "ACTIVE";
          const isLocked = !loot.can_afford;
          const isBusy = purchasingKey === loot.key;
          const isPersonal = loot.source === "personal_profile";

          return (
            <View
              key={loot.key}
              style={[
                styles.shopCard,
                isPersonal && !isLocked && styles.shopCardPersonal,
                isLocked && styles.shopCardLocked,
              ]}
            >
              <View style={styles.shopCardTop}>
                <View style={[styles.shopIconBox, isLocked && styles.shopIconBoxLocked]}>
                  <Text style={styles.shopIcon}>{loot.icon || "🎁"}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <View style={styles.shopBadgeRow}>
                    {isPersonal && (
                      <View
                        style={[
                          styles.personalPill,
                          isLocked && styles.lockedPill,
                        ]}
                      >
                        <Text
                          style={[
                            styles.personalPillText,
                            isLocked && styles.lockedPillText,
                          ]}
                        >
                          ⭐ Mein Profil-Loot
                        </Text>
                      </View>
                    )}
                    {loot.acquired_count > 0 && (
                      <View style={styles.countPill}>
                        <Text style={styles.countPillText}>
                          {loot.acquired_count}× erworben
                          {loot.redeemed_count > 0 ? ` (${loot.redeemed_count}× eingesetzt)` : ""}
                        </Text>
                      </View>
                    )}
                  </View>
                  <Text style={[styles.shopTitle, isLocked && styles.shopTitleLocked]}>
                    {loot.title}
                  </Text>
                  {!!loot.description && (
                    <Text style={[styles.shopDesc, isLocked && styles.shopDescLocked]}>
                      {loot.description}
                    </Text>
                  )}
                </View>
              </View>

              <View style={[styles.shopCardFooter, isLocked && styles.shopCardFooterLocked]}>
                <View>
                  <Text style={[styles.costText, isLocked && styles.costTextLocked]}>
                    {loot.xp_cost} XP
                  </Text>
                  {isLocked && (
                    <Text style={styles.missingXpText}>Noch {loot.missing_xp} XP nötig</Text>
                  )}
                </View>

                <Pressable
                  style={[
                    styles.buyBtn,
                    !affordable && styles.buyBtnLocked,
                  ]}
                  disabled={!affordable || Boolean(purchasingKey)}
                  onPress={() => handlePurchase(loot)}
                >
                  {isBusy ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text
                      style={[
                        styles.buyBtnText,
                        !affordable && styles.buyBtnTextLocked,
                      ]}
                    >
                      {isLocked
                        ? "Zu wenig XP"
                        : campaignStatus !== "ACTIVE"
                          ? "Reise pausiert"
                          : "Erwerben"}
                    </Text>
                  )}
                </Pressable>
              </View>
            </View>
          );
        })
      )}

      {/* Open Vouchers (Ready to Redeem) */}
      <View style={[styles.sectionHeaderRow, { marginTop: 18 }]}>
        <Text style={styles.sectionTitle}>Bereit zum Einlösen ({openVouchers.length})</Text>
      </View>
      {openVouchers.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyText}>
            Aktuell keine offenen Gutscheine. Erwirb oben einen Loot mit deinen XP, um ihn hier
            jederzeit bei der Gruppe einzulösen.
          </Text>
        </View>
      ) : (
        openVouchers.map((item) => (
          <View key={item.id} style={styles.lootCard}>
            <Text style={styles.lootIcon}>{item.loot_icon_snapshot || "🎁"}</Text>
            <View style={{ flex: 1 }}>
              <View style={styles.shopBadgeRow}>
                <Text style={styles.lootTitle}>{item.loot_title_snapshot}</Text>
              </View>
              {item.loot_description_snapshot ? (
                <Text style={styles.lootDesc}>{item.loot_description_snapshot}</Text>
              ) : null}
              <Text style={styles.voucherMeta}>
                {item.source_type === "personal_profile"
                  ? "⭐ Profil-Loot"
                  : item.source_type === "level_up"
                    ? "🎉 Level-Up Bonus"
                    : "🎁 Reise-Loot"}
                {item.xp_cost_snapshot ? ` · ${item.xp_cost_snapshot} XP` : ""}
              </Text>
            </View>
            <Pressable
              style={styles.redeemBtn}
              onPress={() => openRedeemModal(item, "redeem")}
            >
              <Text style={styles.redeemBtnText}>Einlösen</Text>
            </Pressable>
          </View>
        ))
      )}

      {/* Already Redeemed / Used Loots History */}
      <View style={[styles.sectionHeaderRow, { marginTop: 18 }]}>
        <Text style={styles.sectionTitle}>Bereits eingesetzt ({redeemedVouchers.length})</Text>
      </View>
      {redeemedVouchers.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyText}>
            Du hast auf dieser Reise noch keinen Loot eingesetzt. Eingelöste Belohnungen erscheinen
            hier als Verlauf.
          </Text>
        </View>
      ) : (
        redeemedVouchers.map((item) => {
          const photoUri = item.redemption_polaroid_url || item.redemption_original_local_uri;
          return (
            <View key={item.id} style={[styles.lootCard, styles.lootCardRedeemed]}>
              <View style={styles.redeemedCardCol}>
                <View style={styles.redeemedTopRow}>
                  <Text style={styles.lootIcon}>{item.loot_icon_snapshot || "🎁"}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.lootTitle}>{item.loot_title_snapshot}</Text>
                    {item.loot_description_snapshot ? (
                      <Text style={styles.lootDesc}>{item.loot_description_snapshot}</Text>
                    ) : null}
                    <Text style={styles.voucherMeta}>
                      Eingesetzt {formatShortDate(item.redeemed_at || item.earned_at)}
                      {item.xp_cost_snapshot ? ` · ${item.xp_cost_snapshot} XP` : ""}
                    </Text>
                  </View>
                  <View style={styles.redeemedPill}>
                    <Text style={styles.redeemedText}>Eingelöst ✓</Text>
                  </View>
                </View>

                {item.redemption_note ? (
                  <Text style={styles.redemptionNote}>„{item.redemption_note}“</Text>
                ) : null}

                <View style={styles.redeemedFooterRow}>
                  {photoUri ? (
                    <Pressable
                      onPress={() =>
                        setLightboxState({
                          uri: photoUri,
                          title: `${item.loot_icon_snapshot ? `${item.loot_icon_snapshot} ` : "🎁 "}${item.loot_title_snapshot}`,
                          note: item.redemption_note,
                        })
                      }
                      style={styles.redeemedThumbWrap}
                    >
                      <Image source={{ uri: photoUri }} style={styles.redeemedThumb} resizeMode="cover" />
                    </Pressable>
                  ) : (
                    <View />
                  )}
                  <Pressable
                    style={styles.editRedemptionBtn}
                    onPress={() => openRedeemModal(item, "edit")}
                  >
                    <Text style={styles.editRedemptionBtnText}>✏️ Foto / Notiz</Text>
                  </Pressable>
                </View>
              </View>
            </View>
          );
        })
      )}

      {/* Group Overview / Leaderboard */}
      <Text style={[styles.sectionTitle, { marginTop: 18, marginBottom: 10 }]}>Reisegruppe</Text>
      {activeMembers.map((m, idx) => (
        <View key={m.user_id} style={styles.memberRow}>
          <Text style={styles.rank}>#{idx + 1}</Text>
          <AvatarBadge
            name={m.character_name || m.display_name}
            level={m.current_level}
            frameColor={m.frame_color}
            gearBadge={m.gear_badge}
            classIcon={m.class_icon}
            avatarConfig={m.avatar_config}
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

      {/* Redeem / Edit Loot Modal (with Polaroid & Note) */}
      <RedeemLootModal
        visible={Boolean(redeemModalItem)}
        campaignId={campaignId}
        item={redeemModalItem}
        mode={redeemModalMode}
        onClose={() => setRedeemModalItem(null)}
        onSuccess={handleRedeemSuccess}
      />

      {/* Lightbox for Redeemed Loot Polaroid */}
      <ImageLightboxModal
        visible={Boolean(lightboxState)}
        imageUri={lightboxState?.uri || null}
        title={lightboxState?.title || ""}
        note={lightboxState?.note}
        onClose={() => setLightboxState(null)}
      />

      {/* Character Avatar Builder Modal */}
      <AvatarBuilderModal
        visible={avatarBuilderOpen}
        initialConfig={my?.avatar_config || user?.avatar_config}
        characterName={my?.character_name || user?.display_name}
        onClose={() => setAvatarBuilderOpen(false)}
      />

      {/* Class Change Modal */}
      <Modal
        visible={classModalOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setClassModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>Klasse für diese Reise</Text>
            {my && (
              <View
                style={[
                  styles.classInfoBanner,
                  my.can_change_class_free ? styles.bannerFree : styles.bannerPaid,
                ]}
              >
                <Text style={styles.classInfoText}>
                  {my.can_change_class_free
                    ? "✓ Kostenloser Klassenwechsel möglich (Reise in Planung bzw. vor deiner ersten abgeschlossenen Quest)."
                    : `⚔️ Deine Klasse ist für diese Reise gesperrt. Ein Wechsel kostet ${my.class_change_xp_cost} XP (aktuell verfügbar: ${my.total_xp} XP).`}
                </Text>
              </View>
            )}

            <ScrollView style={{ maxHeight: 360 }} contentContainerStyle={{ gap: 8 }}>
              {classesQuery.isLoading ? (
                <ActivityIndicator color={theme.colors.primary} style={{ marginVertical: 20 }} />
              ) : (
                (classesQuery.data || []).map((cls) => {
                  const selected = selectedClassId === cls.id;
                  const isCurrent = my?.class_id === cls.id;
                  return (
                    <Pressable
                      key={cls.id}
                      style={[styles.classRow, selected && styles.classRowActive]}
                      onPress={() => setSelectedClassId(cls.id)}
                    >
                      <Text style={styles.classRowIcon}>{cls.icon}</Text>
                      <View style={{ flex: 1 }}>
                        <View style={styles.classTitleRow}>
                          <Text style={styles.classRowTitle}>{cls.name}</Text>
                          {isCurrent && (
                            <View style={styles.currentBadge}>
                              <Text style={styles.currentBadgeText}>Aktuell</Text>
                            </View>
                          )}
                        </View>
                        <Text style={styles.classRowPerks}>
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
                })
              )}
            </ScrollView>

            <View style={styles.modalActions}>
              <Pressable
                style={styles.cancelBtn}
                onPress={() => setClassModalOpen(false)}
                disabled={savingClass}
              >
                <Text style={styles.cancelBtnText}>Abbrechen</Text>
              </Pressable>
              <Pressable
                style={[
                  styles.confirmBtn,
                  (savingClass ||
                    !selectedClassId ||
                    selectedClassId === my?.class_id ||
                    (!my?.can_change_class_free &&
                      (my?.total_xp ?? 0) < (my?.class_change_xp_cost ?? 200))) &&
                    styles.confirmBtnDisabled,
                ]}
                onPress={handleConfirmClassChange}
                disabled={
                  savingClass ||
                  !selectedClassId ||
                  selectedClassId === my?.class_id ||
                  (!my?.can_change_class_free &&
                    (my?.total_xp ?? 0) < (my?.class_change_xp_cost ?? 200))
                }
              >
                <Text style={styles.confirmBtnText}>
                  {savingClass
                    ? "Speichere..."
                    : my?.can_change_class_free
                      ? "Klasse übernehmen"
                      : `Für ${my?.class_change_xp_cost ?? 200} XP wechseln`}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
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
    marginBottom: 12,
  },
  heroAvatarFrame: {
    width: 82,
    height: 114,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.bg,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  heroLevelPill: {
    position: "absolute",
    bottom: -8,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  heroLevelText: {
    color: "#FFFFFF",
    fontSize: 10.5,
    fontWeight: "800",
  },
  heroActionsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 8,
  },
  editAvatarBtn: {
    marginTop: 0,
    backgroundColor: theme.colors.primarySoft,
    borderColor: theme.colors.primary,
  },
  editAvatarBtnText: {
    fontSize: 11.5,
    fontWeight: "800",
    color: theme.colors.primary,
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
  changeClassBtn: {
    alignSelf: "flex-start",
    backgroundColor: theme.colors.surfaceAlt,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: theme.radius.pill,
  },
  changeClassBtnText: {
    fontSize: 11.5,
    fontWeight: "800",
    color: theme.colors.ink,
  },
  statsStrip: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingVertical: 10,
    paddingHorizontal: 8,
    marginBottom: 14,
  },
  statBox: {
    flex: 1,
    alignItems: "center",
  },
  statValue: {
    fontSize: 16,
    fontWeight: "900",
    color: theme.colors.ink,
  },
  statLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: theme.colors.inkMuted,
    marginTop: 2,
  },
  statDivider: {
    width: 1,
    height: 24,
    backgroundColor: theme.colors.border,
  },
  personalHintCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: theme.colors.goldSoft,
    borderRadius: theme.radius.md,
    padding: 12,
    borderWidth: 1,
    borderColor: theme.colors.gold,
    marginBottom: 14,
  },
  personalHintTitle: {
    fontSize: 13.5,
    fontWeight: "800",
    color: theme.colors.ink,
  },
  personalHintDesc: {
    fontSize: 12,
    color: theme.colors.inkMuted,
    marginTop: 2,
    lineHeight: 16,
  },
  personalHintArrow: {
    fontSize: 18,
    fontWeight: "900",
    color: theme.colors.gold,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "900",
    color: theme.colors.ink,
  },
  sectionMeta: {
    fontSize: 11.5,
    fontWeight: "700",
    color: theme.colors.inkMuted,
  },
  emptyCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  emptyText: { color: theme.colors.inkMuted, fontSize: 13.5, lineHeight: 19 },
  // Shop Cards (Available Loots)
  shopCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    padding: 13,
    marginBottom: 10,
    borderWidth: 1.5,
    borderColor: theme.colors.border,
    gap: 10,
  },
  shopCardPersonal: {
    borderColor: theme.colors.gold,
  },
  // Grayed-out but clearly readable when XP is insufficient
  shopCardLocked: {
    backgroundColor: "#EAE6DF",
    borderColor: "#D2CCC2",
  },
  shopCardTop: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 11,
  },
  shopIconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: theme.colors.goldSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  shopIconBoxLocked: {
    backgroundColor: "#DDD8CF",
  },
  shopIcon: {
    fontSize: 24,
  },
  shopBadgeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginBottom: 3,
  },
  personalPill: {
    backgroundColor: theme.colors.goldSoft,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: theme.radius.pill,
  },
  personalPillText: {
    fontSize: 10.5,
    fontWeight: "800",
    color: theme.colors.gold,
  },
  lockedPill: {
    backgroundColor: "#DDD8CF",
  },
  lockedPillText: {
    color: "#525C69",
  },
  countPill: {
    backgroundColor: theme.colors.accentSoft,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: theme.radius.pill,
  },
  countPillText: {
    fontSize: 10.5,
    fontWeight: "800",
    color: theme.colors.accent,
  },
  shopTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: theme.colors.ink,
  },
  shopTitleLocked: {
    color: "#3F4956",
  },
  shopDesc: {
    fontSize: 12.5,
    color: theme.colors.inkMuted,
    marginTop: 2,
    lineHeight: 17,
  },
  shopDescLocked: {
    color: "#5C6572",
  },
  shopCardFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 9,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  shopCardFooterLocked: {
    borderTopColor: "#D6D0C6",
  },
  costText: {
    fontSize: 15,
    fontWeight: "900",
    color: theme.colors.gold,
  },
  costTextLocked: {
    color: "#4B5563",
  },
  missingXpText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: "#64707D",
    marginTop: 1,
  },
  buyBtn: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 15,
    paddingVertical: 8,
    borderRadius: theme.radius.pill,
    minWidth: 96,
    alignItems: "center",
  },
  buyBtnLocked: {
    backgroundColor: "#C8C2B8",
  },
  buyBtnText: {
    color: "#FFFFFF",
    fontWeight: "800",
    fontSize: 12.5,
  },
  buyBtnTextLocked: {
    color: "#4B5563",
  },
  // Inventory & History Cards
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
    backgroundColor: "#F2EFE9",
  },
  lootIcon: { fontSize: 28 },
  lootTitle: { fontSize: 15, fontWeight: "800", color: theme.colors.ink },
  lootDesc: { fontSize: 12.5, color: theme.colors.inkMuted, marginTop: 2 },
  voucherMeta: {
    fontSize: 11.5,
    fontWeight: "700",
    color: theme.colors.inkMuted,
    marginTop: 4,
  },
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
  redeemedCardCol: {
    flex: 1,
    gap: 8,
  },
  redeemedTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  redemptionNote: {
    fontSize: 13.5,
    fontStyle: "italic",
    color: theme.colors.ink,
    lineHeight: 19,
  },
  redeemedFooterRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  redeemedThumbWrap: {
    borderRadius: theme.radius.sm,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  redeemedThumb: {
    width: 64,
    height: 48,
  },
  editRedemptionBtn: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: theme.radius.pill,
  },
  editRedemptionBtnText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: theme.colors.ink,
  },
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
  modalTitle: { fontSize: 19, fontWeight: "900", color: theme.colors.ink },
  classInfoBanner: {
    borderRadius: theme.radius.sm,
    padding: 10,
    borderWidth: 1,
  },
  bannerFree: {
    backgroundColor: theme.colors.accentSoft,
    borderColor: theme.colors.accent,
  },
  bannerPaid: {
    backgroundColor: theme.colors.goldSoft,
    borderColor: theme.colors.gold,
  },
  classInfoText: {
    fontSize: 12.5,
    fontWeight: "700",
    color: theme.colors.ink,
    lineHeight: 17,
  },
  classRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 11,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.bg,
  },
  classRowActive: {
    borderColor: theme.colors.primary,
    backgroundColor: theme.colors.primarySoft,
  },
  classRowIcon: { fontSize: 24 },
  classTitleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  classRowTitle: { fontSize: 14, fontWeight: "800", color: theme.colors.ink },
  classRowPerks: { fontSize: 12, color: theme.colors.inkMuted, marginTop: 2 },
  currentBadge: {
    backgroundColor: theme.colors.surfaceAlt,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: theme.radius.pill,
  },
  currentBadgeText: { fontSize: 10, fontWeight: "800", color: theme.colors.inkMuted },
  modalActions: { flexDirection: "row", gap: 10, marginTop: 4 },
  cancelBtn: {
    flex: 1,
    backgroundColor: theme.colors.surfaceAlt,
    paddingVertical: 12,
    borderRadius: theme.radius.pill,
    alignItems: "center",
  },
  cancelBtnText: { color: theme.colors.ink, fontWeight: "800", fontSize: 13.5 },
  confirmBtn: {
    flex: 1,
    backgroundColor: theme.colors.primary,
    paddingVertical: 12,
    borderRadius: theme.radius.pill,
    alignItems: "center",
  },
  confirmBtnDisabled: { opacity: 0.45 },
  confirmBtnText: { color: "#FFFFFF", fontWeight: "800", fontSize: 13.5 },
});
