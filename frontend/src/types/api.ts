import type { AvatarConfig } from "./avatar";

export type LootScope = "general" | "country" | "city" | "place";

export interface LootTemplateOut {
  id: string;
  package_id?: string | null;
  title: string;
  description?: string | null;
  icon?: string | null;
  category: string;
  xp_cost: number;
  scope: LootScope;
  location_ref?: string | null;
}

export interface LootPackageOut {
  id: string;
  name: string;
  description?: string | null;
  scope: LootScope;
  location_ref?: string | null;
  icon?: string | null;
  loot_count: number;
  already_imported_count: number;
  templates?: LootTemplateOut[];
}

export interface UserOut {
  id: string;
  email: string;
  display_name: string;
  avatar_url?: string | null;
  avatar_config?: AvatarConfig | null;
  default_class_id?: string | null;
  default_class_name?: string | null;
  default_class_icon?: string | null;
  personal_loot_template_id?: string | null;
  personal_loot?: LootTemplateOut | null;
  personal_loot_template_ids?: string[];
  personal_loots?: LootTemplateOut[];
  onboarding_completed?: boolean;
  created_at: string;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: UserOut;
}

export interface QuestTypeOut {
  id: string;
  name: string;
  icon?: string | null;
  color?: string | null;
}

export interface ClassPerkOut {
  quest_type_id: string;
  quest_type_name: string;
  xp_multiplier: number;
}

export interface PlayerClassOut {
  id: string;
  name: string;
  description?: string | null;
  icon?: string | null;
  accent_color?: string | null;
  perks: ClassPerkOut[];
}

export interface CampaignMemberOut {
  user_id: string;
  display_name: string;
  email: string;
  avatar_url?: string | null;
  avatar_config?: AvatarConfig | null;
  role: "ADMIN" | "PLAYER";
  status: "PENDING" | "ACTIVE" | "REJECTED";
  class_id?: string | null;
  class_name?: string | null;
  class_icon?: string | null;
  character_name?: string | null;
  total_xp: number;
  xp_spent?: number;
  current_level: number;
  level_title: string;
  gear_badge: string;
  frame_color: string;
  next_level_xp?: number | null;
  completed_quest_count: number;
  can_change_class_free: boolean;
  class_change_xp_cost: number;
  joined_at: string;
}

export interface CampaignSummaryOut {
  id: string;
  title: string;
  location?: string | null;
  description?: string | null;
  invite_code: string;
  status: "PLANNED" | "ACTIVE" | "COMPLETED";
  started_at?: string | null;
  my_role: "ADMIN" | "PLAYER";
  my_status: "PENDING" | "ACTIVE" | "REJECTED";
  member_count: number;
  pending_count: number;
  created_at: string;
}

export type ChapterStatus = "LOCKED" | "ACTIVE" | "COMPLETED";

export interface ChapterOut {
  id: string;
  campaign_id: string;
  title: string;
  location_ref?: string | null;
  description?: string | null;
  order_index: number;
  status: ChapterStatus;
  started_at?: string | null;
  completed_at?: string | null;
  quest_count: number;
  completed_quest_count: number;
  my_completed_quest_count: number;
}

export interface ChapterLeaderboardEntryOut {
  rank: number;
  user_id: string;
  character_name: string;
  avatar_config?: AvatarConfig | null;
  class_id?: string | null;
  class_name?: string | null;
  class_icon?: string | null;
  current_level: number;
  frame_color: string;
  chapter_xp: number;
  completed_quests: number;
  first_claims: number;
  total_campaign_xp: number;
}

export interface ChapterRecapOut {
  chapter: ChapterOut;
  total_quests: number;
  unique_quests_completed: number;
  total_completions: number;
  total_xp_earned: number;
  polaroid_count: number;
  leaderboard: ChapterLeaderboardEntryOut[];
  next_chapter?: ChapterOut | null;
}

export interface CampaignDetailOut {
  id: string;
  title: string;
  location?: string | null;
  description?: string | null;
  invite_code: string;
  status: "PLANNED" | "ACTIVE" | "COMPLETED";
  started_at?: string | null;
  created_by: string;
  created_at: string;
  my_membership: CampaignMemberOut;
  members: CampaignMemberOut[];
  chapters?: ChapterOut[];
}

export type StepGoalMode = "daily" | "campaign_total";
export type StepSource = "health_connect" | "apple_health" | "pedometer" | "manual";

export interface QuestTemplateOut {
  id: string;
  package_id: string;
  title: string;
  description?: string | null;
  scope: "general" | "country" | "city";
  location_ref?: string | null;
  base_xp: number;
  max_claims?: number | null;
  is_coop: boolean;
  target_count?: number;
  progress_unit?: string | null;
  step_goal_mode?: StepGoalMode | null;
  types: QuestTypeOut[];
  already_imported?: boolean;
}

export interface ImportedQuestItemOut {
  id: string;
  template_key?: string | null;
  title: string;
  description?: string | null;
  scope: "general" | "country" | "city";
  location_ref?: string | null;
  base_xp: number;
  max_claims?: number | null;
  is_coop: boolean;
  target_count: number;
  progress_unit?: string | null;
  step_goal_mode?: StepGoalMode | null;
}

export interface ImportPackagesResponse {
  imported_count: number;
  skipped_duplicates: number;
  imported_items: ImportedQuestItemOut[];
}

export interface QuestPackageOut {
  id: string;
  name: string;
  description?: string | null;
  scope: "general" | "country" | "city";
  location_ref?: string | null;
  icon?: string | null;
  quest_count: number;
  already_imported_count: number;
  templates?: QuestTemplateOut[];
}

export interface QuestClaimInfo {
  user_id: string;
  character_name: string;
  synced_at: string;
}

export interface QuestOut {
  id: string;
  campaign_id: string;
  chapter_id?: string | null;
  chapter_title?: string | null;
  chapter_status?: ChapterStatus | null;
  chapter_order_index?: number | null;
  is_disabled_by_chapter?: boolean;
  template_key?: string | null;
  title: string;
  description?: string | null;
  scope: "general" | "country" | "city";
  location_ref?: string | null;
  base_xp: number;
  max_claims?: number | null;
  is_coop: boolean;
  target_count: number;
  progress_unit?: string | null;
  step_goal_mode?: StepGoalMode | null;
  my_progress: number;
  lat?: number | null;
  lng?: number | null;
  radius_m: number;
  types: QuestTypeOut[];
  is_pinned: boolean;
  completed_by_me: boolean;
  my_completion_event_id?: string | null;
  claim_count: number;
  is_locked_by_first_claim: boolean;
  claimed_by?: QuestClaimInfo | null;
  potential_xp_for_me: number;
  potential_perk_type_id?: string | null;
  potential_perk_multiplier: number;
}

export interface ReactionSummaryOut {
  emoji: string;
  count: number;
  reacted_by_me: boolean;
}

export interface FeedEventOut {
  id: string;
  campaign_id: string;
  user_id: string;
  character_name: string;
  avatar_config?: AvatarConfig | null;
  class_id?: string | null;
  class_icon?: string | null;
  user_level: number;
  frame_color: string;
  quest_id?: string | null;
  quest_title?: string | null;
  quest_types: QuestTypeOut[];
  chapter_id?: string | null;
  chapter_title?: string | null;
  inventory_item_id?: string | null;
  loot_title?: string | null;
  loot_icon?: string | null;
  loot_description?: string | null;
  loot_xp_cost?: number | null;
  event_type:
    | "quest_completed"
    | "level_up"
    | "loot_redeemed"
    | "member_joined"
    | "chapter_completed";
  xp_awarded: number;
  applied_perk_type?: string | null;
  applied_perk_multiplier?: number | null;
  is_first_claim_winner: boolean;
  is_late_first_claim: boolean;
  note?: string | null;
  polaroid_url?: string | null;
  original_local_uri?: string | null;
  completed_lat?: number | null;
  completed_lng?: number | null;
  client_completed_at?: string | null;
  synced_at: string;
  reactions: ReactionSummaryOut[];
}

export interface LootPoolItemOut {
  id: string;
  campaign_id: string;
  template_key?: string | null;
  title: string;
  description?: string | null;
  icon?: string | null;
  xp_cost: number;
  scope: LootScope;
  location_ref?: string | null;
}

export interface ImportLootResponse {
  imported_count: number;
  skipped_duplicates: number;
  imported_items: LootPoolItemOut[];
}

export interface InventoryItemOut {
  id: string;
  campaign_id: string;
  user_id: string;
  loot_id?: string | null;
  template_key_snapshot?: string | null;
  source_type?: string;
  xp_cost_snapshot?: number;
  loot_title_snapshot: string;
  loot_description_snapshot?: string | null;
  loot_icon_snapshot?: string | null;
  is_redeemed: boolean;
  earned_at: string;
  redeemed_at?: string | null;
  redemption_event_id?: string | null;
  redemption_note?: string | null;
  redemption_polaroid_url?: string | null;
  redemption_original_local_uri?: string | null;
}

export interface AvailableLootOut {
  key: string;
  source: "campaign_pool" | "personal_profile";
  loot_pool_id?: string | null;
  template_key?: string | null;
  title: string;
  description?: string | null;
  icon?: string | null;
  xp_cost: number;
  scope?: LootScope;
  location_ref?: string | null;
  can_afford: boolean;
  missing_xp: number;
  acquired_count: number;
  redeemed_count: number;
}

export interface LootOverviewOut {
  available_xp: number;
  total_xp_spent: number;
  available_loots: AvailableLootOut[];
  inventory: InventoryItemOut[];
}

export interface LootPurchaseResponse {
  item: InventoryItemOut;
  new_total_xp: number;
  new_xp_spent: number;
  new_level: number;
}

export interface QuestProgressOut {
  quest_id: string;
  current_count: number;
  target_count: number;
  progress_unit?: string | null;
  step_goal_mode?: StepGoalMode | null;
  is_ready_to_complete: boolean;
}

export interface StepDayEntryIn {
  step_date: string;
  steps: number;
  source: StepSource;
}

export interface StepDayLogOut {
  step_date: string;
  steps: number;
  source: StepSource;
  synced_at: string;
}

export interface StepSummaryOut {
  campaign_id: string;
  campaign_started_at?: string | null;
  today_date: string;
  today_steps: number;
  best_day_steps: number;
  total_steps: number;
  last_synced_at?: string | null;
  last_source?: StepSource | null;
  daily_logs: StepDayLogOut[];
  step_quests_total: number;
  step_quests_ready_count: number;
}

export interface StepSyncResponse {
  summary: StepSummaryOut;
  updated_quests: QuestProgressOut[];
}

export interface QuestCompleteResponse {
  event: FeedEventOut;
  new_total_xp: number;
  new_level: number;
  leveled_up: boolean;
  awarded_loot: InventoryItemOut[];
  was_late_first_claim: boolean;
}
