import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { create } from "zustand";
import { setAuthToken } from "../api/client";
import type { UserOut } from "../types/api";

const TOKEN_KEY = "travel_quest_jwt";
const DEV_MODE_KEY = "travel_quest_developer_mode";

async function saveStorageItem(key: string, value: string | null) {
  if (Platform.OS === "web") {
    if (value !== null) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
    return;
  }
  if (value !== null) await SecureStore.setItemAsync(key, value);
  else await SecureStore.deleteItemAsync(key);
}

async function loadStorageItem(key: string): Promise<string | null> {
  if (Platform.OS === "web") {
    return localStorage.getItem(key);
  }
  return SecureStore.getItemAsync(key);
}

interface AppState {
  token: string | null;
  user: UserOut | null;
  activeCampaignId: string | null;
  pendingInviteCode: string | null;
  pendingSyncCount: number;
  developerMode: boolean;
  settingsOpen: boolean;
  hydrated: boolean;
  setSession: (token: string, user: UserOut) => Promise<void>;
  setUser: (user: UserOut) => void;
  setActiveCampaignId: (id: string | null) => void;
  setPendingInviteCode: (code: string | null) => void;
  setPendingSyncCount: (count: number) => void;
  setDeveloperMode: (enabled: boolean) => Promise<void>;
  setSettingsOpen: (open: boolean) => void;
  hydrate: () => Promise<string | null>;
  logout: () => Promise<void>;
}

export const useAppStore = create<AppState>((set) => ({
  token: null,
  user: null,
  activeCampaignId: null,
  pendingInviteCode: null,
  pendingSyncCount: 0,
  developerMode: false,
  settingsOpen: false,
  hydrated: false,

  setSession: async (token, user) => {
    setAuthToken(token);
    await saveStorageItem(TOKEN_KEY, token);
    set({ token, user });
  },

  setUser: (user) => set({ user }),

  setActiveCampaignId: (id) => set({ activeCampaignId: id }),

  setPendingInviteCode: (code) => set({ pendingInviteCode: code }),

  setPendingSyncCount: (count) => set({ pendingSyncCount: count }),

  setDeveloperMode: async (enabled) => {
    set({ developerMode: enabled });
    await saveStorageItem(DEV_MODE_KEY, enabled ? "true" : "false");
  },

  setSettingsOpen: (open) => set({ settingsOpen: open }),

  hydrate: async () => {
    const [token, devModeRaw] = await Promise.all([
      loadStorageItem(TOKEN_KEY),
      loadStorageItem(DEV_MODE_KEY),
    ]);
    setAuthToken(token);
    set({
      token,
      developerMode: devModeRaw === "true",
      hydrated: true,
    });
    return token;
  },

  logout: async () => {
    setAuthToken(null);
    await saveStorageItem(TOKEN_KEY, null);
    set({ token: null, user: null, activeCampaignId: null, settingsOpen: false });
  },
}));
