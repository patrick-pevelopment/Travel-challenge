from datetime import datetime, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_active_membership, require_campaign_admin
from app.core.database import get_db
from app.models.models import CampaignMember, FeedEvent, LootPoolItem, UserInventoryItem
from app.schemas.schemas import InventoryItemOut, LootPoolCreateRequest, LootPoolItemOut
from app.services.notifications import send_campaign_topic_push

router = APIRouter(prefix="/campaigns/{campaign_id}/loot", tags=["loot"])


@router.get("/pool", response_model=list[LootPoolItemOut])
async def list_loot_pool(
    campaign_id: UUID,
    _member: CampaignMember = Depends(get_active_membership),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(LootPoolItem)
        .where(LootPoolItem.campaign_id == campaign_id)
        .order_by(LootPoolItem.title)
    )
    return [LootPoolItemOut.model_validate(item) for item in res.scalars().all()]


@router.post("/pool", response_model=LootPoolItemOut, status_code=status.HTTP_201_CREATED)
async def add_loot_pool_item(
    campaign_id: UUID,
    payload: LootPoolCreateRequest,
    _admin: CampaignMember = Depends(require_campaign_admin),
    db: AsyncSession = Depends(get_db),
):
    item = LootPoolItem(
        campaign_id=campaign_id,
        title=payload.title.strip(),
        description=payload.description,
        icon=payload.icon or "🎁",
    )
    db.add(item)
    await db.commit()
    await db.refresh(item)
    return LootPoolItemOut.model_validate(item)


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
    return [InventoryItemOut.model_validate(i) for i in res.scalars().all()]


@router.post("/inventory/{inventory_id}/redeem", response_model=InventoryItemOut)
async def redeem_inventory_item(
    campaign_id: UUID,
    inventory_id: UUID,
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

    char_name = member.character_name or member.user.display_name
    db.add(
        FeedEvent(
            campaign_id=campaign_id,
            user_id=member.user_id,
            event_type="loot_redeemed",
            note=f"{item.loot_icon_snapshot or '🎁'} {item.loot_title_snapshot} eingelöst!",
        )
    )
    await db.commit()
    await db.refresh(item)

    send_campaign_topic_push(
        campaign_id,
        title="🎁 Loot eingelöst!",
        body=f"{char_name} löst „{item.loot_title_snapshot}“ ein!",
        data={"type": "loot_redeemed", "campaign_id": str(campaign_id)},
    )
    return InventoryItemOut.model_validate(item)
