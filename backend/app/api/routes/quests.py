from decimal import Decimal
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import get_active_membership, require_campaign_admin
from app.api.routes.campaigns import import_packages_into_campaign
from app.api.routes.feed import serialize_feed_events
from app.core.database import get_db
from app.models.models import (
    CampaignMember,
    ClassTypePerk,
    FeedEvent,
    LootPoolItem,
    Quest,
    QuestAssignedType,
    QuestPackage,
    QuestPin,
    QuestType,
    UserInventoryItem,
)
from app.schemas.schemas import (
    CompletionUpdateRequest,
    ImportPackagesRequest,
    ImportPackagesResponse,
    InventoryItemOut,
    QuestClaimInfo,
    QuestCompleteRequest,
    QuestCompleteResponse,
    QuestCreateRequest,
    QuestOut,
    QuestPackageOut,
    QuestTypeOut,
    QuestUpdateRequest,
)
from app.services.game_rules import (
    calculate_highest_perk_xp,
    draw_random_loot,
    get_level_info,
)
from app.services.notifications import send_campaign_topic_push

router = APIRouter(prefix="/campaigns/{campaign_id}", tags=["quests"])


async def _get_class_perks_map(db: AsyncSession, class_id: Optional[str]) -> dict[str, Decimal]:
    if not class_id:
        return {}
    res = await db.execute(select(ClassTypePerk).where(ClassTypePerk.class_id == class_id))
    return {p.quest_type_id: p.xp_multiplier for p in res.scalars().all()}


@router.get("/packages", response_model=list[QuestPackageOut])
async def list_campaign_packages(
    campaign_id: UUID,
    _member: CampaignMember = Depends(get_active_membership),
    db: AsyncSession = Depends(get_db),
):
    existing_keys_res = await db.execute(
        select(Quest.template_key).where(
            Quest.campaign_id == campaign_id,
            Quest.template_key.is_not(None),
        )
    )
    existing_keys = {row[0] for row in existing_keys_res.all()}

    pkgs_res = await db.execute(
        select(QuestPackage)
        .options(selectinload(QuestPackage.templates))
        .order_by(QuestPackage.scope, QuestPackage.name)
    )
    out: list[QuestPackageOut] = []
    for pkg in pkgs_res.scalars().all():
        already = sum(1 for t in pkg.templates if t.id in existing_keys)
        out.append(
            QuestPackageOut(
                id=pkg.id,
                name=pkg.name,
                description=pkg.description,
                scope=pkg.scope,  # type: ignore[arg-type]
                location_ref=pkg.location_ref,
                icon=pkg.icon,
                quest_count=len(pkg.templates),
                already_imported_count=already,
            )
        )
    return out


@router.post("/packages/import", response_model=ImportPackagesResponse)
async def import_campaign_packages(
    campaign_id: UUID,
    payload: ImportPackagesRequest,
    _admin: CampaignMember = Depends(require_campaign_admin),
    db: AsyncSession = Depends(get_db),
):
    imported, skipped = await import_packages_into_campaign(db, campaign_id, payload.package_ids)
    await db.commit()
    return ImportPackagesResponse(imported_count=imported, skipped_duplicates=skipped)


@router.get("/quests", response_model=list[QuestOut])
async def list_quests(
    campaign_id: UUID,
    scope: Optional[str] = Query(default=None),
    location_ref: Optional[str] = Query(default=None),
    type_id: Optional[str] = Query(default=None),
    include_completed: bool = Query(default=False),
    pinned_only: bool = Query(default=False),
    search: Optional[str] = Query(default=None),
    member: CampaignMember = Depends(get_active_membership),
    db: AsyncSession = Depends(get_db),
):
    q_stmt = (
        select(Quest)
        .options(selectinload(Quest.assigned_types).selectinload(QuestAssignedType.quest_type))
        .where(Quest.campaign_id == campaign_id)
        .order_by(Quest.created_at.desc())
    )
    if scope:
        q_stmt = q_stmt.where(Quest.scope == scope)
    if location_ref:
        q_stmt = q_stmt.where(Quest.location_ref == location_ref)

    quests = list((await db.execute(q_stmt)).scalars().all())

    # Pins for current user
    pins_res = await db.execute(
        select(QuestPin.quest_id).where(
            QuestPin.campaign_id == campaign_id,
            QuestPin.user_id == member.user_id,
        )
    )
    pinned_ids = {row[0] for row in pins_res.all()}

    # Completion events in this campaign
    completions_res = await db.execute(
        select(FeedEvent)
        .where(
            FeedEvent.campaign_id == campaign_id,
            FeedEvent.event_type == "quest_completed",
            FeedEvent.quest_id.is_not(None),
        )
        .order_by(FeedEvent.synced_at.asc())
    )
    completions = list(completions_res.scalars().all())

    # Members lookup for claim display
    members_res = await db.execute(
        select(CampaignMember)
        .options(selectinload(CampaignMember.user))
        .where(CampaignMember.campaign_id == campaign_id)
    )
    member_names = {
        m.user_id: (m.character_name or m.user.display_name)
        for m in members_res.scalars().all()
    }

    perks_map = await _get_class_perks_map(db, member.class_id)

    completions_by_quest: dict[UUID, list[FeedEvent]] = {}
    for ev in completions:
        assert ev.quest_id is not None
        completions_by_quest.setdefault(ev.quest_id, []).append(ev)

    search_lower = search.strip().lower() if search else None
    results: list[QuestOut] = []

    for q in quests:
        q_types = [
            QuestTypeOut.model_validate(at.quest_type)
            for at in q.assigned_types
            if at.quest_type
        ]
        q_type_ids = [t.id for t in q_types]

        if type_id and type_id not in q_type_ids:
            continue
        if search_lower and (
            search_lower not in q.title.lower()
            and search_lower not in (q.description or "").lower()
            and search_lower not in (q.location_ref or "").lower()
        ):
            continue

        is_pinned = q.id in pinned_ids
        if pinned_only and not is_pinned:
            continue

        q_events = completions_by_quest.get(q.id, [])
        my_event = next((e for e in q_events if e.user_id == member.user_id), None)
        completed_by_me = my_event is not None

        # Valid claims (exclude late offline memories with is_late_first_claim=True)
        valid_claims = [e for e in q_events if not e.is_late_first_claim]
        claim_count = len(valid_claims)
        is_locked = (
            q.max_claims is not None
            and claim_count >= q.max_claims
            and not completed_by_me
        )

        # Default hides completed-by-me AND locked-by-other-first-claim quests
        if not include_completed and (completed_by_me or is_locked):
            continue

        claimed_by: Optional[QuestClaimInfo] = None
        if valid_claims and q.max_claims is not None:
            first_ev = valid_claims[0]
            claimed_by = QuestClaimInfo(
                user_id=first_ev.user_id,
                character_name=member_names.get(first_ev.user_id, "Spieler"),
                synced_at=first_ev.synced_at,
            )

        pot_xp, pot_perk, pot_mult = calculate_highest_perk_xp(q.base_xp, q_type_ids, perks_map)

        results.append(
            QuestOut(
                id=q.id,
                campaign_id=q.campaign_id,
                template_key=q.template_key,
                title=q.title,
                description=q.description,
                scope=q.scope,  # type: ignore[arg-type]
                location_ref=q.location_ref,
                base_xp=q.base_xp,
                max_claims=q.max_claims,
                is_coop=q.is_coop,
                lat=q.lat,
                lng=q.lng,
                radius_m=q.radius_m,
                types=q_types,
                is_pinned=is_pinned,
                completed_by_me=completed_by_me,
                my_completion_event_id=my_event.id if my_event else None,
                claim_count=claim_count,
                is_locked_by_first_claim=is_locked,
                claimed_by=claimed_by,
                potential_xp_for_me=pot_xp,
                potential_perk_type_id=pot_perk,
                potential_perk_multiplier=float(pot_mult),
            )
        )

    # Sort: pinned first, then open before completed/locked, then scope priority
    scope_order = {"city": 0, "country": 1, "general": 2}
    results.sort(
        key=lambda x: (
            0 if x.is_pinned else 1,
            1 if (x.completed_by_me or x.is_locked_by_first_claim) else 0,
            scope_order.get(x.scope, 9),
            x.location_ref or "",
            x.title.lower(),
        )
    )
    return results


@router.post("/quests", response_model=QuestOut, status_code=status.HTTP_201_CREATED)
async def create_quest(
    campaign_id: UUID,
    payload: QuestCreateRequest,
    admin: CampaignMember = Depends(require_campaign_admin),
    db: AsyncSession = Depends(get_db),
):
    if payload.type_ids:
        existing_types = await db.execute(select(QuestType.id).where(QuestType.id.in_(payload.type_ids)))
        found = {row[0] for row in existing_types.all()}
        missing = set(payload.type_ids) - found
        if missing:
            raise HTTPException(status_code=400, detail=f"Unbekannte Quest-Typen: {', '.join(missing)}")

    quest = Quest(
        campaign_id=campaign_id,
        title=payload.title.strip(),
        description=payload.description,
        scope=payload.scope,
        location_ref=payload.location_ref,
        base_xp=payload.base_xp,
        max_claims=payload.max_claims,
        is_coop=payload.is_coop,
        lat=payload.lat,
        lng=payload.lng,
        radius_m=payload.radius_m,
    )
    db.add(quest)
    await db.flush()

    for tid in dict.fromkeys(payload.type_ids):
        db.add(QuestAssignedType(quest_id=quest.id, quest_type_id=tid))

    await db.commit()
    quests = await list_quests(
        campaign_id,
        scope=None,
        location_ref=None,
        type_id=None,
        include_completed=True,
        pinned_only=False,
        search=None,
        member=admin,
        db=db,
    )
    return next(q for q in quests if q.id == quest.id)


@router.patch("/quests/{quest_id}", response_model=QuestOut)
async def update_quest(
    campaign_id: UUID,
    quest_id: UUID,
    payload: QuestUpdateRequest,
    admin: CampaignMember = Depends(require_campaign_admin),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(Quest)
        .options(selectinload(Quest.assigned_types))
        .where(Quest.id == quest_id, Quest.campaign_id == campaign_id)
    )
    quest = res.scalar_one_or_none()
    if not quest:
        raise HTTPException(status_code=404, detail="Quest nicht gefunden.")

    if payload.title is not None:
        quest.title = payload.title.strip()
    if payload.description is not None:
        quest.description = payload.description
    if payload.scope is not None:
        quest.scope = payload.scope
    if payload.location_ref is not None:
        quest.location_ref = payload.location_ref
    if payload.base_xp is not None:
        quest.base_xp = payload.base_xp
    if payload.clear_max_claims:
        quest.max_claims = None
    elif payload.max_claims is not None:
        quest.max_claims = payload.max_claims
    if payload.is_coop is not None:
        quest.is_coop = payload.is_coop
    if payload.lat is not None:
        quest.lat = payload.lat
    if payload.lng is not None:
        quest.lng = payload.lng
    if payload.radius_m is not None:
        quest.radius_m = payload.radius_m

    if payload.type_ids is not None:
        for old in list(quest.assigned_types):
            await db.delete(old)
        await db.flush()
        for tid in dict.fromkeys(payload.type_ids):
            db.add(QuestAssignedType(quest_id=quest.id, quest_type_id=tid))

    await db.commit()
    quests = await list_quests(
        campaign_id,
        scope=None,
        location_ref=None,
        type_id=None,
        include_completed=True,
        pinned_only=False,
        search=None,
        member=admin,
        db=db,
    )
    return next(q for q in quests if q.id == quest.id)


@router.delete("/quests/{quest_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_quest(
    campaign_id: UUID,
    quest_id: UUID,
    _admin: CampaignMember = Depends(require_campaign_admin),
    db: AsyncSession = Depends(get_db),
):
    quest = await db.get(Quest, quest_id)
    if not quest or quest.campaign_id != campaign_id:
        raise HTTPException(status_code=404, detail="Quest nicht gefunden.")
    await db.delete(quest)
    await db.commit()


@router.post("/quests/{quest_id}/pin", status_code=status.HTTP_204_NO_CONTENT)
async def pin_quest(
    campaign_id: UUID,
    quest_id: UUID,
    member: CampaignMember = Depends(get_active_membership),
    db: AsyncSession = Depends(get_db),
):
    quest = await db.get(Quest, quest_id)
    if not quest or quest.campaign_id != campaign_id:
        raise HTTPException(status_code=404, detail="Quest nicht gefunden.")
    existing = await db.execute(
        select(QuestPin).where(
            QuestPin.campaign_id == campaign_id,
            QuestPin.user_id == member.user_id,
            QuestPin.quest_id == quest_id,
        )
    )
    if not existing.scalar_one_or_none():
        db.add(QuestPin(campaign_id=campaign_id, user_id=member.user_id, quest_id=quest_id))
        await db.commit()


@router.delete("/quests/{quest_id}/pin", status_code=status.HTTP_204_NO_CONTENT)
async def unpin_quest(
    campaign_id: UUID,
    quest_id: UUID,
    member: CampaignMember = Depends(get_active_membership),
    db: AsyncSession = Depends(get_db),
):
    existing = await db.execute(
        select(QuestPin).where(
            QuestPin.campaign_id == campaign_id,
            QuestPin.user_id == member.user_id,
            QuestPin.quest_id == quest_id,
        )
    )
    pin = existing.scalar_one_or_none()
    if pin:
        await db.delete(pin)
        await db.commit()


@router.post("/quests/{quest_id}/complete", response_model=QuestCompleteResponse)
async def complete_quest(
    campaign_id: UUID,
    quest_id: UUID,
    payload: QuestCompleteRequest,
    member: CampaignMember = Depends(get_active_membership),
    db: AsyncSession = Depends(get_db),
):
    q_res = await db.execute(
        select(Quest)
        .options(selectinload(Quest.assigned_types).selectinload(QuestAssignedType.quest_type))
        .where(Quest.id == quest_id, Quest.campaign_id == campaign_id)
    )
    quest = q_res.scalar_one_or_none()
    if not quest:
        raise HTTPException(status_code=404, detail="Quest nicht gefunden.")

    # Check if already completed by this player
    own_existing = await db.execute(
        select(FeedEvent).where(
            FeedEvent.campaign_id == campaign_id,
            FeedEvent.quest_id == quest_id,
            FeedEvent.user_id == member.user_id,
            FeedEvent.event_type == "quest_completed",
        )
    )
    if own_existing.scalar_one_or_none():
        raise HTTPException(status_code=409, detail="Du hast diese Quest bereits abgeschlossen.")

    # Check First-Claim (First-to-Sync wins!)
    is_late_first_claim = False
    is_first_claim_winner = False
    if quest.max_claims is not None:
        valid_claims_res = await db.execute(
            select(func.count(FeedEvent.id)).where(
                FeedEvent.campaign_id == campaign_id,
                FeedEvent.quest_id == quest_id,
                FeedEvent.event_type == "quest_completed",
                FeedEvent.is_late_first_claim.is_(False),
            )
        )
        valid_claims_count = valid_claims_res.scalar_one()
        if valid_claims_count >= quest.max_claims:
            if payload.client_completed_at is not None:
                # Offline-Sync kam zu spät: Erinnerung/Polaroid bleibt erhalten, aber ohne First-Claim-XP
                is_late_first_claim = True
            else:
                raise HTTPException(
                    status_code=409,
                    detail="Diese First-Claim-Quest wurde bereits von jemand anderem gesichert!",
                )
        else:
            is_first_claim_winner = True

    # Calculate XP (Highest Perk Wins)
    if is_late_first_claim:
        xp_awarded = 0
        perk_type = None
        perk_mult = Decimal("1.00")
    else:
        perks_map = await _get_class_perks_map(db, member.class_id)
        q_type_ids = [at.quest_type_id for at in quest.assigned_types]
        xp_awarded, perk_type, perk_mult = calculate_highest_perk_xp(quest.base_xp, q_type_ids, perks_map)

    event = FeedEvent(
        campaign_id=campaign_id,
        user_id=member.user_id,
        quest_id=quest.id,
        event_type="quest_completed",
        xp_awarded=xp_awarded,
        applied_perk_type=perk_type,
        applied_perk_multiplier=perk_mult if perk_type else None,
        is_first_claim_winner=is_first_claim_winner,
        is_late_first_claim=is_late_first_claim,
        note=payload.note,
        polaroid_url=payload.polaroid_url,
        original_local_uri=payload.original_local_uri,
        client_completed_at=payload.client_completed_at,
    )
    db.add(event)

    # Update XP & Level + Random Loot with Replacement on Level-Up
    old_level = member.current_level
    member.total_xp += xp_awarded
    new_tier, _ = get_level_info(member.total_xp)
    member.current_level = new_tier.level

    leveled_up = new_tier.level > old_level
    awarded_loot_items: list[UserInventoryItem] = []

    if leveled_up:
        pool_res = await db.execute(
            select(LootPoolItem).where(LootPoolItem.campaign_id == campaign_id)
        )
        pool_items = list(pool_res.scalars().all())
        levels_gained = new_tier.level - old_level

        for _ in range(levels_gained):
            drawn = draw_random_loot(pool_items)
            if drawn is not None:
                inv = UserInventoryItem(
                    campaign_id=campaign_id,
                    user_id=member.user_id,
                    loot_id=drawn.id,
                    loot_title_snapshot=drawn.title,
                    loot_description_snapshot=drawn.description,
                    loot_icon_snapshot=drawn.icon,
                )
                db.add(inv)
                awarded_loot_items.append(inv)

        loot_note = (
            f"Level {new_tier.level} ({new_tier.title}) erreicht!"
            + (
                f" Neuer Loot: {', '.join(i.loot_title_snapshot for i in awarded_loot_items)}"
                if awarded_loot_items
                else ""
            )
        )
        db.add(
            FeedEvent(
                campaign_id=campaign_id,
                user_id=member.user_id,
                event_type="level_up",
                note=loot_note,
            )
        )

    await db.commit()

    # Reload event with relations for response
    ev_res = await db.execute(
        select(FeedEvent)
        .options(
            selectinload(FeedEvent.user),
            selectinload(FeedEvent.reactions),
            selectinload(FeedEvent.quest)
            .selectinload(Quest.assigned_types)
            .selectinload(QuestAssignedType.quest_type),
        )
        .where(FeedEvent.id == event.id)
    )
    loaded_event = ev_res.scalar_one()
    serialized = (await serialize_feed_events(db, campaign_id, [loaded_event], member.user_id))[0]

    for inv in awarded_loot_items:
        await db.refresh(inv)

    # Push notification to group
    char_name = member.character_name or member.user.display_name
    if is_first_claim_winner:
        send_campaign_topic_push(
            campaign_id,
            title=f"🔒 First-Claim gesichert!",
            body=f"{char_name} hat „{quest.title}“ zuerst abgeschlossen (+{xp_awarded} XP).",
            data={"type": "quest_completed", "campaign_id": str(campaign_id), "quest_id": str(quest.id)},
        )
    elif not is_late_first_claim:
        send_campaign_topic_push(
            campaign_id,
            title="Quest abgeschlossen!",
            body=f"{char_name} hat „{quest.title}“ erledigt (+{xp_awarded} XP).",
            data={"type": "quest_completed", "campaign_id": str(campaign_id), "quest_id": str(quest.id)},
        )

    return QuestCompleteResponse(
        event=serialized,
        new_total_xp=member.total_xp,
        new_level=member.current_level,
        leveled_up=leveled_up,
        awarded_loot=[InventoryItemOut.model_validate(i) for i in awarded_loot_items],
        was_late_first_claim=is_late_first_claim,
    )


@router.patch("/quests/{quest_id}/completion", response_model=QuestCompleteResponse)
async def update_my_completion(
    campaign_id: UUID,
    quest_id: UUID,
    payload: CompletionUpdateRequest,
    member: CampaignMember = Depends(get_active_membership),
    db: AsyncSession = Depends(get_db),
):
    ev_res = await db.execute(
        select(FeedEvent)
        .options(
            selectinload(FeedEvent.user),
            selectinload(FeedEvent.reactions),
            selectinload(FeedEvent.quest)
            .selectinload(Quest.assigned_types)
            .selectinload(QuestAssignedType.quest_type),
        )
        .where(
            FeedEvent.campaign_id == campaign_id,
            FeedEvent.quest_id == quest_id,
            FeedEvent.user_id == member.user_id,
            FeedEvent.event_type == "quest_completed",
        )
    )
    event = ev_res.scalar_one_or_none()
    if not event:
        raise HTTPException(status_code=404, detail="Kein eigener Quest-Abschluss gefunden.")

    if payload.note is not None:
        event.note = payload.note
    if payload.polaroid_url is not None:
        event.polaroid_url = payload.polaroid_url
    if payload.original_local_uri is not None:
        event.original_local_uri = payload.original_local_uri

    await db.commit()
    serialized = (await serialize_feed_events(db, campaign_id, [event], member.user_id))[0]
    return QuestCompleteResponse(
        event=serialized,
        new_total_xp=member.total_xp,
        new_level=member.current_level,
        leveled_up=False,
        awarded_loot=[],
        was_late_first_claim=event.is_late_first_claim,
    )


@router.delete("/quests/{quest_id}/completion", status_code=status.HTTP_200_OK)
async def undo_my_completion(
    campaign_id: UUID,
    quest_id: UUID,
    member: CampaignMember = Depends(get_active_membership),
    db: AsyncSession = Depends(get_db),
):
    """Player can undo their own quest completion; XP and level are recalculated cleanly."""
    ev_res = await db.execute(
        select(FeedEvent).where(
            FeedEvent.campaign_id == campaign_id,
            FeedEvent.quest_id == quest_id,
            FeedEvent.user_id == member.user_id,
            FeedEvent.event_type == "quest_completed",
        )
    )
    event = ev_res.scalar_one_or_none()
    if not event:
        raise HTTPException(status_code=404, detail="Kein eigener Quest-Abschluss gefunden.")

    await db.delete(event)
    await db.flush()

    # Recalculate total XP from all remaining quest_completed events
    xp_res = await db.execute(
        select(func.coalesce(func.sum(FeedEvent.xp_awarded), 0)).where(
            FeedEvent.campaign_id == campaign_id,
            FeedEvent.user_id == member.user_id,
            FeedEvent.event_type == "quest_completed",
        )
    )
    new_xp = int(xp_res.scalar_one())
    tier, _ = get_level_info(new_xp)
    member.total_xp = new_xp
    member.current_level = tier.level

    await db.commit()
    return {"new_total_xp": member.total_xp, "new_level": member.current_level}
