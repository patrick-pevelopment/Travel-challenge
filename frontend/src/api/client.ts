import axios from "axios";
import type { AvatarConfig } from "../types/avatar";
import type {
  AuthResponse,
  CampaignDetailOut,
  CampaignMemberOut,
  CampaignSummaryOut,
  ChapterOut,
  ChapterRecapOut,
  FeedEventOut,
  ImportLootResponse,
  ImportPackagesResponse,
  InventoryItemOut,
  LootOverviewOut,
  LootPackageOut,
  LootPoolItemOut,
  LootPurchaseResponse,
  LootScope,
  LootTemplateOut,
  PlayerClassOut,
  QuestCompleteResponse,
  QuestOut,
  QuestPackageOut,
  QuestProgressOut,
  QuestTypeOut,
  ReactionSummaryOut,
  StepDayEntryIn,
  StepGoalMode,
  StepSummaryOut,
  StepSyncResponse,
  UserOut,
} from "../types/api";

export const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, "") || "http://10.0.2.2:8000/api/v1";

export const APP_SCHEME = "travelquest";

export function getPublicWebBaseUrl(): string {
  return API_BASE_URL.replace(/\/api\/v1$/i, "");
}

export function buildInviteLinks(inviteCode: string): {
  code: string;
  webUrl: string;
  appUrl: string;
} {
  const code = inviteCode.trim().toUpperCase();
  return {
    code,
    webUrl: `${getPublicWebBaseUrl()}/join/${code}`,
    appUrl: `${APP_SCHEME}://join/${code}`,
  };
}

export function extractInviteCodeFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const pathMatch = url.match(/(?:^|\/)join\/([A-Za-z0-9]{6})(?:[/?#]|$)/i);
  if (pathMatch?.[1]) {
    return pathMatch[1].toUpperCase();
  }
  const queryMatch = url.match(/[?&](?:invite|code)=([A-Za-z0-9]{6})(?:&|#|$)/i);
  if (queryMatch?.[1]) {
    return queryMatch[1].toUpperCase();
  }
  return null;
}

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

export async function updateMyUserProfile(payload: {
  display_name?: string;
  default_class_id?: string;
  personal_loot_template_id?: string;
  personal_loot_template_ids?: string[];
  clear_personal_loot?: boolean;
  avatar_config?: AvatarConfig;
  onboarding_completed?: boolean;
}): Promise<UserOut> {
  const { data } = await api.patch<UserOut>("/auth/me", payload);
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

export async function fetchLootCatalog(): Promise<LootTemplateOut[]> {
  const { data } = await api.get<LootTemplateOut[]>("/rpg/loot-catalog");
  return data;
}

export async function fetchFilteredLootCatalog(params?: {
  scope?: LootScope;
  location_ref?: string;
  package_id?: string;
  category?: string;
  search?: string;
}): Promise<LootTemplateOut[]> {
  const { data } = await api.get<LootTemplateOut[]>("/rpg/loot-catalog", { params });
  return data;
}

export async function fetchAllLootPackages(): Promise<LootPackageOut[]> {
  const { data } = await api.get<LootPackageOut[]>("/rpg/loot-packages");
  return data;
}

// ---------- Campaigns ----------
export async function fetchMyCampaigns(): Promise<CampaignSummaryOut[]> {
  const { data } = await api.get<CampaignSummaryOut[]>("/campaigns");
  return data;
}

export async function createCampaign(payload: {
  title: string;
  location?: string;
  description?: string;
  character_name?: string;
  class_id?: string;
  import_package_ids?: string[];
  import_template_ids?: string[];
  import_loot_package_ids?: string[];
  import_loot_template_ids?: string[];
  seed_default_loot?: boolean;
  chapters?: {
    title: string;
    location_ref?: string;
    description?: string;
    import_package_ids?: string[];
    import_template_ids?: string[];
  }[];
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

export async function startCampaign(campaignId: string): Promise<CampaignDetailOut> {
  const { data } = await api.post<CampaignDetailOut>(`/campaigns/${campaignId}/start`);
  return data;
}

export async function updateMyCampaignProfile(
  campaignId: string,
  payload: { character_name?: string; class_id?: string }
): Promise<CampaignMemberOut> {
  const { data } = await api.patch<CampaignMemberOut>(`/campaigns/${campaignId}/me`, payload);
  return data;
}

export async function completeCampaign(campaignId: string): Promise<CampaignDetailOut> {
  const { data } = await api.post<CampaignDetailOut>(`/campaigns/${campaignId}/complete`);
  return data;
}

// ---------- Chapters ----------
export async function fetchChapters(campaignId: string): Promise<ChapterOut[]> {
  const { data } = await api.get<ChapterOut[]>(`/campaigns/${campaignId}/chapters`);
  return data;
}

export async function createChapter(
  campaignId: string,
  payload: {
    title: string;
    location_ref?: string;
    description?: string;
    order_index?: number;
    import_package_ids?: string[];
    import_template_ids?: string[];
  }
): Promise<ChapterOut> {
  const { data } = await api.post<ChapterOut>(`/campaigns/${campaignId}/chapters`, payload);
  return data;
}

export async function updateChapter(
  campaignId: string,
  chapterId: string,
  payload: {
    title?: string;
    location_ref?: string;
    description?: string;
    order_index?: number;
  }
): Promise<ChapterOut> {
  const { data } = await api.patch<ChapterOut>(
    `/campaigns/${campaignId}/chapters/${chapterId}`,
    payload
  );
  return data;
}

export async function deleteChapter(campaignId: string, chapterId: string): Promise<void> {
  await api.delete(`/campaigns/${campaignId}/chapters/${chapterId}`);
}

export async function reorderChapters(
  campaignId: string,
  chapterIds: string[]
): Promise<ChapterOut[]> {
  const { data } = await api.post<ChapterOut[]>(
    `/campaigns/${campaignId}/chapters/reorder`,
    { chapter_ids: chapterIds }
  );
  return data;
}

export async function completeChapterApi(
  campaignId: string,
  chapterId: string
): Promise<ChapterRecapOut> {
  const { data } = await api.post<ChapterRecapOut>(
    `/campaigns/${campaignId}/chapters/${chapterId}/complete`
  );
  return data;
}

export async function fetchChapterRecap(
  campaignId: string,
  chapterId: string
): Promise<ChapterRecapOut> {
  const { data } = await api.get<ChapterRecapOut>(
    `/campaigns/${campaignId}/chapters/${chapterId}/recap`
  );
  return data;
}

// ---------- Quests & Packages ----------
export async function fetchQuests(
  campaignId: string,
  params?: {
    scope?: string;
    location_ref?: string;
    chapter_id?: string;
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

export async function importCampaignPackages(
  campaignId: string,
  packageIds: string[],
  chapterId?: string | null
): Promise<ImportPackagesResponse> {
  const { data } = await api.post<ImportPackagesResponse>(
    `/campaigns/${campaignId}/packages/import`,
    { package_ids: packageIds, chapter_id: chapterId ?? null }
  );
  return data;
}

export async function importCampaignQuestTemplates(
  campaignId: string,
  templateIds: string[],
  chapterId?: string | null
): Promise<ImportPackagesResponse> {
  const { data } = await api.post<ImportPackagesResponse>(
    `/campaigns/${campaignId}/quests/import`,
    { template_ids: templateIds, chapter_id: chapterId ?? null }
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
    chapter_id?: string | null;
    base_xp: number;
    max_claims?: number | null;
    is_coop: boolean;
    target_count?: number;
    progress_unit?: string;
    step_goal_mode?: StepGoalMode | null;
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
    completed_lat?: number;
    completed_lng?: number;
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
  payload: {
    note?: string;
    polaroid_url?: string;
    original_local_uri?: string;
    completed_lat?: number;
    completed_lng?: number;
    clear_location?: boolean;
  }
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

export async function updateQuestProgressApi(
  campaignId: string,
  questId: string,
  payload: { delta?: number; current_count?: number }
): Promise<QuestProgressOut> {
  const { data } = await api.post<QuestProgressOut>(
    `/campaigns/${campaignId}/quests/${questId}/progress`,
    payload
  );
  return data;
}

// ---------- Steps ----------
export async function fetchStepSummary(
  campaignId: string,
  todayDate?: string
): Promise<StepSummaryOut> {
  const { data } = await api.get<StepSummaryOut>(`/campaigns/${campaignId}/steps/summary`, {
    params: todayDate ? { today_date: todayDate } : undefined,
  });
  return data;
}

export async function syncStepsApi(
  campaignId: string,
  payload: { entries: StepDayEntryIn[]; today_date?: string }
): Promise<StepSyncResponse> {
  const { data } = await api.post<StepSyncResponse>(
    `/campaigns/${campaignId}/steps/sync`,
    payload
  );
  return data;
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
export async function fetchCampaignLootPackages(campaignId: string): Promise<LootPackageOut[]> {
  const { data } = await api.get<LootPackageOut[]>(`/campaigns/${campaignId}/loot/packages`);
  return data;
}

export async function importCampaignLootPackages(
  campaignId: string,
  packageIds: string[]
): Promise<ImportLootResponse> {
  const { data } = await api.post<ImportLootResponse>(
    `/campaigns/${campaignId}/loot/packages/import`,
    { package_ids: packageIds }
  );
  return data;
}

export async function fetchLootPool(
  campaignId: string,
  params?: { scope?: LootScope; location_ref?: string; search?: string }
): Promise<LootPoolItemOut[]> {
  const { data } = await api.get<LootPoolItemOut[]>(`/campaigns/${campaignId}/loot/pool`, {
    params,
  });
  return data;
}

export async function addLootPoolItem(
  campaignId: string,
  payload: {
    title: string;
    description?: string;
    icon?: string;
    xp_cost?: number;
    scope?: LootScope;
    location_ref?: string;
  }
): Promise<LootPoolItemOut> {
  const { data } = await api.post<LootPoolItemOut>(`/campaigns/${campaignId}/loot/pool`, payload);
  return data;
}

export async function importLootPoolTemplates(
  campaignId: string,
  templateIds: string[]
): Promise<ImportLootResponse> {
  const { data } = await api.post<ImportLootResponse>(
    `/campaigns/${campaignId}/loot/pool/import`,
    { template_ids: templateIds }
  );
  return data;
}

export async function deleteLootPoolItem(campaignId: string, lootId: string): Promise<void> {
  await api.delete(`/campaigns/${campaignId}/loot/pool/${lootId}`);
}

export async function fetchLootOverview(campaignId: string): Promise<LootOverviewOut> {
  const { data } = await api.get<LootOverviewOut>(`/campaigns/${campaignId}/loot/overview`);
  return data;
}

export async function purchaseLoot(
  campaignId: string,
  payload: {
    source: "campaign_pool" | "personal_profile";
    loot_pool_id?: string;
    template_key?: string;
  }
): Promise<LootPurchaseResponse> {
  const { data } = await api.post<LootPurchaseResponse>(
    `/campaigns/${campaignId}/loot/purchase`,
    payload
  );
  return data;
}

export async function fetchMyInventory(campaignId: string): Promise<InventoryItemOut[]> {
  const { data } = await api.get<InventoryItemOut[]>(`/campaigns/${campaignId}/loot/inventory`);
  return data;
}

export async function redeemInventoryItem(
  campaignId: string,
  inventoryId: string,
  payload?: {
    note?: string;
    polaroid_url?: string;
    original_local_uri?: string;
    client_completed_at?: string;
  }
): Promise<InventoryItemOut> {
  const { data } = await api.post<InventoryItemOut>(
    `/campaigns/${campaignId}/loot/inventory/${inventoryId}/redeem`,
    payload ?? {}
  );
  return data;
}

export async function updateLootRedemptionApi(
  campaignId: string,
  inventoryId: string,
  payload: {
    note?: string;
    polaroid_url?: string;
    original_local_uri?: string;
  }
): Promise<InventoryItemOut> {
  const { data } = await api.patch<InventoryItemOut>(
    `/campaigns/${campaignId}/loot/inventory/${inventoryId}/redemption`,
    payload
  );
  return data;
}
