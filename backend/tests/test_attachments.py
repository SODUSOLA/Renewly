"""Tests for document photos: validation, limits, privacy and ownership."""
import io
import uuid

import pytest
from PIL import Image
from sqlalchemy import func, select

from app.core.database import SessionLocal
from app.modules.documents import attachments
from app.modules.documents.models import Attachment
from tests.test_reports import new_doc


# func to make image bytes in memory
def image_bytes(fmt="PNG", size=(40, 30), mode="RGB", colour="red", **save) -> bytes:
    """A small generated image in the given format."""
    out = io.BytesIO()
    Image.new(mode, size, colour).save(out, fmt, **save)
    return out.getvalue()


# func to upload a file to a document
def upload(client, headers, doc, data=None, name="licence.png"):
    """POST a photo and return the response."""
    files = {"file": (name, data if data is not None else image_bytes(), "image/png")}
    return client.post(f"/documents/{doc}/attachments", files=files, headers=headers)


# func to count stored photos
def stored() -> int:
    """Rows in the photos table."""
    with SessionLocal() as db:
        return db.scalar(select(func.count()).select_from(Attachment))


def test_upload_list_download_and_delete(client, ada):
    doc = new_doc(client, ada)
    res = upload(client, ada, doc)
    assert res.status_code == 201, res.text
    photo = res.json()
    assert photo["filename"] == "licence.jpg" and photo["size_bytes"] > 0
    assert client.get(f"/documents/{doc}/attachments", headers=ada).json() == [photo]
    url = f"/documents/{doc}/attachments/{photo['id']}"
    got = client.get(f"{url}/file", headers=ada)
    assert got.headers["content-type"] == "image/jpeg" and "no-store" in got.headers["cache-control"]
    assert Image.open(io.BytesIO(got.content)).format == "JPEG"
    assert client.delete(url, headers=ada).status_code == 204
    assert client.get(f"{url}/file", headers=ada).status_code == 404 and stored() == 0


def test_large_images_are_shrunk_and_metadata_is_stripped():
    exif = Image.Exif()
    exif[0x010F] = "SecretCamera"
    out = attachments.process_image(image_bytes("JPEG", size=(4000, 1000), exif=exif))
    result = Image.open(io.BytesIO(out))
    assert result.size == (2000, 500) and not dict(result.getexif()) and b"SecretCamera" not in out


def test_transparency_becomes_white_not_black():
    out = attachments.process_image(image_bytes(mode="RGBA", colour=(0, 0, 0, 0)))
    assert min(Image.open(io.BytesIO(out)).getpixel((5, 5))) > 240


@pytest.mark.parametrize("data", [b"<script>alert(1)</script>", b"%PDF-1.4", b"", image_bytes("GIF")])
def test_things_that_are_not_allowed_images_are_rejected(client, ada, data):
    res = upload(client, ada, new_doc(client, ada), data)
    assert res.status_code == 422 and stored() == 0


def test_size_and_pixel_limits(client, ada, monkeypatch):
    doc = new_doc(client, ada)
    monkeypatch.setattr(attachments, "MAX_UPLOAD_BYTES", 50)
    assert "too large" in upload(client, ada, doc).json()["detail"]
    monkeypatch.setattr(attachments, "MAX_UPLOAD_BYTES", 10**7)
    monkeypatch.setattr(attachments, "MAX_PIXELS", 100)
    assert "too many pixels" in upload(client, ada, doc).json()["detail"]


def test_at_most_five_photos_per_document(client, ada):
    doc = new_doc(client, ada)
    assert [upload(client, ada, doc).status_code for _ in range(6)] == [201] * 5 + [422]
    assert stored() == 5


def test_hostile_file_names_are_cleaned():
    assert attachments.clean_filename("../../etc/passwd") == "passwd.jpg"
    assert attachments.clean_filename('a"b\r\n<c>.png') == "abc.jpg"
    assert attachments.clean_filename(None) == "photo.jpg"


def test_nobody_else_can_see_or_change_a_photo(client, ada, bola):
    doc = new_doc(client, ada)
    photo = upload(client, ada, doc).json()["id"]
    url = f"/documents/{doc}/attachments/{photo}"
    assert client.get(f"/documents/{doc}/attachments", headers=bola).status_code == 404
    assert client.get(f"{url}/file", headers=bola).status_code == 404
    assert upload(client, bola, doc).status_code == 404
    assert client.delete(url, headers=bola).status_code == 404
    assert client.get(f"{url}/file").status_code == 401
    other = new_doc(client, ada, title="Other")
    assert client.get(f"/documents/{other}/attachments/{photo}/file", headers=ada).status_code == 404
    assert client.get(f"/documents/{doc}/attachments/{uuid.uuid4()}/file", headers=ada).status_code == 404


def test_deleting_a_document_permanently_removes_its_photos(client, ada):
    doc = new_doc(client, ada)
    upload(client, ada, doc)
    client.delete(f"/documents/{doc}", headers=ada)
    assert stored() == 0
