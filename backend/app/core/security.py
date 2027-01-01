from datetime import datetime, timedelta, timezone
from typing import Any
from uuid import UUID

import jwt
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token

from app.core.config import get_settings

ALGORITHM = "HS256"


def create_access_token(user_id: UUID, email: str) -> str:
    settings = get_settings()
    expire = datetime.now(timezone.utc) + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    payload = {
        "sub": str(user_id),
        "email": email,
        "exp": expire,
        "iat": datetime.now(timezone.utc),
    }
    return jwt.encode(payload, settings.SECRET_KEY, algorithm=ALGORITHM)


def decode_access_token(token: str) -> dict[str, Any]:
    settings = get_settings()
    return jwt.decode(token, settings.SECRET_KEY, algorithms=[ALGORITHM])


def verify_google_id_token(token: str) -> dict[str, Any]:
    """Verify a Google ID token issued by Android/Web Google Sign-In."""
    settings = get_settings()
    client_ids = settings.google_client_id_list
    request = google_requests.Request()

    if not client_ids:
        # Still verify signature against Google's public certs
        idinfo = google_id_token.verify_oauth2_token(token, request)
    else:
        last_err: Exception | None = None
        idinfo = None
        for audience in client_ids:
            try:
                idinfo = google_id_token.verify_oauth2_token(token, request, audience=audience)
                break
            except ValueError as exc:
                last_err = exc
        if idinfo is None:
            raise ValueError(f"Invalid Google token audience: {last_err}")

    if idinfo.get("iss") not in ("accounts.google.com", "https://accounts.google.com"):
        raise ValueError("Invalid Google token issuer")
    if not idinfo.get("email"):
        raise ValueError("Google token does not contain an email address")

    return {
        "sub": idinfo.get("sub"),
        "email": idinfo["email"].lower(),
        "display_name": idinfo.get("name") or idinfo["email"].split("@")[0],
        "avatar_url": idinfo.get("picture"),
    }
