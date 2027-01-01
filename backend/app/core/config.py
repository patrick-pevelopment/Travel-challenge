from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    PROJECT_NAME: str = "Travel Quest RPG Backend"
    ENVIRONMENT: str = "development"
    API_V1_STR: str = "/api/v1"

    SECRET_KEY: str = "dev-secret-key-change-me-in-production-32chars"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24 * 30  # 30 Tage

    DATABASE_URL: str = "sqlite+aiosqlite:///./.local_storage/travel_quest.db"

    GOOGLE_CLIENT_IDS: str = ""
    ALLOW_DEV_LOGIN: bool = True

    STORAGE_BACKEND: str = "auto"  # auto | gcs | local
    GCS_BUCKET_NAME: str = ""
    GCS_PROJECT_ID: str = "talumi-dev"
    LOCAL_STORAGE_DIR: str = ".local_storage"
    PUBLIC_BASE_URL: str = "http://localhost:8000"

    FIREBASE_CREDENTIALS_JSON: str = ""
    FCM_ENABLED: bool = False

    MISTRAL_API_KEY: str = ""

    @property
    def google_client_id_list(self) -> list[str]:
        return [cid.strip() for cid in self.GOOGLE_CLIENT_IDS.split(",") if cid.strip()]

    @property
    def resolved_storage_backend(self) -> str:
        if self.STORAGE_BACKEND == "auto":
            return "gcs" if self.GCS_BUCKET_NAME else "local"
        return self.STORAGE_BACKEND


@lru_cache
def get_settings() -> Settings:
    return Settings()
