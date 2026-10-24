import { useEffect } from "react";
import type { AssumedInputs, BuildingInput } from "../engine/types";
import type { Sources } from "../lib/sources";
import { InputForm } from "./InputForm";

interface Props {
  open: boolean;
  onClose: () => void;
  value: BuildingInput;
  sources: Sources;
  assumed: AssumedInputs;
  onChange: (next: BuildingInput, key: keyof BuildingInput) => void;
}

/** The full form, out of the way: everything the guided steps don't ask. */
export function AnswersDrawer({ open, onClose, ...form }: Props) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    <>
      <div className={`drawer-bg${open ? " open" : ""}`} onClick={onClose} aria-hidden />
      <aside className={`drawer${open ? " open" : ""}`} aria-label="Your answers" aria-hidden={!open} inert={!open}>
        <div className="drawer-head">
          <h2>Your answers</h2>
          <button type="button" className="link" onClick={onClose}>
            Done
          </button>
        </div>
        <p className="small muted">Every change updates your result right away.</p>
        <InputForm {...form} />
      </aside>
    </>
  );
}
