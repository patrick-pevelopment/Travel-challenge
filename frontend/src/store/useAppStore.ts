import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { create } from "zustand";
import { setAuthToken } from "../api/client";
import type { UserOut } from "../types/api";

const TOKEN_KEY = "travel_quest_jwt";

async function saveToken(token: string | null) {
  if (Platform.OS === "web") {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
    return;
  }
  if (token) await SecureStore.setItemAsync(TOKEN_KEY, token);
  else await SecureStore.deleteItemAsync(TOKEN_KEY);
}

async function loadToken(): Promise<string | null> {
  if (Platform.OS === "web") {
    return localStorage.getItem(TOKEN_KEY);
  }
  return SecureStore.getItemAsync(TOKEN_KEY);
}

interface AppState {
  token: string | null;
  user: UserOut | null;
  activeCampaignId: string | null;
  pendingSyncCount: number;
  hydrated: boolean;
  setSession: (token: string, user: UserOut) => Promise<void>;
  setUser: (user: UserOut) => void;
  setActiveCampaignId: (id: string | null) => void;
  setPendingSyncCount: (count: number) => void;
  hydrate: () => Promise<string | null>;
  logout: () => Promise<void>;
}

export const useAppStore = create<AppState>((set) => ({
  token: null,
  user: null,
  activeCampaignId: null,
  pendingSyncCount: 0,
  hydrated: false,

  setSession: async (token, user) => {
    setAuthToken(token);
    await saveToken(token);
    set({ token, user });
  },

  setUser: (user) => set({ user }),

  setActiveCampaignId: (id) => set({ activeCampaignId: id }),

  setPendingSyncCount: (count) => set({ pendingSyncCount: count }),

  hydrate: async () => {
    const token = await loadToken();
    setAuthToken(token);
    set({ token, hydrated: true });
    return token;
  },

  logout: async () => {
    setAuthToken(null);
    await saveToken(null);
    set({ token: null, user: null, activeCampaignId: null });
  },
}));
