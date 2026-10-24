import type { BuildingInput } from "../engine/types";
import { annualize, MIN_PERIOD_DAYS, type BillResult, type OutdoorResult, type RadiatorResult } from "./uploads";

// What the homeowner uploaded and what the AI read from it, kept in memory only (never sent
// anywhere else or stored), so the result can show which answer came from which file.

export interface BillEvidence {
  r: BillResult;
  fileName: string;
  /** EXIF-stripped image preview (data URL), for photographed bills. */
  preview?: string;
  /** Object URL of an uploaded PDF, so it can be opened again. */
  pdfUrl?: string;
}

export interface RadiatorEvidence {
  id: number;
  r: RadiatorResult;
  preview?: string;
  count: number;
  /** Fields this photo filled in when the user applied it. */
  usedFor: (keyof BuildingInput)[];
}

export interface OutdoorEvidence {
  r: OutdoorResult;
  preview?: string;
}

export function describeBill(r: BillResult): string {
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
