import { useState } from "react";
import { analyze, type AnalyzeTask, type BillResult, type OutdoorResult, type RadiatorResult } from "../lib/api";
import type { BuildingInput, RadiatorType } from "../engine/types";

interface Props {
  value: BuildingInput;
  onChange: (next: BuildingInput) => void;
}

type Status = { state: "idle" } | { state: "busy" } | { state: "error"; message: string };

/** Bills often cover 11–13 months; scale to 365 days so the engine always gets a yearly value. */
const PERIOD_TOLERANCE_DAYS = 10;
function annualize(r: BillResult): number | null {
  const kwh = r.annual_consumption_kwh;
  const days = r.billing_period_days;
  if (kwh == null) return null;
  if (!days || Math.abs(days - 365) <= PERIOD_TOLERANCE_DAYS) return kwh;
  return Math.round((kwh * 365) / days);
}

function UploadButton({ label, accept, onFile, status }: { label: string; accept: string; onFile: (f: File) => void; status: Status }) {
  return (
    <div className="upload">
      <label className="button">
        {status.state === "busy" ? "Analysing…" : label}
        <input
          type="file"
          accept={accept}
          capture={accept.startsWith("image") ? "environment" : undefined}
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

export function AiHelpers({ value: b, onChange }: Props) {
  const [status, setStatus] = useState<Record<AnalyzeTask, Status>>({
    bill: { state: "idle" },
    radiator: { state: "idle" },
    outdoor: { state: "idle" },
  });
  const [bill, setBill] = useState<BillResult | null>(null);
  const [radiator, setRadiator] = useState<{ r: RadiatorResult; preview?: string } | null>(null);
  const [radiatorCount, setRadiatorCount] = useState(1);
  const [outdoor, setOutdoor] = useState<{ r: OutdoorResult; preview?: string } | null>(null);

  async function run<T extends AnalyzeTask>(task: T, file: File) {
    setStatus((s) => ({ ...s, [task]: { state: "busy" } }));
    try {
      const out = await analyze(task, file);
      setStatus((s) => ({ ...s, [task]: { state: "idle" } }));
      return out;
    } catch (e) {
      setStatus((s) => ({ ...s, [task]: { state: "error", message: (e as Error).message } }));
      return null;
    }
  }

  async function onBill(file: File) {
    const out = await run("bill", file);
    if (!out) return;
    const r = out.result;
    setBill(r);
    if (r.is_energy_bill) {
      onChange({
        ...b,
        annual_consumption_kwh: annualize(r) ?? b.annual_consumption_kwh,
        energy_carrier: r.energy_carrier ?? b.energy_carrier,
        energy_carrier_detail: r.energy_carrier_detail ?? b.energy_carrier_detail,
      });
    }
  }

  async function onRadiator(file: File) {
    const out = await run("radiator", file);
    if (out) setRadiator({ r: out.result, preview: out.previewUrl });
  }

  function applyRadiator() {
    if (!radiator) return;
    const { r } = radiator;
    const next: BuildingInput = { ...b };
    if (r.pipe_system_guess !== "unknown" && r.pipe_system_confidence !== "low" && (!b.pipe_system || b.pipe_system === "unknown")) {
      next.pipe_system = r.pipe_system_guess;
    }
    if (r.radiator_type !== "unknown" && r.estimated_height_mm && r.estimated_length_mm) {
      next.radiators = [
        ...(b.radiators ?? []),
        {
          type: r.radiator_type as RadiatorType,
          heightMm: r.estimated_height_mm,
          lengthMm: r.estimated_length_mm,
          count: radiatorCount,
          source: "photo",
        },
      ];
    }
    onChange(next);
    setRadiator(null);
  }

  async function onOutdoor(file: File) {
    const out = await run("outdoor", file);
    if (out) setOutdoor({ r: out.result, preview: out.previewUrl });
  }

  return (
    <div className="ai">
      <section>
        <h3>Energy bill</h3>
        <p className="hint">Photo or PDF of your last annual bill. We read consumption and energy carrier.</p>
        <UploadButton label="Upload bill" accept="image/*,application/pdf" onFile={onBill} status={status.bill} />
        {bill && (
          <p className={`ai-out conf-${bill.confidence}`}>
            {bill.is_energy_bill
              ? `Read ${bill.original_value ?? "?"} ${bill.original_unit ?? ""} → ${bill.annual_consumption_kwh ?? "?"} kWh ${bill.energy_carrier_detail ?? ""}${
                  annualize(bill) !== bill.annual_consumption_kwh
                    ? ` over ${bill.billing_period_days} days → ${annualize(bill)} kWh per year`
                    : ""
                } (confidence ${bill.confidence}). ${bill.notes}`
              : `This doesn't look like an energy bill. ${bill.notes}`}
          </p>
        )}
      </section>

      <section>
        <h3>Radiator photo</h3>
        <p className="hint">One photo per radiator type, from the side, with the valve and pipes visible.</p>
        <UploadButton label="Take radiator photo" accept="image/*" onFile={onRadiator} status={status.radiator} />
        {radiator && (
          <div className="ai-out">
            {radiator.preview && <img src={radiator.preview} alt="Uploaded radiator" />}
            {radiator.r.is_radiator_photo ? (
              <>
                <p>
                  Type <b>{radiator.r.radiator_type}</b>
                  {radiator.r.estimated_height_mm && radiator.r.estimated_length_mm
                    ? `, about ${radiator.r.estimated_height_mm} × ${radiator.r.estimated_length_mm} mm`
                    : ", size unclear"}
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
                  <input type="number" min={1} value={radiatorCount} onChange={(e) => setRadiatorCount(Number(e.target.value) || 1)} />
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
            <button className="link" onClick={() => onChange({ ...b, radiators: [] })}>
              clear
            </button>
          </p>
        )}
      </section>

      <section>
        <h3>Outdoor unit location (beta)</h3>
        <p className="hint">Photo of the garden or the wall where the unit could go.</p>
        <UploadButton label="Take outdoor photo" accept="image/*" onFile={onOutdoor} status={status.outdoor} />
        {outdoor && (
          <div className="ai-out">
            {outdoor.preview && <img src={outdoor.preview} alt="Uploaded outdoor area" />}
            <p>Possible spots: {outdoor.r.candidate_locations.join("; ") || "none identified"}</p>
            <ul>
              {outdoor.r.risks.map((r) => (
                <li key={r.risk} className={`sev-${r.severity}`}>
                  {r.risk}
                </li>
              ))}
            </ul>
            {!!outdoor.r.needs_technician.length && <p className="hint">Technician: {outdoor.r.needs_technician.join("; ")}</p>}
          </div>
        )}
      </section>
    </div>
  );
}
