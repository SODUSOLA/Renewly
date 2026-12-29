"""Photos of a document (the paper itself), stored in the database.

The database is used because the free host's disk is wiped on every restart. Every upload is
decoded and re-encoded as a JPEG, which proves it really is an image, caps its size and strips
hidden metadata such as the GPS position a phone records. All access goes through the owning
document, so someone else's (or a deleted) document's photos are "not found".
"""
import io
import uuid
import warnings

from PIL import Image, ImageOps, UnidentifiedImageError
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.modules.auth.models import User
from app.modules.documents.models import Attachment
from app.modules.documents.service import get_owned_document

MAX_PER_DOCUMENT = 5
MAX_UPLOAD_BYTES = 8 * 1024 * 1024
MAX_PIXELS = 30_000_000
MAX_SIDE = 2000
ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}


# raised when the photo does not exist on that document
class AttachmentNotFound(Exception):
    """Raised when the photo is not on that (live, owned) document."""


# raised when an upload cannot be accepted
class AttachmentInvalid(Exception):
    """Raised with a message that is safe to show the user."""


# func to turn any accepted upload into a clean, bounded JPEG
def process_image(raw: bytes) -> bytes:
    """Validate the upload and return it re-encoded: upright, at most MAX_SIDE, no metadata."""
    if len(raw) > MAX_UPLOAD_BYTES:
        raise AttachmentInvalid("That image is too large. The limit is 8 MB.")
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(raw)) as image:
                if image.format not in ALLOWED_FORMATS:
                    raise AttachmentInvalid("Use a JPEG, PNG or WebP image.")
                if image.width * image.height > MAX_PIXELS:
                    raise AttachmentInvalid("That image has too many pixels.")
                upright = ImageOps.exif_transpose(image)
                upright.thumbnail((MAX_SIDE, MAX_SIDE))
                rgba = upright.convert("RGBA")
                # JPEG has no transparency: put see-through areas on white, not black.
                flat = Image.new("RGB", rgba.size, "white")
                flat.paste(rgba, mask=rgba.getchannel("A"))
                out = io.BytesIO()
                flat.save(out, "JPEG", quality=82, optimize=True)
                return out.getvalue()
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError, Image.DecompressionBombWarning):
        raise AttachmentInvalid("That file isn't an image we can read.")


# func to make an uploaded file name safe to store and send back
def clean_filename(name: str | None) -> str:
    """Keep a short, plain version of the name, always ending in .jpg."""
    base = (name or "").replace("\\", "/").rsplit("/", 1)[-1]
    stem = base.rsplit(".", 1)[0] if "." in base else base
    stem = "".join(c for c in stem if c.isalnum() or c in " -_").strip()[:100]
    return f"{stem or 'photo'}.jpg"


# func to list a document's photos
def list_attachments(db: Session, user: User, document_id: uuid.UUID) -> list[Attachment]:
    """Details of the photos on a document, oldest first (image bytes are not loaded)."""
    document = get_owned_document(db, user, document_id)
    return list(
        db.scalars(
            select(Attachment).where(Attachment.document_id == document.id).order_by(Attachment.created_at, Attachment.id)
        )
    )


# func to add a photo to a document
def add_attachment(db: Session, user: User, document_id: uuid.UUID, filename: str | None, raw: bytes) -> Attachment:
    """Store a processed copy of the upload. The document row is locked so the limit holds."""
    data = process_image(raw)
    document = get_owned_document(db, user, document_id, lock=True)
    count = db.scalar(select(func.count()).select_from(Attachment).where(Attachment.document_id == document.id))
    if count >= MAX_PER_DOCUMENT:
        db.rollback()
        raise AttachmentInvalid(f"A document can have up to {MAX_PER_DOCUMENT} photos. Remove one first.")
    attachment = Attachment(
        document_id=document.id,
        filename=clean_filename(filename),
        content_type="image/jpeg",
        size_bytes=len(data),
        data=data,
    )
    db.add(attachment)
    db.commit()
    return attachment


# func to find one photo on an owned document
def get_attachment(db: Session, user: User, document_id: uuid.UUID, attachment_id: uuid.UUID) -> Attachment:
    """Return the photo, or raise DocumentNotFound / AttachmentNotFound."""
    document = get_owned_document(db, user, document_id)
    attachment = db.scalar(
        select(Attachment).where(Attachment.id == attachment_id, Attachment.document_id == document.id)
    )
    if attachment is None:
        raise AttachmentNotFound
    return attachment


# func to remove one photo for good
def remove_attachment(db: Session, user: User, document_id: uuid.UUID, attachment_id: uuid.UUID) -> None:
    """Permanently delete a photo."""
    attachment = get_attachment(db, user, document_id, attachment_id)
    db.execute(delete(Attachment).where(Attachment.id == attachment.id))
    db.commit()
