import json
import logging
from typing import Iterable, Optional
from uuid import UUID

from app.core.config import get_settings

logger = logging.getLogger(__name__)
_firebase_initialized = False


def _ensure_firebase() -> bool:
    global _firebase_initialized
    settings = get_settings()
    if not settings.FCM_ENABLED:
        return False
    if _firebase_initialized:
        return True
    try:
        import firebase_admin
        from firebase_admin import credentials

        if not firebase_admin._apps:
            if settings.FIREBASE_CREDENTIALS_JSON:
                cred_dict = json.loads(settings.FIREBASE_CREDENTIALS_JSON)
                cred = credentials.Certificate(cred_dict)
                firebase_admin.initialize_app(cred)
            else:
                firebase_admin.initialize_app()
        _firebase_initialized = True
        return True
    except Exception as exc:
        logger.warning("Firebase FCM initialization skipped: %s", exc)
        return False


def send_campaign_topic_push(
    campaign_id: UUID,
    title: str,
    body: str,
    data: Optional[dict[str, str]] = None,
) -> None:
    """Topic-based push for group events (campaign_<id>)."""
    if not _ensure_firebase():
        return
    try:
        from firebase_admin import messaging

        msg = messaging.Message(
            notification=messaging.Notification(title=title, body=body),
            data=data or {},
            topic=f"campaign_{campaign_id}",
        )
        messaging.send(msg)
    except Exception as exc:
        logger.warning("Failed to send campaign topic push: %s", exc)


def send_direct_token_push(
    tokens: Iterable[str],
    title: str,
    body: str,
    data: Optional[dict[str, str]] = None,
) -> None:
    """1:1 token push (e.g. Admin-Gatekeeping when a new player requests to join)."""
    token_list = [t for t in tokens if t]
    if not token_list or not _ensure_firebase():
        return
    try:
        from firebase_admin import messaging

        msg = messaging.MulticastMessage(
            notification=messaging.Notification(title=title, body=body),
            data=data or {},
            tokens=token_list,
        )
        messaging.send_each_for_multicast(msg)
    except Exception as exc:
        logger.warning("Failed to send direct FCM push: %s", exc)
