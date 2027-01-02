from datetime import datetime, timezone
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Body, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import get_active_membership, get_campaign_or_404, require_campaign_admin
from app.api.routes.auth import get_user_personal_loot_ids
from app.api.routes.campaigns import (
    import_loot_packages_into_campaign,
    import_loot_templates_into_campaign,
)
from app.core.database import get_db
from app.models.models import (
    CampaignMember,
    FeedEvent,
    LootPackage,
    LootPoolItem,
    LootTemplate,
    UserInventoryItem,
)
from app.schemas.schemas import (
    AvailableLootOut,
    ImportLootPackagesRequest,
    ImportLootRequest,
    ImportLootResponse,
    InventoryItemOut,
    LootOverviewOut,
    LootPackageOut,
    LootPoolCreateRequest,
    LootPoolItemOut,
    LootPurchaseRequest,
    LootPurchaseResponse,
    LootRedeemRequest,
    LootRedemptionUpdateRequest,
    LootTemplateOut,
)
from app.services.game_rules import get_level_info
from app.services.notifications import send_campaign_topic_push

router = APIRouter(prefix="/campaigns/{campaign_id}/loot", tags=["loot"])


async def _serialize_inventory_items(
    db: AsyncSession,
    campaign_id: UUID,
    items: list[UserInventoryItem],
    current_user_id: UUID,
) -> list[InventoryItemOut]:
    if not items:
        return []

    item_ids = [i.id for i in items if i.is_redeemed]
    events_by_item_id: dict[UUID, FeedEvent] = {}
    if item_ids:
        ev_res = await db.execute(
            select(FeedEvent)
            .where(
                FeedEvent.campaign_id == campaign_id,
                FeedEvent.event_type == "loot_redeemed",
                FeedEvent.inventory_item_id.in_(item_ids),
            )
            .order_by(FeedEvent.synced_at.desc())
        )
        for ev in ev_res.scalars().all():
            if ev.inventory_item_id and ev.inventory_item_id not in events_by_item_id:
                events_by_item_id[ev.inventory_item_id] = ev

    out: list[InventoryItemOut] = []
    for item in items:
        ev = events_by_item_id.get(item.id)
        base = InventoryItemOut.model_validate(item)
        if ev is not None:
            base.redemption_event_id = ev.id
            base.redemption_note = ev.note
            base.redemption_polaroid_url = ev.polaroid_url
            base.redemption_original_local_uri = (
                ev.original_local_uri if ev.user_id == current_user_id else None
            )
        out.append(base)
    return out


@router.get("/packages", response_model=list[LootPackageOut])
async def list_campaign_loot_packages(
    campaign_id: UUID,
    _member: CampaignMember = Depends(get_active_membership),
    db: AsyncSession = Depends(get_db),
):
    existing_keys_res = await db.execute(
        select(LootPoolItem.template_key).where(
            LootPoolItem.campaign_id == campaign_id,
            LootPoolItem.template_key.is_not(None),
        )
    )
    existing_keys = {row[0] for row in existing_keys_res.all()}

    pkgs_res = await db.execute(
        select(LootPackage)
        .options(selectinload(LootPackage.templates))
        .order_by(LootPackage.scope, LootPackage.name)
    )
    scope_order = {"general": 0, "country": 1, "city": 2, "place": 3}
    pkgs = sorted(
        pkgs_res.scalars().all(),
        key=lambda p: (scope_order.get(p.scope, 9), p.name.lower()),
    )
    out: list[LootPackageOut] = []
    for pkg in pkgs:
        sorted_tpls = sorted(pkg.templates, key=lambda t: (t.xp_cost, t.title.lower()))
        already = sum(1 for t in sorted_tpls if t.id in existing_keys)
        out.append(
            LootPackageOut(
                id=pkg.id,
                name=pkg.name,
                description=pkg.description,
                scope=pkg.scope,  # type: ignore[arg-type]
                location_ref=pkg.location_ref,
                icon=pkg.icon,
                loot_count=len(sorted_tpls),
                already_imported_count=already,
                templates=[LootTemplateOut.model_validate(t) for t in sorted_tpls],
            )
        )
    return out


@router.post("/packages/import", response_model=ImportLootResponse)
async def import_campaign_loot_packages(
    campaign_id: UUID,
    payload: ImportLootPackagesRequest,
    _admin: CampaignMember = Depends(require_campaign_admin),
    db: AsyncSession = Depends(get_db),
):
    imported_items, skipped = await import_loot_packages_into_campaign(
        db, campaign_id, payload.package_ids
    )
    serialized_items = [LootPoolItemOut.model_validate(item) for item in imported_items]
    await db.commit()
    return ImportLootResponse(
        imported_count=len(serialized_items),
        skipped_duplicates=skipped,
        imported_items=serialized_items,
    )


@router.get("/pool", response_model=list[LootPoolItemOut])
async def list_loot_pool(
    campaign_id: UUID,
    scope: Optional[str] = Query(default=None),
    location_ref: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    _member: CampaignMember = Depends(get_active_membership),
    db: AsyncSession = Depends(get_db),
):
    stmt = (
        select(LootPoolItem)
        .where(LootPoolItem.campaign_id == campaign_id)
        .order_by(LootPoolItem.xp_cost.asc(), LootPoolItem.title.asc())
    )
    if scope:
        stmt = stmt.where(LootPoolItem.scope == scope)
    if location_ref:
        stmt = stmt.where(LootPoolItem.location_ref == location_ref)

    items = list((await db.execute(stmt)).scalars().all())
    if search and search.strip():
        q = search.strip().lower()
        items = [
            item
            for item in items
            if q in item.title.lower()
            or q in (item.description or "").lower()
            or q in (item.location_ref or "").lower()
        ]
    return [LootPoolItemOut.model_validate(item) for item in items]


@router.post("/pool", response_model=LootPoolItemOut, status_code=status.HTTP_201_CREATED)
async def add_loot_pool_item(
    campaign_id: UUID,
    payload: LootPoolCreateRequest,
    _admin: CampaignMember = Depends(require_campaign_admin),
    db: AsyncSession = Depends(get_db),
):
    resolved_location = (
        payload.location_ref.strip()
        if payload.location_ref and payload.location_ref.strip()
        else ("Allgemein" if payload.scope == "general" else None)
    )
    item = LootPoolItem(
        campaign_id=campaign_id,
        title=payload.title.strip(),
        description=payload.description,
        icon=payload.icon or "🎁",
        xp_cost=payload.xp_cost,
        scope=payload.scope,
        location_ref=resolved_location,
    )
    db.add(item)
    await db.commit()
    await db.refresh(item)
    return LootPoolItemOut.model_validate(item)


@router.post("/pool/import", response_model=ImportLootResponse)
async def import_loot_pool_templates(
    campaign_id: UUID,
    payload: ImportLootRequest,
    _admin: CampaignMember = Depends(require_campaign_admin),
    db: AsyncSession = Depends(get_db),
):
    imported_items, skipped = await import_loot_templates_into_campaign(
        db, campaign_id, payload.template_ids
    )
    serialized_items = [LootPoolItemOut.model_validate(item) for item in imported_items]
    await db.commit()
    return ImportLootResponse(
        imported_count=len(serialized_items),
        skipped_duplicates=skipped,
        imported_items=serialized_items,
    )


@router.delete("/pool/{loot_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_loot_pool_item(
    campaign_id: UUID,
    loot_id: UUID,
    _admin: CampaignMember = Depends(require_campaign_admin),
    db: AsyncSession = Depends(get_db),
):
    item = await db.get(LootPoolItem, loot_id)
    if not item or item.campaign_id != campaign_id:
        raise HTTPException(status_code=404, detail="Belohnung nicht gefunden.")
    await db.delete(item)
    await db.commit()


@router.get("/overview", response_model=LootOverviewOut)
async def get_loot_overview(
    campaign_id: UUID,
    member: CampaignMember = Depends(get_active_membership),
    db: AsyncSession = Depends(get_db),
):
    pool_res = await db.execute(
        select(LootPoolItem)
        .where(LootPoolItem.campaign_id == campaign_id)
        .order_by(LootPoolItem.xp_cost.asc(), LootPoolItem.title.asc())
    )
    pool_items = list(pool_res.scalars().all())

    inv_res = await db.execute(
        select(UserInventoryItem)
        .where(
            UserInventoryItem.campaign_id == campaign_id,
            UserInventoryItem.user_id == member.user_id,
        )
        .order_by(UserInventoryItem.is_redeemed.asc(), UserInventoryItem.earned_at.desc())
    )
    inventory_items = list(inv_res.scalars().all())

    available_loots: list[AvailableLootOut] = []

    # 1. Personal profile loots (up to 3 configured in user's profile)
    personal_tpl_ids = get_user_personal_loot_ids(member.user)
    if personal_tpl_ids:
        tpl_res = await db.execute(select(LootTemplate).where(LootTemplate.id.in_(personal_tpl_ids)))
        tpl_by_id = {tpl.id: tpl for tpl in tpl_res.scalars().all()}
        for personal_tpl_id in personal_tpl_ids:
            personal_tpl = tpl_by_id.get(personal_tpl_id)
            if not personal_tpl:
                continue
            matched_personal = [
                inv
                for inv in inventory_items
                if inv.source_type == "personal_profile"
                and inv.template_key_snapshot == personal_tpl.id
            ]
            can_afford = member.total_xp >= personal_tpl.xp_cost
            available_loots.append(
                AvailableLootOut(
                    key=f"personal:{personal_tpl.id}",
                    source="personal_profile",
                    loot_pool_id=None,
                    template_key=personal_tpl.id,
                    title=personal_tpl.title,
                    description=personal_tpl.description,
                    icon=personal_tpl.icon or "⭐",
                    xp_cost=personal_tpl.xp_cost,
                    scope=personal_tpl.scope,  # type: ignore[arg-type]
                    location_ref=personal_tpl.location_ref,
                    can_afford=can_afford,
                    missing_xp=max(0, personal_tpl.xp_cost - member.total_xp),
                    acquired_count=len(matched_personal),
                    redeemed_count=sum(1 for i in matched_personal if i.is_redeemed),
                )
            )

    # 2. Campaign loot pool items
    for p in pool_items:
        matched_pool = [
            inv
            for inv in inventory_items
            if inv.loot_id == p.id
            or (
                p.template_key is not None
                and inv.source_type == "campaign_pool"
                and inv.template_key_snapshot == p.template_key
            )
        ]
        can_afford = member.total_xp >= p.xp_cost
        available_loots.append(
            AvailableLootOut(
                key=f"pool:{p.id}",
                source="campaign_pool",
                loot_pool_id=p.id,
                template_key=p.template_key,
                title=p.title,
                description=p.description,
                icon=p.icon or "🎁",
                xp_cost=p.xp_cost,
                scope=p.scope,  # type: ignore[arg-type]
                location_ref=p.location_ref,
                can_afford=can_afford,
                missing_xp=max(0, p.xp_cost - member.total_xp),
                acquired_count=len(matched_pool),
                redeemed_count=sum(1 for i in matched_pool if i.is_redeemed),
            )
        )

    return LootOverviewOut(
        available_xp=member.total_xp,
        total_xp_spent=member.xp_spent,
        available_loots=available_loots,
        inventory=await _serialize_inventory_items(db, campaign_id, inventory_items, member.user_id),
    )


@router.post("/purchase", response_model=LootPurchaseResponse, status_code=status.HTTP_201_CREATED)
async def purchase_loot(
    campaign_id: UUID,
    payload: LootPurchaseRequest,
    member: CampaignMember = Depends(get_active_membership),
    db: AsyncSession = Depends(get_db),
):
    campaign = await get_campaign_or_404(campaign_id, db)
    if campaign.status == "PLANNED":
        raise HTTPException(
            status_code=400,
            detail="Die Reise ist noch in Planung. Loots können erst nach dem Reisestart erworben werden.",
        )
    if campaign.status == "COMPLETED":
        raise HTTPException(
            status_code=400,
            detail="Diese Reise ist bereits abgeschlossen. Loots können nicht mehr erworben werden.",
        )

    loot_id: UUID | None = None
    template_key: str | None = None
    title: str
    description: str | None
    icon: str | None
    xp_cost: int

    if payload.source == "campaign_pool":
        if payload.loot_pool_id is None:
            raise HTTPException(status_code=400, detail="loot_pool_id fehlt.")
        pool_item = await db.get(LootPoolItem, payload.loot_pool_id)
        if not pool_item or pool_item.campaign_id != campaign_id:
            raise HTTPException(status_code=404, detail="Loot nicht im Reise-Pool gefunden.")
        loot_id = pool_item.id
        template_key = pool_item.template_key
        title = pool_item.title
        description = pool_item.description
        icon = pool_item.icon or "🎁"
        xp_cost = pool_item.xp_cost
    else:
        personal_tpl_ids = get_user_personal_loot_ids(member.user)
        if not personal_tpl_ids:
            raise HTTPException(
                status_code=400,
                detail="Du hast noch keine persönlichen Loots in deinem Profil hinterlegt.",
            )
        if payload.template_key:
            if payload.template_key not in personal_tpl_ids:
                raise HTTPException(
                    status_code=400,
                    detail="Dieser Loot ist nicht in deinen persönlichen Profil-Loots hinterlegt.",
                )
            personal_tpl_id = payload.template_key
        else:
            personal_tpl_id = personal_tpl_ids[0]
        personal_tpl = await db.get(LootTemplate, personal_tpl_id)
        if not personal_tpl:
            raise HTTPException(
                status_code=404,
                detail="Dein persönlicher Profil-Loot wurde im Katalog nicht gefunden.",
            )
        template_key = personal_tpl.id
        title = personal_tpl.title
        description = personal_tpl.description
        icon = personal_tpl.icon or "⭐"
        xp_cost = personal_tpl.xp_cost

    if member.total_xp < xp_cost:
        raise HTTPException(
            status_code=400,
            detail=f"Nicht genug XP! Du benötigst {xp_cost} XP (aktuell verfügbar: {member.total_xp} XP).",
        )

    member.xp_spent += xp_cost
    member.total_xp = max(0, member.total_xp - xp_cost)
    new_tier, _ = get_level_info(member.total_xp)
    member.current_level = new_tier.level

    inv = UserInventoryItem(
        campaign_id=campaign_id,
        user_id=member.user_id,
        loot_id=loot_id,
        template_key_snapshot=template_key,
        source_type=payload.source,
        xp_cost_snapshot=xp_cost,
        loot_title_snapshot=title,
        loot_description_snapshot=description,
        loot_icon_snapshot=icon,
    )
    db.add(inv)
    await db.commit()
    await db.refresh(inv)

    return LootPurchaseResponse(
        item=InventoryItemOut.model_validate(inv),
        new_total_xp=member.total_xp,
        new_xp_spent=member.xp_spent,
        new_level=member.current_level,
    )


@router.get("/inventory", response_model=list[InventoryItemOut])
async def list_my_inventory(
    campaign_id: UUID,
    member: CampaignMember = Depends(get_active_membership),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(UserInventoryItem)
        .where(
            UserInventoryItem.campaign_id == campaign_id,
            UserInventoryItem.user_id == member.user_id,
        )
        .order_by(UserInventoryItem.is_redeemed.asc(), UserInventoryItem.earned_at.desc())
    )
    items = list(res.scalars().all())
    return await _serialize_inventory_items(db, campaign_id, items, member.user_id)


@router.post("/inventory/{inventory_id}/redeem", response_model=InventoryItemOut)
async def redeem_inventory_item(
    campaign_id: UUID,
    inventory_id: UUID,
    payload: Optional[LootRedeemRequest] = Body(default=None),
    member: CampaignMember = Depends(get_active_membership),
    db: AsyncSession = Depends(get_db),
):
    item = await db.get(UserInventoryItem, inventory_id)
    if not item or item.campaign_id != campaign_id or item.user_id != member.user_id:
        raise HTTPException(status_code=404, detail="Gutschein nicht im Inventar gefunden.")
    if item.is_redeemed:
        raise HTTPException(status_code=409, detail="Dieser Gutschein wurde bereits eingelöst.")

    item.is_redeemed = True
    item.redeemed_at = datetime.now(timezone.utc)

    cleaned_note = payload.note.strip() if (payload and payload.note and payload.note.strip()) else None
    char_name = member.character_name or member.user.display_name
    db.add(
        FeedEvent(
            campaign_id=campaign_id,
            user_id=member.user_id,
            inventory_item_id=item.id,
            event_type="loot_redeemed",
            note=cleaned_note,
            polaroid_url=payload.polaroid_url if payload else None,
            original_local_uri=payload.original_local_uri if payload else None,
            client_completed_at=payload.client_completed_at if payload else None,
        )
    )
    await db.commit()
    await db.refresh(item)

    send_campaign_topic_push(
        campaign_id,
        title="Loot eingelöst!",
        body=f"{char_name} löst „{item.loot_title_snapshot}“ ein!",
        data={"type": "loot_redeemed", "campaign_id": str(campaign_id)},
    )
    return (await _serialize_inventory_items(db, campaign_id, [item], member.user_id))[0]


@router.patch("/inventory/{inventory_id}/redemption", response_model=InventoryItemOut)
async def update_loot_redemption(
    campaign_id: UUID,
    inventory_id: UUID,
    payload: LootRedemptionUpdateRequest,
    member: CampaignMember = Depends(get_active_membership),
    db: AsyncSession = Depends(get_db),
):
    item = await db.get(UserInventoryItem, inventory_id)
    if not item or item.campaign_id != campaign_id or item.user_id != member.user_id:
        raise HTTPException(status_code=404, detail="Gutschein nicht im Inventar gefunden.")
    if not item.is_redeemed:
        raise HTTPException(status_code=400, detail="Dieser Gutschein wurde noch nicht eingelöst.")

    ev_res = await db.execute(
        select(FeedEvent)
        .where(
            FeedEvent.campaign_id == campaign_id,
            FeedEvent.user_id == member.user_id,
            FeedEvent.event_type == "loot_redeemed",
            FeedEvent.inventory_item_id == item.id,
        )
        .order_by(FeedEvent.synced_at.desc())
    )
    event = ev_res.scalar_one_or_none()

    if event is None:
        event = FeedEvent(
            campaign_id=campaign_id,
            user_id=member.user_id,
            inventory_item_id=item.id,
            event_type="loot_redeemed",
        )
        db.add(event)

    if payload.note is not None:
        event.note = payload.note.strip() or None
    if payload.polaroid_url is not None:
        event.polaroid_url = payload.polaroid_url
    if payload.original_local_uri is not None:
        event.original_local_uri = payload.original_local_uri

    await db.commit()
    await db.refresh(item)
    return (await _serialize_inventory_items(db, campaign_id, [item], member.user_id))[0]
