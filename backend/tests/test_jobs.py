"""Tests for POST /internal/run-jobs, the scheduler entry point for hosts without workers."""
from datetime import UTC, date, datetime, timedelta
from types import SimpleNamespace

import pytest
from pydantic import ValidationError

from app.core.config import Settings
from app.modules.jobs import router as jobs
from tests.test_reminders import add_doc, logs

TOKEN = "t" * 40
AUTH = {"Authorization": f"Bearer {TOKEN}"}
NOW = datetime(2026, 10, 8, 12, 0, tzinfo=UTC)


@pytest.fixture
def enabled(monkeypatch):
    """Turn the endpoint on and pin the clock."""
    monkeypatch.setattr(jobs, "get_settings", lambda: SimpleNamespace(jobs_token=TOKEN))
    monkeypatch.setattr(jobs, "_now", lambda: NOW)


def test_the_endpoint_does_not_exist_without_a_token(client):
    assert client.post("/internal/run-jobs", headers=AUTH).status_code == 404


@pytest.mark.parametrize("header", [None, "Bearer wrong", TOKEN, f"Bearer {TOKEN}x"])
def test_a_missing_or_wrong_token_is_rejected(client, enabled, header):
    headers = {"Authorization": header} if header else {}
    assert client.post("/internal/run-jobs", headers=headers).status_code == 401


def test_it_sends_due_reminders_once_however_often_it_is_called(client, ada, enabled):
    add_doc(client, ada, date(2026, 10, 8) + timedelta(days=7))
    first = client.post("/internal/run-jobs", headers=AUTH)
    assert first.status_code == 200
    assert first.json()["reminders"] == {"sent": 1, "failed": 0, "skipped": 0}
    assert set(first.json()) == {"reminders", "reports", "purged_refresh_tokens"}
    second = client.post("/internal/run-jobs", headers=AUTH).json()
    assert second["reminders"] == {"sent": 0, "failed": 0, "skipped": 1}
    assert len(logs()) == 1


def test_one_failing_job_does_not_stop_the_others(client, enabled, monkeypatch):
    def boom(db, now):
        raise RuntimeError("secret detail")

    monkeypatch.setattr(jobs, "run_due_reminders", boom)
    res = client.post("/internal/run-jobs", headers=AUTH)
    assert res.status_code == 500
    assert res.json()["reminders"] == "failed" and res.json()["purged_refresh_tokens"] == 0
    assert "secret detail" not in res.text


def test_it_is_left_out_of_the_public_api_docs(client):
    assert "/internal/run-jobs" not in client.get("/openapi.json").json()["paths"]


def test_a_short_token_is_refused_at_startup():
    with pytest.raises(ValidationError, match="JOBS_TOKEN"):
        Settings(_env_file=None, database_url="x", secret_key="k", jobs_token="short")
