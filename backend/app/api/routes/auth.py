from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import create_access_token, verify_google_id_token
from app.models.models import LootTemplate, PlayerClass, User, UserDevice
from app.schemas.schemas import (
    AuthResponse,
    AvatarConfig,
    DevLoginRequest,
    DeviceRegisterRequest,
    GoogleLoginRequest,
    LootTemplateOut,
    UserOut,
    UserProfileUpdateRequest,
)

router = APIRouter(prefix="/auth", tags=["auth"])


async def _format_user_out(db: AsyncSession, user: User) -> UserOut:
    default_class = await db.get(PlayerClass, user.default_class_id) if user.default_class_id else None
    personal_loot = (
        await db.get(LootTemplate, user.personal_loot_template_id)
        if user.personal_loot_template_id
        else None
    )
    return UserOut(
        id=user.id,
        email=user.email,
        display_name=user.display_name,
        avatar_url=user.avatar_url,
        avatar_config=AvatarConfig.from_json(user.avatar_config),
        default_class_id=user.default_class_id,
        default_class_name=default_class.name if default_class else None,
        default_class_icon=default_class.icon if default_class else None,
        personal_loot_template_id=user.personal_loot_template_id,
        personal_loot=LootTemplateOut.model_validate(personal_loot) if personal_loot else None,
        created_at=user.created_at,
    )


async def _upsert_user(
    db: AsyncSession,
    email: str,
    display_name: str,
    avatar_url: str | None = None,
    google_sub: str | None = None,
) -> User:
    normalized_email = email.strip().lower()
    result = await db.execute(select(User).where(User.email == normalized_email))
    user = result.scalar_one_or_none()
    if user:
        if display_name and not user.display_name:
            user.display_name = display_name
        if avatar_url:
            user.avatar_url = avatar_url
        if google_sub and not user.google_sub:
            user.google_sub = google_sub
    else:
        user = User(
            email=normalized_email,
            display_name=display_name.strip(),
            avatar_url=avatar_url,
            google_sub=google_sub,
        )
        db.add(user)
    await db.commit()
    await db.refresh(user)
    return user


@router.post("/google", response_model=AuthResponse)
async def google_login(payload: GoogleLoginRequest, db: AsyncSession = Depends(get_db)):
    try:
        info = verify_google_id_token(payload.id_token)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Google-Anmeldung fehlgeschlagen: {exc}",
        )

    user = await _upsert_user(
        db=db,
        email=info["email"],
        display_name=info["display_name"],
        avatar_url=info.get("avatar_url"),
        google_sub=info.get("sub"),
    )
    token = create_access_token(user.id, user.email)
    return AuthResponse(access_token=token, user=await _format_user_out(db, user))


@router.post("/dev-login", response_model=AuthResponse)
async def dev_login(payload: DevLoginRequest, db: AsyncSession = Depends(get_db)):
    settings = get_settings()
    if not settings.ALLOW_DEV_LOGIN or settings.ENVIRONMENT == "production":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Dev-Login ist in dieser Umgebung deaktiviert.",
        )

    user = await _upsert_user(
        db=db,
        email=payload.email,
        display_name=payload.display_name,
    )
    token = create_access_token(user.id, user.email)
    return AuthResponse(access_token=token, user=await _format_user_out(db, user))


@router.get("/me", response_model=UserOut)
async def get_me(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await _format_user_out(db, user)


@router.patch("/me", response_model=UserOut)
async def update_me(
    payload: UserProfileUpdateRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if payload.display_name is not None:
        cleaned_name = payload.display_name.strip()
        if not cleaned_name:
            raise HTTPException(status_code=400, detail="Anzeigename darf nicht leer sein.")
        user.display_name = cleaned_name

    if payload.default_class_id is not None:
        pc = await db.get(PlayerClass, payload.default_class_id)
        if not pc:
            raise HTTPException(status_code=400, detail="Ungültige Spielerklasse.")
        user.default_class_id = payload.default_class_id

    if payload.clear_personal_loot:
        user.personal_loot_template_id = None
    elif payload.personal_loot_template_id is not None:
        lt = await db.get(LootTemplate, payload.personal_loot_template_id)
        if not lt:
            raise HTTPException(status_code=400, detail="Ungültiger Loot aus dem Katalog.")
        user.personal_loot_template_id = lt.id

    if payload.avatar_config is not None:
        user.avatar_config = payload.avatar_config.to_json()

    await db.commit()
    await db.refresh(user)
    return await _format_user_out(db, user)


@router.post("/devices", status_code=status.HTTP_204_NO_CONTENT)
async def register_device(
    payload: DeviceRegisterRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(UserDevice).where(UserDevice.fcm_token == payload.fcm_token))
    existing = result.scalar_one_or_none()
    if existing:
        existing.user_id = user.id
        existing.platform = payload.platform
        existing.updated_at = datetime.now(timezone.utc)
    else:
        db.add(
            UserDevice(
                user_id=user.id,
                fcm_token=payload.fcm_token,
                platform=payload.platform,
            )
        )
    await db.commit()
