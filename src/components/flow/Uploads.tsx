import { useState } from "react";
import type { BuildingInput } from "../../engine/types";
import type { FieldSource } from "../../lib/sources";
import type { BillEvidence, OutdoorEvidence, RadiatorEvidence } from "../../lib/evidence";
import { billPatch, describeBill, radiatorPatch, useAnalyze, usableSize, type RadiatorResult } from "../../lib/uploads";
import { DropButton, Icon } from "../ui";
import { PRIVACY_HINT } from "./Wizard";

type Edit = (patch: Partial<BuildingInput>, source: FieldSource) => void;

/** Bill upload; a trustworthy reading fills consumption and fuel and calls `onApplied`. The file and reading are kept as evidence. */
export function BillUpload(props: { edit: Edit; bill: BillEvidence | null; onBill: (b: BillEvidence) => void; onApplied: () => void; title?: string }) {
  const { status, run } = useAnalyze("bill");
  const applied = props.bill ? billPatch(props.bill.r) : null;

  async function onFile(f: File) {
    const out = await run(f);
    if (!out) return;
    props.onBill({
      r: out.result,
      fileName: f.name,
      preview: out.previewUrl,
      pdfUrl: f.type === "application/pdf" ? URL.createObjectURL(f) : undefined,
    });
    const patch = billPatch(out.result);
    if (patch) {
      props.edit(patch, "bill");
      props.onApplied();
    }
  }

  return (
    <div className="upload">
      <DropButton icon="bill" title={props.title ?? "Upload your yearly bill"} hint="photo or PDF" accept="image/*,application/pdf" status={status} onFile={onFile} />
      {props.bill && (
        <div className={`read${applied ? "" : " warn"}`}>
          <Icon name={applied ? "check" : "question"} />
          <div>
            <b>{applied ? "Read from your bill:" : "We couldn't use this reading as is:"}</b> {describeBill(props.bill.r)}
            {!applied && <div className="small muted">Please type in your yearly consumption instead.</div>}
          </div>
        </div>
      )}
      <p className="small muted">{PRIVACY_HINT}</p>
    </div>
  );
}

/** One photo per radiator type; each reading is added with how many radiators of that type there are. */
export function RadiatorUpload(props: {
  input: BuildingInput;
  edit: Edit;
  /** Photos already used in the result, shown so it's clear they were saved. */
  saved?: RadiatorEvidence[];
  /** Keep the photo and the fields it filled in, for "Where your answers come from". */
  onRadiatorUsed?: (e: Omit<RadiatorEvidence, "id">) => void;
  onRadiatorsCleared?: () => void;
}) {
  const { input, edit } = props;
  const saved = props.saved ?? [];
  const ai = useAnalyze("radiator");
  const [radiator, setRadiator] = useState<{ r: RadiatorResult; preview?: string } | null>(null);
  const [count, setCount] = useState(1);
  // Once something is saved, the big upload box gives way to a small "add another" button.
  const [adding, setAdding] = useState(false);

  async function onFile(f: File) {
    const out = await ai.run(f);
    if (out) setRadiator({ r: out.result, preview: out.previewUrl });
  }
  function apply() {
    if (!radiator) return;
    const patch = radiatorPatch(input, radiator.r, count);
    edit(patch, "photo");
    props.onRadiatorUsed?.({ ...radiator, count, usedFor: Object.keys(patch) as (keyof BuildingInput)[] });
    setRadiator(null);
    setCount(1);
    setAdding(false);
  }
  function clearAll() {
    edit({ radiators: [] }, "photo");
    props.onRadiatorsCleared?.();
  }

  const r = radiator?.r;
  const hasSaved = saved.length > 0 || !!input.radiators?.length;
  const showDrop = !hasSaved || adding || ai.status.state !== "idle" || !!radiator;
  return (
    <div className="upload">
      {hasSaved && (
        <div className="saved">
          <b className="saved-head">
            <Icon name="check" />
            Saved in your result
          </b>
          {saved.length ? (
            <ul>
              {saved.map((p) => (
                <li key={p.id}>
                  {p.preview && <img src={p.preview} alt="" />}
                  <span>
                    {p.r.radiator_type === "unknown" ? "Radiator, type unclear" : `Type ${p.r.radiator_type}`}
                    {usableSize(p.r) ? `, about ${p.r.estimated_height_mm} × ${p.r.estimated_length_mm} mm` : ""}
                    <span className="small muted">
                      {" "}
                      · {p.count} radiator{p.count > 1 ? "s" : ""} like this
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="small flush">{input.radiators!.map((x) => `${x.count}× type ${x.type}`).join(", ")}</p>
          )}
          <p className="small flush">
            {!showDrop && (
              <button type="button" className="link" onClick={() => setAdding(true)}>
                + Add another radiator type
              </button>
            )}{" "}
            <button type="button" className="link muted-link" onClick={clearAll}>
              Remove all
            </button>
          </p>
        </div>
      )}
      {showDrop && (
        <DropButton
          icon="camera"
          title={hasSaved ? "Photo of another radiator type" : "Take a photo of a radiator"}
          hint="from the side, with the valve and pipes"
          accept="image/*"
          capture
          status={ai.status}
          onFile={onFile}
        />
      )}
      {r && (
        <div className={`read${r.is_radiator_photo ? "" : " warn"}`}>
          {radiator.preview && <img src={radiator.preview} alt="Your radiator" />}
          <div>
            {r.is_radiator_photo ? (
              <>
                <b>From your photo:</b> type {r.radiator_type}
                {usableSize(r) ? `, about ${r.estimated_height_mm} × ${r.estimated_length_mm} mm` : " (type or size unclear, so it won't count towards the radiator check)"}.
                Pipe system: <b>{r.pipe_system_guess === "unknown" ? "can't tell from this photo" : r.pipe_system_guess}</b> ({r.pipe_system_confidence} confidence).
                {r.photo_tips && <div className="small muted">{r.photo_tips}</div>}
                <div className="row">
                  <label className="small">
                    How many radiators of this type?{" "}
                    <input type="number" min={1} value={count} onChange={(e) => setCount(Math.max(1, Math.round(Number(e.target.value)) || 1))} />
                  </label>
                  <button type="button" className="btn" onClick={apply}>
                    Use in my result
                  </button>
                </div>
              </>
            ) : (
              <>We couldn't see a radiator in this photo.</>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export type Outdoor = OutdoorEvidence;

/** Advice only: the reading lists possible spots and risks, the homeowner still answers the question. */
export function OutdoorUpload({ outdoor, onOutdoor, standalone }: { outdoor: Outdoor | null; onOutdoor: (o: Outdoor) => void; /** On its own screen, not as help under a question. */ standalone?: boolean }) {
  const ai = useAnalyze("outdoor");
  async function onFile(f: File) {
    const out = await ai.run(f);
    if (out) onOutdoor({ r: out.result, preview: out.previewUrl });
  }
  return (
    <div className="upload">
      <DropButton
        icon="unit"
        title={standalone ? (outdoor ? "Take another photo" : "Take a photo of the spot") : "Not sure? Take a photo"}
        hint="of the garden or wall where it could go"
        accept="image/*"
        capture
        status={ai.status}
        onFile={onFile}
      />
      {outdoor && (
        <div className={`read${outdoor.r.is_outdoor_photo ? "" : " warn"}`}>
          {outdoor.preview && <img src={outdoor.preview} alt="Your garden or wall" />}
          <div>
            {outdoor.r.is_outdoor_photo ? (
              <>
                <b>Possible spots:</b> {outdoor.r.candidate_locations.join("; ") || "none found"}.
                {!!outdoor.r.risks.length && <div className="small">To check: {outdoor.r.risks.map((x) => x.risk).join("; ")}.</div>}
                <div className="small muted">{standalone ? "A hint from the photo; the technician checks the spot on site." : "This is a hint from the photo. Please still pick an answer above."}</div>
              </>
            ) : (
              <>This doesn't look like the outside of a house or garden.</>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
