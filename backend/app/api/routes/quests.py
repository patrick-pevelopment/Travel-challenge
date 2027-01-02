from decimal import Decimal
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import get_active_membership, get_campaign_or_404, require_campaign_admin
from app.api.routes.campaigns import (
    import_packages_into_campaign,
    import_templates_into_campaign,
)
from app.api.routes.feed import serialize_feed_events
from app.core.database import get_db
from app.models.models import (
    CampaignChapter,
    CampaignMember,
    CampaignStepLog,
    ClassTypePerk,
    FeedEvent,
    LootPoolItem,
    Quest,
    QuestAssignedType,
    QuestPackage,
    QuestPin,
    QuestProgress,
    QuestTemplate,
    QuestTemplateType,
    QuestType,
    UserInventoryItem,
)
from app.schemas.schemas import (
    CompletionUpdateRequest,
    ImportedQuestItemOut,
    ImportPackagesRequest,
    ImportPackagesResponse,
    ImportQuestTemplatesRequest,
    InventoryItemOut,
    QuestClaimInfo,
    QuestCompleteRequest,
    QuestCompleteResponse,
    QuestCreateRequest,
    QuestOut,
    QuestPackageOut,
    QuestProgressOut,
    QuestProgressUpdateRequest,
    QuestTemplateOut,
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
        .options(
            selectinload(QuestPackage.templates)
            .selectinload(QuestTemplate.assigned_types)
            .selectinload(QuestTemplateType.quest_type)
        )
        .order_by(QuestPackage.scope, QuestPackage.name)
    )
    scope_order = {"general": 0, "country": 1, "city": 2}
    pkgs = sorted(
        pkgs_res.scalars().all(),
        key=lambda p: (scope_order.get(p.scope, 9), p.name.lower()),
    )
    out: list[QuestPackageOut] = []
    for pkg in pkgs:
        sorted_tpls = sorted(pkg.templates, key=lambda t: (t.base_xp, t.title.lower()))
        already = sum(1 for t in sorted_tpls if t.id in existing_keys)
        tpl_outs = [
            QuestTemplateOut(
                id=t.id,
                package_id=t.package_id,
                title=t.title,
                description=t.description,
                scope=t.scope,  # type: ignore[arg-type]
                location_ref=t.location_ref,
                base_xp=t.base_xp,
                max_claims=t.max_claims,
                is_coop=t.is_coop,
                target_count=t.target_count,
                progress_unit=t.progress_unit,
                step_goal_mode=t.step_goal_mode,  # type: ignore[arg-type]
                types=[
                    QuestTypeOut.model_validate(at.quest_type)
                    for at in t.assigned_types
                    if at.quest_type is not None
                ],
                already_imported=t.id in existing_keys,
            )
            for t in sorted_tpls
        ]
        out.append(
            QuestPackageOut(
                id=pkg.id,
                name=pkg.name,
                description=pkg.description,
                scope=pkg.scope,  # type: ignore[arg-type]
                location_ref=pkg.location_ref,
                icon=pkg.icon,
                quest_count=len(sorted_tpls),
                already_imported_count=already,
                templates=tpl_outs,
            )
        )
    return out


async def _ensure_quest_chapter_playable(db: AsyncSession, quest: Quest) -> None:
    if quest.chapter_id is None:
        return
    chapter = await db.get(CampaignChapter, quest.chapter_id)
    if chapter is None:
        return
    if chapter.status == "COMPLETED":
        raise HTTPException(
            status_code=400,
            detail=f"Das Kapitel „{chapter.title}“ ist bereits abgeschlossen. Quests aus diesem Kapitel sind deaktiviert.",
        )
    if chapter.status == "LOCKED":
        raise HTTPException(
            status_code=400,
            detail=f"Das Kapitel „{chapter.title}“ ist noch gesperrt. Schließe zuerst das aktuelle Kapitel ab.",
        )


async def _validate_assignable_chapter(
    db: AsyncSession, campaign_id: UUID, chapter_id: Optional[UUID]
) -> Optional[CampaignChapter]:
    if chapter_id is None:
        return None
    chapter = await db.get(CampaignChapter, chapter_id)
    if not chapter or chapter.campaign_id != campaign_id:
        raise HTTPException(status_code=404, detail="Kapitel nicht gefunden.")
    if chapter.status == "COMPLETED":
        raise HTTPException(
            status_code=400,
            detail="Einem abgeschlossenen Kapitel können keine Quests mehr zugeordnet werden.",
        )
    return chapter


@router.post("/packages/import", response_model=ImportPackagesResponse)
async def import_campaign_packages(
    campaign_id: UUID,
    payload: ImportPackagesRequest,
    _admin: CampaignMember = Depends(require_campaign_admin),
    db: AsyncSession = Depends(get_db),
):
    await _validate_assignable_chapter(db, campaign_id, payload.chapter_id)
    imported_quests, skipped = await import_packages_into_campaign(
        db, campaign_id, payload.package_ids, chapter_id=payload.chapter_id
    )
    serialized = [ImportedQuestItemOut.model_validate(q) for q in imported_quests]
    await db.commit()
    return ImportPackagesResponse(
        imported_count=len(serialized),
        skipped_duplicates=skipped,
        imported_items=serialized,
    )


@router.post("/quests/import", response_model=ImportPackagesResponse)
async def import_campaign_quest_templates(
    campaign_id: UUID,
    payload: ImportQuestTemplatesRequest,
    _admin: CampaignMember = Depends(require_campaign_admin),
    db: AsyncSession = Depends(get_db),
):
    await _validate_assignable_chapter(db, campaign_id, payload.chapter_id)
    imported_quests, skipped = await import_templates_into_campaign(
        db, campaign_id, payload.template_ids, chapter_id=payload.chapter_id
    )
    serialized = [ImportedQuestItemOut.model_validate(q) for q in imported_quests]
    await db.commit()
    return ImportPackagesResponse(
        imported_count=len(serialized),
        skipped_duplicates=skipped,
        imported_items=serialized,
    )


@router.get("/quests", response_model=list[QuestOut])
async def list_quests(
    campaign_id: UUID,
    scope: Optional[str] = Query(default=None),
    location_ref: Optional[str] = Query(default=None),
    chapter_id: Optional[str] = Query(default=None),
    type_id: Optional[str] = Query(default=None),
    include_completed: bool = Query(default=False),
    pinned_only: bool = Query(default=False),
    search: Optional[str] = Query(default=None),
    member: CampaignMember = Depends(get_active_membership),
    db: AsyncSession = Depends(get_db),
):
    q_stmt = (
        select(Quest)
        .options(
            selectinload(Quest.assigned_types).selectinload(QuestAssignedType.quest_type),
            selectinload(Quest.chapter),
        )
        .where(Quest.campaign_id == campaign_id)
        .order_by(Quest.created_at.desc())
    )
    if scope:
        q_stmt = q_stmt.where(Quest.scope == scope)
    if location_ref:
        q_stmt = q_stmt.where(Quest.location_ref == location_ref)
    if isinstance(chapter_id, str) and chapter_id:
        if chapter_id == "global":
            q_stmt = q_stmt.where(Quest.chapter_id.is_(None))
        else:
            try:
                parsed_cid = UUID(chapter_id)
            except ValueError:
                raise HTTPException(status_code=400, detail="Ungültige chapter_id.")
            q_stmt = q_stmt.where(Quest.chapter_id == parsed_cid)

    quests = list((await db.execute(q_stmt)).scalars().all())

    # Pins for current user
    pins_res = await db.execute(
        select(QuestPin.quest_id).where(
            QuestPin.campaign_id == campaign_id,
            QuestPin.user_id == member.user_id,
        )
    )
    pinned_ids = {row[0] for row in pins_res.all()}

    # Progress for current user
    progress_res = await db.execute(
        select(QuestProgress.quest_id, QuestProgress.current_count).where(
            QuestProgress.campaign_id == campaign_id,
            QuestProgress.user_id == member.user_id,
        )
    )
    progress_by_quest = {row[0]: int(row[1]) for row in progress_res.all()}

    # Step logs for current user (used to compute live progress for step quests)
    step_logs_res = await db.execute(
        select(CampaignStepLog.steps).where(
            CampaignStepLog.campaign_id == campaign_id,
            CampaignStepLog.user_id == member.user_id,
        )
    )
    step_values = [max(0, int(row[0] or 0)) for row in step_logs_res.all()]
    best_day_steps = max(step_values) if step_values else 0
    total_steps = sum(step_values)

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
        target_count = max(1, int(q.target_count or 1))
        if completed_by_me:
            my_progress = target_count
        elif q.step_goal_mode == "daily":
            my_progress = min(target_count, max(0, best_day_steps))
        elif q.step_goal_mode == "campaign_total":
            my_progress = min(target_count, max(0, total_steps))
        else:
            my_progress = min(target_count, max(0, progress_by_quest.get(q.id, 0)))

        chapter_status = q.chapter.status if q.chapter else None
        is_disabled_by_chapter = chapter_status in ("COMPLETED", "LOCKED")

        results.append(
            QuestOut(
                id=q.id,
                campaign_id=q.campaign_id,
                chapter_id=q.chapter_id,
                chapter_title=q.chapter.title if q.chapter else None,
                chapter_status=chapter_status,  # type: ignore[arg-type]
                chapter_order_index=q.chapter.order_index if q.chapter else None,
                is_disabled_by_chapter=is_disabled_by_chapter,
                template_key=q.template_key,
                title=q.title,
                description=q.description,
                scope=q.scope,  # type: ignore[arg-type]
                location_ref=q.location_ref,
                base_xp=q.base_xp,
                max_claims=q.max_claims,
                is_coop=q.is_coop,
                target_count=target_count,
                progress_unit=q.progress_unit or ("Schritte" if q.step_goal_mode else None),
                step_goal_mode=q.step_goal_mode,  # type: ignore[arg-type]
                my_progress=my_progress,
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

    resolved_progress_unit = (payload.progress_unit.strip() or None) if payload.progress_unit else None
    if payload.step_goal_mode and not resolved_progress_unit:
        resolved_progress_unit = "Schritte"

    await _validate_assignable_chapter(db, campaign_id, payload.chapter_id)

    quest = Quest(
        campaign_id=campaign_id,
        chapter_id=payload.chapter_id,
        title=payload.title.strip(),
        description=payload.description,
        scope=payload.scope,
        location_ref=payload.location_ref,
        base_xp=payload.base_xp,
        max_claims=payload.max_claims,
        is_coop=payload.is_coop,
        target_count=payload.target_count,
        progress_unit=resolved_progress_unit,
        step_goal_mode=payload.step_goal_mode,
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
    if payload.clear_chapter_id:
        quest.chapter_id = None
    elif payload.chapter_id is not None:
        await _validate_assignable_chapter(db, campaign_id, payload.chapter_id)
        quest.chapter_id = payload.chapter_id
    if payload.base_xp is not None:
        quest.base_xp = payload.base_xp
    if payload.clear_max_claims:
        quest.max_claims = None
    elif payload.max_claims is not None:
        quest.max_claims = payload.max_claims
    if payload.is_coop is not None:
        quest.is_coop = payload.is_coop
    if payload.target_count is not None:
        quest.target_count = payload.target_count
    if payload.progress_unit is not None:
        quest.progress_unit = payload.progress_unit.strip() or None
    if payload.clear_step_goal_mode:
        quest.step_goal_mode = None
    elif payload.step_goal_mode is not None:
        quest.step_goal_mode = payload.step_goal_mode
        if not quest.progress_unit:
            quest.progress_unit = "Schritte"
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

    if quest.step_goal_mode is not None:
        raise HTTPException(
            status_code=400,
            detail="Fortschritt für Schritt-Quests wird über die Schritt-Synchronisation übernommen.",
        )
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

    if quest.step_goal_mode is not None:
        raise HTTPException(
            status_code=400,
            detail="Fortschritt für Schritt-Quests wird über die Schritt-Synchronisation übernommen.",
        )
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


@router.post("/quests/{quest_id}/progress", response_model=QuestProgressOut)
async def update_quest_progress(
    campaign_id: UUID,
    quest_id: UUID,
    payload: QuestProgressUpdateRequest,
    member: CampaignMember = Depends(get_active_membership),
    db: AsyncSession = Depends(get_db),
):
    campaign = await get_campaign_or_404(campaign_id, db)
    if campaign.status == "PLANNED":
        raise HTTPException(
            status_code=400,
            detail="Die Reise ist noch in Planung. Der Admin muss die Reise erst starten, bevor Fortschritt eingetragen werden kann.",
        )
    if campaign.status == "COMPLETED":
        raise HTTPException(
            status_code=400,
            detail="Diese Reise ist bereits abgeschlossen.",
        )

    quest = await db.get(Quest, quest_id)
    if not quest or quest.campaign_id != campaign_id:
        raise HTTPException(status_code=404, detail="Quest nicht gefunden.")
    await _ensure_quest_chapter_playable(db, quest)

    if quest.step_goal_mode is not None:
        raise HTTPException(
            status_code=400,
            detail="Fortschritt für Schritt-Quests wird über die Schritt-Synchronisation übernommen.",
        )

    own_existing = await db.execute(
        select(FeedEvent.id).where(
            FeedEvent.campaign_id == campaign_id,
            FeedEvent.quest_id == quest_id,
            FeedEvent.user_id == member.user_id,
            FeedEvent.event_type == "quest_completed",
        )
    )
    if own_existing.scalar_one_or_none():
        raise HTTPException(status_code=409, detail="Du hast diese Quest bereits abgeschlossen.")

    # Enforce step goal reached for step quests before completion
    if quest.step_goal_mode is not None:
        step_logs_res = await db.execute(
            select(CampaignStepLog.steps).where(
                CampaignStepLog.campaign_id == campaign_id,
                CampaignStepLog.user_id == member.user_id,
            )
        )
        step_values = [max(0, int(row[0] or 0)) for row in step_logs_res.all()]
        achieved_steps = (
            (max(step_values) if step_values else 0)
            if quest.step_goal_mode == "daily"
            else sum(step_values)
        )
        target_steps = max(1, int(quest.target_count or 1))
        if achieved_steps < target_steps:
            raise HTTPException(
                status_code=400,
                detail=(
                    f"Schrittziel noch nicht erreicht ({achieved_steps:,} / {target_steps:,} Schritte). "
                    "Bitte synchronisiere zuerst deine Schritte."
                ).replace(",", "."),
            )

    if quest.max_claims is not None:
        valid_claims_res = await db.execute(
            select(func.count(FeedEvent.id)).where(
                FeedEvent.campaign_id == campaign_id,
                FeedEvent.quest_id == quest_id,
                FeedEvent.event_type == "quest_completed",
                FeedEvent.is_late_first_claim.is_(False),
            )
        )
        if int(valid_claims_res.scalar_one()) >= quest.max_claims:
            raise HTTPException(
                status_code=409,
                detail="Diese First-Claim-Quest wurde bereits von jemand anderem gesichert!",
            )

    target_count = max(1, int(quest.target_count or 1))
    prog_res = await db.execute(
        select(QuestProgress).where(
            QuestProgress.campaign_id == campaign_id,
            QuestProgress.user_id == member.user_id,
            QuestProgress.quest_id == quest_id,
        )
    )
    prog = prog_res.scalar_one_or_none()
    current = prog.current_count if prog else 0

    if payload.current_count is not None:
        new_count = payload.current_count
    else:
        delta = payload.delta if payload.delta is not None else 1
        new_count = current + delta

    new_count = max(0, min(target_count, new_count))

    if prog is None:
        prog = QuestProgress(
            campaign_id=campaign_id,
            user_id=member.user_id,
            quest_id=quest_id,
            current_count=new_count,
        )
        db.add(prog)
    else:
        prog.current_count = new_count

    await db.commit()
    return QuestProgressOut(
        quest_id=quest.id,
        current_count=new_count,
        target_count=target_count,
        progress_unit=quest.progress_unit,
        step_goal_mode=quest.step_goal_mode,  # type: ignore[arg-type]
        is_ready_to_complete=new_count >= target_count,
    )


@router.post("/quests/{quest_id}/complete", response_model=QuestCompleteResponse)
async def complete_quest(
    campaign_id: UUID,
    quest_id: UUID,
    payload: QuestCompleteRequest,
    member: CampaignMember = Depends(get_active_membership),
    db: AsyncSession = Depends(get_db),
):
    campaign = await get_campaign_or_404(campaign_id, db)
    if campaign.status == "PLANNED":
        raise HTTPException(
            status_code=400,
            detail="Die Reise ist noch in Planung. Der Admin muss die Reise erst starten, bevor Quests abgeschlossen werden können.",
        )
    if campaign.status == "COMPLETED":
        raise HTTPException(
            status_code=400,
            detail="Diese Reise ist bereits abgeschlossen.",
        )

    q_res = await db.execute(
        select(Quest)
        .options(selectinload(Quest.assigned_types).selectinload(QuestAssignedType.quest_type))
        .where(Quest.id == quest_id, Quest.campaign_id == campaign_id)
    )
    quest = q_res.scalar_one_or_none()
    if not quest:
        raise HTTPException(status_code=404, detail="Quest nicht gefunden.")
    await _ensure_quest_chapter_playable(db, quest)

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

    # Enforce step goal reached for step quests before completion
    if quest.step_goal_mode is not None:
        step_logs_res = await db.execute(
            select(CampaignStepLog.steps).where(
                CampaignStepLog.campaign_id == campaign_id,
                CampaignStepLog.user_id == member.user_id,
            )
        )
        step_values = [max(0, int(row[0] or 0)) for row in step_logs_res.all()]
        achieved_steps = (
            (max(step_values) if step_values else 0)
            if quest.step_goal_mode == "daily"
            else sum(step_values)
        )
        target_steps = max(1, int(quest.target_count or 1))
        if achieved_steps < target_steps:
            raise HTTPException(
                status_code=400,
                detail=(
                    f"Schrittziel noch nicht erreicht ({achieved_steps:,} / {target_steps:,} Schritte). "
                    "Bitte synchronisiere zuerst deine Schritte."
                ).replace(",", "."),
            )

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

    has_coords = payload.completed_lat is not None and payload.completed_lng is not None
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
        completed_lat=payload.completed_lat if has_coords else None,
        completed_lng=payload.completed_lng if has_coords else None,
        client_completed_at=payload.client_completed_at,
    )
    db.add(event)

    # Sync QuestProgress to target_count for progress-bar quests
    if (quest.target_count or 1) > 1:
        prog_res = await db.execute(
            select(QuestProgress).where(
                QuestProgress.campaign_id == campaign_id,
                QuestProgress.user_id == member.user_id,
                QuestProgress.quest_id == quest.id,
            )
        )
        prog = prog_res.scalar_one_or_none()
        if prog is None:
            db.add(
                QuestProgress(
                    campaign_id=campaign_id,
                    user_id=member.user_id,
                    quest_id=quest.id,
                    current_count=quest.target_count,
                )
            )
        else:
            prog.current_count = quest.target_count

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
                    template_key_snapshot=drawn.template_key,
                    source_type="level_up",
                    xp_cost_snapshot=0,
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
            selectinload(FeedEvent.chapter),
            selectinload(FeedEvent.inventory_item),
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
            title="First-Claim gesichert!",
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
            selectinload(FeedEvent.chapter),
            selectinload(FeedEvent.inventory_item),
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
    if event.quest:
        await _ensure_quest_chapter_playable(db, event.quest)

    if payload.note is not None:
        event.note = payload.note
    if payload.polaroid_url is not None:
        event.polaroid_url = payload.polaroid_url
    if payload.original_local_uri is not None:
        event.original_local_uri = payload.original_local_uri
    if payload.clear_location:
        event.completed_lat = None
        event.completed_lng = None
    elif payload.completed_lat is not None and payload.completed_lng is not None:
        event.completed_lat = payload.completed_lat
        event.completed_lng = payload.completed_lng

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

    quest = await db.get(Quest, quest_id)
    if quest:
        await _ensure_quest_chapter_playable(db, quest)

    await db.delete(event)
    await db.flush()

    # For progress-bar quests, step back to target_count - 1 so previous progress isn't lost
    if quest and (quest.target_count or 1) > 1:
        prog_res = await db.execute(
            select(QuestProgress).where(
                QuestProgress.campaign_id == campaign_id,
                QuestProgress.user_id == member.user_id,
                QuestProgress.quest_id == quest_id,
            )
        )
        prog = prog_res.scalar_one_or_none()
        target_step_back = max(0, quest.target_count - 1)
        if prog is None:
            db.add(
                QuestProgress(
                    campaign_id=campaign_id,
                    user_id=member.user_id,
                    quest_id=quest_id,
                    current_count=target_step_back,
                )
            )
        else:
            prog.current_count = target_step_back

    # Recalculate total XP from all remaining quest_completed events
    xp_res = await db.execute(
        select(func.coalesce(func.sum(FeedEvent.xp_awarded), 0)).where(
            FeedEvent.campaign_id == campaign_id,
            FeedEvent.user_id == member.user_id,
            FeedEvent.event_type == "quest_completed",
        )
    )
    earned_xp = int(xp_res.scalar_one())
    new_xp = max(0, earned_xp - member.xp_spent)
    tier, _ = get_level_info(new_xp)
    member.total_xp = new_xp
    member.current_level = tier.level

    await db.commit()
    return {"new_total_xp": member.total_xp, "new_level": member.current_level}
