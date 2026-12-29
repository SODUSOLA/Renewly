import type { ChangeEvent } from "react";
import { MAX_PHOTOS } from "../lib/images";

// Choosing photos while adding a new document; they are uploaded right after it is saved.
export function PhotoPicker({ files, onChange }: { files: File[]; onChange: (files: File[]) => void }) {
  function pick(event: ChangeEvent<HTMLInputElement>) {
    const chosen = Array.from(event.target.files ?? []);
    event.target.value = "";
    onChange([...files, ...chosen].slice(0, MAX_PHOTOS));
  }

  return (
    <fieldset>
      <legend>Photos (optional)</legend>
      {files.length > 0 && (
        <ul className="chips">
          {files.map((file, index) => (
            <li key={`${file.name}-${index}`} className="chip">
              <span>{file.name}</span>
              <button type="button" aria-label={`Don't upload ${file.name}`} onClick={() => onChange(files.filter((_, i) => i !== index))}>
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
      {files.length < MAX_PHOTOS && (
        <label className="photo-add photo-add-wide">
          <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={pick} />
          <span>+ Add a picture of the document</span>
        </label>
      )}
    </fieldset>
  );
}
