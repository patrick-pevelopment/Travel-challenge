import io
import uuid
from pathlib import Path

from PIL import Image, ImageOps

from app.core.config import get_settings

MAX_POLAROID_DIM = 1200
JPEG_QUALITY = 75


def compress_polaroid_image(raw_bytes: bytes) -> tuple[bytes, int, int]:
    """
    Ensures every uploaded Polaroid is oriented properly (EXIF),
    resized to max 1200px on the longest edge, and encoded as RGB JPEG (~75%).
    """
    with Image.open(io.BytesIO(raw_bytes)) as img:
        img = ImageOps.exif_transpose(img)
        if img.mode not in ("RGB",):
            img = img.convert("RGB")
        img.thumbnail((MAX_POLAROID_DIM, MAX_POLAROID_DIM), Image.Resampling.LANCZOS)
        width, height = img.size
        buf = io.BytesIO()
        img.save(buf, format="JPEG", quality=JPEG_QUALITY, optimize=True)
        return buf.getvalue(), width, height


def store_polaroid(campaign_id: uuid.UUID, raw_bytes: bytes) -> tuple[str, int, int, int]:
    """Compress and store a Polaroid in GCS or local storage. Returns (url, w, h, size_bytes)."""
    settings = get_settings()
    compressed, width, height = compress_polaroid_image(raw_bytes)
    filename = f"{uuid.uuid4().hex}.jpg"
    object_path = f"polaroids/{campaign_id}/{filename}"

    if settings.resolved_storage_backend == "gcs":
        from google.cloud import storage  # Lazy import so local dev works without GCP creds

        client = storage.Client(project=settings.GCS_PROJECT_ID or None)
        bucket = client.bucket(settings.GCS_BUCKET_NAME)
        blob = bucket.blob(object_path)
        blob.upload_from_string(compressed, content_type="image/jpeg")
        # Return public or signed URL depending on bucket config
        url = f"https://storage.googleapis.com/{settings.GCS_BUCKET_NAME}/{object_path}"
        return url, width, height, len(compressed)

    # Local disk storage
    local_root = Path(settings.LOCAL_STORAGE_DIR) / "media"
    target_path = local_root / object_path
    target_path.parent.mkdir(parents=True, exist_ok=True)
    target_path.write_bytes(compressed)
    base = settings.PUBLIC_BASE_URL.rstrip("/")
    url = f"{base}/media/{object_path}"
    return url, width, height, len(compressed)
