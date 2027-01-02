from contextlib import asynccontextmanager
from html import escape
from pathlib import Path

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import inspect, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.routes import auth, campaigns, chapters, feed, loot, media, quests, rpg, steps
from app.core.config import get_settings
from app.core.database import AsyncSessionLocal, Base, engine, get_db
from app.models.models import Campaign
from app.services.seed import seed_initial_data

settings = get_settings()


def _ensure_schema_migrations(sync_conn) -> None:
    inspector = inspect(sync_conn)
    table_names = set(inspector.get_table_names())
    is_postgres = sync_conn.dialect.name == "postgresql"

    if "users" in table_names:
        user_columns = {col["name"] for col in inspector.get_columns("users")}
        if "default_class_id" not in user_columns:
            sync_conn.execute(text("ALTER TABLE users ADD COLUMN default_class_id VARCHAR(64)"))
        if "personal_loot_template_id" not in user_columns:
            sync_conn.execute(text("ALTER TABLE users ADD COLUMN personal_loot_template_id VARCHAR(96)"))
        if "personal_loot_template_ids" not in user_columns:
            sync_conn.execute(text("ALTER TABLE users ADD COLUMN personal_loot_template_ids TEXT"))
        if "avatar_config" not in user_columns:
            sync_conn.execute(text("ALTER TABLE users ADD COLUMN avatar_config TEXT"))
        if "onboarding_completed" not in user_columns:
            default_false = "FALSE" if is_postgres else "0"
            sync_conn.execute(
                text(f"ALTER TABLE users ADD COLUMN onboarding_completed BOOLEAN NOT NULL DEFAULT {default_false}")
            )

    if "loot_templates" in table_names:
        lt_columns = {col["name"] for col in inspector.get_columns("loot_templates")}
        if "package_id" not in lt_columns:
            sync_conn.execute(text("ALTER TABLE loot_templates ADD COLUMN package_id VARCHAR(64)"))
        if "scope" not in lt_columns:
            sync_conn.execute(
                text("ALTER TABLE loot_templates ADD COLUMN scope VARCHAR(16) NOT NULL DEFAULT 'general'")
            )
        if "location_ref" not in lt_columns:
            sync_conn.execute(text("ALTER TABLE loot_templates ADD COLUMN location_ref VARCHAR(100)"))
        if is_postgres:
            sync_conn.execute(text("ALTER TABLE loot_templates DROP CONSTRAINT IF EXISTS ck_loot_templates_scope"))
            sync_conn.execute(
                text(
                    "ALTER TABLE loot_templates ADD CONSTRAINT ck_loot_templates_scope "
                    "CHECK (scope IN ('general', 'country', 'city', 'place'))"
                )
            )

    if "loot_pool" in table_names:
        loot_columns = {col["name"] for col in inspector.get_columns("loot_pool")}
        if "chapter_id" not in loot_columns:
            uuid_type = "UUID" if is_postgres else "CHAR(32)"
            sync_conn.execute(text(f"ALTER TABLE loot_pool ADD COLUMN chapter_id {uuid_type}"))
        if "template_key" not in loot_columns:
            sync_conn.execute(text("ALTER TABLE loot_pool ADD COLUMN template_key VARCHAR(96)"))
        if "xp_cost" not in loot_columns:
            sync_conn.execute(text("ALTER TABLE loot_pool ADD COLUMN xp_cost INTEGER NOT NULL DEFAULT 250"))
        if "scope" not in loot_columns:
            sync_conn.execute(
                text("ALTER TABLE loot_pool ADD COLUMN scope VARCHAR(16) NOT NULL DEFAULT 'general'")
            )
        if "location_ref" not in loot_columns:
            sync_conn.execute(text("ALTER TABLE loot_pool ADD COLUMN location_ref VARCHAR(100)"))
        if is_postgres:
            sync_conn.execute(text("ALTER TABLE loot_pool DROP CONSTRAINT IF EXISTS ck_loot_pool_scope"))
            sync_conn.execute(
                text(
                    "ALTER TABLE loot_pool ADD CONSTRAINT ck_loot_pool_scope "
                    "CHECK (scope IN ('general', 'country', 'city', 'place'))"
                )
            )

    if "user_inventory" in table_names:
        inv_columns = {col["name"] for col in inspector.get_columns("user_inventory")}
        if "template_key_snapshot" not in inv_columns:
            sync_conn.execute(text("ALTER TABLE user_inventory ADD COLUMN template_key_snapshot VARCHAR(96)"))
        if "source_type" not in inv_columns:
            sync_conn.execute(
                text("ALTER TABLE user_inventory ADD COLUMN source_type VARCHAR(32) NOT NULL DEFAULT 'level_up'")
            )
        if "xp_cost_snapshot" not in inv_columns:
            sync_conn.execute(
                text("ALTER TABLE user_inventory ADD COLUMN xp_cost_snapshot INTEGER NOT NULL DEFAULT 0")
            )

    if "campaigns" in table_names:
        campaign_columns = {col["name"] for col in inspector.get_columns("campaigns")}
        if "location" not in campaign_columns:
            sync_conn.execute(text("ALTER TABLE campaigns ADD COLUMN location VARCHAR(120)"))
        if "started_at" not in campaign_columns:
            col_type = "TIMESTAMP WITH TIME ZONE" if is_postgres else "DATETIME"
            sync_conn.execute(text(f"ALTER TABLE campaigns ADD COLUMN started_at {col_type}"))
        if is_postgres:
            sync_conn.execute(text("ALTER TABLE campaigns DROP CONSTRAINT IF EXISTS ck_campaigns_status"))
            sync_conn.execute(
                text(
                    "ALTER TABLE campaigns ADD CONSTRAINT ck_campaigns_status "
                    "CHECK (status IN ('PLANNED', 'ACTIVE', 'COMPLETED'))"
                )
            )

    if "campaign_members" in table_names:
        member_columns = {col["name"] for col in inspector.get_columns("campaign_members")}
        if "xp_spent" not in member_columns:
            sync_conn.execute(
                text("ALTER TABLE campaign_members ADD COLUMN xp_spent INTEGER NOT NULL DEFAULT 0")
            )

    if "quest_templates" in table_names:
        qt_columns = {col["name"] for col in inspector.get_columns("quest_templates")}
        if "target_count" not in qt_columns:
            sync_conn.execute(
                text("ALTER TABLE quest_templates ADD COLUMN target_count INTEGER NOT NULL DEFAULT 1")
            )
        if "progress_unit" not in qt_columns:
            sync_conn.execute(text("ALTER TABLE quest_templates ADD COLUMN progress_unit VARCHAR(40)"))
        if "step_goal_mode" not in qt_columns:
            sync_conn.execute(text("ALTER TABLE quest_templates ADD COLUMN step_goal_mode VARCHAR(24)"))
        if is_postgres:
            sync_conn.execute(
                text("ALTER TABLE quest_templates DROP CONSTRAINT IF EXISTS ck_quest_templates_step_goal_mode")
            )
            sync_conn.execute(
                text(
                    "ALTER TABLE quest_templates ADD CONSTRAINT ck_quest_templates_step_goal_mode "
                    "CHECK (step_goal_mode IS NULL OR step_goal_mode IN ('daily', 'campaign_total'))"
                )
            )

    if "quests" in table_names:
        q_columns = {col["name"] for col in inspector.get_columns("quests")}
        if "target_count" not in q_columns:
            sync_conn.execute(
                text("ALTER TABLE quests ADD COLUMN target_count INTEGER NOT NULL DEFAULT 1")
            )
        if "progress_unit" not in q_columns:
            sync_conn.execute(text("ALTER TABLE quests ADD COLUMN progress_unit VARCHAR(40)"))
        if "step_goal_mode" not in q_columns:
            sync_conn.execute(text("ALTER TABLE quests ADD COLUMN step_goal_mode VARCHAR(24)"))
        if is_postgres:
            sync_conn.execute(
                text("ALTER TABLE quests DROP CONSTRAINT IF EXISTS ck_quests_step_goal_mode")
            )
            sync_conn.execute(
                text(
                    "ALTER TABLE quests ADD CONSTRAINT ck_quests_step_goal_mode "
                    "CHECK (step_goal_mode IS NULL OR step_goal_mode IN ('daily', 'campaign_total'))"
                )
            )
        if "chapter_id" not in q_columns:
            uuid_type = "UUID" if is_postgres else "CHAR(32)"
            sync_conn.execute(text(f"ALTER TABLE quests ADD COLUMN chapter_id {uuid_type}"))

    if "feed_events" in table_names:
        fe_columns = {col["name"] for col in inspector.get_columns("feed_events")}
        if "chapter_id" not in fe_columns:
            uuid_type = "UUID" if is_postgres else "CHAR(32)"
            sync_conn.execute(text(f"ALTER TABLE feed_events ADD COLUMN chapter_id {uuid_type}"))
        if is_postgres:
            sync_conn.execute(text("ALTER TABLE feed_events DROP CONSTRAINT IF EXISTS ck_feed_events_type"))
            sync_conn.execute(
                text(
                    "ALTER TABLE feed_events ADD CONSTRAINT ck_feed_events_type "
                    "CHECK (event_type IN ('quest_completed', 'level_up', 'loot_redeemed', 'member_joined', 'chapter_completed'))"
                )
            )


@asynccontextmanager
async def lifespan(_app: FastAPI):
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        await conn.run_sync(_ensure_schema_migrations)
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
app.include_router(chapters.router, prefix=api_prefix)
app.include_router(quests.router, prefix=api_prefix)
app.include_router(steps.router, prefix=api_prefix)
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


@app.get("/join/{invite_code}", response_class=HTMLResponse)
async def join_deeplink_landing(
    invite_code: str,
    db: AsyncSession = Depends(get_db),
):
    clean_code = "".join(ch for ch in invite_code.upper() if ch.isalnum())[:6]
    result = await db.execute(select(Campaign).where(Campaign.invite_code == clean_code))
    campaign = result.scalar_one_or_none()

    title_text = escape(campaign.title) if campaign else "Travel Quest RPG"
    location_html = (
        f'<p class="loc">📍 {escape(campaign.location)}</p>'
        if campaign and campaign.location
        else ""
    )
    subtitle = (
        "Du wurdest zu dieser Reise-Challenge eingeladen!"
        if campaign
        else "Nutze den Einladungscode in der Travel Quest RPG App."
    )
    deep_link = f"travelquest://join/{escape(clean_code)}"

    html = f"""<!doctype html>
<html lang="de">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Einladung: {title_text} – Travel Quest RPG</title>
  <style>
    body {{
      margin: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #F6F3EC;
      color: #18222F;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      padding: 20px;
    }}
    .card {{
      width: 100%;
      max-width: 420px;
      background: #FFFFFF;
      border: 1px solid #E2DACB;
      border-radius: 22px;
      padding: 28px 24px;
      box-shadow: 0 12px 32px rgba(24, 34, 47, 0.08);
      text-align: center;
    }}
    .badge {{
      display: inline-block;
      background: #FDECE8;
      color: #C84B31;
      font-weight: 800;
      font-size: 12px;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      padding: 6px 12px;
      border-radius: 999px;
      margin-bottom: 12px;
    }}
    h1 {{
      margin: 0 0 6px;
      font-size: 24px;
      line-height: 1.2;
    }}
    .loc {{
      margin: 0 0 10px;
      font-size: 14px;
      font-weight: 700;
      color: #1F6F5B;
    }}
    .sub {{
      margin: 0 0 20px;
      font-size: 14px;
      color: #5B6777;
      line-height: 1.5;
    }}
    .code-box {{
      background: #F6F3EC;
      border: 1px dashed #C84B31;
      border-radius: 14px;
      padding: 14px;
      margin-bottom: 18px;
    }}
    .code-label {{
      font-size: 11px;
      font-weight: 700;
      color: #5B6777;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      margin-bottom: 4px;
    }}
    .code {{
      font-size: 28px;
      font-weight: 900;
      letter-spacing: 0.18em;
      color: #18222F;
    }}
    .btn {{
      display: block;
      width: 100%;
      box-sizing: border-box;
      text-decoration: none;
      background: #C84B31;
      color: #FFFFFF;
      font-weight: 800;
      font-size: 15px;
      padding: 14px 16px;
      border-radius: 999px;
      border: none;
      cursor: pointer;
      margin-bottom: 10px;
    }}
    .btn-secondary {{
      background: #EFE9DC;
      color: #18222F;
    }}
    .hint {{
      margin-top: 12px;
      font-size: 12px;
      color: #5B6777;
    }}
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">🗺️ Reise-Challenge Einladung</div>
    <h1>{title_text}</h1>
    {location_html}
    <p class="sub">{subtitle}</p>
    <div class="code-box">
      <div class="code-label">Einladungscode</div>
      <div class="code" id="inviteCode">{escape(clean_code)}</div>
    </div>
    <a class="btn" href="{deep_link}">In Travel Quest App öffnen</a>
    <button class="btn btn-secondary" type="button" onclick="copyCode()">Code kopieren</button>
    <p class="hint" id="copyHint">Falls sich die App nicht automatisch öffnet, kopiere den Code und gib ihn in der App unter „Code eingeben“ ein.</p>
  </div>
  <script>
    function copyCode() {{
      const code = document.getElementById('inviteCode').textContent;
      if (navigator.clipboard) {{
        navigator.clipboard.writeText(code).then(function() {{
          document.getElementById('copyHint').textContent = '✓ Code ' + code + ' in die Zwischenablage kopiert!';
        }});
      }}
    }}
    setTimeout(function() {{
      window.location.href = "{deep_link}";
    }}, 350);
  </script>
</body>
</html>"""
    return HTMLResponse(content=html)
