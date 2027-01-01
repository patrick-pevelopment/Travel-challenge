from datetime import datetime
from decimal import Decimal
from typing import Literal, Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


# ---------- Auth & User ----------

class GoogleLoginRequest(BaseModel):
    id_token: str


class DevLoginRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=255)
    display_name: str = Field(..., min_length=1, max_length=120)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    email: str
    display_name: str
    avatar_url: Optional[str] = None
    created_at: datetime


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


# ---------- Campaigns & Members ----------

class CampaignCreateRequest(BaseModel):
    title: str = Field(..., min_length=2, max_length=160)
    description: Optional[str] = None
    character_name: Optional[str] = Field(default=None, max_length=120)
    class_id: Optional[str] = None
    import_package_ids: list[str] = Field(default_factory=lambda: ["general", "japan"])
    seed_default_loot: bool = True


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
    role: Literal["ADMIN", "PLAYER"]
    status: Literal["PENDING", "ACTIVE", "REJECTED"]
    class_id: Optional[str] = None
    class_name: Optional[str] = None
    class_icon: Optional[str] = None
    character_name: Optional[str] = None
    total_xp: int
    current_level: int
    level_title: str
    gear_badge: str
    frame_color: str
    next_level_xp: Optional[int] = None
    joined_at: datetime


class CampaignSummaryOut(BaseModel):
    id: UUID
    title: str
    description: Optional[str] = None
    invite_code: str
    status: Literal["ACTIVE", "COMPLETED"]
    my_role: Literal["ADMIN", "PLAYER"]
    my_status: Literal["PENDING", "ACTIVE", "REJECTED"]
    member_count: int
    pending_count: int
    created_at: datetime


class CampaignDetailOut(BaseModel):
    id: UUID
    title: str
    description: Optional[str] = None
    invite_code: str
    status: Literal["ACTIVE", "COMPLETED"]
    created_by: UUID
    created_at: datetime
    my_membership: CampaignMemberOut
    members: list[CampaignMemberOut]


# ---------- Quest Packages & Quests ----------

class QuestPackageOut(BaseModel):
    id: str
    name: str
    description: Optional[str] = None
    scope: Literal["general", "country", "city"]
    location_ref: Optional[str] = None
    icon: Optional[str] = None
    quest_count: int
    already_imported_count: int = 0


class ImportPackagesRequest(BaseModel):
    package_ids: list[str] = Field(..., min_length=1)


class ImportPackagesResponse(BaseModel):
    imported_count: int
    skipped_duplicates: int


class QuestCreateRequest(BaseModel):
    title: str = Field(..., min_length=2, max_length=200)
    description: Optional[str] = None
    scope: Literal["general", "country", "city"] = "general"
    location_ref: Optional[str] = Field(default=None, max_length=100)
    base_xp: int = Field(default=100, ge=10, le=5000)
    max_claims: Optional[int] = Field(default=None, ge=1)
    is_coop: bool = False
    type_ids: list[str] = Field(default_factory=list)
    lat: Optional[float] = None
    lng: Optional[float] = None
    radius_m: int = Field(default=250, ge=25, le=10000)


class QuestUpdateRequest(BaseModel):
    title: Optional[str] = Field(default=None, min_length=2, max_length=200)
    description: Optional[str] = None
    scope: Optional[Literal["general", "country", "city"]] = None
    location_ref: Optional[str] = Field(default=None, max_length=100)
    base_xp: Optional[int] = Field(default=None, ge=10, le=5000)
    max_claims: Optional[int] = Field(default=None, ge=1)
    clear_max_claims: bool = False
    is_coop: Optional[bool] = None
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
    template_key: Optional[str] = None
    title: str
    description: Optional[str] = None
    scope: Literal["general", "country", "city"]
    location_ref: Optional[str] = None
    base_xp: int
    max_claims: Optional[int] = None
    is_coop: bool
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
    client_completed_at: Optional[datetime] = None


class CompletionUpdateRequest(BaseModel):
    note: Optional[str] = Field(default=None, max_length=500)
    polaroid_url: Optional[str] = None
    original_local_uri: Optional[str] = None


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
    class_id: Optional[str] = None
    class_icon: Optional[str] = None
    user_level: int = 1
    frame_color: str = "#64748B"
    quest_id: Optional[UUID] = None
    quest_title: Optional[str] = None
    quest_types: list[QuestTypeOut] = []
    event_type: Literal["quest_completed", "level_up", "loot_redeemed", "member_joined"]
    xp_awarded: int
    applied_perk_type: Optional[str] = None
    applied_perk_multiplier: Optional[float] = None
    is_first_claim_winner: bool = False
    is_late_first_claim: bool = False
    note: Optional[str] = None
    polaroid_url: Optional[str] = None
    original_local_uri: Optional[str] = None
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


class LootPoolItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    campaign_id: UUID
    title: str
    description: Optional[str] = None
    icon: Optional[str] = None


class InventoryItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    campaign_id: UUID
    user_id: UUID
    loot_id: Optional[UUID] = None
    loot_title_snapshot: str
    loot_description_snapshot: Optional[str] = None
    loot_icon_snapshot: Optional[str] = None
    is_redeemed: bool
    earned_at: datetime
    redeemed_at: Optional[datetime] = None


# ---------- Media ----------

class MediaUploadResponse(BaseModel):
    polaroid_url: str
    width: int
    height: int
    size_bytes: int
