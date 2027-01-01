from uuid import UUID

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status

from app.api.deps import get_active_membership
from app.models.models import CampaignMember
from app.schemas.schemas import MediaUploadResponse
from app.services.storage import store_polaroid

router = APIRouter(prefix="/campaigns/{campaign_id}/media", tags=["media"])

MAX_UPLOAD_BYTES = 15 * 1024 * 1024  # 15 MB raw upload limit


@router.post("/polaroid", response_model=MediaUploadResponse, status_code=status.HTTP_201_CREATED)
async def upload_polaroid(
    campaign_id: UUID,
    file: UploadFile = File(...),
    _member: CampaignMember = Depends(get_active_membership),
):
    if file.content_type and not file.content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="Nur Bilddateien sind erlaubt.")

    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=400, detail="Leere Bilddatei.")
    if len(raw) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Bild ist zu groß (max. 15 MB).")

    try:
        url, width, height, size_bytes = store_polaroid(campaign_id, raw)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Bild konnte nicht verarbeitet werden: {exc}")

    return MediaUploadResponse(
        polaroid_url=url,
        width=width,
        height=height,
        size_bytes=size_bytes,
    )
