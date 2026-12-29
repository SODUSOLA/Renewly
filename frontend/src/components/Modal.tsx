import { useEffect, useId, useRef, useState, type ReactNode, type SyntheticEvent } from "react";

// Buttons that change what a form holds without firing an input event: calendar days, removable chips.
const EDITING_BUTTONS = "[aria-pressed], .chip button, [data-edits]";

// An accessible dialog: closes on Escape or backdrop click, moves focus inside
// when it opens and puts it back where it was when it closes. Once something has been
// typed or picked, closing by accident (backdrop, Escape, ✕) asks first. A form's own
// Cancel button is deliberate and closes straight away.
export function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const [asking, setAsking] = useState(false);
  const edited = useRef(false);

  function requestClose() {
    if (edited.current) setAsking(true);
    else onClose();
  }
  // The key listener is set up once, so it reaches the current handlers through a ref.
  const escape = useRef(() => {});
  escape.current = () => (asking ? setAsking(false) : requestClose());

  function markEdited() {
    edited.current = true;
  }
  function markIfEditingButton(event: SyntheticEvent) {
    if ((event.target as HTMLElement).closest(EDITING_BUTTONS)) markEdited();
  }

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const first = panel.current?.querySelector<HTMLElement>("input, select, textarea, button:not(.modal-close)");
    (first ?? panel.current)?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") escape.current();
    };
    document.addEventListener("keydown", onKey);
    document.body.classList.add("modal-open");
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.classList.remove("modal-open");
      previous?.focus();
    };
    // Run once per open, so re-renders never steal focus.
  }, []);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && requestClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} ref={panel}>
        <div className="modal-header">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="btn btn-ghost btn-sm modal-close" onClick={requestClose} aria-label="Close">
            ✕
          </button>
        </div>
        {asking && (
          <div className="modal-discard" role="alert">
            <span>Discard what you've entered?</span>
            <button type="button" className="btn btn-ghost btn-sm" autoFocus onClick={() => setAsking(false)}>
              Keep editing
            </button>
            <button type="button" className="btn btn-danger btn-sm" onClick={onClose}>
              Discard
            </button>
          </div>
        )}
        <div className="modal-body" onInput={markEdited} onChange={markEdited} onClickCapture={markIfEditingButton}>
          {children}
        </div>
      </div>
    </div>
  );
}
