"""Tests for downloading your data and deleting your account."""
import io
import json
import zipfile
from datetime import date

import pytest
from sqlalchemy import func, select

from app.core.database import SessionLocal
from app.core.base import Base
from tests.test_attachments import upload
from tests.test_reminders import NOW, Outbox, run
from tests.test_reports import add_renewal, new_doc
from tests.test_documents import make_vehicle_id

PASSWORD = "correct-horse"


# func to count the rows in every table
def row_counts() -> dict[str, int]:
    """{table name: rows}."""
    with SessionLocal() as db:
        return {t.name: db.scalar(select(func.count()).select_from(t)) for t in Base.metadata.sorted_tables}


# func to give a user one of everything
def fill_account(client, headers) -> str:
    """A vehicle, a document with a photo, a renewal and a sent reminder; returns the document id."""
    car = make_vehicle_id(client, headers, "ABC123")
    doc = new_doc(client, headers, title="Licence", vehicle_id=car, expiry_date="2026-10-15")
    upload(client, headers, doc)
    add_renewal(doc, date(2026, 3, 1), "1500.50")
    run(NOW, Outbox())
    return doc


# func to ask for deletion
def delete(client, headers, password=PASSWORD):
    """POST /auth/me/delete."""
    return client.post("/auth/me/delete", json={"password": password}, headers=headers)


@pytest.fixture
def notices(monkeypatch):
    """Capture deletion confirmation emails."""
    sent = []
    monkeypatch.setattr("app.modules.auth.router.send_account_deleted_email", lambda e, n: sent.append(e))
    return sent


def test_export_holds_everything_of_yours_and_no_secrets(client, ada, bola):
    doc = fill_account(client, ada)
    new_doc(client, bola, title="Someone else's")
    res = client.get("/auth/me/export", headers=ada)
    assert res.status_code == 200 and res.headers["content-type"] == "application/zip"
    assert "renewly-data.zip" in res.headers["content-disposition"]
    archive = zipfile.ZipFile(io.BytesIO(res.content))
    raw = archive.read("data.json").decode()
    data = json.loads(raw)
    assert data["account"]["email"] == "ada@example.com"
    assert [d["title"] for d in data["documents"]] == ["Licence"]
    assert data["renewals"][0]["cost"] == "1500.50" and data["vehicles"][0]["plate_number"] == "ABC123"
    assert len(data["reminders_sent"]) == 1
    assert archive.read(data["photos"][0]["file"]).startswith(b"\xff\xd8")
    assert data["documents"][0]["id"] == doc
    for secret in ("password_hash", "token_hash", "argon2", "Someone else"):
        assert secret not in raw


def test_export_needs_a_login_and_is_rate_limited(client, ada):
    assert client.get("/auth/me/export").status_code == 401
    codes = [client.get("/auth/me/export", headers=ada).status_code for _ in range(6)]
    assert codes == [200] * 5 + [429]


def test_deleting_removes_every_trace_of_one_user_only(client, ada, bola, notices):
    client.post("/auth/forgot-password", json={"email": "ada@example.com"})
    new_doc(client, bola, title="Stays")
    before = row_counts()
    fill_account(client, ada)
    res = delete(client, ada)
    assert res.status_code == 204 and "Max-Age=0" in res.headers["set-cookie"]
    after = row_counts()
    assert after["users"] == 1 and after["documents"] == 1
    for table in ("vehicles", "document_attachments", "renewal_history", "reminder_log", "password_reset_tokens"):
        assert after[table] == 0, table
    assert after["refresh_tokens"] < before["refresh_tokens"]  # ada's are gone, bola's stay
    assert notices == ["ada@example.com"]
    assert client.get("/auth/me", headers=ada).status_code == 401
    assert client.get("/auth/me", headers=bola).status_code == 200
    again = client.post("/auth/login", json={"email": "ada@example.com", "password": PASSWORD})
    assert again.status_code == 401


def test_a_wrong_password_deletes_nothing(client, ada, notices):
    res = delete(client, ada, "not-the-password")
    assert res.status_code == 403 and row_counts()["users"] == 1 and notices == []


def test_password_guessing_is_limited(client, ada):
    codes = [delete(client, ada, "guess-guess").status_code for _ in range(6)]
    assert codes == [403] * 5 + [429]


def test_delete_needs_a_login_and_our_own_origin(client, ada):
    assert delete(client, {}).status_code == 401
    evil = {**ada, "Origin": "https://evil.example"}
    assert delete(client, evil).status_code == 403
    assert row_counts()["users"] == 1
