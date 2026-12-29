"""HTTP endpoints for document photos."""
import uuid

from fastapi import APIRouter, Depends, File, HTTPException, Response, UploadFile, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.rate_limit import RateLimiter
from app.modules.auth.dependencies import get_current_user
from app.modules.auth.models import User
from app.modules.documents import attachments as service
from app.modules.documents.models import Attachment
from app.modules.documents.schemas import AttachmentRead
from app.modules.documents.service import DocumentNotFound

router = APIRouter(
    prefix="/documents/{document_id}/attachments",
    tags=["documents"],
    dependencies=[Depends(get_current_user)],
)

upload_limit = RateLimiter("upload-ip", limit=30, window_seconds=60)


# func to turn a domain error into an HTTP error
def _http_error(error: Exception) -> HTTPException:
    """404 for missing things, 422 (with the reason) for a rejected upload."""
    if isinstance(error, service.AttachmentInvalid):
        return HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(error))
    what = "Photo" if isinstance(error, service.AttachmentNotFound) else "Document"
    return HTTPException(status.HTTP_404_NOT_FOUND, f"{what} not found")


_ERRORS = (DocumentNotFound, service.AttachmentNotFound, service.AttachmentInvalid)


# func to list a document's photos
@router.get("", response_model=list[AttachmentRead])
def list_photos(
    document_id: uuid.UUID, db: Session = Depends(get_db), user: User = Depends(get_current_user)
) -> list[Attachment]:
    """List the photos on a document."""
    try:
        return service.list_attachments(db, user, document_id)
    except _ERRORS as error:
        raise _http_error(error)


# func to upload a photo
@router.post(
    "", response_model=AttachmentRead, status_code=status.HTTP_201_CREATED, dependencies=[Depends(upload_limit)]
)
def upload_photo(
    document_id: uuid.UUID,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Attachment:
    """Add a JPEG, PNG or WebP photo (8 MB at most, 5 per document)."""
    raw = file.file.read(service.MAX_UPLOAD_BYTES + 1)
    try:
        return service.add_attachment(db, user, document_id, file.filename, raw)
    except _ERRORS as error:
        raise _http_error(error)


# func to send one photo's bytes
@router.get("/{attachment_id}/file")
def download_photo(
    document_id: uuid.UUID,
    attachment_id: uuid.UUID,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Response:
    """The image itself. It is private, so it is never cached by proxies or the browser."""
    try:
        attachment = service.get_attachment(db, user, document_id, attachment_id)
    except _ERRORS as error:
        raise _http_error(error)
    return Response(
        attachment.data,
        media_type=attachment.content_type,
        headers={
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
            "Content-Disposition": "inline",
        },
    )


# func to delete a photo
@router.delete("/{attachment_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_photo(
    document_id: uuid.UUID,
    attachment_id: uuid.UUID,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Response:
    """Permanently delete a photo."""
    try:
        service.remove_attachment(db, user, document_id, attachment_id)
    except _ERRORS as error:
        raise _http_error(error)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
