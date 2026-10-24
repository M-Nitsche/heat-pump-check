import type { BuildingInput } from "../engine/types";
import type { BillResult, OutdoorResult, RadiatorResult } from "./uploads";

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
