from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.database import get_db
from app.models.models import ClassTypePerk, PlayerClass, QuestPackage, QuestType
from app.schemas.schemas import (
    ClassPerkOut,
    LevelTierOut,
    PlayerClassOut,
    QuestPackageOut,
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
        select(QuestPackage).options(selectinload(QuestPackage.templates)).order_by(QuestPackage.scope, QuestPackage.name)
    )
    return [
        QuestPackageOut(
            id=pkg.id,
            name=pkg.name,
            description=pkg.description,
            scope=pkg.scope,  # type: ignore[arg-type]
            location_ref=pkg.location_ref,
            icon=pkg.icon,
            quest_count=len(pkg.templates),
            already_imported_count=0,
        )
        for pkg in result.scalars().all()
    ]
