import { useState } from "react";
import { billEvent, outdoorEvent, radiatorEvent, type UploadEvent } from "../../chat/events";
import type { BuildingInput } from "../../engine/types";
import type { FieldSource } from "../../lib/sources";
import type { BillEvidence, OutdoorEvidence, RadiatorEvidence } from "../../lib/evidence";
import { radiatorPatch, useAnalyze, type BillResult, type OutdoorResult, type RadiatorResult } from "../../lib/uploads";
import type { AnalyzeTask } from "../../shared/aiSchemas";
import { PRIVACY_HINT } from "../flow/Wizard";
import { DropButton, type IconName } from "../ui";

const LOOK: Record<AnalyzeTask, { icon: IconName; title: string; hint: string; accept: string }> = {
  bill: { icon: "bill", title: "Your energy bill", hint: "annual bill, photo or PDF", accept: "image/*,application/pdf" },
  radiator: { icon: "camera", title: "A radiator", hint: "side view with valve and pipes", accept: "image/*" },
  outdoor: { icon: "unit", title: "The outdoor spot", hint: "garden, side wall or flat roof", accept: "image/*" },
};

export interface UploadHandlers {
  input: BuildingInput;
  edit: (patch: Partial<BuildingInput>, source: FieldSource) => void;
  onOutdoor: (o: OutdoorEvidence) => void;
  /** Keep the upload and its reading, so the result can show where answers came from. */
  onBill: (b: BillEvidence) => void;
  onRadiatorUsed: (e: Omit<RadiatorEvidence, "id">) => void;
  /** Marks the matching upload question as done. */
  onDone: (task: AnalyzeTask) => void;
  notify: (note: string, forAgent: string) => void;
}

/** An upload card the agent asked for, inline in the conversation. Reuses the wizard's AI readings and rules. */
export function ChatUpload({ task, ...h }: UploadHandlers & { task: AnalyzeTask }) {
  const ai = useAnalyze(task);
  const [radiator, setRadiator] = useState<{ r: RadiatorResult; preview?: string } | null>(null);
  const [count, setCount] = useState(1);
  const [done, setDone] = useState(false);
  const look = LOOK[task];

  const finish = (e: UploadEvent) => {
    setDone(true);
    h.onDone(task);
    h.notify(e.note, e.forAgent);
  };

  async function onFile(f: File) {
    const out = await ai.run(f);
    if (!out) return;
    if (task === "bill") {
      const e = billEvent(out.result as Parameters<typeof billEvent>[0]);
      h.onBill({
        r: out.result as BillResult,
        fileName: f.name,
        preview: out.previewUrl,
        pdfUrl: f.type === "application/pdf" ? URL.createObjectURL(f) : undefined,
      });
      if (e.patch) h.edit(e.patch, "bill");
      finish(e);
    } else if (task === "outdoor") {
      const r = out.result as OutdoorResult;
      h.onOutdoor({ r, preview: out.previewUrl });
      finish(outdoorEvent(r));
    } else {
      const r = out.result as RadiatorResult;
      if (!r.is_radiator_photo) finish(radiatorEvent(r, 0));
      else setRadiator({ r, preview: out.previewUrl });
    }
  }

  function applyRadiator() {
    if (!radiator) return;
    const patch = radiatorPatch(h.input, radiator.r, count);
    h.edit(patch, "photo");
    h.onRadiatorUsed({ ...radiator, count, usedFor: Object.keys(patch) as (keyof BuildingInput)[] });
    finish(radiatorEvent(radiator.r, count));
    setRadiator(null);
  }

  if (done && task !== "radiator") return null;
  return (
    <div className="chat-upload">
      {radiator ? (
        <div className="read">
          {radiator.preview && <img src={radiator.preview} alt="Your radiator" />}
          <div>
            <b>From your photo:</b> type {radiator.r.radiator_type}, pipe system {radiator.r.pipe_system_guess}.
            <div className="row">
              <label className="small">
                How many radiators like this?{" "}
                <input type="number" min={1} value={count} onChange={(e) => setCount(Math.max(1, Math.round(Number(e.target.value)) || 1))} />
              </label>
              <button type="button" className="btn" onClick={applyRadiator}>
                Use in my result
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          <DropButton icon={look.icon} title={done ? "Another radiator type" : look.title} hint={look.hint} accept={look.accept} capture={task !== "bill"} status={ai.status} onFile={onFile} />
          {!done && <p className="small muted flush">{PRIVACY_HINT}</p>}
        </>
      )}
    </div>
  );
}
