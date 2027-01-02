from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import get_active_membership, get_campaign_or_404, require_campaign_admin
from app.core.database import get_db
from app.models.models import (
    CampaignChapter,
    CampaignMember,
    FeedEvent,
    Quest,
    utcnow,
)
from app.schemas.schemas import (
    AvatarConfig,
    ChapterCreateRequest,
    ChapterLeaderboardEntryOut,
    ChapterOut,
    ChapterRecapOut,
    ChapterReorderRequest,
    ChapterUpdateRequest,
)
from app.services.game_rules import get_level_info
from app.services.notifications import send_campaign_topic_push

router = APIRouter(prefix="/campaigns/{campaign_id}/chapters", tags=["chapters"])


async def serialize_chapters(
    db: AsyncSession,
    campaign_id: UUID,
    current_user_id: UUID,
    chapters: Optional[list[CampaignChapter]] = None,
) -> list[ChapterOut]:
    if chapters is None:
        res = await db.execute(
            select(CampaignChapter)
            .where(CampaignChapter.campaign_id == campaign_id)
            .order_by(CampaignChapter.order_index.asc(), CampaignChapter.created_at.asc())
        )
        chapters = list(res.scalars().all())
    else:
        chapters = sorted(chapters, key=lambda c: (c.order_index, c.created_at))

    if not chapters:
        return []

    chapter_ids = [c.id for c in chapters]
    q_res = await db.execute(
        select(Quest.id, Quest.chapter_id).where(
            Quest.campaign_id == campaign_id,
            Quest.chapter_id.in_(chapter_ids),
        )
    )
    quest_to_chapter: dict[UUID, UUID] = {}
    quest_counts: dict[UUID, int] = {cid: 0 for cid in chapter_ids}
    for qid, cid in q_res.all():
        if cid is not None:
            quest_to_chapter[qid] = cid
            quest_counts[cid] = quest_counts.get(cid, 0) + 1

    unique_completed: dict[UUID, set[UUID]] = {cid: set() for cid in chapter_ids}
    my_completed: dict[UUID, set[UUID]] = {cid: set() for cid in chapter_ids}
    if quest_to_chapter:
        ev_res = await db.execute(
            select(FeedEvent.quest_id, FeedEvent.user_id).where(
                FeedEvent.campaign_id == campaign_id,
                FeedEvent.event_type == "quest_completed",
                FeedEvent.quest_id.in_(list(quest_to_chapter.keys())),
            )
        )
        for qid, uid in ev_res.all():
            if qid is None:
                continue
            cid = quest_to_chapter.get(qid)
            if cid is None:
                continue
            unique_completed[cid].add(qid)
            if uid == current_user_id:
                my_completed[cid].add(qid)

    return [
        ChapterOut(
            id=c.id,
            campaign_id=c.campaign_id,
            title=c.title,
            location_ref=c.location_ref,
            description=c.description,
            order_index=c.order_index,
            status=c.status,  # type: ignore[arg-type]
            started_at=c.started_at,
            completed_at=c.completed_at,
            quest_count=quest_counts.get(c.id, 0),
            completed_quest_count=len(unique_completed.get(c.id, set())),
            my_completed_quest_count=len(my_completed.get(c.id, set())),
        )
        for c in chapters
    ]


async def build_chapter_recap(
    db: AsyncSession,
    campaign_id: UUID,
    chapter: CampaignChapter,
    current_user_id: UUID,
    next_chapter: Optional[CampaignChapter] = None,
) -> ChapterRecapOut:
    serialized_list = await serialize_chapters(
        db,
        campaign_id,
        current_user_id,
        chapters=[c for c in [chapter, next_chapter] if c is not None],
    )
    chapter_out = next(c for c in serialized_list if c.id == chapter.id)
    next_chapter_out = (
        next((c for c in serialized_list if next_chapter and c.id == next_chapter.id), None)
        if next_chapter
        else None
    )

    q_res = await db.execute(
        select(Quest.id).where(
            Quest.campaign_id == campaign_id,
            Quest.chapter_id == chapter.id,
        )
    )
    quest_ids = [row[0] for row in q_res.all()]

    events: list[FeedEvent] = []
    if quest_ids:
        ev_res = await db.execute(
            select(FeedEvent).where(
                FeedEvent.campaign_id == campaign_id,
                FeedEvent.event_type == "quest_completed",
                FeedEvent.quest_id.in_(quest_ids),
            )
        )
        events = list(ev_res.scalars().all())

    members_res = await db.execute(
        select(CampaignMember)
        .options(selectinload(CampaignMember.user), selectinload(CampaignMember.player_class))
        .where(
            CampaignMember.campaign_id == campaign_id,
            CampaignMember.status == "ACTIVE",
        )
    )
    active_members = list(members_res.scalars().all())

    xp_by_user: dict[UUID, int] = {m.user_id: 0 for m in active_members}
    quests_by_user: dict[UUID, int] = {m.user_id: 0 for m in active_members}
    first_claims_by_user: dict[UUID, int] = {m.user_id: 0 for m in active_members}

    unique_quests_done: set[UUID] = set()
    total_xp_earned = 0
    polaroid_count = 0

    for ev in events:
        if ev.quest_id is not None:
            unique_quests_done.add(ev.quest_id)
        total_xp_earned += int(ev.xp_awarded or 0)
        if ev.polaroid_url or ev.original_local_uri:
            polaroid_count += 1
        if ev.user_id in xp_by_user:
            xp_by_user[ev.user_id] += int(ev.xp_awarded or 0)
            quests_by_user[ev.user_id] += 1
            if ev.is_first_claim_winner:
                first_claims_by_user[ev.user_id] += 1

    raw_rows = []
    for m in active_members:
        tier, _ = get_level_info(m.total_xp)
        char_name = m.character_name or m.user.display_name
        raw_rows.append(
            {
                "member": m,
                "tier": tier,
                "char_name": char_name,
                "chapter_xp": xp_by_user.get(m.user_id, 0),
                "completed_quests": quests_by_user.get(m.user_id, 0),
                "first_claims": first_claims_by_user.get(m.user_id, 0),
            }
        )

    raw_rows.sort(
        key=lambda r: (-r["chapter_xp"], -r["completed_quests"], r["char_name"].lower())
    )

    leaderboard: list[ChapterLeaderboardEntryOut] = []
    for idx, row in enumerate(raw_rows, start=1):
        m: CampaignMember = row["member"]
        tier = row["tier"]
        leaderboard.append(
            ChapterLeaderboardEntryOut(
                rank=idx,
                user_id=m.user_id,
                character_name=row["char_name"],
                avatar_config=AvatarConfig.from_json(m.user.avatar_config) if m.user else None,
                class_id=m.class_id,
                class_name=m.player_class.name if m.player_class else None,
                class_icon=m.player_class.icon if m.player_class else None,
                current_level=tier.level,
                frame_color=tier.frame_color,
                chapter_xp=row["chapter_xp"],
                completed_quests=row["completed_quests"],
                first_claims=row["first_claims"],
                total_campaign_xp=m.total_xp,
            )
        )

    return ChapterRecapOut(
        chapter=chapter_out,
        total_quests=len(quest_ids),
        unique_quests_completed=len(unique_quests_done),
        total_completions=len(events),
        total_xp_earned=total_xp_earned,
        polaroid_count=polaroid_count,
        leaderboard=leaderboard,
        next_chapter=next_chapter_out,
    )


@router.get("", response_model=list[ChapterOut])
async def list_chapters(
    campaign_id: UUID,
    member: CampaignMember = Depends(get_active_membership),
    db: AsyncSession = Depends(get_db),
):
    await get_campaign_or_404(campaign_id, db)
    return await serialize_chapters(db, campaign_id, member.user_id)


@router.post("", response_model=ChapterOut, status_code=status.HTTP_201_CREATED)
async def create_chapter(
    campaign_id: UUID,
    payload: ChapterCreateRequest,
    admin: CampaignMember = Depends(require_campaign_admin),
    db: AsyncSession = Depends(get_db),
):
    from app.api.routes.campaigns import (
        import_packages_into_campaign,
        import_templates_into_campaign,
    )

    campaign = await get_campaign_or_404(campaign_id, db)
    if campaign.status == "COMPLETED":
        raise HTTPException(
            status_code=400,
            detail="In einer abgeschlossenen Reise können keine neuen Kapitel angelegt werden.",
        )

    existing_res = await db.execute(
        select(CampaignChapter)
        .where(CampaignChapter.campaign_id == campaign_id)
        .order_by(CampaignChapter.order_index.asc())
    )
    existing = list(existing_res.scalars().all())
    next_order = (
        payload.order_index
        if payload.order_index is not None
        else (max((c.order_index for c in existing), default=-1) + 1)
    )

    has_active = any(c.status == "ACTIVE" for c in existing)
    initial_status = "ACTIVE" if (campaign.status == "ACTIVE" and not has_active) else "LOCKED"

    chapter = CampaignChapter(
        campaign_id=campaign_id,
        title=payload.title.strip(),
        location_ref=payload.location_ref.strip() if payload.location_ref and payload.location_ref.strip() else None,
        description=payload.description.strip() if payload.description and payload.description.strip() else None,
        order_index=next_order,
        status=initial_status,
        started_at=utcnow() if initial_status == "ACTIVE" else None,
    )
    db.add(chapter)
    await db.flush()

    if payload.import_template_ids:
        await import_templates_into_campaign(
            db, campaign_id, payload.import_template_ids, chapter_id=chapter.id
        )
    elif payload.import_package_ids:
        await import_packages_into_campaign(
            db, campaign_id, payload.import_package_ids, chapter_id=chapter.id
        )

    await db.commit()
    chapters = await serialize_chapters(db, campaign_id, admin.user_id, chapters=[chapter])
    return chapters[0]


@router.post("/reorder", response_model=list[ChapterOut])
async def reorder_chapters(
    campaign_id: UUID,
    payload: ChapterReorderRequest,
    admin: CampaignMember = Depends(require_campaign_admin),
    db: AsyncSession = Depends(get_db),
):
    campaign = await get_campaign_or_404(campaign_id, db)
    if campaign.status == "COMPLETED":
        raise HTTPException(
            status_code=400,
            detail="In einer abgeschlossenen Reise kann die Kapitel-Reihenfolge nicht mehr geändert werden.",
        )

    res = await db.execute(
        select(CampaignChapter)
        .where(CampaignChapter.campaign_id == campaign_id)
        .order_by(CampaignChapter.order_index.asc(), CampaignChapter.created_at.asc())
    )
    existing = list(res.scalars().all())
    existing_by_id = {c.id: c for c in existing}

    requested_ids = payload.chapter_ids
    if len(set(requested_ids)) != len(requested_ids):
        raise HTTPException(status_code=400, detail="Doppelte Kapitel-IDs in der Reihenfolge.")
    if set(requested_ids) != set(existing_by_id.keys()):
        raise HTTPException(
            status_code=400,
            detail="Es müssen genau alle Kapitel dieser Reise in der neuen Reihenfolge angegeben werden.",
        )

    # Completed chapters (and the currently active chapter during an active trip) stay fixed in place
    for idx, ch in enumerate(existing):
        is_fixed = ch.status == "COMPLETED" or (campaign.status == "ACTIVE" and ch.status == "ACTIVE")
        if is_fixed and requested_ids[idx] != ch.id:
            raise HTTPException(
                status_code=400,
                detail="Abgeschlossene oder aktuell aktive Kapitel können nicht verschoben werden.",
            )

    for new_idx, cid in enumerate(requested_ids):
        existing_by_id[cid].order_index = new_idx

    await db.commit()
    return await serialize_chapters(db, campaign_id, admin.user_id)


@router.patch("/{chapter_id}", response_model=ChapterOut)
async def update_chapter(
    campaign_id: UUID,
    chapter_id: UUID,
    payload: ChapterUpdateRequest,
    admin: CampaignMember = Depends(require_campaign_admin),
    db: AsyncSession = Depends(get_db),
):
    chapter = await db.get(CampaignChapter, chapter_id)
    if not chapter or chapter.campaign_id != campaign_id:
        raise HTTPException(status_code=404, detail="Kapitel nicht gefunden.")

    if payload.title is not None:
        chapter.title = payload.title.strip()
    if payload.location_ref is not None:
        chapter.location_ref = payload.location_ref.strip() or None
    if payload.description is not None:
        chapter.description = payload.description.strip() or None
    if payload.order_index is not None:
        if chapter.status == "COMPLETED":
            raise HTTPException(
                status_code=400,
                detail="Die Reihenfolge eines abgeschlossenen Kapitels kann nicht mehr geändert werden.",
            )
        chapter.order_index = payload.order_index

    await db.commit()
    chapters = await serialize_chapters(db, campaign_id, admin.user_id, chapters=[chapter])
    return chapters[0]


@router.delete("/{chapter_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_chapter(
    campaign_id: UUID,
    chapter_id: UUID,
    _admin: CampaignMember = Depends(require_campaign_admin),
    db: AsyncSession = Depends(get_db),
):
    campaign = await get_campaign_or_404(campaign_id, db)
    chapter = await db.get(CampaignChapter, chapter_id)
    if not chapter or chapter.campaign_id != campaign_id:
        raise HTTPException(status_code=404, detail="Kapitel nicht gefunden.")

    if chapter.status == "COMPLETED":
        raise HTTPException(
            status_code=400,
            detail="Ein bereits abgeschlossenes Kapitel kann nicht gelöscht werden.",
        )

    was_active = chapter.status == "ACTIVE"

    # Detach quests so they become travel-wide instead of being lost
    q_res = await db.execute(
        select(Quest).where(Quest.campaign_id == campaign_id, Quest.chapter_id == chapter_id)
    )
    for q in q_res.scalars().all():
        q.chapter_id = None

    await db.delete(chapter)
    await db.flush()

    if was_active and campaign.status == "ACTIVE":
        next_res = await db.execute(
            select(CampaignChapter)
            .where(
                CampaignChapter.campaign_id == campaign_id,
                CampaignChapter.status == "LOCKED",
            )
            .order_by(CampaignChapter.order_index.asc(), CampaignChapter.created_at.asc())
        )
        next_ch = next_res.scalars().first()
        if next_ch is not None:
            next_ch.status = "ACTIVE"
            next_ch.started_at = utcnow()

    await db.commit()


@router.post("/{chapter_id}/complete", response_model=ChapterRecapOut)
async def complete_chapter(
    campaign_id: UUID,
    chapter_id: UUID,
    admin: CampaignMember = Depends(require_campaign_admin),
    db: AsyncSession = Depends(get_db),
):
    campaign = await get_campaign_or_404(campaign_id, db)
    if campaign.status != "ACTIVE":
        raise HTTPException(
            status_code=400,
            detail="Kapitel können nur während einer aktiven Reise abgeschlossen werden.",
        )

    chapter = await db.get(CampaignChapter, chapter_id)
    if not chapter or chapter.campaign_id != campaign_id:
        raise HTTPException(status_code=404, detail="Kapitel nicht gefunden.")

    if chapter.status == "COMPLETED":
        raise HTTPException(status_code=400, detail="Dieses Kapitel ist bereits abgeschlossen.")
    if chapter.status != "ACTIVE":
        raise HTTPException(
            status_code=400,
            detail="Nur das aktuell aktive Kapitel kann abgeschlossen werden.",
        )

    chapter.status = "COMPLETED"
    chapter.completed_at = utcnow()

    # Unlock next LOCKED chapter in sequential order
    next_res = await db.execute(
        select(CampaignChapter)
        .where(
            CampaignChapter.campaign_id == campaign_id,
            CampaignChapter.status == "LOCKED",
            CampaignChapter.id != chapter.id,
        )
        .order_by(CampaignChapter.order_index.asc(), CampaignChapter.created_at.asc())
    )
    next_chapter = next_res.scalars().first()
    if next_chapter is not None:
        next_chapter.status = "ACTIVE"
        next_chapter.started_at = utcnow()

    await db.flush()

    recap = await build_chapter_recap(
        db, campaign_id, chapter, admin.user_id, next_chapter=next_chapter
    )

    # Create FeedEvent for chapter completion
    leader = recap.leaderboard[0] if recap.leaderboard else None
    leader_text = (
        f" · 🏆 Platz 1: {leader.character_name} ({leader.chapter_xp} XP)"
        if leader and leader.chapter_xp > 0
        else ""
    )
    next_text = (
        f" · Weiter geht's: {next_chapter.title}"
        if next_chapter is not None
        else " · Alle Kapitel abgeschlossen!"
    )
    note = (
        f"Kapitel „{chapter.title}“ abgeschlossen! "
        f"{recap.total_completions} Quest-Abschlüsse · {recap.total_xp_earned} Gruppen-XP"
        f"{leader_text}{next_text}"
    )
    db.add(
        FeedEvent(
            campaign_id=campaign_id,
            user_id=admin.user_id,
            chapter_id=chapter.id,
            event_type="chapter_completed",
            xp_awarded=recap.total_xp_earned,
            note=note,
        )
    )
    await db.commit()

    send_campaign_topic_push(
        campaign_id,
        title=f"Kapitel abgeschlossen: {chapter.title} 🏁",
        body=note,
        data={
            "type": "chapter_completed",
            "campaign_id": str(campaign_id),
            "chapter_id": str(chapter.id),
        },
    )

    return recap


@router.get("/{chapter_id}/recap", response_model=ChapterRecapOut)
async def get_chapter_recap(
    campaign_id: UUID,
    chapter_id: UUID,
    member: CampaignMember = Depends(get_active_membership),
    db: AsyncSession = Depends(get_db),
):
    await get_campaign_or_404(campaign_id, db)
    chapter = await db.get(CampaignChapter, chapter_id)
    if not chapter or chapter.campaign_id != campaign_id:
        raise HTTPException(status_code=404, detail="Kapitel nicht gefunden.")

    next_res = await db.execute(
        select(CampaignChapter)
        .where(
            CampaignChapter.campaign_id == campaign_id,
            CampaignChapter.order_index > chapter.order_index,
        )
        .order_by(CampaignChapter.order_index.asc(), CampaignChapter.created_at.asc())
    )
    next_chapter = next_res.scalars().first()
    return await build_chapter_recap(
        db, campaign_id, chapter, member.user_id, next_chapter=next_chapter
    )
