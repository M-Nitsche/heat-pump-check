import { useState } from "react";
import type { BuildingInput } from "../../engine/types";
import type { FieldSource } from "../../lib/sources";
import { billPatch, describeBill, radiatorPatch, useAnalyze, usableSize, type BillResult, type OutdoorResult, type RadiatorResult } from "../../lib/uploads";
import { DropButton, Icon } from "../ui";
import { PRIVACY_HINT } from "./Wizard";

type Edit = (patch: Partial<BuildingInput>, source: FieldSource) => void;

/** Bill upload; a trustworthy reading fills consumption and fuel and calls `onApplied`. */
export function BillUpload(props: { edit: Edit; bill: BillResult | null; onBill: (r: BillResult) => void; onApplied: () => void; title?: string }) {
  const { status, run } = useAnalyze("bill");
  const applied = props.bill ? billPatch(props.bill) : null;

  async function onFile(f: File) {
    const out = await run(f);
    if (!out) return;
    props.onBill(out.result);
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
            <b>{applied ? "Read from your bill:" : "We couldn't use this reading as is:"}</b> {describeBill(props.bill)}
            {!applied && <div className="small muted">Please type in your yearly consumption instead.</div>}
          </div>
        </div>
      )}
      <p className="small muted">{PRIVACY_HINT}</p>
    </div>
  );
}

/** One photo per radiator type; each reading is added with how many radiators of that type there are. */
export function RadiatorUpload({ input, edit }: { input: BuildingInput; edit: Edit }) {
  const ai = useAnalyze("radiator");
  const [radiator, setRadiator] = useState<{ r: RadiatorResult; preview?: string } | null>(null);
  const [count, setCount] = useState(1);

  async function onFile(f: File) {
    const out = await ai.run(f);
    if (out) setRadiator({ r: out.result, preview: out.previewUrl });
  }
  function apply() {
    if (!radiator) return;
    edit(radiatorPatch(input, radiator.r, count), "photo");
    setRadiator(null);
    setCount(1);
  }

  const r = radiator?.r;
  return (
    <div className="upload">
      <DropButton icon="camera" title="Take a photo of a radiator" hint="from the side, with the valve and pipes" accept="image/*" capture status={ai.status} onFile={onFile} />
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
      {!!input.radiators?.length && (
        <p className="small">
          Photographed: {input.radiators.map((x) => `${x.count}× type ${x.type}`).join(", ")}.{" "}
          <button type="button" className="link" onClick={() => edit({ radiators: [] }, "photo")}>
            clear
          </button>
        </p>
      )}
    </div>
  );
}

export interface Outdoor {
  r: OutdoorResult;
  preview?: string;
}

/** Advice only: the reading lists possible spots and risks, the homeowner still answers the question. */
export function OutdoorUpload({ outdoor, onOutdoor }: { outdoor: Outdoor | null; onOutdoor: (o: Outdoor) => void }) {
  const ai = useAnalyze("outdoor");
  async function onFile(f: File) {
    const out = await ai.run(f);
    if (out) onOutdoor({ r: out.result, preview: out.previewUrl });
  }
  return (
    <div className="upload">
      <DropButton icon="unit" title="Not sure? Take a photo" hint="of the garden or wall where it could go" accept="image/*" capture status={ai.status} onFile={onFile} />
      {outdoor && (
        <div className={`read${outdoor.r.is_outdoor_photo ? "" : " warn"}`}>
          {outdoor.preview && <img src={outdoor.preview} alt="Your garden or wall" />}
          <div>
            {outdoor.r.is_outdoor_photo ? (
              <>
                <b>Possible spots:</b> {outdoor.r.candidate_locations.join("; ") || "none found"}.
                {!!outdoor.r.risks.length && <div className="small">To check: {outdoor.r.risks.map((x) => x.risk).join("; ")}.</div>}
                <div className="small muted">This is a hint from the photo. Please still pick an answer above.</div>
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
