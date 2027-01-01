from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import create_access_token, verify_google_id_token
from app.models.models import User, UserDevice
from app.schemas.schemas import (
    AuthResponse,
    DevLoginRequest,
    DeviceRegisterRequest,
    GoogleLoginRequest,
    UserOut,
)

router = APIRouter(prefix="/auth", tags=["auth"])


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
    return AuthResponse(access_token=token, user=UserOut.model_validate(user))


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
    return AuthResponse(access_token=token, user=UserOut.model_validate(user))


@router.get("/me", response_model=UserOut)
async def get_me(user: User = Depends(get_current_user)):
    return UserOut.model_validate(user)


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
