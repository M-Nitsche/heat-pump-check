import { useState } from "react";
import type { BuildingInput } from "../../engine/types";
import type { OutdoorEvidence, RadiatorEvidence } from "../../lib/evidence";
import { radiatorPatch, useAnalyze, usableSize, type RadiatorResult } from "../../lib/uploads";
import { DropButton } from "../ui";
import { PRIVACY_HINT, StepFrame, type StepProps } from "./Wizard";

interface Props extends StepProps {
  outdoor: OutdoorEvidence | null;
  onOutdoor: (o: OutdoorEvidence) => void;
  onRadiatorUsed: (e: Omit<RadiatorEvidence, "id">) => void;
  onRadiatorsCleared: () => void;
}

export function StepPhotos(props: Props) {
  const { input, edit, outdoor } = props;
  const radiatorAi = useAnalyze("radiator");
  const outdoorAi = useAnalyze("outdoor");
  const [radiator, setRadiator] = useState<{ r: RadiatorResult; preview?: string } | null>(null);
  const [count, setCount] = useState(1);

  async function onRadiator(f: File) {
    const out = await radiatorAi.run(f);
    if (out) setRadiator({ r: out.result, preview: out.previewUrl });
  }
  async function onOutdoorFile(f: File) {
    const out = await outdoorAi.run(f);
    if (out) props.onOutdoor({ r: out.result, preview: out.previewUrl });
  }
  function apply() {
    if (!radiator) return;
    const patch = radiatorPatch(input, radiator.r, count);
    edit(patch, "photo");
    props.onRadiatorUsed({ ...radiator, count, usedFor: Object.keys(patch) as (keyof BuildingInput)[] });
    setRadiator(null);
    setCount(1);
  }

  const r = radiator?.r;
  return (
    <StepFrame
      step={1}
      kicker="Step 2 · Photos"
      title="Show us a radiator and its pipes"
      intro="From the side, with the valve and the pipes visible. One photo per radiator type is enough."
      go={props.go}
    >
      {input.heat_distribution === "underfloor" && <p className="small muted">You have underfloor heating, so radiator photos are optional.</p>}
      <div className="tiles">
        <DropButton icon="📷" title="Radiator" hint="side view with valve and pipes" accept="image/*" capture status={radiatorAi.status} onFile={onRadiator} />
        <DropButton icon="🌳" title="Garden or wall (optional)" hint="where an outdoor unit could go" accept="image/*" capture status={outdoorAi.status} onFile={onOutdoorFile} />
      </div>

      {r && (
        <div className={`read${r.is_radiator_photo ? "" : " warn"}`}>
          {radiator.preview && <img src={radiator.preview} alt="Your radiator" />}
          <div>
            {r.is_radiator_photo ? (
              <>
                <b>From your photo:</b> type {r.radiator_type}
                {usableSize(r) ? `, about ${r.estimated_height_mm} × ${r.estimated_length_mm} mm` : " (type or size unclear, so it won't count towards the radiator check)"}.
                Pipe system: <b>{r.pipe_system_guess === "unknown" ? "can't tell from this photo" : r.pipe_system_guess}</b> ({r.pipe_system_confidence} confidence).
                {!!r.cues.length && (
                  <ul>
                    {r.cues.map((c) => (
                      <li key={c}>{c}</li>
                    ))}
                  </ul>
                )}
                {r.photo_tips && <div className="small muted">{r.photo_tips}</div>}
                <div className="row">
                  <label className="small">
                    How many radiators like this?{" "}
                    <input type="number" min={1} value={count} onChange={(e) => setCount(Math.max(1, Math.round(Number(e.target.value)) || 1))} />
                  </label>
                  <button type="button" className="btn" onClick={apply}>
                    Use in my result
                  </button>
                </div>
                <div className="small muted">The AI reads the photo; it never decides the result.</div>
              </>
            ) : (
              <>We couldn't see a radiator in this photo.</>
            )}
          </div>
        </div>
      )}
      {!!input.radiators?.length && (
        <p className="small">
          In your result: {input.radiators.map((x) => `${x.count}× type ${x.type} ${x.heightMm}×${x.lengthMm} mm`).join(", ")}{" "}
          <button type="button" className="link" onClick={() => {
              edit({ radiators: [] }, "photo");
              props.onRadiatorsCleared();
            }}>
            clear
          </button>
        </p>
      )}

      {outdoor && (
        <div className={`read${outdoor.r.is_outdoor_photo ? "" : " warn"}`}>
          {outdoor.preview && <img src={outdoor.preview} alt="Your garden or wall" />}
          <div>
            {outdoor.r.is_outdoor_photo ? (
              <>
                <b>Possible spots for the outdoor unit:</b> {outdoor.r.candidate_locations.join("; ") || "none found"}.
                <div className="small muted">See "Your home at a glance" in the result for the risks.</div>
              </>
            ) : (
              <>This doesn't look like the outside of a house or garden.</>
            )}
          </div>
        </div>
      )}
      <p className="small muted">{PRIVACY_HINT}</p>
    </StepFrame>
  );
}
