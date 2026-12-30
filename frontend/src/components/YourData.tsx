import { useState, type FormEvent } from "react";
import { ApiError, api } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { ErrorNotice } from "./ErrorNotice";
import { Field } from "./Field";
import { Modal } from "./Modal";

// Settings card: take a copy of your data, or delete the account for good.
export function YourData() {
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<unknown>(null);
  const [deleting, setDeleting] = useState(false);

  // The file needs the login token, so fetch it and hand it to the browser as a download.
  async function download() {
    setDownloading(true);
    setDownloadError(null);
    try {
      const zip = await api<Blob>("/auth/me/export", { as: "blob" });
      const url = URL.createObjectURL(zip);
      const link = document.createElement("a");
      link.href = url;
      link.download = "renewly-data.zip";
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      setDownloadError(error);
    } finally {
      setDownloading(false);
    }
  }

  return (
    <section className="card section-gap" aria-labelledby="data-title">
      <h2 id="data-title">Your data</h2>
      <p className="muted small">Download everything you've saved, including photos, as a ZIP file.</p>
      <ErrorNotice error={downloadError} />
      <div className="actions actions-start">
        <button type="button" className="btn btn-ghost" onClick={download} disabled={downloading}>
          {downloading ? "Preparing…" : "Download my data"}
        </button>
        <button type="button" className="btn btn-ghost btn-danger-text" onClick={() => setDeleting(true)}>
          Delete my account
        </button>
      </div>
      {deleting && <DeleteAccount onClose={() => setDeleting(false)} />}
    </section>
  );
}

// The confirmation dialog: says exactly what goes, and asks for the password again.
function DeleteAccount({ onClose }: { onClose: () => void }) {
  const { deleteAccount } = useAuth();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const wrongPassword = error instanceof ApiError && error.status === 403;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await deleteAccount(password);
    } catch (caught) {
      setError(caught);
      setBusy(false);
    }
  }

  return (
    <Modal title="Delete your account?" onClose={onClose}>
      <p>
        This permanently removes your documents, photos, vehicles, renewal history and reminders. It <strong>cannot be undone</strong>.
      </p>
      <p className="muted small">Want to keep a copy? Cancel and use “Download my data” first.</p>
      <form onSubmit={submit} noValidate>
        <ErrorNotice error={wrongPassword ? null : error} />
        <Field label="Your password" error={wrongPassword ? error.message : undefined}>
          <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <div className="actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-danger" disabled={busy || !password}>
            {busy ? "Deleting…" : "Delete forever"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
