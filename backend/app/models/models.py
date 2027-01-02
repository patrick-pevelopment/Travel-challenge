import uuid
from datetime import datetime, timezone
from decimal import Decimal
from typing import Optional

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False, index=True)
    display_name: Mapped[str] = mapped_column(String(120), nullable=False)
    avatar_url: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    avatar_config: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    google_sub: Mapped[Optional[str]] = mapped_column(String(255), unique=True, nullable=True)
    default_class_id: Mapped[Optional[str]] = mapped_column(String(64), ForeignKey("player_classes.id"), nullable=True)
    personal_loot_template_id: Mapped[Optional[str]] = mapped_column(
        String(96), ForeignKey("loot_templates.id", ondelete="SET NULL"), nullable=True
    )
    personal_loot_template_ids: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    onboarding_completed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    devices: Mapped[list["UserDevice"]] = relationship(back_populates="user", cascade="all, delete-orphan")
    default_class: Mapped[Optional["PlayerClass"]] = relationship()
    personal_loot_template: Mapped[Optional["LootTemplate"]] = relationship()


class UserDevice(Base):
    __tablename__ = "user_devices"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    fcm_token: Mapped[str] = mapped_column(Text, unique=True, nullable=False)
    platform: Mapped[str] = mapped_column(String(16), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    __table_args__ = (
        CheckConstraint("platform IN ('ios', 'android', 'web')", name="ck_user_devices_platform"),
    )

    user: Mapped["User"] = relationship(back_populates="devices")


class QuestType(Base):
    __tablename__ = "quest_types"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    icon: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    color: Mapped[Optional[str]] = mapped_column(String(16), nullable=True)


class PlayerClass(Base):
    __tablename__ = "player_classes"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    icon: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    accent_color: Mapped[Optional[str]] = mapped_column(String(16), nullable=True)

    perks: Mapped[list["ClassTypePerk"]] = relationship(back_populates="player_class", cascade="all, delete-orphan")


class ClassTypePerk(Base):
    __tablename__ = "class_type_perks"

    class_id: Mapped[str] = mapped_column(String(64), ForeignKey("player_classes.id", ondelete="CASCADE"), primary_key=True)
    quest_type_id: Mapped[str] = mapped_column(String(64), ForeignKey("quest_types.id", ondelete="CASCADE"), primary_key=True)
    xp_multiplier: Mapped[Decimal] = mapped_column(Numeric(4, 2), nullable=False, default=Decimal("1.00"))

    player_class: Mapped["PlayerClass"] = relationship(back_populates="perks")
    quest_type: Mapped["QuestType"] = relationship()


class Campaign(Base):
    __tablename__ = "campaigns"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    location: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    invite_code: Mapped[str] = mapped_column(String(6), unique=True, nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="PLANNED")
    started_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_by: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    __table_args__ = (
        CheckConstraint("status IN ('PLANNED', 'ACTIVE', 'COMPLETED')", name="ck_campaigns_status"),
    )

    members: Mapped[list["CampaignMember"]] = relationship(back_populates="campaign", cascade="all, delete-orphan")
    chapters: Mapped[list["CampaignChapter"]] = relationship(
        back_populates="campaign",
        cascade="all, delete-orphan",
        order_by="CampaignChapter.order_index",
    )
    quests: Mapped[list["Quest"]] = relationship(back_populates="campaign", cascade="all, delete-orphan")
    loot_items: Mapped[list["LootPoolItem"]] = relationship(back_populates="campaign", cascade="all, delete-orphan")


class CampaignChapter(Base):
    """Optional story chapters (stops/legs) for structuring a trip sequentially."""

    __tablename__ = "campaign_chapters"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    campaign_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("campaigns.id", ondelete="CASCADE"), nullable=False, index=True
    )
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    location_ref: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    order_index: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="LOCKED")
    started_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    __table_args__ = (
        CheckConstraint("status IN ('LOCKED', 'ACTIVE', 'COMPLETED')", name="ck_campaign_chapters_status"),
    )

    campaign: Mapped["Campaign"] = relationship(back_populates="chapters")
    quests: Mapped[list["Quest"]] = relationship(back_populates="chapter")


class CampaignMember(Base):
    __tablename__ = "campaign_members"

    campaign_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("campaigns.id", ondelete="CASCADE"), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    role: Mapped[str] = mapped_column(String(16), nullable=False, default="PLAYER")
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="PENDING")
    class_id: Mapped[Optional[str]] = mapped_column(String(64), ForeignKey("player_classes.id"), nullable=True)
    character_name: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    total_xp: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    xp_spent: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    current_level: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    joined_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    __table_args__ = (
        CheckConstraint("role IN ('ADMIN', 'PLAYER')", name="ck_campaign_members_role"),
        CheckConstraint("status IN ('PENDING', 'ACTIVE', 'REJECTED')", name="ck_campaign_members_status"),
    )

    campaign: Mapped["Campaign"] = relationship(back_populates="members")
    user: Mapped["User"] = relationship()
    player_class: Mapped[Optional["PlayerClass"]] = relationship()


class QuestPackage(Base):
    """Reusable quest packages (e.g. Allgemein, Japan, Tokio, Kyoto, ...) for duplicate-free imports."""

    __tablename__ = "quest_packages"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    scope: Mapped[str] = mapped_column(String(16), nullable=False)
    location_ref: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    icon: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)

    __table_args__ = (
        CheckConstraint("scope IN ('general', 'country', 'city')", name="ck_quest_packages_scope"),
    )

    templates: Mapped[list["QuestTemplate"]] = relationship(back_populates="package", cascade="all, delete-orphan")


class QuestTemplate(Base):
    __tablename__ = "quest_templates"

    id: Mapped[str] = mapped_column(String(96), primary_key=True)  # stable template_key
    package_id: Mapped[str] = mapped_column(String(64), ForeignKey("quest_packages.id", ondelete="CASCADE"), nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    scope: Mapped[str] = mapped_column(String(16), nullable=False)
    location_ref: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    base_xp: Mapped[int] = mapped_column(Integer, nullable=False, default=100)
    max_claims: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    is_coop: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    target_count: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    progress_unit: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    step_goal_mode: Mapped[Optional[str]] = mapped_column(String(24), nullable=True)
    lat: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    lng: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    radius_m: Mapped[int] = mapped_column(Integer, nullable=False, default=250)

    __table_args__ = (
        CheckConstraint("scope IN ('general', 'country', 'city')", name="ck_quest_templates_scope"),
        CheckConstraint(
            "step_goal_mode IS NULL OR step_goal_mode IN ('daily', 'campaign_total')",
            name="ck_quest_templates_step_goal_mode",
        ),
    )

    package: Mapped["QuestPackage"] = relationship(back_populates="templates")
    assigned_types: Mapped[list["QuestTemplateType"]] = relationship(back_populates="template", cascade="all, delete-orphan")


class QuestTemplateType(Base):
    __tablename__ = "quest_template_types"

    template_id: Mapped[str] = mapped_column(String(96), ForeignKey("quest_templates.id", ondelete="CASCADE"), primary_key=True)
    quest_type_id: Mapped[str] = mapped_column(String(64), ForeignKey("quest_types.id", ondelete="CASCADE"), primary_key=True)

    template: Mapped["QuestTemplate"] = relationship(back_populates="assigned_types")
    quest_type: Mapped["QuestType"] = relationship()


class Quest(Base):
    __tablename__ = "quests"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    campaign_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("campaigns.id", ondelete="CASCADE"), nullable=False, index=True)
    chapter_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid, ForeignKey("campaign_chapters.id", ondelete="SET NULL"), nullable=True, index=True
    )
    template_key: Mapped[Optional[str]] = mapped_column(String(96), nullable=True)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    scope: Mapped[str] = mapped_column(String(16), nullable=False)
    location_ref: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    base_xp: Mapped[int] = mapped_column(Integer, nullable=False, default=100)
    max_claims: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)  # 1 = First-Claim | NULL = Standard
    is_coop: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    target_count: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    progress_unit: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    step_goal_mode: Mapped[Optional[str]] = mapped_column(String(24), nullable=True)
    lat: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    lng: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    radius_m: Mapped[int] = mapped_column(Integer, nullable=False, default=250)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    __table_args__ = (
        CheckConstraint("scope IN ('general', 'country', 'city')", name="ck_quests_scope"),
        CheckConstraint(
            "step_goal_mode IS NULL OR step_goal_mode IN ('daily', 'campaign_total')",
            name="ck_quests_step_goal_mode",
        ),
        UniqueConstraint("campaign_id", "template_key", name="uq_quests_campaign_template"),
    )

    campaign: Mapped["Campaign"] = relationship(back_populates="quests")
    chapter: Mapped[Optional["CampaignChapter"]] = relationship(back_populates="quests")
    assigned_types: Mapped[list["QuestAssignedType"]] = relationship(back_populates="quest", cascade="all, delete-orphan")


class QuestAssignedType(Base):
    __tablename__ = "quest_assigned_types"

    quest_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("quests.id", ondelete="CASCADE"), primary_key=True)
    quest_type_id: Mapped[str] = mapped_column(String(64), ForeignKey("quest_types.id", ondelete="CASCADE"), primary_key=True)

    quest: Mapped["Quest"] = relationship(back_populates="assigned_types")
    quest_type: Mapped["QuestType"] = relationship()


class QuestPin(Base):
    __tablename__ = "quest_pins"

    campaign_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("campaigns.id", ondelete="CASCADE"), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    quest_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("quests.id", ondelete="CASCADE"), primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class QuestProgress(Base):
    __tablename__ = "quest_progress"

    campaign_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("campaigns.id", ondelete="CASCADE"), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    quest_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("quests.id", ondelete="CASCADE"), primary_key=True)
    current_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class CampaignStepLog(Base):
    __tablename__ = "campaign_step_logs"

    campaign_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("campaigns.id", ondelete="CASCADE"), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    step_date: Mapped[str] = mapped_column(String(10), primary_key=True)  # YYYY-MM-DD
    steps: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    source: Mapped[str] = mapped_column(String(32), nullable=False, default="manual")
    synced_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    __table_args__ = (
        CheckConstraint("steps >= 0", name="ck_campaign_step_logs_steps"),
        CheckConstraint(
            "source IN ('health_connect', 'apple_health', 'pedometer', 'manual')",
            name="ck_campaign_step_logs_source",
        ),
    )


class FeedEvent(Base):
    __tablename__ = "feed_events"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    campaign_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("campaigns.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    quest_id: Mapped[Optional[uuid.UUID]] = mapped_column(Uuid, ForeignKey("quests.id", ondelete="SET NULL"), nullable=True, index=True)
    chapter_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid, ForeignKey("campaign_chapters.id", ondelete="SET NULL"), nullable=True, index=True
    )
    inventory_item_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid, ForeignKey("user_inventory.id", ondelete="SET NULL"), nullable=True, index=True
    )
    event_type: Mapped[str] = mapped_column(String(32), nullable=False)
    xp_awarded: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    applied_perk_type: Mapped[Optional[str]] = mapped_column(String(64), ForeignKey("quest_types.id"), nullable=True)
    applied_perk_multiplier: Mapped[Optional[Decimal]] = mapped_column(Numeric(4, 2), nullable=True)
    is_first_claim_winner: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_late_first_claim: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    polaroid_url: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    original_local_uri: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    completed_lat: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    completed_lng: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    client_completed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    synced_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)

    __table_args__ = (
        CheckConstraint(
            "event_type IN ('quest_completed', 'level_up', 'loot_redeemed', 'member_joined', 'chapter_completed')",
            name="ck_feed_events_type",
        ),
    )

    user: Mapped["User"] = relationship()
    quest: Mapped[Optional["Quest"]] = relationship()
    chapter: Mapped[Optional["CampaignChapter"]] = relationship()
    inventory_item: Mapped[Optional["UserInventoryItem"]] = relationship()
    reactions: Mapped[list["FeedReaction"]] = relationship(back_populates="event", cascade="all, delete-orphan")


class FeedReaction(Base):
    __tablename__ = "feed_reactions"

    event_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("feed_events.id", ondelete="CASCADE"), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    emoji: Mapped[str] = mapped_column(String(16), primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    event: Mapped["FeedEvent"] = relationship(back_populates="reactions")


class LootPackage(Base):
    """Reusable loot packages (e.g. Allgemein, Japan, Tokio, Kyoto, ...) for duplicate-free imports."""

    __tablename__ = "loot_packages"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    scope: Mapped[str] = mapped_column(String(16), nullable=False, default="general")
    location_ref: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    icon: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)

    __table_args__ = (
        CheckConstraint("scope IN ('general', 'country', 'city', 'place')", name="ck_loot_packages_scope"),
    )

    templates: Mapped[list["LootTemplate"]] = relationship(back_populates="package", cascade="all, delete-orphan")


class LootTemplate(Base):
    """Global reusable Loot Catalog templates selectable in campaign setup and player profile."""

    __tablename__ = "loot_templates"

    id: Mapped[str] = mapped_column(String(96), primary_key=True)
    package_id: Mapped[Optional[str]] = mapped_column(String(64), ForeignKey("loot_packages.id", ondelete="SET NULL"), nullable=True)
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    icon: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    category: Mapped[str] = mapped_column(String(32), nullable=False, default="genuss")
    xp_cost: Mapped[int] = mapped_column(Integer, nullable=False, default=250)
    scope: Mapped[str] = mapped_column(String(16), nullable=False, default="general")
    location_ref: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)

    __table_args__ = (
        CheckConstraint("scope IN ('general', 'country', 'city', 'place')", name="ck_loot_templates_scope"),
    )

    package: Mapped[Optional["LootPackage"]] = relationship(back_populates="templates")


class LootPoolItem(Base):
    __tablename__ = "loot_pool"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    campaign_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("campaigns.id", ondelete="CASCADE"), nullable=False, index=True)
    chapter_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid, ForeignKey("campaign_chapters.id", ondelete="SET NULL"), nullable=True, index=True
    )
    template_key: Mapped[Optional[str]] = mapped_column(String(96), nullable=True)
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    icon: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    xp_cost: Mapped[int] = mapped_column(Integer, nullable=False, default=250)
    scope: Mapped[str] = mapped_column(String(16), nullable=False, default="general")
    location_ref: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)

    __table_args__ = (
        CheckConstraint("scope IN ('general', 'country', 'city', 'place')", name="ck_loot_pool_scope"),
    )

    campaign: Mapped["Campaign"] = relationship(back_populates="loot_items")


class UserInventoryItem(Base):
    __tablename__ = "user_inventory"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    campaign_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("campaigns.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    loot_id: Mapped[Optional[uuid.UUID]] = mapped_column(Uuid, ForeignKey("loot_pool.id", ondelete="SET NULL"), nullable=True)
    template_key_snapshot: Mapped[Optional[str]] = mapped_column(String(96), nullable=True)
    source_type: Mapped[str] = mapped_column(String(32), nullable=False, default="level_up")
    xp_cost_snapshot: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    loot_title_snapshot: Mapped[str] = mapped_column(String(160), nullable=False)
    loot_description_snapshot: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    loot_icon_snapshot: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    is_redeemed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    earned_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    redeemed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
