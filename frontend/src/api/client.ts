import axios from "axios";
import type {
  AuthResponse,
  CampaignDetailOut,
  CampaignMemberOut,
  CampaignSummaryOut,
  FeedEventOut,
  InventoryItemOut,
  LootPoolItemOut,
  PlayerClassOut,
  QuestCompleteResponse,
  QuestOut,
  QuestPackageOut,
  QuestTypeOut,
  ReactionSummaryOut,
  UserOut,
} from "../types/api";

export const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, "") || "http://10.0.2.2:8000/api/v1";

export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
});

let currentToken: string | null = null;

export function setAuthToken(token: string | null) {
  currentToken = token;
}

api.interceptors.request.use((config) => {
  if (currentToken) {
    config.headers.Authorization = `Bearer ${currentToken}`;
  }
  return config;
});

// ---------- Auth ----------
export async function loginWithGoogle(idToken: string): Promise<AuthResponse> {
  const { data } = await api.post<AuthResponse>("/auth/google", { id_token: idToken });
  return data;
}

export async function devLogin(email: string, displayName: string): Promise<AuthResponse> {
  const { data } = await api.post<AuthResponse>("/auth/dev-login", {
    email,
    display_name: displayName,
  });
  return data;
}

export async function fetchMe(): Promise<UserOut> {
  const { data } = await api.get<UserOut>("/auth/me");
  return data;
}

export async function registerFcmDevice(fcmToken: string, platform: "android" | "ios" | "web" = "android") {
  await api.post("/auth/devices", { fcm_token: fcmToken, platform });
}

// ---------- RPG Metadata ----------
export async function fetchPlayerClasses(): Promise<PlayerClassOut[]> {
  const { data } = await api.get<PlayerClassOut[]>("/rpg/classes");
  return data;
}

export async function fetchQuestTypes(): Promise<QuestTypeOut[]> {
  const { data } = await api.get<QuestTypeOut[]>("/rpg/quest-types");
  return data;
}

export async function fetchAllPackages(): Promise<QuestPackageOut[]> {
  const { data } = await api.get<QuestPackageOut[]>("/rpg/packages");
  return data;
}

// ---------- Campaigns ----------
export async function fetchMyCampaigns(): Promise<CampaignSummaryOut[]> {
  const { data } = await api.get<CampaignSummaryOut[]>("/campaigns");
  return data;
}

export async function createCampaign(payload: {
  title: string;
  description?: string;
  character_name?: string;
  class_id?: string;
  import_package_ids?: string[];
  seed_default_loot?: boolean;
}): Promise<CampaignDetailOut> {
  const { data } = await api.post<CampaignDetailOut>("/campaigns", payload);
  return data;
}

export async function joinCampaign(payload: {
  invite_code: string;
  character_name?: string;
  class_id?: string;
}): Promise<CampaignSummaryOut> {
  const { data } = await api.post<CampaignSummaryOut>("/campaigns/join", payload);
  return data;
}

export async function fetchCampaignDetail(campaignId: string): Promise<CampaignDetailOut> {
  const { data } = await api.get<CampaignDetailOut>(`/campaigns/${campaignId}`);
  return data;
}

export async function decideMember(
  campaignId: string,
  userId: string,
  status: "ACTIVE" | "REJECTED"
): Promise<CampaignMemberOut> {
  const { data } = await api.post<CampaignMemberOut>(
    `/campaigns/${campaignId}/members/${userId}/decision`,
    { status }
  );
  return data;
}

export async function removeMember(campaignId: string, userId: string): Promise<void> {
  await api.delete(`/campaigns/${campaignId}/members/${userId}`);
}

export async function completeCampaign(campaignId: string): Promise<CampaignDetailOut> {
  const { data } = await api.post<CampaignDetailOut>(`/campaigns/${campaignId}/complete`);
  return data;
}

// ---------- Quests & Packages ----------
export async function fetchQuests(
  campaignId: string,
  params?: {
    scope?: string;
    location_ref?: string;
    type_id?: string;
    include_completed?: boolean;
    pinned_only?: boolean;
    search?: string;
  }
): Promise<QuestOut[]> {
  const { data } = await api.get<QuestOut[]>(`/campaigns/${campaignId}/quests`, { params });
  return data;
}

export async function fetchCampaignPackages(campaignId: string): Promise<QuestPackageOut[]> {
  const { data } = await api.get<QuestPackageOut[]>(`/campaigns/${campaignId}/packages`);
  return data;
}

export async function importCampaignPackages(campaignId: string, packageIds: string[]) {
  const { data } = await api.post<{ imported_count: number; skipped_duplicates: number }>(
    `/campaigns/${campaignId}/packages/import`,
    { package_ids: packageIds }
  );
  return data;
}

export async function createQuest(
  campaignId: string,
  payload: {
    title: string;
    description?: string;
    scope: "general" | "country" | "city";
    location_ref?: string;
    base_xp: number;
    max_claims?: number | null;
    is_coop: boolean;
    type_ids: string[];
  }
): Promise<QuestOut> {
  const { data } = await api.post<QuestOut>(`/campaigns/${campaignId}/quests`, payload);
  return data;
}

export async function togglePinQuest(campaignId: string, questId: string, pin: boolean): Promise<void> {
  if (pin) {
    await api.post(`/campaigns/${campaignId}/quests/${questId}/pin`);
  } else {
    await api.delete(`/campaigns/${campaignId}/quests/${questId}/pin`);
  }
}

export async function uploadPolaroid(campaignId: string, localUri: string): Promise<string> {
  const form = new FormData();
  form.append("file", {
    uri: localUri,
    name: "polaroid.jpg",
    type: "image/jpeg",
  } as unknown as Blob);

  // Use native fetch without manually setting Content-Type so React Native's
  // networking stack appends the proper multipart/form-data boundary on Android/iOS.
  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  if (currentToken) {
    headers.Authorization = `Bearer ${currentToken}`;
  }

  const res = await fetch(`${API_BASE_URL}/campaigns/${campaignId}/media/polaroid`, {
    method: "POST",
    headers,
    body: form,
  });

  if (!res.ok) {
    let detail = `Foto-Upload fehlgeschlagen (HTTP ${res.status})`;
    try {
      const errBody = await res.json();
      if (errBody?.detail) detail = String(errBody.detail);
    } catch {
      // ignore non-JSON error body
    }
    const err: any = new Error(detail);
    err.response = { status: res.status, data: { detail } };
    throw err;
  }

  const data = (await res.json()) as { polaroid_url: string };
  if (!data?.polaroid_url) {
    throw new Error("Server hat keine Bild-URL zurückgegeben.");
  }
  return data.polaroid_url;
}

export async function completeQuestApi(
  campaignId: string,
  questId: string,
  payload: {
    note?: string;
    polaroid_url?: string;
    original_local_uri?: string;
    client_completed_at?: string;
  }
): Promise<QuestCompleteResponse> {
  const { data } = await api.post<QuestCompleteResponse>(
    `/campaigns/${campaignId}/quests/${questId}/complete`,
    payload
  );
  return data;
}

export async function updateCompletionApi(
  campaignId: string,
  questId: string,
  payload: { note?: string; polaroid_url?: string; original_local_uri?: string }
): Promise<QuestCompleteResponse> {
  const { data } = await api.patch<QuestCompleteResponse>(
    `/campaigns/${campaignId}/quests/${questId}/completion`,
    payload
  );
  return data;
}

export async function undoCompletionApi(campaignId: string, questId: string): Promise<void> {
  await api.delete(`/campaigns/${campaignId}/quests/${questId}/completion`);
}

// ---------- Feed ----------
export async function fetchFeed(campaignId: string): Promise<FeedEventOut[]> {
  const { data } = await api.get<FeedEventOut[]>(`/campaigns/${campaignId}/feed`);
  return data;
}

export async function toggleReactionApi(
  campaignId: string,
  eventId: string,
  emoji: string
): Promise<ReactionSummaryOut[]> {
  const { data } = await api.post<ReactionSummaryOut[]>(
    `/campaigns/${campaignId}/feed/${eventId}/reactions`,
    { emoji }
  );
  return data;
}

// ---------- Loot ----------
export async function fetchLootPool(campaignId: string): Promise<LootPoolItemOut[]> {
  const { data } = await api.get<LootPoolItemOut[]>(`/campaigns/${campaignId}/loot/pool`);
  return data;
}

export async function addLootPoolItem(
  campaignId: string,
  payload: { title: string; description?: string; icon?: string }
): Promise<LootPoolItemOut> {
  const { data } = await api.post<LootPoolItemOut>(`/campaigns/${campaignId}/loot/pool`, payload);
  return data;
}

export async function deleteLootPoolItem(campaignId: string, lootId: string): Promise<void> {
  await api.delete(`/campaigns/${campaignId}/loot/pool/${lootId}`);
}

export async function fetchMyInventory(campaignId: string): Promise<InventoryItemOut[]> {
  const { data } = await api.get<InventoryItemOut[]>(`/campaigns/${campaignId}/loot/inventory`);
  return data;
}

export async function redeemInventoryItem(
  campaignId: string,
  inventoryId: string
): Promise<InventoryItemOut> {
  const { data } = await api.post<InventoryItemOut>(
    `/campaigns/${campaignId}/loot/inventory/${inventoryId}/redeem`
  );
  return data;
}
