from __future__ import annotations

import logging
import time
from dataclasses import dataclass

import httpx

from app.core.config import Settings

logger = logging.getLogger(__name__)

EXPO_GRAPHQL_URL = "https://api.expo.dev/graphql"

VIEW_BUILDS_ON_APP_QUERY = """
query ViewBuildsOnApp($appId: String!, $limit: Int!, $filter: BuildFilter) {
  app {
    byId(appId: $appId) {
      id
      builds(offset: 0, limit: $limit, filter: $filter) {
        id
        status
        platform
        buildProfile
        channel
        appVersion
        completedAt
        artifacts {
          applicationArchiveUrl
          buildUrl
        }
      }
    }
  }
}
"""


@dataclass(frozen=True)
class AppDownloadTarget:
    mode: str  # "dev" | "store"
    platform: str  # "android" | "ios"
    url: str | None
    source: str  # "eas_api" | "fallback_apk" | "store" | "unavailable"
    build_id: str | None = None
    app_version: str | None = None
    build_profile: str | None = None
    channel: str | None = None
    completed_at: str | None = None


# Cache key: (project_id, build_profile, channel) -> (expires_at_monotonic, target)
_eas_build_cache: dict[tuple[str, str, str], tuple[float, AppDownloadTarget | None]] = {}


def clear_download_cache() -> None:
    _eas_build_cache.clear()


async def _query_eas_builds(
    *,
    expo_token: str,
    project_id: str,
    build_profile: str,
    channel: str,
) -> list[dict]:
    build_filter: dict[str, str] = {
        "platform": "ANDROID",
        "status": "FINISHED",
    }
    if build_profile:
        build_filter["buildProfile"] = build_profile
    if channel:
        build_filter["channel"] = channel

    payload = {
        "query": VIEW_BUILDS_ON_APP_QUERY,
        "variables": {
            "appId": project_id,
            "limit": 5,
            "filter": build_filter,
        },
    }
    headers = {
        "Authorization": f"Bearer {expo_token}",
        "Content-Type": "application/json",
    }

    async with httpx.AsyncClient(timeout=8.0) as client:
        response = await client.post(EXPO_GRAPHQL_URL, json=payload, headers=headers)
        response.raise_for_status()
        body = response.json()

    errors = body.get("errors")
    if errors:
        raise RuntimeError(f"Expo GraphQL error: {errors[0].get('message', errors)}")

    builds = (((body.get("data") or {}).get("app") or {}).get("byId") or {}).get("builds") or []
    return [b for b in builds if isinstance(b, dict)]


def _extract_apk_target(builds: list[dict]) -> AppDownloadTarget | None:
    for build in builds:
        artifacts = build.get("artifacts") or {}
        url = artifacts.get("applicationArchiveUrl") or artifacts.get("buildUrl")
        if url:
            return AppDownloadTarget(
                mode="dev",
                platform="android",
                url=str(url),
                source="eas_api",
                build_id=build.get("id"),
                app_version=build.get("appVersion"),
                build_profile=build.get("buildProfile"),
                channel=build.get("channel"),
                completed_at=build.get("completedAt"),
            )
    return None


async def resolve_latest_eas_android_build(
    settings: Settings,
    *,
    force_refresh: bool = False,
) -> AppDownloadTarget | None:
    token = settings.EXPO_TOKEN.strip()
    project_id = settings.EXPO_PROJECT_ID.strip()
    if not token or not project_id:
        return None

    profile = settings.EXPO_ANDROID_BUILD_PROFILE.strip()
    channel = settings.EXPO_ANDROID_BUILD_CHANNEL.strip()
    cache_key = (project_id, profile, channel)
    now = time.monotonic()

    cached = _eas_build_cache.get(cache_key)
    if cached and not force_refresh and now < cached[0]:
        return cached[1]

    try:
        builds = await _query_eas_builds(
            expo_token=token,
            project_id=project_id,
            build_profile=profile,
            channel=channel,
        )
        target = _extract_apk_target(builds)

        # Fallback: falls für den spezifischen Channel noch kein Build existiert,
        # nochmals nur nach buildProfile suchen.
        if target is None and channel:
            builds_by_profile = await _query_eas_builds(
                expo_token=token,
                project_id=project_id,
                build_profile=profile,
                channel="",
            )
            target = _extract_apk_target(builds_by_profile)

        ttl = max(30, int(settings.EXPO_BUILD_CACHE_TTL_SECONDS))
        _eas_build_cache[cache_key] = (now + ttl, target)
        return target
    except Exception as exc:
        logger.warning("Konnte neuesten EAS Android-Build nicht abrufen: %s", exc)
        # Bei temporärem EAS-Fehler lieber abgelaufenen Cache-Wert nutzen, falls vorhanden.
        if cached and cached[1] is not None:
            return cached[1]
        return None


async def resolve_android_download(
    settings: Settings,
    *,
    force_refresh: bool = False,
) -> AppDownloadTarget:
    mode = settings.APP_DOWNLOAD_MODE.strip().lower()
    if mode == "store":
        store_url = settings.ANDROID_STORE_URL.strip()
        if store_url:
            return AppDownloadTarget(
                mode="store",
                platform="android",
                url=store_url,
                source="store",
            )
        return AppDownloadTarget(
            mode="store",
            platform="android",
            url=None,
            source="unavailable",
        )

    eas_target = await resolve_latest_eas_android_build(settings, force_refresh=force_refresh)
    if eas_target is not None:
        return eas_target

    fallback_url = settings.ANDROID_APK_FALLBACK_URL.strip()
    if fallback_url:
        return AppDownloadTarget(
            mode="dev",
            platform="android",
            url=fallback_url,
            source="fallback_apk",
            build_profile=settings.EXPO_ANDROID_BUILD_PROFILE.strip() or None,
            channel=settings.EXPO_ANDROID_BUILD_CHANNEL.strip() or None,
        )

    return AppDownloadTarget(
        mode="dev",
        platform="android",
        url=None,
        source="unavailable",
        build_profile=settings.EXPO_ANDROID_BUILD_PROFILE.strip() or None,
        channel=settings.EXPO_ANDROID_BUILD_CHANNEL.strip() or None,
    )


def resolve_ios_download(settings: Settings) -> AppDownloadTarget:
    mode = settings.APP_DOWNLOAD_MODE.strip().lower()
    resolved_mode = "store" if mode == "store" else "dev"
    ios_url = settings.IOS_STORE_URL.strip()
    if ios_url:
        return AppDownloadTarget(
            mode=resolved_mode,
            platform="ios",
            url=ios_url,
            source="store",
        )
    return AppDownloadTarget(
        mode=resolved_mode,
        platform="ios",
        url=None,
        source="unavailable",
    )
