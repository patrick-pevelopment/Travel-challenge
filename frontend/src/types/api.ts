export interface UserOut {
  id: string;
  email: string;
  display_name: string;
  avatar_url?: string | null;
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
  role: "ADMIN" | "PLAYER";
  status: "PENDING" | "ACTIVE" | "REJECTED";
  class_id?: string | null;
  class_name?: string | null;
  class_icon?: string | null;
  character_name?: string | null;
  total_xp: number;
  current_level: number;
  level_title: string;
  gear_badge: string;
  frame_color: string;
  next_level_xp?: number | null;
  joined_at: string;
}

export interface CampaignSummaryOut {
  id: string;
  title: string;
  description?: string | null;
  invite_code: string;
  status: "ACTIVE" | "COMPLETED";
  my_role: "ADMIN" | "PLAYER";
  my_status: "PENDING" | "ACTIVE" | "REJECTED";
  member_count: number;
  pending_count: number;
  created_at: string;
}

export interface CampaignDetailOut {
  id: string;
  title: string;
  description?: string | null;
  invite_code: string;
  status: "ACTIVE" | "COMPLETED";
  created_by: string;
  created_at: string;
  my_membership: CampaignMemberOut;
  members: CampaignMemberOut[];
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
}

export interface QuestClaimInfo {
  user_id: string;
  character_name: string;
  synced_at: string;
}

export interface QuestOut {
  id: string;
  campaign_id: string;
  template_key?: string | null;
  title: string;
  description?: string | null;
  scope: "general" | "country" | "city";
  location_ref?: string | null;
  base_xp: number;
  max_claims?: number | null;
  is_coop: boolean;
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
  class_id?: string | null;
  class_icon?: string | null;
  user_level: number;
  frame_color: string;
  quest_id?: string | null;
  quest_title?: string | null;
  quest_types: QuestTypeOut[];
  event_type: "quest_completed" | "level_up" | "loot_redeemed" | "member_joined";
  xp_awarded: number;
  applied_perk_type?: string | null;
  applied_perk_multiplier?: number | null;
  is_first_claim_winner: boolean;
  is_late_first_claim: boolean;
  note?: string | null;
  polaroid_url?: string | null;
  original_local_uri?: string | null;
  client_completed_at?: string | null;
  synced_at: string;
  reactions: ReactionSummaryOut[];
}

export interface LootPoolItemOut {
  id: string;
  campaign_id: string;
  title: string;
  description?: string | null;
  icon?: string | null;
}

export interface InventoryItemOut {
  id: string;
  campaign_id: string;
  user_id: string;
  loot_id?: string | null;
  loot_title_snapshot: string;
  loot_description_snapshot?: string | null;
  loot_icon_snapshot?: string | null;
  is_redeemed: boolean;
  earned_at: string;
  redeemed_at?: string | null;
}

export interface QuestCompleteResponse {
  event: FeedEventOut;
  new_total_xp: number;
  new_level: number;
  leveled_up: boolean;
  awarded_loot: InventoryItemOut[];
  was_late_first_claim: boolean;
}
