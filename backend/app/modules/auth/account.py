"""A user's own data: download a copy of everything, or delete the account for good.

The export never contains the password hash or login tokens. Deletion removes the user row and
lets the database cascade to vehicles, documents, photos, renewals, logs and tokens.
"""
import json
import zipfile
from datetime import UTC, date, datetime
from decimal import Decimal
from enum import Enum
from tempfile import SpooledTemporaryFile
from typing import IO
from uuid import UUID

from sqlalchemy import delete, inspect, select
from sqlalchemy.orm import Session

from app.core.security import verify_password
from app.modules.auth.models import User
from app.modules.documents.models import Attachment, Document, RenewalHistory
from app.modules.notifications.models import EmailDispatch
from app.modules.reminders.models import ReminderLog
from app.modules.vehicles.models import Vehicle

# Exports bigger than this are built on disk instead of in memory.
_MEMORY_LIMIT = 5 * 1024 * 1024


# raised when the password given to confirm deletion is wrong
class WrongPassword(Exception):
    """Raised when account deletion is not confirmed with the right password."""


# func to turn a database row into plain values
def _row(item: object, *, skip: tuple[str, ...] = ()) -> dict:
    """Every column of `item` except the ones in `skip` (and never unloaded photo bytes)."""
    return {
        column.key: getattr(item, column.key)
        for column in inspect(item).mapper.column_attrs
        if column.key not in skip
    }


# func to make dates, ids and money JSON friendly
def _plain(value: object) -> str:
    """How `json.dumps` writes the types it doesn't know."""
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, Enum):
        return str(value.value)
    if isinstance(value, (UUID, Decimal)):
        return str(value)
    raise TypeError(f"Cannot export {type(value).__name__}")


# func to pack everything the account holds into a zip file
def build_export(db: Session, user: User) -> IO[bytes]:
    """Return a ZIP (positioned at the start) with `data.json` and the photos.

    Deleted documents are included, marked by `deleted_at`, because their details are still stored.
    """
    documents = list(db.scalars(select(Document).where(Document.user_id == user.id).order_by(Document.created_at)))
    ids = [d.id for d in documents]
    renewals = list(db.scalars(select(RenewalHistory).where(RenewalHistory.document_id.in_(ids))))
    reminders = list(db.scalars(select(ReminderLog).where(ReminderLog.document_id.in_(ids))))
    photos = list(db.scalars(select(Attachment).where(Attachment.document_id.in_(ids)).order_by(Attachment.created_at)))
    photo_path = {p.id: f"photos/{p.document_id}/{p.id}.jpg" for p in photos}
    data = {
        "exported_at": datetime.now(UTC),
        "account": _row(user, skip=("password_hash",)),
        "vehicles": [_row(v) for v in db.scalars(select(Vehicle).where(Vehicle.user_id == user.id))],
        "documents": [_row(d) for d in documents],
        "renewals": [_row(r) for r in renewals],
        "reminders_sent": [_row(r, skip=("error",)) for r in reminders],
        "report_emails_sent": [
            _row(e, skip=("error",)) for e in db.scalars(select(EmailDispatch).where(EmailDispatch.user_id == user.id))
        ],
        "photos": [{**_row(p, skip=("data",)), "file": photo_path[p.id]} for p in photos],
    }
    out = SpooledTemporaryFile(max_size=_MEMORY_LIMIT)
    with zipfile.ZipFile(out, "w") as archive:
        archive.writestr("data.json", json.dumps(data, default=_plain, indent=2), compress_type=zipfile.ZIP_DEFLATED)
        for photo in photos:
            # JPEGs don't compress further; one at a time keeps memory low.
            archive.writestr(photo_path[photo.id], photo.data)
            db.expire(photo, ["data"])
    out.seek(0)
    return out


# func to delete an account and everything in it
def delete_account(db: Session, user: User, password: str) -> tuple[str, str]:
    """Permanently delete the account after checking the password.

    Returns `(email, full_name)` so a confirmation can still be sent.
    """
    if not verify_password(password, user.password_hash):
        raise WrongPassword
    contact = (user.email, user.full_name)
    db.execute(delete(User).where(User.id == user.id))
    db.commit()
    return contact
