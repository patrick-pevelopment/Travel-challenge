import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { StatusBar } from "expo-status-bar";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { extractInviteCodeFromUrl, fetchCampaignDetail, fetchMe } from "./src/api/client";
import { SettingsModal } from "./src/components/SettingsModal";
import { flushSyncQueue } from "./src/offline/syncManager";
import { AdminScreen } from "./src/screens/AdminScreen";
import { CampaignHubScreen } from "./src/screens/CampaignHubScreen";
import { FeedScreen } from "./src/screens/FeedScreen";
import { LoginScreen } from "./src/screens/LoginScreen";
import { LootScreen } from "./src/screens/LootScreen";
import { ProfileWizardScreen } from "./src/screens/ProfileWizardScreen";
import { QuestsScreen } from "./src/screens/QuestsScreen";
import { useAppStore } from "./src/store/useAppStore";
import { theme } from "./src/theme";
import { EdgeSwipeBackView, useBackHandler } from "./src/utils/backNavigation";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 15_000,
    },
  },
});

type TabKey = "quests" | "feed" | "loot" | "admin";

const CampaignShell: React.FC<{ campaignId: string }> = ({ campaignId }) => {
  const [tabHistory, setTabHistory] = useState<TabKey[]>(["quests"]);
  const activeTab = tabHistory[tabHistory.length - 1] ?? "quests";
  const setActiveCampaignId = useAppStore((s) => s.setActiveCampaignId);
  const setSettingsOpen = useAppStore((s) => s.setSettingsOpen);

  const campaignQuery = useQuery({
    queryKey: ["campaign", campaignId],
    queryFn: () => fetchCampaignDetail(campaignId),
  });

  useEffect(() => {
    setTabHistory(["quests"]);
    flushSyncQueue().catch(() => {});
  }, [campaignId]);

  const isAdmin = campaignQuery.data?.my_membership.role === "ADMIN";
  const pendingCount = (campaignQuery.data?.members || []).filter(
    (m) => m.status === "PENDING"
  ).length;

  useEffect(() => {
    if (campaignQuery.data && !isAdmin && activeTab === "admin") {
      setTabHistory(["quests"]);
    }
  }, [campaignQuery.data, isAdmin, activeTab]);

  const selectTab = (nextTab: TabKey) => {
    setTabHistory((prev) => {
      const current = prev[prev.length - 1];
      if (current === nextTab) return prev;
      const next = [...prev, nextTab];
      return next.length > 10 ? next.slice(next.length - 10) : next;
    });
  };

  useBackHandler(() => {
    if (tabHistory.length > 1) {
      setTabHistory((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));
      return true;
    }
    if (activeTab !== "quests") {
      setTabHistory(["quests"]);
      return true;
    }
    setActiveCampaignId(null);
    return true;
  });

  return (
    <EdgeSwipeBackView style={styles.shell}>
      {/* Top Header */}
      <View style={styles.header}>
        <Pressable onPress={() => setActiveCampaignId(null)} style={styles.backBtn}>
          <Text style={styles.backText}>← Reisen</Text>
        </Pressable>
        <View style={{ flex: 1, alignItems: "center", paddingHorizontal: 4 }}>
          <Text style={styles.headerTitle}>
            {campaignQuery.data?.title || "Travel Quest"}
          </Text>
        </View>
        <View style={styles.headerRight}>
          <View style={styles.xpPill}>
            <Text style={styles.xpPillText}>
              Lv.{campaignQuery.data?.my_membership.current_level ?? 1}
            </Text>
          </View>
          <Pressable
            onPress={() => setSettingsOpen(true)}
            style={styles.settingsBtn}
            accessibilityLabel="Einstellungen öffnen"
          >
            <Text style={styles.settingsBtnText}>⚙️</Text>
          </Pressable>
        </View>
      </View>

      {/* Main Screen Area */}
      <View style={{ flex: 1 }}>
        {activeTab === "quests" && <QuestsScreen campaignId={campaignId} />}
        {activeTab === "feed" && <FeedScreen campaignId={campaignId} />}
        {activeTab === "loot" && <LootScreen campaignId={campaignId} />}
        {activeTab === "admin" && isAdmin && <AdminScreen campaignId={campaignId} />}
      </View>

      {/* Bottom Tab Bar */}
      <View style={styles.tabBar}>
        <Pressable
          style={[styles.tabItem, activeTab === "quests" && styles.tabItemActive]}
          onPress={() => selectTab("quests")}
        >
          <Text style={styles.tabIcon}>🗺️</Text>
          <Text style={[styles.tabLabel, activeTab === "quests" && styles.tabLabelActive]}>
            Quests
          </Text>
        </Pressable>

        <Pressable
          style={[styles.tabItem, activeTab === "feed" && styles.tabItemActive]}
          onPress={() => selectTab("feed")}
        >
          <Text style={styles.tabIcon}>📰</Text>
          <Text style={[styles.tabLabel, activeTab === "feed" && styles.tabLabelActive]}>
            Reise-Feed
          </Text>
        </Pressable>

        <Pressable
          style={[styles.tabItem, activeTab === "loot" && styles.tabItemActive]}
          onPress={() => selectTab("loot")}
        >
          <Text style={styles.tabIcon}>🎁</Text>
          <Text style={[styles.tabLabel, activeTab === "loot" && styles.tabLabelActive]}>
            Loot & XP
          </Text>
        </Pressable>

        {isAdmin && (
          <Pressable
            style={[styles.tabItem, activeTab === "admin" && styles.tabItemActive]}
            onPress={() => selectTab("admin")}
          >
            <Text style={styles.tabIcon}>{pendingCount > 0 ? "🔔" : "⚙️"}</Text>
            <Text style={[styles.tabLabel, activeTab === "admin" && styles.tabLabelActive]}>
              Admin{pendingCount > 0 ? ` (${pendingCount})` : ""}
            </Text>
          </Pressable>
        )}
      </View>
    </EdgeSwipeBackView>
  );
};

const RootRouter: React.FC = () => {
  const {
    token,
    user,
    activeCampaignId,
    hydrated,
    hydrate,
    setUser,
    setActiveCampaignId,
    setPendingInviteCode,
    logout,
  } = useAppStore();
  const [checkingAuth, setCheckingAuth] = useState(true);

  useEffect(() => {
    const handleIncomingUrl = (url: string | null) => {
      const code = extractInviteCodeFromUrl(url);
      if (code) {
        setPendingInviteCode(code);
        setActiveCampaignId(null);
      }
    };

    Linking.getInitialURL().then(handleIncomingUrl).catch(() => {});
    const sub = Linking.addEventListener("url", ({ url }) => handleIncomingUrl(url));
    return () => {
      sub.remove();
    };
  }, [setActiveCampaignId, setPendingInviteCode]);

  useEffect(() => {
    (async () => {
      const savedToken = await hydrate();
      if (savedToken) {
        try {
          const me = await fetchMe();
          setUser(me);
        } catch {
          await logout();
        }
      }
      setCheckingAuth(false);
    })();
  }, []);

  if (!hydrated || checkingAuth) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={theme.colors.primary} />
      </View>
    );
  }

  if (!token || !user) {
    return <LoginScreen />;
  }

  if (!user.onboarding_completed) {
    return <ProfileWizardScreen />;
  }

  if (!activeCampaignId) {
    return (
      <>
        <CampaignHubScreen />
        <SettingsModal />
      </>
    );
  }

  return (
    <>
      <CampaignShell campaignId={activeCampaignId} />
      <SettingsModal />
    </>
  );
};

export default function App() {
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
          <StatusBar style="dark" />
          <RootRouter />
        </SafeAreaView>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.colors.bg },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  shell: { flex: 1, backgroundColor: theme.colors.bg },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: theme.colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  backBtn: { paddingVertical: 4, paddingRight: 8 },
  backText: { fontWeight: "800", color: theme.colors.primary, fontSize: 13.5 },
  headerTitle: { fontWeight: "900", fontSize: 16.5, color: theme.colors.ink, textAlign: "center" },
  headerRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  xpPill: {
    backgroundColor: theme.colors.accentSoft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: theme.radius.pill,
  },
  xpPillText: { fontWeight: "800", color: theme.colors.accent, fontSize: 12 },
  settingsBtn: {
    backgroundColor: theme.colors.surfaceAlt,
    width: 30,
    height: 30,
    borderRadius: theme.radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  settingsBtnText: { fontSize: 15 },
  tabBar: {
    flexDirection: "row",
    backgroundColor: theme.colors.surface,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    paddingVertical: 6,
  },
  tabItem: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 4,
  },
  tabItemActive: {
    borderTopWidth: 2,
    borderTopColor: theme.colors.primary,
  },
  tabIcon: { fontSize: 19 },
  tabLabel: { fontSize: 11, fontWeight: "700", color: theme.colors.inkMuted, marginTop: 2 },
  tabLabelActive: { color: theme.colors.primary },
});
