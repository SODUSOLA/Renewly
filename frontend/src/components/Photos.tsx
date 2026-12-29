import { useEffect, useState, type ChangeEvent } from "react";
import { useAttachmentFile, useAttachments, useDeletePhoto, useUploadPhoto } from "../api/attachments";
import type { Attachment } from "../api/types";
import { MAX_PHOTOS } from "../lib/images";
import { ConfirmDialog } from "./ConfirmDialog";
import { ErrorNotice } from "./ErrorNotice";
import { Modal } from "./Modal";
import { Spinner } from "./Spinner";

// The photos of a document on its page: add (camera or gallery), view full size, remove.
export function Photos({ documentId }: { documentId: string }) {
  const photos = useAttachments(documentId);
  const upload = useUploadPhoto(documentId);
  const remove = useDeletePhoto(documentId);
  const [viewing, setViewing] = useState<Attachment | null>(null);
  const [deleting, setDeleting] = useState<Attachment | null>(null);
  const count = photos.data?.length ?? 0;

  function pick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = ""; // so the same file can be chosen again after a failure
    if (file) upload.mutate(file);
  }

  return (
    <section className="group" aria-labelledby="photos">
      <h2 id="photos">
        Photos <span className="count">{count}</span>
      </h2>
      <ErrorNotice error={upload.error ?? remove.error ?? photos.error} />
      {photos.isPending ? (
        <Spinner label="Loading photos" />
      ) : (
        <ul className="photo-grid">
          {photos.data?.map((photo) => (
            <li key={photo.id}>
              <button type="button" className="photo-thumb" onClick={() => setViewing(photo)} aria-label={`View ${photo.filename}`}>
                <PhotoImage documentId={documentId} photo={photo} />
              </button>
              <button type="button" className="btn btn-ghost btn-sm btn-danger-text" onClick={() => setDeleting(photo)}>
                Remove
              </button>
            </li>
          ))}
          {count < MAX_PHOTOS && (
            <li>
              <label className="photo-add">
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={pick} disabled={upload.isPending} />
                <span>{upload.isPending ? "Uploading…" : "+ Add photo"}</span>
              </label>
            </li>
          )}
        </ul>
      )}
      <p className="muted small">Keep a picture of the paper itself. Up to {MAX_PHOTOS} per document.</p>

      {viewing && (
        <Modal title={viewing.filename} onClose={() => setViewing(null)}>
          <div className="photo-full">
            <PhotoImage documentId={documentId} photo={viewing} />
          </div>
        </Modal>
      )}
      {deleting && (
        <ConfirmDialog
          title="Remove this photo?"
          message="It will be permanently deleted."
          confirmLabel="Remove"
          busy={remove.isPending}
          onCancel={() => setDeleting(null)}
          onConfirm={() => remove.mutate(deleting.id, { onSettled: () => setDeleting(null) })}
        />
      )}
    </section>
  );
}

// Fetches a photo with the login token and shows it through a temporary local address.
function PhotoImage({ documentId, photo }: { documentId: string; photo: Attachment }) {
  const file = useAttachmentFile(documentId, photo.id);
  const [url, setUrl] = useState<string>();

  useEffect(() => {
    if (!file.data) return;
    const next = URL.createObjectURL(file.data);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file.data]);

  if (file.isError) return <span className="muted small">Couldn't load</span>;
  return url ? <img src={url} alt={photo.filename} /> : <Spinner label="Loading photo" />;
}
