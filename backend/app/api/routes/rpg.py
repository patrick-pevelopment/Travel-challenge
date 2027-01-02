from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.database import get_db
from app.models.models import (
    ClassTypePerk,
    LootPackage,
    LootTemplate,
    PlayerClass,
    QuestPackage,
    QuestTemplate,
    QuestTemplateType,
    QuestType,
)
from app.schemas.schemas import (
    ClassPerkOut,
    LevelTierOut,
    LootPackageOut,
    LootTemplateOut,
    PlayerClassOut,
    QuestPackageOut,
    QuestTemplateOut,
    QuestTypeOut,
)
from app.services.game_rules import LEVEL_TIERS

router = APIRouter(prefix="/rpg", tags=["rpg"])


@router.get("/quest-types", response_model=list[QuestTypeOut])
async def list_quest_types(db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(QuestType).order_by(QuestType.name))
    return [QuestTypeOut.model_validate(qt) for qt in result.scalars().all()]


@router.get("/classes", response_model=list[PlayerClassOut])
async def list_player_classes(db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(PlayerClass)
        .options(selectinload(PlayerClass.perks).selectinload(ClassTypePerk.quest_type))
        .order_by(PlayerClass.name)
    )
    classes = result.scalars().all()
    out: list[PlayerClassOut] = []
    for pc in classes:
        perks = [
            ClassPerkOut(
                quest_type_id=p.quest_type_id,
                quest_type_name=p.quest_type.name if p.quest_type else p.quest_type_id,
                xp_multiplier=float(p.xp_multiplier),
            )
            for p in pc.perks
        ]
        out.append(
            PlayerClassOut(
                id=pc.id,
                name=pc.name,
                description=pc.description,
                icon=pc.icon,
                accent_color=pc.accent_color,
                perks=perks,
            )
        )
    return out


@router.get("/loot-catalog", response_model=list[LootTemplateOut])
async def list_loot_catalog(
    scope: Optional[str] = Query(default=None),
    location_ref: Optional[str] = Query(default=None),
    package_id: Optional[str] = Query(default=None),
    category: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(LootTemplate).order_by(LootTemplate.xp_cost.asc(), LootTemplate.title.asc())
    if scope:
        stmt = stmt.where(LootTemplate.scope == scope)
    if location_ref:
        stmt = stmt.where(LootTemplate.location_ref == location_ref)
    if package_id:
        stmt = stmt.where(LootTemplate.package_id == package_id)
    if category:
        stmt = stmt.where(LootTemplate.category == category)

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
    return [LootTemplateOut.model_validate(item) for item in items]


@router.get("/loot-packages", response_model=list[LootPackageOut])
async def list_all_loot_packages(db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(LootPackage)
        .options(selectinload(LootPackage.templates))
        .order_by(LootPackage.scope, LootPackage.name)
    )
    scope_order = {"general": 0, "country": 1, "city": 2, "place": 3}
    pkgs = sorted(
        result.scalars().all(),
        key=lambda p: (scope_order.get(p.scope, 9), p.name.lower()),
    )
    out: list[LootPackageOut] = []
    for pkg in pkgs:
        sorted_tpls = sorted(pkg.templates, key=lambda t: (t.xp_cost, t.title.lower()))
        templates = [LootTemplateOut.model_validate(tpl) for tpl in sorted_tpls]
        out.append(
            LootPackageOut(
                id=pkg.id,
                name=pkg.name,
                description=pkg.description,
                scope=pkg.scope,  # type: ignore[arg-type]
                location_ref=pkg.location_ref,
                icon=pkg.icon,
                loot_count=len(templates),
                already_imported_count=0,
                templates=templates,
            )
        )
    return out


@router.get("/levels", response_model=list[LevelTierOut])
async def list_level_tiers():
    return [
        LevelTierOut(
            level=t.level,
            min_xp=t.min_xp,
            title=t.title,
            gear_badge=t.gear_badge,
            frame_color=t.frame_color,
        )
        for t in LEVEL_TIERS
    ]


@router.get("/packages", response_model=list[QuestPackageOut])
async def list_all_packages(db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(QuestPackage)
        .options(
            selectinload(QuestPackage.templates)
            .selectinload(QuestTemplate.assigned_types)
            .selectinload(QuestTemplateType.quest_type)
        )
        .order_by(QuestPackage.scope, QuestPackage.name)
    )
    out: list[QuestPackageOut] = []
    for pkg in result.scalars().all():
        templates = [
            QuestTemplateOut(
                id=tpl.id,
                package_id=tpl.package_id,
                title=tpl.title,
                description=tpl.description,
                scope=tpl.scope,  # type: ignore[arg-type]
                location_ref=tpl.location_ref,
                base_xp=tpl.base_xp,
                max_claims=tpl.max_claims,
                is_coop=tpl.is_coop,
                target_count=tpl.target_count,
                progress_unit=tpl.progress_unit,
                types=[
                    QuestTypeOut.model_validate(t.quest_type)
                    for t in tpl.assigned_types
                    if t.quest_type is not None
                ],
            )
            for tpl in pkg.templates
        ]
        out.append(
            QuestPackageOut(
                id=pkg.id,
                name=pkg.name,
                description=pkg.description,
                scope=pkg.scope,  # type: ignore[arg-type]
                location_ref=pkg.location_ref,
                icon=pkg.icon,
                quest_count=len(templates),
                already_imported_count=0,
                templates=templates,
            )
        )
    return out
