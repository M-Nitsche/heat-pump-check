import { useState } from "react";
import type { BuildingInput } from "../../engine/types";
import { annualize, billPatch, MIN_PERIOD_DAYS, useAnalyze, type BillResult } from "../../lib/uploads";
import { SourceBadge } from "../SourceBadge";
import { DropButton, Seg } from "../ui";
import { PRIVACY_HINT, StepFrame, type StepProps } from "./Wizard";

function describe(r: BillResult): string {
  if (!r.is_energy_bill) return `This doesn't look like an energy bill. ${r.notes}`;
  const yearly = annualize(r);
  return (
    `${r.consumption_kwh?.toLocaleString("en") ?? "?"} kWh ${r.energy_carrier_detail ?? ""}` +
    (r.billing_period_days ? ` over ${r.billing_period_days} days` : "") +
    (r.total_cost_eur != null ? ` for ${r.total_cost_eur} €` : "") +
    (yearly != null && yearly !== r.consumption_kwh ? ` → ${yearly.toLocaleString("en")} kWh per year` : "") +
    (!r.billing_period_days ? ". No billing period found, so we can't tell if this is a full year" : "") +
    (r.billing_period_days && r.billing_period_days < MIN_PERIOD_DAYS ? ". The period is too short to extrapolate to a year" : "") +
    `. ${r.notes}`
  );
}

const CARRIERS: [BuildingInput["energy_carrier"], string][] = [
  ["gas", "Gas"],
  ["oil", "Heating oil"],
  ["district", "District heating"],
  ["electric", "Electric"],
  [null, "Don't know"],
];

export function StepBill(props: StepProps & { bill: BillResult | null; onBill: (r: BillResult) => void }) {
  const { input, sources, assumed, edit, bill } = props;
  const { status, run } = useAnalyze("bill");
  const [manual, setManual] = useState(false);
  const applied = bill ? billPatch(bill) : null;
  const showManual = manual || input.annual_consumption_kwh != null || (bill != null && !applied) || status.state === "error";

  async function onFile(f: File) {
    const out = await run(f);
    if (!out) return;
    props.onBill(out.result);
    const patch = billPatch(out.result);
    if (patch) edit(patch, "bill");
  }

  return (
    <StepFrame
      step={0}
      kicker="Step 1 · Energy bill"
      title="Upload your last annual heating bill"
      intro="Photo or PDF. We only need the consumption, the fuel and the billing period."
      go={props.go}
    >
      <DropButton icon="📄" title="Take a photo or choose a file" hint="annual bill, photo or PDF" accept="image/*,application/pdf" status={status} onFile={onFile} />
      {bill && (
        <div className={`read${applied ? "" : " warn"}`}>
          <span aria-hidden>{applied ? "✓" : "?"}</span>
          <div>
            <b>{applied ? "Read from your bill:" : "We couldn't use this reading as is:"}</b> {describe(bill)}
            <div className="small muted">{applied ? "Please check the values below." : "Please type in your yearly consumption below."}</div>
          </div>
        </div>
      )}
      <p className="small muted">{PRIVACY_HINT}</p>

      {!showManual ? (
        <p className="small">
          <button type="button" className="link" onClick={() => setManual(true)}>
            No bill at hand? Type in your yearly consumption
          </button>
        </p>
      ) : (
        <div className="manual">
          <div className="q">
            <label htmlFor="kwh">
              Yearly heating consumption (kWh)
              <SourceBadge source={sources.annual_consumption_kwh} assumed={assumed.annual_consumption_kwh} />
            </label>
            <input
              id="kwh"
              type="number"
              inputMode="numeric"
              value={input.annual_consumption_kwh ?? ""}
              onChange={(e) => edit({ annual_consumption_kwh: e.target.value === "" ? null : Number(e.target.value) }, "you")}
            />
            <div className="small muted">Oil in litres? × 10 = kWh. Gas in m³? × 10 = kWh.</div>
          </div>
          <div className="q">
            <span className="label">
              Fuel
              <SourceBadge source={sources.energy_carrier} assumed={assumed.energy_carrier} />
            </span>
            <Seg label="Fuel" value={input.energy_carrier} options={CARRIERS} onChange={(v) => edit({ energy_carrier: v }, "you")} />
          </div>
        </div>
      )}
    </StepFrame>
  );
}
