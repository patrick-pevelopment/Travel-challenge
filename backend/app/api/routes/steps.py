from datetime import datetime, timezone
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_active_membership, get_campaign_or_404
from app.core.database import get_db
from app.models.models import CampaignMember, CampaignStepLog, FeedEvent, Quest, QuestProgress, utcnow
from app.schemas.schemas import (
    QuestProgressOut,
    StepDayLogOut,
    StepSummaryOut,
    StepSyncRequest,
    StepSyncResponse,
)

router = APIRouter(prefix="/campaigns/{campaign_id}/steps", tags=["steps"])


def _default_today_date() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


def _ensure_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


async def compute_and_sync_step_progress(
    db: AsyncSession,
    campaign_id: UUID,
    user_id: UUID,
    today_date: Optional[str] = None,
    persist_quest_progress: bool = True,
) -> tuple[StepSummaryOut, list[QuestProgressOut]]:
    """Compute step aggregates for a member and sync QuestProgress for open step quests."""
    campaign = await get_campaign_or_404(campaign_id, db)
    effective_today = today_date or _default_today_date()

    logs_res = await db.execute(
        select(CampaignStepLog)
        .where(
            CampaignStepLog.campaign_id == campaign_id,
            CampaignStepLog.user_id == user_id,
        )
        .order_by(CampaignStepLog.step_date.desc())
    )
    logs = list(logs_res.scalars().all())

    today_steps = 0
    best_day_steps = 0
    total_steps = 0
    last_synced_at: Optional[datetime] = None
    last_source: Optional[str] = None

    for log in logs:
        steps_val = max(0, int(log.steps or 0))
        total_steps += steps_val
        if steps_val > best_day_steps:
            best_day_steps = steps_val
        if log.step_date == effective_today:
            today_steps = steps_val
        if log.synced_at:
            log_ts = _ensure_utc(log.synced_at)
            if last_synced_at is None or log_ts > last_synced_at:
                last_synced_at = log_ts
                last_source = log.source

    # Fetch all step quests in this campaign
    step_quests_res = await db.execute(
        select(Quest).where(
            Quest.campaign_id == campaign_id,
            Quest.step_goal_mode.is_not(None),
        )
    )
    step_quests = list(step_quests_res.scalars().all())

    # Completed step quests for this user
    completed_ids: set[UUID] = set()
    if step_quests:
        comp_res = await db.execute(
            select(FeedEvent.quest_id).where(
                FeedEvent.campaign_id == campaign_id,
                FeedEvent.user_id == user_id,
                FeedEvent.event_type == "quest_completed",
                FeedEvent.quest_id.in_([q.id for q in step_quests]),
            )
        )
        completed_ids = {row[0] for row in comp_res.all() if row[0] is not None}

    # Existing QuestProgress rows
    existing_progress: dict[UUID, QuestProgress] = {}
    if step_quests:
        prog_res = await db.execute(
            select(QuestProgress).where(
                QuestProgress.campaign_id == campaign_id,
                QuestProgress.user_id == user_id,
                QuestProgress.quest_id.in_([q.id for q in step_quests]),
            )
        )
        existing_progress = {p.quest_id: p for p in prog_res.scalars().all()}

    updated_quests: list[QuestProgressOut] = []
    ready_count = 0

    for quest in step_quests:
        target_count = max(1, int(quest.target_count or 1))
        if quest.id in completed_ids:
            continue

        if quest.step_goal_mode == "daily":
            derived_steps = best_day_steps
        else:
            derived_steps = total_steps

        clamped_progress = max(0, min(target_count, derived_steps))
        if clamped_progress >= target_count:
            ready_count += 1

        if persist_quest_progress:
            prog = existing_progress.get(quest.id)
            if prog is None:
                prog = QuestProgress(
                    campaign_id=campaign_id,
                    user_id=user_id,
                    quest_id=quest.id,
                    current_count=clamped_progress,
                )
                db.add(prog)
            elif prog.current_count != clamped_progress:
                prog.current_count = clamped_progress
                prog.updated_at = utcnow()

        updated_quests.append(
            QuestProgressOut(
                quest_id=quest.id,
                current_count=clamped_progress,
                target_count=target_count,
                progress_unit=quest.progress_unit or "Schritte",
                step_goal_mode=quest.step_goal_mode,  # type: ignore[arg-type]
                is_ready_to_complete=clamped_progress >= target_count,
            )
        )

    summary = StepSummaryOut(
        campaign_id=campaign_id,
        campaign_started_at=campaign.started_at,
        today_date=effective_today,
        today_steps=today_steps,
        best_day_steps=best_day_steps,
        total_steps=total_steps,
        last_synced_at=last_synced_at,
        last_source=last_source,  # type: ignore[arg-type]
        daily_logs=[StepDayLogOut.model_validate(log) for log in logs[:30]],
        step_quests_total=len(step_quests),
        step_quests_ready_count=ready_count,
    )
    return summary, updated_quests


@router.get("/summary", response_model=StepSummaryOut)
async def get_step_summary(
    campaign_id: UUID,
    today_date: Optional[str] = Query(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$"),
    member: CampaignMember = Depends(get_active_membership),
    db: AsyncSession = Depends(get_db),
):
    summary, _ = await compute_and_sync_step_progress(
        db=db,
        campaign_id=campaign_id,
        user_id=member.user_id,
        today_date=today_date,
        persist_quest_progress=False,
    )
    return summary


@router.post("/sync", response_model=StepSyncResponse)
async def sync_steps(
    campaign_id: UUID,
    payload: StepSyncRequest,
    member: CampaignMember = Depends(get_active_membership),
    db: AsyncSession = Depends(get_db),
):
    campaign = await get_campaign_or_404(campaign_id, db)
    if campaign.status == "PLANNED":
        raise HTTPException(
            status_code=400,
            detail="Die Reise ist noch in Planung. Der Admin muss die Reise erst starten, bevor Schritte übernommen werden können.",
        )
    if campaign.status == "COMPLETED":
        raise HTTPException(
            status_code=400,
            detail="Diese Reise ist bereits abgeschlossen.",
        )

    # Deduplicate entries by step_date (keep last occurrence in payload)
    entries_by_date = {entry.step_date: entry for entry in payload.entries}
    existing_res = await db.execute(
        select(CampaignStepLog).where(
            CampaignStepLog.campaign_id == campaign_id,
            CampaignStepLog.user_id == member.user_id,
            CampaignStepLog.step_date.in_(list(entries_by_date.keys())),
        )
    )
    existing_by_date = {row.step_date: row for row in existing_res.scalars().all()}

    now = utcnow()
    for step_date, entry in entries_by_date.items():
        existing = existing_by_date.get(step_date)
        if existing is None:
            db.add(
                CampaignStepLog(
                    campaign_id=campaign_id,
                    user_id=member.user_id,
                    step_date=step_date,
                    steps=entry.steps,
                    source=entry.source,
                    synced_at=now,
                )
            )
        else:
            existing.steps = entry.steps
            existing.source = entry.source
            existing.synced_at = now

    await db.flush()

    summary, updated_quests = await compute_and_sync_step_progress(
        db=db,
        campaign_id=campaign_id,
        user_id=member.user_id,
        today_date=payload.today_date,
        persist_quest_progress=True,
    )
    await db.commit()

    return StepSyncResponse(summary=summary, updated_quests=updated_quests)
