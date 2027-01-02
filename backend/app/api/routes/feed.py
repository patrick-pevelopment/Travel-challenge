from collections import defaultdict
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import get_active_membership
from app.core.database import get_db
from app.models.models import (
    CampaignMember,
    FeedEvent,
    FeedReaction,
    Quest,
    QuestAssignedType,
)
from app.schemas.schemas import (
    AvatarConfig,
    FeedEventOut,
    QuestTypeOut,
    ReactionSummaryOut,
    ToggleReactionRequest,
)
from app.services.game_rules import get_level_info

router = APIRouter(prefix="/campaigns/{campaign_id}/feed", tags=["feed"])


async def serialize_feed_events(
    db: AsyncSession,
    campaign_id: UUID,
    events: list[FeedEvent],
    current_user_id: UUID,
) -> list[FeedEventOut]:
    if not events:
        return []

    member_res = await db.execute(
        select(CampaignMember)
        .options(selectinload(CampaignMember.user), selectinload(CampaignMember.player_class))
        .where(CampaignMember.campaign_id == campaign_id)
    )
    members_by_user = {m.user_id: m for m in member_res.scalars().all()}

    out: list[FeedEventOut] = []
    for ev in events:
        mem = members_by_user.get(ev.user_id)
        char_name = (
            (mem.character_name or mem.user.display_name)
            if mem
            else (ev.user.display_name if ev.user else "Spieler")
        )
        tier, _ = get_level_info(mem.total_xp if mem else 0)

        quest_types: list[QuestTypeOut] = []
        if ev.quest and ev.quest.assigned_types:
            quest_types = [
                QuestTypeOut.model_validate(at.quest_type)
                for at in ev.quest.assigned_types
                if at.quest_type
            ]

        # Group reactions by emoji
        grouped: dict[str, list[UUID]] = defaultdict(list)
        for r in ev.reactions:
            grouped[r.emoji].append(r.user_id)

        reactions = [
            ReactionSummaryOut(
                emoji=emoji,
                count=len(uids),
                reacted_by_me=(current_user_id in uids),
            )
            for emoji, uids in grouped.items()
        ]

        user_obj = mem.user if mem else ev.user
        out.append(
            FeedEventOut(
                id=ev.id,
                campaign_id=ev.campaign_id,
                user_id=ev.user_id,
                character_name=char_name,
                avatar_config=AvatarConfig.from_json(user_obj.avatar_config) if user_obj else None,
                class_id=mem.class_id if mem else None,
                class_icon=mem.player_class.icon if (mem and mem.player_class) else None,
                user_level=tier.level,
                frame_color=tier.frame_color,
                quest_id=ev.quest_id,
                quest_title=ev.quest.title if ev.quest else None,
                quest_types=quest_types,
                chapter_id=ev.chapter_id,
                chapter_title=ev.chapter.title if ev.chapter else None,
                inventory_item_id=ev.inventory_item_id,
                loot_title=ev.inventory_item.loot_title_snapshot if ev.inventory_item else None,
                loot_icon=ev.inventory_item.loot_icon_snapshot if ev.inventory_item else None,
                loot_description=ev.inventory_item.loot_description_snapshot if ev.inventory_item else None,
                loot_xp_cost=ev.inventory_item.xp_cost_snapshot if ev.inventory_item else None,
                event_type=ev.event_type,  # type: ignore[arg-type]
                xp_awarded=ev.xp_awarded,
                applied_perk_type=ev.applied_perk_type,
                applied_perk_multiplier=float(ev.applied_perk_multiplier)
                if ev.applied_perk_multiplier is not None
                else None,
                is_first_claim_winner=ev.is_first_claim_winner,
                is_late_first_claim=ev.is_late_first_claim,
                note=ev.note,
                polaroid_url=ev.polaroid_url,
                original_local_uri=ev.original_local_uri if ev.user_id == current_user_id else None,
                completed_lat=ev.completed_lat,
                completed_lng=ev.completed_lng,
                client_completed_at=ev.client_completed_at,
                synced_at=ev.synced_at,
                reactions=reactions,
            )
        )
    return out


@router.get("", response_model=list[FeedEventOut])
async def list_feed(
    campaign_id: UUID,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    member: CampaignMember = Depends(get_active_membership),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(FeedEvent)
        .options(
            selectinload(FeedEvent.user),
            selectinload(FeedEvent.reactions),
            selectinload(FeedEvent.chapter),
            selectinload(FeedEvent.inventory_item),
            selectinload(FeedEvent.quest)
            .selectinload(Quest.assigned_types)
            .selectinload(QuestAssignedType.quest_type),
        )
        .where(FeedEvent.campaign_id == campaign_id)
        .order_by(FeedEvent.synced_at.desc())
        .offset(offset)
        .limit(limit)
    )
    events = list(result.scalars().all())
    return await serialize_feed_events(db, campaign_id, events, member.user_id)


@router.post("/{event_id}/reactions", response_model=list[ReactionSummaryOut])
async def toggle_reaction(
    campaign_id: UUID,
    event_id: UUID,
    payload: ToggleReactionRequest,
    member: CampaignMember = Depends(get_active_membership),
    db: AsyncSession = Depends(get_db),
):
    event = await db.get(FeedEvent, event_id)
    if not event or event.campaign_id != campaign_id:
        raise HTTPException(status_code=404, detail="Feed-Eintrag nicht gefunden.")

    existing_res = await db.execute(
        select(FeedReaction).where(
            FeedReaction.event_id == event_id,
            FeedReaction.user_id == member.user_id,
            FeedReaction.emoji == payload.emoji,
        )
    )
    existing = existing_res.scalar_one_or_none()
    if existing:
        await db.delete(existing)
    else:
        db.add(FeedReaction(event_id=event_id, user_id=member.user_id, emoji=payload.emoji))
    await db.commit()

    all_res = await db.execute(select(FeedReaction).where(FeedReaction.event_id == event_id))
    grouped: dict[str, list[UUID]] = defaultdict(list)
    for r in all_res.scalars().all():
        grouped[r.emoji].append(r.user_id)

    return [
        ReactionSummaryOut(
            emoji=emoji,
            count=len(uids),
            reacted_by_me=(member.user_id in uids),
        )
        for emoji, uids in grouped.items()
    ]
