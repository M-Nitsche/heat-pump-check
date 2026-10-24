import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { analyze, type AnalyzeResultMap, type AnalyzeTask } from "../lib/api";
import type { BuildingInput, RadiatorType } from "../engine/types";

type BillResult = AnalyzeResultMap["bill"];
type RadiatorResult = AnalyzeResultMap["radiator"];
type OutdoorResult = AnalyzeResultMap["outdoor"];

interface Props {
  value: BuildingInput;
  /** Takes updater functions, so a slow AI answer never overwrites edits made meanwhile. */
  onChange: Dispatch<SetStateAction<BuildingInput>>;
  /** Records which fields an upload filled in. */
  onSources: (fields: (keyof BuildingInput)[], source: "bill" | "photo") => void;
}

type Status = { state: "idle" } | { state: "busy" } | { state: "error"; message: string };

/** Bills often cover 11–13 months; scale to 365 days so the engine always gets a yearly value. */
const PERIOD_TOLERANCE_DAYS = 10;
/** Shorter periods depend too much on the season to extrapolate. */
// Plausible panel-radiator sizes; photo estimates outside are not used.
const RADIATOR_HEIGHT_MM = [200, 1000];
const RADIATOR_LENGTH_MM = [300, 3000];
const MIN_PERIOD_DAYS = 300;
/** Yearly kWh, or null when the bill doesn't show a long enough period to say. */
function annualize(r: BillResult): number | null {
  const kwh = r.consumption_kwh;
  const days = r.billing_period_days;
  if (kwh == null || !days || days < MIN_PERIOD_DAYS) return null;
  if (Math.abs(days - 365) <= PERIOD_TOLERANCE_DAYS) return kwh;
  return Math.round((kwh * 365) / days);
}

function UploadButton(props: { label: string; accept: string; capture?: boolean; onFile: (f: File) => void; status: Status }) {
  const { label, accept, capture, onFile, status } = props;
  return (
    <div className="upload">
      <label className="button">
        {status.state === "busy" ? "Analysing…" : label}
        <input
          type="file"
          accept={accept}
          capture={capture ? "environment" : undefined}
          hidden
          disabled={status.state === "busy"}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onFile(f);
            e.target.value = "";
          }}
        />
      </label>
      {status.state === "error" && <p className="error">{status.message}</p>}
    </div>
  );
}

export function AiHelpers({ value: b, onChange, onSources }: Props) {
  const [status, setStatus] = useState<Record<AnalyzeTask, Status>>({
    bill: { state: "idle" },
    radiator: { state: "idle" },
    outdoor: { state: "idle" },
  });
  const [bill, setBill] = useState<BillResult | null>(null);
  const [radiator, setRadiator] = useState<{ r: RadiatorResult; preview?: string } | null>(null);
  const [radiatorCount, setRadiatorCount] = useState(1);
  const [outdoor, setOutdoor] = useState<{ r: OutdoorResult; preview?: string } | null>(null);
  // Answers that arrive after the user switched homes (this component remounts) are dropped.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function run<T extends AnalyzeTask>(task: T, file: File) {
    setStatus((s) => ({ ...s, [task]: { state: "busy" } }));
    try {
      const out = await analyze(task, file);
      if (!mounted.current) return null;
      setStatus((s) => ({ ...s, [task]: { state: "idle" } }));
      return out;
    } catch (e) {
      if (mounted.current) setStatus((s) => ({ ...s, [task]: { state: "error", message: (e as Error).message } }));
      return null;
    }
  }

  async function onBill(file: File) {
    const out = await run("bill", file);
    if (!out) return;
    const r = out.result;
    setBill(r);
    // Low-confidence readings are shown for the user to type in, not applied.
    const yearly = annualize(r);
    if (!r.is_energy_bill || r.confidence === "low" || yearly == null) return;
    onChange((cur) => ({
      ...cur,
      annual_consumption_kwh: yearly,
      energy_carrier: r.energy_carrier ?? cur.energy_carrier,
      energy_carrier_detail: r.energy_carrier_detail ?? cur.energy_carrier_detail,
    }));
    onSources(
      [
        "annual_consumption_kwh",
        ...(r.energy_carrier ? (["energy_carrier"] as const) : []),
        ...(r.energy_carrier_detail ? (["energy_carrier_detail"] as const) : []),
      ],
      "bill",
    );
  }

  async function onRadiator(file: File) {
    const out = await run("radiator", file);
    if (out) setRadiator({ r: out.result, preview: out.previewUrl });
  }

  const inRange = (v: number | null, [min, max]: number[]) => v != null && v >= min && v <= max;
  const usableSize = (r: RadiatorResult) =>
    r.radiator_type !== "unknown" && inRange(r.estimated_height_mm, RADIATOR_HEIGHT_MM) && inRange(r.estimated_length_mm, RADIATOR_LENGTH_MM);

  function applyRadiator() {
    if (!radiator) return;
    const { r } = radiator;
    const pipeKnown = (p: BuildingInput["pipe_system"]) => p != null && p !== "unknown";
    const usePipe = r.pipe_system_guess !== "unknown" && r.pipe_system_confidence !== "low";
    onChange((cur) => {
      const next: BuildingInput = { ...cur };
      if (usePipe && !pipeKnown(cur.pipe_system)) {
        next.pipe_system = r.pipe_system_guess;
      }
      if (usableSize(r)) {
        next.radiators = [
          ...(cur.radiators ?? []),
          { type: r.radiator_type as RadiatorType, heightMm: r.estimated_height_mm!, lengthMm: r.estimated_length_mm!, count: radiatorCount },
        ];
      }
      return next;
    });
    onSources([...(usePipe && !pipeKnown(b.pipe_system) ? (["pipe_system"] as const) : []), ...(usableSize(r) ? (["radiators"] as const) : [])], "photo");
    setRadiator(null);
  }

  async function onOutdoor(file: File) {
    const out = await run("outdoor", file);
    if (out) setOutdoor({ r: out.result, preview: out.previewUrl });
  }

  const yearly = bill ? annualize(bill) : null;

  return (
    <div className="ai">
      <p className="hint">
        Uploads are read by an external AI service and not stored by us. Location data is removed from photos, but
        anything visible stays visible: cover names, addresses and account numbers you don't want to share.
      </p>
      <section>
        <h3>Energy bill</h3>
        <p className="hint">Photo or PDF of your last annual bill. We read consumption, energy carrier and cost.</p>
        <UploadButton label="Upload bill" accept="image/*,application/pdf" onFile={onBill} status={status.bill} />
        {bill && (
          <p className={`ai-out conf-${bill.confidence}`}>
            {!bill.is_energy_bill
              ? `This doesn't look like an energy bill. ${bill.notes}`
              : `Read ${bill.consumption_kwh ?? "?"} kWh ${bill.energy_carrier_detail ?? ""}` +
                (!bill.billing_period_days ? ". No billing period found, so we can't tell if this is a full year; please enter your annual consumption" : "") +
                (bill.billing_period_days ? ` over ${bill.billing_period_days} days` : "") +
                (bill.total_cost_eur != null ? ` for ${bill.total_cost_eur} €` : "") +
                (yearly != null && yearly !== bill.consumption_kwh ? ` → ${yearly} kWh per year` : "") +
                (bill.billing_period_days && bill.billing_period_days < MIN_PERIOD_DAYS
                  ? ". The period is too short to extrapolate to a year; please enter your annual consumption"
                  : "") +
                (bill.confidence === "low" ? ". Low confidence: please check and type the values in yourself" : "") +
                `. ${bill.notes}`}
          </p>
        )}
      </section>

      <section>
        <h3>Radiator photo</h3>
        <p className="hint">One photo per radiator type, from the side, with the valve and pipes visible.</p>
        <UploadButton label="Take radiator photo" accept="image/*" capture onFile={onRadiator} status={status.radiator} />
        {radiator && (
          <div className="ai-out">
            {radiator.preview && <img src={radiator.preview} alt="Uploaded radiator" />}
            {radiator.r.is_radiator_photo ? (
              <>
                <p>
                  Type <b>{radiator.r.radiator_type}</b>
                  {usableSize(radiator.r)
                    ? `, about ${radiator.r.estimated_height_mm} × ${radiator.r.estimated_length_mm} mm`
                    : ", type or size unclear, so it won't count towards the radiator check"}
                  . Pipe system: <b>{radiator.r.pipe_system_guess}</b> ({radiator.r.pipe_system_confidence} confidence).
                </p>
                <ul>
                  {radiator.r.cues.map((c) => (
                    <li key={c}>{c}</li>
                  ))}
                </ul>
                {radiator.r.photo_tips && <p className="hint">{radiator.r.photo_tips}</p>}
                <label>
                  How many radiators like this?
                  <input type="number" min={1} value={radiatorCount} onChange={(e) => setRadiatorCount(Math.max(1, Math.round(Number(e.target.value)) || 1))} />
                </label>
                <button onClick={applyRadiator}>Use in assessment</button>
              </>
            ) : (
              <p>We couldn't see a radiator in this photo.</p>
            )}
          </div>
        )}
        {!!b.radiators?.length && (
          <p className="hint">
            In assessment: {b.radiators.map((r) => `${r.count}× type ${r.type} ${r.heightMm}×${r.lengthMm} mm`).join(", ")}{" "}
            <button className="link" onClick={() => onChange((cur) => ({ ...cur, radiators: [] }))}>
              clear
            </button>
          </p>
        )}
      </section>

      <section>
        <h3>Outdoor unit location (beta)</h3>
        <p className="hint">Photo of the garden or the wall where the unit could go.</p>
        <UploadButton label="Take outdoor photo" accept="image/*" capture onFile={onOutdoor} status={status.outdoor} />
        {outdoor && (
          <div className="ai-out">
            {outdoor.preview && <img src={outdoor.preview} alt="Uploaded outdoor area" />}
            {outdoor.r.is_outdoor_photo ? (
              <>
                <p>Possible spots: {outdoor.r.candidate_locations.join("; ") || "none identified"}</p>
                <ul>
                  {outdoor.r.risks.map((r) => (
                    <li key={r.risk} className={`sev-${r.severity}`}>
                      {r.risk}
                    </li>
                  ))}
                </ul>
                {!!outdoor.r.needs_technician.length && <p className="hint">Technician: {outdoor.r.needs_technician.join("; ")}</p>}
              </>
            ) : (
              <p>This doesn't look like the outside of a house or garden.</p>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
