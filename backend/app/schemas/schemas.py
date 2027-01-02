import json
from datetime import datetime
from decimal import Decimal
from typing import Literal, Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


# ---------- Character Avatar ----------

class AvatarConfig(BaseModel):
    gender: Literal["neutral", "feminine", "masculine"] = "neutral"
    body_type: Literal["slim", "average", "athletic", "muscular", "curvy"] = "average"
    head_shape: Literal["oval", "round", "square", "heart"] = "oval"
    skin_tone: str = Field(default="#F2C6A0", pattern=r"^#[0-9A-Fa-f]{6}$")
    eye_color: str = Field(default="#3B82F6", pattern=r"^#[0-9A-Fa-f]{6}$")
    hair_style: Literal["none", "short", "spiky", "side_part", "long", "curly", "ponytail", "bob"] = "short"
    hair_color: str = Field(default="#3D2B1F", pattern=r"^#[0-9A-Fa-f]{6}$")
    headwear: Literal["none", "cap", "beanie", "bucket_hat", "explorer_hat", "headband", "crown"] = "none"
    headwear_color: str = Field(default="#C84B31", pattern=r"^#[0-9A-Fa-f]{6}$")
    sunglasses: Literal["none", "aviator", "wayfarer", "round", "sport", "star"] = "none"
    sunglasses_color: str = Field(default="#1E293B", pattern=r"^#[0-9A-Fa-f]{6}$")
    top_style: Literal["tshirt", "hoodie", "jacket", "shirt", "sweater", "tank"] = "tshirt"
    top_color: str = Field(default="#1F6F5B", pattern=r"^#[0-9A-Fa-f]{6}$")
    pants_style: Literal["jeans", "cargo", "shorts", "chino", "jogger", "skirt"] = "jeans"
    pants_color: str = Field(default="#2B4C7E", pattern=r"^#[0-9A-Fa-f]{6}$")
    shoes_style: Literal["sneakers", "hiking_boots", "sandals", "boots", "loafers"] = "sneakers"
    shoes_color: str = Field(default="#334155", pattern=r"^#[0-9A-Fa-f]{6}$")
    bag_style: Literal["none", "backpack", "daypack", "crossbody", "fanny_pack", "camera_bag"] = "backpack"
    bag_color: str = Field(default="#B45309", pattern=r"^#[0-9A-Fa-f]{6}$")

    @classmethod
    def from_json(cls, raw: Optional[str]) -> Optional["AvatarConfig"]:
        if not raw:
            return None
        try:
            data = json.loads(raw)
            if not isinstance(data, dict):
                return None
            return cls.model_validate(data)
        except Exception:
            return None

    def to_json(self) -> str:
        return self.model_dump_json()


# ---------- Auth & User ----------

class GoogleLoginRequest(BaseModel):
    id_token: str


class DevLoginRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=255)
    display_name: str = Field(..., min_length=1, max_length=120)


LootScope = Literal["general", "country", "city", "place"]


class LootTemplateOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    package_id: Optional[str] = None
    title: str
    description: Optional[str] = None
    icon: Optional[str] = None
    category: str
    xp_cost: int
    scope: LootScope = "general"
    location_ref: Optional[str] = None


class LootPackageOut(BaseModel):
    id: str
    name: str
    description: Optional[str] = None
    scope: LootScope
    location_ref: Optional[str] = None
    icon: Optional[str] = None
    loot_count: int
    already_imported_count: int = 0
    templates: list[LootTemplateOut] = Field(default_factory=list)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    email: str
    display_name: str
    avatar_url: Optional[str] = None
    avatar_config: Optional[AvatarConfig] = None
    default_class_id: Optional[str] = None
    default_class_name: Optional[str] = None
    default_class_icon: Optional[str] = None
    personal_loot_template_id: Optional[str] = None
    personal_loot: Optional[LootTemplateOut] = None
    personal_loot_template_ids: list[str] = Field(default_factory=list)
    personal_loots: list[LootTemplateOut] = Field(default_factory=list)
    onboarding_completed: bool = False
    created_at: datetime


class UserProfileUpdateRequest(BaseModel):
    display_name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    default_class_id: Optional[str] = None
    personal_loot_template_id: Optional[str] = None
    personal_loot_template_ids: Optional[list[str]] = None
    clear_personal_loot: bool = False
    avatar_config: Optional[AvatarConfig] = None
    onboarding_completed: Optional[bool] = None


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class DeviceRegisterRequest(BaseModel):
    fcm_token: str = Field(..., min_length=8)
    platform: Literal["ios", "android", "web"] = "android"


# ---------- RPG Metadata ----------

class QuestTypeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    icon: Optional[str] = None
    color: Optional[str] = None


class ClassPerkOut(BaseModel):
    quest_type_id: str
    quest_type_name: str
    xp_multiplier: float


class PlayerClassOut(BaseModel):
    id: str
    name: str
    description: Optional[str] = None
    icon: Optional[str] = None
    accent_color: Optional[str] = None
    perks: list[ClassPerkOut] = []


class LevelTierOut(BaseModel):
    level: int
    min_xp: int
    title: str
    gear_badge: str
    frame_color: str


# ---------- Chapters ----------

ChapterStatus = Literal["LOCKED", "ACTIVE", "COMPLETED"]


class ChapterCreateWithQuestsRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=160)
    location_ref: Optional[str] = Field(default=None, max_length=120)
    description: Optional[str] = None
    import_package_ids: list[str] = Field(default_factory=list)
    import_template_ids: list[str] = Field(default_factory=list)


class ChapterCreateRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=160)
    location_ref: Optional[str] = Field(default=None, max_length=120)
    description: Optional[str] = None
    order_index: Optional[int] = Field(default=None, ge=0)
    import_package_ids: list[str] = Field(default_factory=list)
    import_template_ids: list[str] = Field(default_factory=list)


class ChapterUpdateRequest(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=160)
    location_ref: Optional[str] = Field(default=None, max_length=120)
    description: Optional[str] = None
    order_index: Optional[int] = Field(default=None, ge=0)


class ChapterReorderRequest(BaseModel):
    chapter_ids: list[UUID] = Field(..., min_length=1)


class ChapterOut(BaseModel):
    id: UUID
    campaign_id: UUID
    title: str
    location_ref: Optional[str] = None
    description: Optional[str] = None
    order_index: int
    status: ChapterStatus
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    quest_count: int = 0
    completed_quest_count: int = 0
    my_completed_quest_count: int = 0


class ChapterLeaderboardEntryOut(BaseModel):
    rank: int
    user_id: UUID
    character_name: str
    avatar_config: Optional[AvatarConfig] = None
    class_id: Optional[str] = None
    class_name: Optional[str] = None
    class_icon: Optional[str] = None
    current_level: int = 1
    frame_color: str = "#64748B"
    chapter_xp: int = 0
    completed_quests: int = 0
    first_claims: int = 0
    total_campaign_xp: int = 0


class ChapterRecapOut(BaseModel):
    chapter: ChapterOut
    total_quests: int
    unique_quests_completed: int
    total_completions: int
    total_xp_earned: int
    polaroid_count: int
    leaderboard: list[ChapterLeaderboardEntryOut] = Field(default_factory=list)
    next_chapter: Optional[ChapterOut] = None


# ---------- Campaigns & Members ----------

class CampaignCreateRequest(BaseModel):
    title: str = Field(..., min_length=2, max_length=160)
    location: Optional[str] = Field(default=None, max_length=120)
    description: Optional[str] = None
    character_name: Optional[str] = Field(default=None, max_length=120)
    class_id: Optional[str] = None
    import_package_ids: list[str] = Field(default_factory=lambda: ["general"])
    import_template_ids: Optional[list[str]] = None
    import_loot_package_ids: Optional[list[str]] = None
    import_loot_template_ids: Optional[list[str]] = None
    seed_default_loot: bool = True
    chapters: Optional[list[ChapterCreateWithQuestsRequest]] = None


class CampaignJoinRequest(BaseModel):
    invite_code: str = Field(..., min_length=6, max_length=6)
    character_name: Optional[str] = Field(default=None, max_length=120)
    class_id: Optional[str] = None


class MemberProfileUpdateRequest(BaseModel):
    character_name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    class_id: Optional[str] = None


class MemberDecisionRequest(BaseModel):
    status: Literal["ACTIVE", "REJECTED"]


class CampaignMemberOut(BaseModel):
    user_id: UUID
    display_name: str
    email: str
    avatar_url: Optional[str] = None
    avatar_config: Optional[AvatarConfig] = None
    role: Literal["ADMIN", "PLAYER"]
    status: Literal["PENDING", "ACTIVE", "REJECTED"]
    class_id: Optional[str] = None
    class_name: Optional[str] = None
    class_icon: Optional[str] = None
    character_name: Optional[str] = None
    total_xp: int
    xp_spent: int = 0
    current_level: int
    level_title: str
    gear_badge: str
    frame_color: str
    next_level_xp: Optional[int] = None
    completed_quest_count: int = 0
    can_change_class_free: bool = True
    class_change_xp_cost: int = 200
    joined_at: datetime


class CampaignSummaryOut(BaseModel):
    id: UUID
    title: str
    location: Optional[str] = None
    description: Optional[str] = None
    invite_code: str
    status: Literal["PLANNED", "ACTIVE", "COMPLETED"]
    started_at: Optional[datetime] = None
    my_role: Literal["ADMIN", "PLAYER"]
    my_status: Literal["PENDING", "ACTIVE", "REJECTED"]
    member_count: int
    pending_count: int
    created_at: datetime


class CampaignDetailOut(BaseModel):
    id: UUID
    title: str
    location: Optional[str] = None
    description: Optional[str] = None
    invite_code: str
    status: Literal["PLANNED", "ACTIVE", "COMPLETED"]
    started_at: Optional[datetime] = None
    created_by: UUID
    created_at: datetime
    my_membership: CampaignMemberOut
    members: list[CampaignMemberOut]
    chapters: list[ChapterOut] = Field(default_factory=list)


# ---------- Quest Packages & Quests ----------

StepGoalMode = Literal["daily", "campaign_total"]
StepSource = Literal["health_connect", "apple_health", "pedometer", "manual"]


class QuestTemplateOut(BaseModel):
    id: str
    package_id: str
    title: str
    description: Optional[str] = None
    scope: Literal["general", "country", "city"]
    location_ref: Optional[str] = None
    base_xp: int
    max_claims: Optional[int] = None
    is_coop: bool = False
    target_count: int = 1
    progress_unit: Optional[str] = None
    step_goal_mode: Optional[StepGoalMode] = None
    types: list[QuestTypeOut] = Field(default_factory=list)
    already_imported: bool = False


class QuestPackageOut(BaseModel):
    id: str
    name: str
    description: Optional[str] = None
    scope: Literal["general", "country", "city"]
    location_ref: Optional[str] = None
    icon: Optional[str] = None
    quest_count: int
    already_imported_count: int = 0
    templates: list[QuestTemplateOut] = Field(default_factory=list)


class ImportedQuestItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    template_key: Optional[str] = None
    title: str
    description: Optional[str] = None
    scope: Literal["general", "country", "city"] = "general"
    location_ref: Optional[str] = None
    base_xp: int
    max_claims: Optional[int] = None
    is_coop: bool = False
    target_count: int = 1
    progress_unit: Optional[str] = None
    step_goal_mode: Optional[StepGoalMode] = None


class ImportPackagesRequest(BaseModel):
    package_ids: list[str] = Field(..., min_length=1)
    chapter_id: Optional[UUID] = None


class ImportQuestTemplatesRequest(BaseModel):
    template_ids: list[str] = Field(..., min_length=1)
    chapter_id: Optional[UUID] = None


class ImportPackagesResponse(BaseModel):
    imported_count: int
    skipped_duplicates: int
    imported_items: list[ImportedQuestItemOut] = Field(default_factory=list)


class QuestCreateRequest(BaseModel):
    title: str = Field(..., min_length=2, max_length=200)
    description: Optional[str] = None
    scope: Literal["general", "country", "city"] = "general"
    location_ref: Optional[str] = Field(default=None, max_length=100)
    chapter_id: Optional[UUID] = None
    base_xp: int = Field(default=100, ge=10, le=5000)
    max_claims: Optional[int] = Field(default=None, ge=1)
    is_coop: bool = False
    target_count: int = Field(default=1, ge=1, le=1000000)
    progress_unit: Optional[str] = Field(default=None, max_length=40)
    step_goal_mode: Optional[StepGoalMode] = None
    type_ids: list[str] = Field(default_factory=list)
    lat: Optional[float] = None
    lng: Optional[float] = None
    radius_m: int = Field(default=250, ge=25, le=10000)


class QuestUpdateRequest(BaseModel):
    title: Optional[str] = Field(default=None, min_length=2, max_length=200)
    description: Optional[str] = None
    scope: Optional[Literal["general", "country", "city"]] = None
    location_ref: Optional[str] = Field(default=None, max_length=100)
    chapter_id: Optional[UUID] = None
    clear_chapter_id: bool = False
    base_xp: Optional[int] = Field(default=None, ge=10, le=5000)
    max_claims: Optional[int] = Field(default=None, ge=1)
    clear_max_claims: bool = False
    is_coop: Optional[bool] = None
    target_count: Optional[int] = Field(default=None, ge=1, le=1000000)
    progress_unit: Optional[str] = Field(default=None, max_length=40)
    step_goal_mode: Optional[StepGoalMode] = None
    clear_step_goal_mode: bool = False
    type_ids: Optional[list[str]] = None
    lat: Optional[float] = None
    lng: Optional[float] = None
    radius_m: Optional[int] = Field(default=None, ge=25, le=10000)


class QuestClaimInfo(BaseModel):
    user_id: UUID
    character_name: str
    synced_at: datetime


class QuestOut(BaseModel):
    id: UUID
    campaign_id: UUID
    chapter_id: Optional[UUID] = None
    chapter_title: Optional[str] = None
    chapter_status: Optional[ChapterStatus] = None
    chapter_order_index: Optional[int] = None
    is_disabled_by_chapter: bool = False
    template_key: Optional[str] = None
    title: str
    description: Optional[str] = None
    scope: Literal["general", "country", "city"]
    location_ref: Optional[str] = None
    base_xp: int
    max_claims: Optional[int] = None
    is_coop: bool
    target_count: int = 1
    progress_unit: Optional[str] = None
    step_goal_mode: Optional[StepGoalMode] = None
    my_progress: int = 0
    lat: Optional[float] = None
    lng: Optional[float] = None
    radius_m: int
    types: list[QuestTypeOut]
    is_pinned: bool = False
    completed_by_me: bool = False
    my_completion_event_id: Optional[UUID] = None
    claim_count: int = 0
    is_locked_by_first_claim: bool = False
    claimed_by: Optional[QuestClaimInfo] = None
    potential_xp_for_me: int = 0
    potential_perk_type_id: Optional[str] = None
    potential_perk_multiplier: float = 1.0


class QuestCompleteRequest(BaseModel):
    note: Optional[str] = Field(default=None, max_length=500)
    polaroid_url: Optional[str] = None
    original_local_uri: Optional[str] = None
    completed_lat: Optional[float] = Field(default=None, ge=-90.0, le=90.0)
    completed_lng: Optional[float] = Field(default=None, ge=-180.0, le=180.0)
    client_completed_at: Optional[datetime] = None


class CompletionUpdateRequest(BaseModel):
    note: Optional[str] = Field(default=None, max_length=500)
    polaroid_url: Optional[str] = None
    original_local_uri: Optional[str] = None
    completed_lat: Optional[float] = Field(default=None, ge=-90.0, le=90.0)
    completed_lng: Optional[float] = Field(default=None, ge=-180.0, le=180.0)
    clear_location: bool = False


class QuestProgressUpdateRequest(BaseModel):
    delta: Optional[int] = Field(default=None, ge=-1000000, le=1000000)
    current_count: Optional[int] = Field(default=None, ge=0, le=1000000)


class QuestProgressOut(BaseModel):
    quest_id: UUID
    current_count: int
    target_count: int
    progress_unit: Optional[str] = None
    step_goal_mode: Optional[StepGoalMode] = None
    is_ready_to_complete: bool


# ---------- Step Tracking ----------

class StepDayEntryIn(BaseModel):
    step_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    steps: int = Field(..., ge=0, le=300000)
    source: StepSource = "manual"


class StepSyncRequest(BaseModel):
    entries: list[StepDayEntryIn] = Field(..., min_length=1, max_length=90)
    today_date: Optional[str] = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")


class StepDayLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    step_date: str
    steps: int
    source: StepSource
    synced_at: datetime


class StepSummaryOut(BaseModel):
    campaign_id: UUID
    campaign_started_at: Optional[datetime] = None
    today_date: str
    today_steps: int = 0
    best_day_steps: int = 0
    total_steps: int = 0
    last_synced_at: Optional[datetime] = None
    last_source: Optional[StepSource] = None
    daily_logs: list[StepDayLogOut] = Field(default_factory=list)
    step_quests_total: int = 0
    step_quests_ready_count: int = 0


class StepSyncResponse(BaseModel):
    summary: StepSummaryOut
    updated_quests: list[QuestProgressOut] = Field(default_factory=list)


# ---------- Feed & Reactions ----------

class ReactionSummaryOut(BaseModel):
    emoji: str
    count: int
    reacted_by_me: bool


class FeedEventOut(BaseModel):
    id: UUID
    campaign_id: UUID
    user_id: UUID
    character_name: str
    avatar_config: Optional[AvatarConfig] = None
    class_id: Optional[str] = None
    class_icon: Optional[str] = None
    user_level: int = 1
    frame_color: str = "#64748B"
    quest_id: Optional[UUID] = None
    quest_title: Optional[str] = None
    quest_types: list[QuestTypeOut] = []
    chapter_id: Optional[UUID] = None
    chapter_title: Optional[str] = None
    inventory_item_id: Optional[UUID] = None
    loot_title: Optional[str] = None
    loot_icon: Optional[str] = None
    loot_description: Optional[str] = None
    loot_xp_cost: Optional[int] = None
    event_type: Literal["quest_completed", "level_up", "loot_redeemed", "member_joined", "chapter_completed"]
    xp_awarded: int
    applied_perk_type: Optional[str] = None
    applied_perk_multiplier: Optional[float] = None
    is_first_claim_winner: bool = False
    is_late_first_claim: bool = False
    note: Optional[str] = None
    polaroid_url: Optional[str] = None
    original_local_uri: Optional[str] = None
    completed_lat: Optional[float] = None
    completed_lng: Optional[float] = None
    client_completed_at: Optional[datetime] = None
    synced_at: datetime
    reactions: list[ReactionSummaryOut] = []


class ToggleReactionRequest(BaseModel):
    emoji: str = Field(..., min_length=1, max_length=16)


class QuestCompleteResponse(BaseModel):
    event: FeedEventOut
    new_total_xp: int
    new_level: int
    leveled_up: bool
    awarded_loot: list["InventoryItemOut"] = []
    was_late_first_claim: bool = False


# ---------- Loot & Inventory ----------

class LootPoolCreateRequest(BaseModel):
    title: str = Field(..., min_length=2, max_length=160)
    description: Optional[str] = None
    icon: Optional[str] = Field(default="🎁", max_length=32)
    xp_cost: int = Field(default=250, ge=10, le=5000)
    scope: LootScope = "general"
    location_ref: Optional[str] = Field(default=None, max_length=100)


class LootPoolItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    campaign_id: UUID
    template_key: Optional[str] = None
    title: str
    description: Optional[str] = None
    icon: Optional[str] = None
    xp_cost: int = 250
    scope: LootScope = "general"
    location_ref: Optional[str] = None


class ImportLootRequest(BaseModel):
    template_ids: list[str] = Field(..., min_length=1)


class ImportLootPackagesRequest(BaseModel):
    package_ids: list[str] = Field(..., min_length=1)


class ImportLootResponse(BaseModel):
    imported_count: int
    skipped_duplicates: int
    imported_items: list[LootPoolItemOut] = Field(default_factory=list)


class InventoryItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    campaign_id: UUID
    user_id: UUID
    loot_id: Optional[UUID] = None
    template_key_snapshot: Optional[str] = None
    source_type: str = "level_up"
    xp_cost_snapshot: int = 0
    loot_title_snapshot: str
    loot_description_snapshot: Optional[str] = None
    loot_icon_snapshot: Optional[str] = None
    is_redeemed: bool
    earned_at: datetime
    redeemed_at: Optional[datetime] = None
    redemption_event_id: Optional[UUID] = None
    redemption_note: Optional[str] = None
    redemption_polaroid_url: Optional[str] = None
    redemption_original_local_uri: Optional[str] = None


class LootRedeemRequest(BaseModel):
    note: Optional[str] = Field(default=None, max_length=500)
    polaroid_url: Optional[str] = None
    original_local_uri: Optional[str] = None
    client_completed_at: Optional[datetime] = None


class LootRedemptionUpdateRequest(BaseModel):
    note: Optional[str] = Field(default=None, max_length=500)
    polaroid_url: Optional[str] = None
    original_local_uri: Optional[str] = None


class AvailableLootOut(BaseModel):
    key: str
    source: Literal["campaign_pool", "personal_profile"]
    loot_pool_id: Optional[UUID] = None
    template_key: Optional[str] = None
    title: str
    description: Optional[str] = None
    icon: Optional[str] = None
    xp_cost: int
    scope: LootScope = "general"
    location_ref: Optional[str] = None
    can_afford: bool
    missing_xp: int
    acquired_count: int = 0
    redeemed_count: int = 0


class LootOverviewOut(BaseModel):
    available_xp: int
    total_xp_spent: int
    available_loots: list[AvailableLootOut]
    inventory: list[InventoryItemOut]


class LootPurchaseRequest(BaseModel):
    source: Literal["campaign_pool", "personal_profile"]
    loot_pool_id: Optional[UUID] = None
    template_key: Optional[str] = None


class LootPurchaseResponse(BaseModel):
    item: InventoryItemOut
    new_total_xp: int
    new_xp_spent: int
    new_level: int


# ---------- Media ----------

class MediaUploadResponse(BaseModel):
    polaroid_url: str
    width: int
    height: int
    size_bytes: int
