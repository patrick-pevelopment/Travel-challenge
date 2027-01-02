import secrets
import string
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import get_active_membership, get_campaign_or_404, get_current_user, require_campaign_admin
from app.core.database import get_db
from app.models.models import (
    Campaign,
    CampaignChapter,
    CampaignMember,
    FeedEvent,
    LootPackage,
    LootPoolItem,
    LootTemplate,
    PlayerClass,
    Quest,
    QuestAssignedType,
    QuestPackage,
    QuestTemplate,
    User,
    UserDevice,
    utcnow,
)
from app.schemas.schemas import (
    AvatarConfig,
    CampaignCreateRequest,
    CampaignDetailOut,
    CampaignJoinRequest,
    CampaignMemberOut,
    CampaignSummaryOut,
    MemberDecisionRequest,
    MemberProfileUpdateRequest,
)
from app.services.game_rules import (
    CLASS_CHANGE_XP_COST,
    DEFAULT_PLAYER_CLASS_ID,
    get_level_info,
)
from app.services.notifications import send_campaign_topic_push, send_direct_token_push
from app.services.seed import DEFAULT_LOOT_POOL_SEED

router = APIRouter(prefix="/campaigns", tags=["campaigns"])

INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # ohne verwechselbare Zeichen (0/O, 1/I)


async def _generate_unique_invite_code(db: AsyncSession) -> str:
    for _ in range(20):
        code = "".join(secrets.choice(INVITE_ALPHABET) for _ in range(6))
        existing = await db.execute(select(Campaign.id).where(Campaign.invite_code == code))
        if existing.scalar_one_or_none() is None:
            return code
    raise RuntimeError("Konnte keinen eindeutigen Einladungscode generieren.")


def _can_change_class_free(campaign_status: str, completed_quest_count: int) -> bool:
    return campaign_status == "PLANNED" or (campaign_status == "ACTIVE" and completed_quest_count == 0)


def format_member_out(
    member: CampaignMember,
    campaign_status: str = "ACTIVE",
    completed_quest_count: int = 0,
) -> CampaignMemberOut:
    tier, next_xp = get_level_info(member.total_xp)
    return CampaignMemberOut(
        user_id=member.user_id,
        display_name=member.user.display_name,
        email=member.user.email,
        avatar_url=member.user.avatar_url,
        avatar_config=AvatarConfig.from_json(member.user.avatar_config),
        role=member.role,  # type: ignore[arg-type]
        status=member.status,  # type: ignore[arg-type]
        class_id=member.class_id,
        class_name=member.player_class.name if member.player_class else None,
        class_icon=member.player_class.icon if member.player_class else None,
        character_name=member.character_name or member.user.display_name,
        total_xp=member.total_xp,
        xp_spent=member.xp_spent,
        current_level=tier.level,
        level_title=tier.title,
        gear_badge=tier.gear_badge,
        frame_color=tier.frame_color,
        next_level_xp=next_xp,
        completed_quest_count=completed_quest_count,
        can_change_class_free=_can_change_class_free(campaign_status, completed_quest_count),
        class_change_xp_cost=CLASS_CHANGE_XP_COST,
        joined_at=member.joined_at,
    )


async def import_packages_into_campaign(
    db: AsyncSession,
    campaign_id: UUID,
    package_ids: list[str],
    chapter_id: Optional[UUID] = None,
) -> tuple[int, int]:
    """Duplicate-free import of QuestTemplates from QuestPackages into a campaign."""
    existing_keys_result = await db.execute(
        select(Quest.template_key).where(
            Quest.campaign_id == campaign_id,
            Quest.template_key.is_not(None),
        )
    )
    existing_keys = {row[0] for row in existing_keys_result.all()}

    packages_result = await db.execute(
        select(QuestPackage)
        .options(selectinload(QuestPackage.templates).selectinload(QuestTemplate.assigned_types))
        .where(QuestPackage.id.in_(package_ids))
    )
    packages = packages_result.scalars().all()

    imported = 0
    skipped = 0
    for pkg in packages:
        for tpl in pkg.templates:
            if tpl.id in existing_keys:
                skipped += 1
                continue
            quest = Quest(
                campaign_id=campaign_id,
                chapter_id=chapter_id,
                template_key=tpl.id,
                title=tpl.title,
                description=tpl.description,
                scope=tpl.scope,
                location_ref=tpl.location_ref,
                base_xp=tpl.base_xp,
                max_claims=tpl.max_claims,
                is_coop=tpl.is_coop,
                target_count=tpl.target_count,
                progress_unit=tpl.progress_unit,
                step_goal_mode=tpl.step_goal_mode,
                lat=tpl.lat,
                lng=tpl.lng,
                radius_m=tpl.radius_m,
            )
            db.add(quest)
            await db.flush()
            for t in tpl.assigned_types:
                db.add(QuestAssignedType(quest_id=quest.id, quest_type_id=t.quest_type_id))
            existing_keys.add(tpl.id)
            imported += 1

    return imported, skipped


async def import_loot_templates_into_campaign(
    db: AsyncSession,
    campaign_id: UUID,
    template_ids: list[str],
) -> tuple[int, int]:
    """Duplicate-free import of LootTemplates into a campaign's LootPool."""
    if not template_ids:
        return 0, 0

    existing_keys_res = await db.execute(
        select(LootPoolItem.template_key).where(
            LootPoolItem.campaign_id == campaign_id,
            LootPoolItem.template_key.is_not(None),
        )
    )
    existing_keys = {row[0] for row in existing_keys_res.all()}

    templates_res = await db.execute(
        select(LootTemplate).where(LootTemplate.id.in_(template_ids))
    )
    templates = templates_res.scalars().all()

    imported = 0
    skipped = 0
    for tpl in templates:
        if tpl.id in existing_keys:
            skipped += 1
            continue
        db.add(
            LootPoolItem(
                campaign_id=campaign_id,
                template_key=tpl.id,
                title=tpl.title,
                description=tpl.description,
                icon=tpl.icon,
                xp_cost=tpl.xp_cost,
                scope=tpl.scope,
                location_ref=tpl.location_ref,
            )
        )
        existing_keys.add(tpl.id)
        imported += 1

    return imported, skipped


async def import_loot_packages_into_campaign(
    db: AsyncSession,
    campaign_id: UUID,
    package_ids: list[str],
) -> tuple[int, int]:
    """Duplicate-free import of LootTemplates from LootPackages into a campaign's LootPool."""
    if not package_ids:
        return 0, 0

    existing_keys_res = await db.execute(
        select(LootPoolItem.template_key).where(
            LootPoolItem.campaign_id == campaign_id,
            LootPoolItem.template_key.is_not(None),
        )
    )
    existing_keys = {row[0] for row in existing_keys_res.all()}

    packages_res = await db.execute(
        select(LootPackage)
        .options(selectinload(LootPackage.templates))
        .where(LootPackage.id.in_(package_ids))
    )
    packages = packages_res.scalars().all()

    imported = 0
    skipped = 0
    for pkg in packages:
        for tpl in pkg.templates:
            if tpl.id in existing_keys:
                skipped += 1
                continue
            db.add(
                LootPoolItem(
                    campaign_id=campaign_id,
                    template_key=tpl.id,
                    title=tpl.title,
                    description=tpl.description,
                    icon=tpl.icon,
                    xp_cost=tpl.xp_cost,
                    scope=tpl.scope,
                    location_ref=tpl.location_ref,
                )
            )
            existing_keys.add(tpl.id)
            imported += 1

    return imported, skipped


async def import_templates_into_campaign(
    db: AsyncSession,
    campaign_id: UUID,
    template_ids: list[str],
    chapter_id: Optional[UUID] = None,
) -> tuple[int, int]:
    """Duplicate-free import of specific QuestTemplates into a campaign."""
    if not template_ids:
        return 0, 0

    existing_keys_result = await db.execute(
        select(Quest.template_key).where(
            Quest.campaign_id == campaign_id,
            Quest.template_key.is_not(None),
        )
    )
    existing_keys = {row[0] for row in existing_keys_result.all()}

    templates_result = await db.execute(
        select(QuestTemplate)
        .options(selectinload(QuestTemplate.assigned_types))
        .where(QuestTemplate.id.in_(template_ids))
    )
    templates = templates_result.scalars().all()

    imported = 0
    skipped = 0
    for tpl in templates:
        if tpl.id in existing_keys:
            skipped += 1
            continue
        quest = Quest(
            campaign_id=campaign_id,
            chapter_id=chapter_id,
            template_key=tpl.id,
            title=tpl.title,
            description=tpl.description,
            scope=tpl.scope,
            location_ref=tpl.location_ref,
            base_xp=tpl.base_xp,
            max_claims=tpl.max_claims,
            is_coop=tpl.is_coop,
            target_count=tpl.target_count,
            progress_unit=tpl.progress_unit,
            lat=tpl.lat,
            lng=tpl.lng,
            radius_m=tpl.radius_m,
        )
        db.add(quest)
        await db.flush()
        for t in tpl.assigned_types:
            db.add(QuestAssignedType(quest_id=quest.id, quest_type_id=t.quest_type_id))
        existing_keys.add(tpl.id)
        imported += 1

    return imported, skipped


async def import_loot_templates_into_campaign(
    db: AsyncSession,
    campaign_id: UUID,
    template_ids: list[str],
) -> tuple[int, int]:
    """Duplicate-free import of LootTemplates into a campaign's LootPool."""
    if not template_ids:
        return 0, 0

    existing_keys_res = await db.execute(
        select(LootPoolItem.template_key).where(
            LootPoolItem.campaign_id == campaign_id,
            LootPoolItem.template_key.is_not(None),
        )
    )
    existing_keys = {row[0] for row in existing_keys_res.all()}

    templates_res = await db.execute(
        select(LootTemplate).where(LootTemplate.id.in_(template_ids))
    )
    templates = templates_res.scalars().all()

    imported = 0
    skipped = 0
    for tpl in templates:
        if tpl.id in existing_keys:
            skipped += 1
            continue
        db.add(
            LootPoolItem(
                campaign_id=campaign_id,
                template_key=tpl.id,
                title=tpl.title,
                description=tpl.description,
                icon=tpl.icon,
                xp_cost=tpl.xp_cost,
                scope=tpl.scope,
                location_ref=tpl.location_ref,
            )
        )
        existing_keys.add(tpl.id)
        imported += 1

    return imported, skipped


async def import_loot_packages_into_campaign(
    db: AsyncSession,
    campaign_id: UUID,
    package_ids: list[str],
) -> tuple[int, int]:
    """Duplicate-free import of LootTemplates from LootPackages into a campaign's LootPool."""
    if not package_ids:
        return 0, 0

    existing_keys_res = await db.execute(
        select(LootPoolItem.template_key).where(
            LootPoolItem.campaign_id == campaign_id,
            LootPoolItem.template_key.is_not(None),
        )
    )
    existing_keys = {row[0] for row in existing_keys_res.all()}

    packages_res = await db.execute(
        select(LootPackage)
        .options(selectinload(LootPackage.templates))
        .where(LootPackage.id.in_(package_ids))
    )
    packages = packages_res.scalars().all()

    imported = 0
    skipped = 0
    for pkg in packages:
        for tpl in pkg.templates:
            if tpl.id in existing_keys:
                skipped += 1
                continue
            db.add(
                LootPoolItem(
                    campaign_id=campaign_id,
                    template_key=tpl.id,
                    title=tpl.title,
                    description=tpl.description,
                    icon=tpl.icon,
                    xp_cost=tpl.xp_cost,
                    scope=tpl.scope,
                    location_ref=tpl.location_ref,
                )
            )
            existing_keys.add(tpl.id)
            imported += 1

    return imported, skipped


@router.get("", response_model=list[CampaignSummaryOut])
async def list_my_campaigns(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(CampaignMember)
        .options(selectinload(CampaignMember.campaign).selectinload(Campaign.members))
        .where(CampaignMember.user_id == user.id)
        .order_by(CampaignMember.joined_at.desc())
    )
    memberships = result.scalars().all()
    summaries: list[CampaignSummaryOut] = []
    for m in memberships:
        c = m.campaign
        active_count = sum(1 for cm in c.members if cm.status == "ACTIVE")
        pending_count = sum(1 for cm in c.members if cm.status == "PENDING")
        summaries.append(
            CampaignSummaryOut(
                id=c.id,
                title=c.title,
                location=c.location,
                description=c.description,
                invite_code=c.invite_code,
                status=c.status,  # type: ignore[arg-type]
                started_at=c.started_at,
                my_role=m.role,  # type: ignore[arg-type]
                my_status=m.status,  # type: ignore[arg-type]
                member_count=active_count,
                pending_count=pending_count,
                created_at=c.created_at,
            )
        )
    return summaries


@router.post("", response_model=CampaignDetailOut, status_code=status.HTTP_201_CREATED)
async def create_campaign(
    payload: CampaignCreateRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if payload.class_id:
        pc = await db.get(PlayerClass, payload.class_id)
        if not pc:
            raise HTTPException(status_code=400, detail="Ungültige Spielerklasse.")

    invite_code = await _generate_unique_invite_code(db)
    campaign = Campaign(
        title=payload.title.strip(),
        location=payload.location.strip() if payload.location and payload.location.strip() else None,
        description=payload.description,
        invite_code=invite_code,
        status="PLANNED",
        created_by=user.id,
    )
    db.add(campaign)
    await db.flush()

    resolved_class_id = payload.class_id or user.default_class_id or DEFAULT_PLAYER_CLASS_ID
    admin_member = CampaignMember(
        campaign_id=campaign.id,
        user_id=user.id,
        role="ADMIN",
        status="ACTIVE",
        class_id=resolved_class_id,
        character_name=(payload.character_name or user.display_name).strip(),
        total_xp=0,
        xp_spent=0,
        current_level=1,
    )
    db.add(admin_member)
    await db.flush()

    if payload.import_template_ids is not None:
        await import_templates_into_campaign(db, campaign.id, payload.import_template_ids)
    elif payload.import_package_ids:
        await import_packages_into_campaign(db, campaign.id, payload.import_package_ids)

    # Optional story chapters with chapter-specific quests
    if payload.chapters:
        for idx, ch_req in enumerate(payload.chapters):
            chapter = CampaignChapter(
                campaign_id=campaign.id,
                title=ch_req.title.strip(),
                location_ref=(
                    ch_req.location_ref.strip()
                    if ch_req.location_ref and ch_req.location_ref.strip()
                    else None
                ),
                description=(
                    ch_req.description.strip()
                    if ch_req.description and ch_req.description.strip()
                    else None
                ),
                order_index=idx,
                status="LOCKED",
            )
            db.add(chapter)
            await db.flush()
            if ch_req.import_template_ids:
                await import_templates_into_campaign(
                    db, campaign.id, ch_req.import_template_ids, chapter_id=chapter.id
                )
            elif ch_req.import_package_ids:
                await import_packages_into_campaign(
                    db, campaign.id, ch_req.import_package_ids, chapter_id=chapter.id
                )

    if payload.import_loot_template_ids is not None:
        await import_loot_templates_into_campaign(db, campaign.id, payload.import_loot_template_ids)
    elif payload.import_loot_package_ids is not None:
        await import_loot_packages_into_campaign(db, campaign.id, payload.import_loot_package_ids)
    elif payload.seed_default_loot:
        for item in DEFAULT_LOOT_POOL_SEED:
            db.add(
                LootPoolItem(
                    campaign_id=campaign.id,
                    template_key=item["id"],
                    title=item["title"],
                    description=item["description"],
                    icon=item["icon"],
                    xp_cost=item["xp_cost"],
                    scope=item.get("scope", "general"),
                    location_ref=item.get("location_ref", "Allgemein"),
                )
            )

    await db.commit()
    return await get_campaign_detail(campaign.id, admin_member, db)


@router.post("/join", response_model=CampaignSummaryOut)
async def join_campaign(
    payload: CampaignJoinRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    code = payload.invite_code.strip().upper()
    result = await db.execute(
        select(Campaign).options(selectinload(Campaign.members)).where(Campaign.invite_code == code)
    )
    campaign = result.scalar_one_or_none()
    if not campaign:
        raise HTTPException(status_code=404, detail="Einladungscode nicht gefunden.")

    if payload.class_id:
        pc = await db.get(PlayerClass, payload.class_id)
        if not pc:
            raise HTTPException(status_code=400, detail="Ungültige Spielerklasse.")

    existing = next((m for m in campaign.members if m.user_id == user.id), None)
    resolved_class_id = payload.class_id or user.default_class_id or DEFAULT_PLAYER_CLASS_ID
    if existing:
        if existing.status == "REJECTED":
            # Allow re-requesting entry if desired, reset to PENDING
            existing.status = "PENDING"
            if payload.character_name:
                existing.character_name = payload.character_name.strip()
            existing.class_id = payload.class_id or existing.class_id or resolved_class_id
        member = existing
    else:
        member = CampaignMember(
            campaign_id=campaign.id,
            user_id=user.id,
            role="PLAYER",
            status="PENDING",
            class_id=resolved_class_id,
            character_name=(payload.character_name or user.display_name).strip(),
            xp_spent=0,
        )
        db.add(member)

    await db.commit()

    # 1:1 Push-Notification an alle Admins der Kampagne
    admin_ids = [m.user_id for m in campaign.members if m.role == "ADMIN" and m.status == "ACTIVE"]
    if admin_ids:
        tokens_result = await db.execute(
            select(UserDevice.fcm_token).where(UserDevice.user_id.in_(admin_ids))
        )
        admin_tokens = [row[0] for row in tokens_result.all()]
        send_direct_token_push(
            admin_tokens,
            title=f"Neue Beitrittsanfrage: {campaign.title}",
            body=f"{member.character_name or user.display_name} möchte deiner Reise-Kampagne beitreten.",
            data={"type": "join_request", "campaign_id": str(campaign.id)},
        )

    # Refresh counts
    members_res = await db.execute(select(CampaignMember).where(CampaignMember.campaign_id == campaign.id))
    all_members = members_res.scalars().all()
    return CampaignSummaryOut(
        id=campaign.id,
        title=campaign.title,
        location=campaign.location,
        description=campaign.description,
        invite_code=campaign.invite_code,
        status=campaign.status,  # type: ignore[arg-type]
        started_at=campaign.started_at,
        my_role=member.role,  # type: ignore[arg-type]
        my_status=member.status,  # type: ignore[arg-type]
        member_count=sum(1 for cm in all_members if cm.status == "ACTIVE"),
        pending_count=sum(1 for cm in all_members if cm.status == "PENDING"),
        created_at=campaign.created_at,
    )


@router.get("/{campaign_id}", response_model=CampaignDetailOut)
async def get_campaign_detail(
    campaign_id: UUID,
    member: CampaignMember = Depends(get_active_membership),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Campaign)
        .options(
            selectinload(Campaign.members).selectinload(CampaignMember.user),
            selectinload(Campaign.members).selectinload(CampaignMember.player_class),
        )
        .where(Campaign.id == campaign_id)
    )
    campaign = result.scalar_one_or_none()
    if not campaign:
        raise HTTPException(status_code=404, detail="Kampagne nicht gefunden.")

    visible_members = [
        m for m in campaign.members
        if m.status == "ACTIVE" or (member.role == "ADMIN" and m.status == "PENDING")
    ]
    visible_members.sort(key=lambda m: (0 if m.status == "PENDING" else 1, -m.total_xp, m.joined_at))

    counts_res = await db.execute(
        select(FeedEvent.user_id, func.count(FeedEvent.id))
        .where(
            FeedEvent.campaign_id == campaign_id,
            FeedEvent.event_type == "quest_completed",
        )
        .group_by(FeedEvent.user_id)
    )
    completed_counts = {uid: int(cnt) for uid, cnt in counts_res.all()}

    from app.api.routes.chapters import serialize_chapters

    chapters_out = await serialize_chapters(db, campaign_id, member.user_id)

    my_loaded = next(m for m in campaign.members if m.user_id == member.user_id)
    return CampaignDetailOut(
        id=campaign.id,
        title=campaign.title,
        location=campaign.location,
        description=campaign.description,
        invite_code=campaign.invite_code,
        status=campaign.status,  # type: ignore[arg-type]
        started_at=campaign.started_at,
        created_by=campaign.created_by,
        created_at=campaign.created_at,
        my_membership=format_member_out(
            my_loaded,
            campaign.status,
            completed_counts.get(my_loaded.user_id, 0),
        ),
        members=[
            format_member_out(m, campaign.status, completed_counts.get(m.user_id, 0))
            for m in visible_members
        ],
        chapters=chapters_out,
    )


@router.patch("/{campaign_id}/me", response_model=CampaignMemberOut)
async def update_my_profile(
    campaign_id: UUID,
    payload: MemberProfileUpdateRequest,
    member: CampaignMember = Depends(get_active_membership),
    db: AsyncSession = Depends(get_db),
):
    campaign = await get_campaign_or_404(campaign_id, db)

    completed_res = await db.execute(
        select(func.count(FeedEvent.id)).where(
            FeedEvent.campaign_id == campaign_id,
            FeedEvent.user_id == member.user_id,
            FeedEvent.event_type == "quest_completed",
        )
    )
    completed_count = int(completed_res.scalar_one())

    if payload.character_name is not None:
        member.character_name = payload.character_name.strip()

    if payload.class_id is not None and payload.class_id != member.class_id:
        pc = await db.get(PlayerClass, payload.class_id)
        if not pc:
            raise HTTPException(status_code=400, detail="Ungültige Spielerklasse.")

        if campaign.status == "COMPLETED":
            raise HTTPException(
                status_code=400,
                detail="Die Reise ist bereits abgeschlossen. Ein Klassenwechsel ist nicht mehr möglich.",
            )

        if not _can_change_class_free(campaign.status, completed_count):
            if member.total_xp < CLASS_CHANGE_XP_COST:
                raise HTTPException(
                    status_code=400,
                    detail=(
                        f"Für einen Klassenwechsel benötigst du mindestens {CLASS_CHANGE_XP_COST} XP "
                        f"(aktuell: {member.total_xp} XP)."
                    ),
                )
            member.xp_spent += CLASS_CHANGE_XP_COST
            member.total_xp = max(0, member.total_xp - CLASS_CHANGE_XP_COST)
            new_tier, _ = get_level_info(member.total_xp)
            member.current_level = new_tier.level

        member.class_id = payload.class_id

    await db.commit()
    res = await db.execute(
        select(CampaignMember)
        .options(selectinload(CampaignMember.user), selectinload(CampaignMember.player_class))
        .where(CampaignMember.campaign_id == campaign_id, CampaignMember.user_id == member.user_id)
    )
    return format_member_out(res.scalar_one(), campaign.status, completed_count)


@router.post("/{campaign_id}/members/{target_user_id}/decision", response_model=CampaignMemberOut)
async def decide_member(
    campaign_id: UUID,
    target_user_id: UUID,
    payload: MemberDecisionRequest,
    _admin: CampaignMember = Depends(require_campaign_admin),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(CampaignMember)
        .options(selectinload(CampaignMember.user), selectinload(CampaignMember.player_class))
        .where(CampaignMember.campaign_id == campaign_id, CampaignMember.user_id == target_user_id)
    )
    target = result.scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=404, detail="Mitglied nicht gefunden.")

    prev_status = target.status
    target.status = payload.status

    if payload.status == "ACTIVE" and prev_status != "ACTIVE":
        db.add(
            FeedEvent(
                campaign_id=campaign_id,
                user_id=target.user_id,
                event_type="member_joined",
                note=f"{target.character_name or target.user.display_name} ist der Gruppe beigetreten!",
            )
        )

    await db.commit()
    await db.refresh(target)

    if payload.status == "ACTIVE":
        send_campaign_topic_push(
            campaign_id,
            title="Neues Gruppenmitglied!",
            body=f"{target.character_name or target.user.display_name} ist jetzt dabei.",
            data={"type": "member_joined", "campaign_id": str(campaign_id)},
        )

    campaign = await get_campaign_or_404(campaign_id, db)
    return format_member_out(target, campaign.status, 0)


@router.delete("/{campaign_id}/members/{target_user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_member(
    campaign_id: UUID,
    target_user_id: UUID,
    admin: CampaignMember = Depends(require_campaign_admin),
    db: AsyncSession = Depends(get_db),
):
    if target_user_id == admin.user_id:
        raise HTTPException(status_code=400, detail="Du kannst dich nicht selbst als Admin entfernen.")
    result = await db.execute(
        select(CampaignMember).where(
            CampaignMember.campaign_id == campaign_id,
            CampaignMember.user_id == target_user_id,
        )
    )
    target = result.scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=404, detail="Mitglied nicht gefunden.")
    await db.delete(target)
    await db.commit()


@router.post("/{campaign_id}/start", response_model=CampaignDetailOut)
async def start_campaign(
    campaign_id: UUID,
    admin: CampaignMember = Depends(require_campaign_admin),
    db: AsyncSession = Depends(get_db),
):
    campaign = await get_campaign_or_404(campaign_id, db)
    if campaign.status == "COMPLETED":
        raise HTTPException(
            status_code=400,
            detail="Eine abgeschlossene Reise kann nicht erneut gestartet werden.",
        )

    if campaign.status == "PLANNED":
        campaign.status = "ACTIVE"
        campaign.started_at = utcnow()

        # Activate first story chapter automatically if campaign uses chapters
        ch_res = await db.execute(
            select(CampaignChapter)
            .where(CampaignChapter.campaign_id == campaign_id)
            .order_by(CampaignChapter.order_index.asc(), CampaignChapter.created_at.asc())
        )
        all_chapters = list(ch_res.scalars().all())
        if all_chapters and not any(c.status in ("ACTIVE", "COMPLETED") for c in all_chapters):
            all_chapters[0].status = "ACTIVE"
            all_chapters[0].started_at = campaign.started_at

        await db.commit()

        send_campaign_topic_push(
            campaign_id,
            title=f"Reise gestartet: {campaign.title} 🚀",
            body="Los geht's! Bis zum Abschluss deiner ersten Quest kannst du deine Klasse noch kostenlos wechseln.",
            data={"type": "campaign_started", "campaign_id": str(campaign_id)},
        )

    return await get_campaign_detail(campaign_id, admin, db)


@router.post("/{campaign_id}/complete", response_model=CampaignDetailOut)
async def complete_campaign(
    campaign_id: UUID,
    admin: CampaignMember = Depends(require_campaign_admin),
    db: AsyncSession = Depends(get_db),
):
    campaign = await get_campaign_or_404(campaign_id, db)
    campaign.status = "COMPLETED"
    await db.commit()
    return await get_campaign_detail(campaign_id, admin, db)
