from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.api.routes import auth, campaigns, feed, loot, media, quests, rpg
from app.core.config import get_settings
from app.core.database import AsyncSessionLocal, Base, engine
from app.services.seed import seed_initial_data

settings = get_settings()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    async with AsyncSessionLocal() as session:
        await seed_initial_data(session)
    yield


app = FastAPI(
    title=settings.PROJECT_NAME,
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount local media directory when running with local storage
if settings.resolved_storage_backend == "local":
    media_dir = Path(settings.LOCAL_STORAGE_DIR) / "media"
    media_dir.mkdir(parents=True, exist_ok=True)
    app.mount("/media", StaticFiles(directory=str(media_dir)), name="media")

api_prefix = settings.API_V1_STR
app.include_router(auth.router, prefix=api_prefix)
app.include_router(rpg.router, prefix=api_prefix)
app.include_router(campaigns.router, prefix=api_prefix)
app.include_router(quests.router, prefix=api_prefix)
app.include_router(feed.router, prefix=api_prefix)
app.include_router(loot.router, prefix=api_prefix)
app.include_router(media.router, prefix=api_prefix)


@app.get("/health")
async def health():
    return {
        "status": "ok",
        "service": settings.PROJECT_NAME,
        "environment": settings.ENVIRONMENT,
        "storage": settings.resolved_storage_backend,
    }
