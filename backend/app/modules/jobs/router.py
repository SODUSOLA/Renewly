"""Run the scheduled jobs over HTTP, for hosts that have no background workers.

Normally Celery Beat triggers these jobs. On a host without workers (e.g. Render's free plan),
point any scheduler at `POST /internal/run-jobs` once an hour with
`Authorization: Bearer <JOBS_TOKEN>`. Every job is safe to run repeatedly: reminders and reports
are claimed before sending, so an extra or overlapping call sends nothing twice.
The endpoint does not exist (404) unless JOBS_TOKEN is set.
"""
import hmac
import logging
from collections.abc import Callable
from dataclasses import asdict
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, Header, HTTPException, status
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import get_db
from app.core.rate_limit import RateLimiter
from app.modules.auth.service import purge_expired_refresh_tokens
from app.modules.reminders.service import run_due_reminders
from app.modules.reports.periodic import run_semiannual_reports

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/internal", include_in_schema=False)

jobs_ip_limit = RateLimiter("run-jobs-ip", limit=30, window_seconds=60)


# func to get the current time (one place to fake in tests)
def _now() -> datetime:
    """Return the current UTC time."""
    return datetime.now(UTC)


# func to check the caller knows the jobs token
def require_jobs_token(authorization: str = Header(default="")) -> None:
    """404 when the feature is off, 401 when the token is wrong (compared in constant time)."""
    token = get_settings().jobs_token
    if not token:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not Found")
    if not hmac.compare_digest(authorization.encode(), f"Bearer {token}".encode()):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Not authenticated")


# func to run every scheduled job once
@router.post("/run-jobs", dependencies=[Depends(jobs_ip_limit), Depends(require_jobs_token)])
def run_jobs(db: Session = Depends(get_db)) -> JSONResponse:
    """Run all jobs and report what each did.

    One failing job does not stop the others. The status is 500 if any job failed, so the
    scheduler can alert.
    """
    now = _now()
    jobs: dict[str, Callable[[], object]] = {
        "reminders": lambda: asdict(run_due_reminders(db, now)),
        "reports": lambda: asdict(run_semiannual_reports(db, now)),
        "purged_refresh_tokens": lambda: purge_expired_refresh_tokens(db),
    }
    results: dict[str, object] = {}
    failed = False
    for name, job in jobs.items():
        try:
            results[name] = job()
        except Exception:  # noqa: BLE001 - keep going; the cause goes to the log
            logger.exception("Scheduled job '%s' failed", name)
            db.rollback()
            results[name] = "failed"
            failed = True
    logger.info("Scheduled jobs finished: %s", results)
    return JSONResponse(results, status_code=500 if failed else 200)
