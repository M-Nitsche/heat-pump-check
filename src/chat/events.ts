import type { BuildingInput } from "../engine/types";
import { billPatch, describeBill, usableSize, type BillResult, type OutdoorResult, type RadiatorResult } from "../lib/uploads";

// What the chat shows and what the agent is told after an upload was read. The agent only
// hears what the AI reading found and which fields the app filled in; it never sets them.

export interface UploadEvent {
  /** Shown in the chat transcript. */
  note: string;
  /** Sent to the agent as an instruction for its next turn. */
  forAgent: string;
}

const CONTINUE = "Then continue with the next step (call get_state).";

export function billEvent(r: BillResult): UploadEvent & { patch: Partial<BuildingInput> | null } {
  const patch = billPatch(r);
  const reading = describeBill(r);
  if (patch) {
    return {
      patch,
      note: `Read from your bill: ${reading} Filled in, please check it.`,
      forAgent: `The homeowner uploaded their energy bill. The app read: ${reading} It filled in the yearly consumption (${patch.annual_consumption_kwh?.toLocaleString("en")} kWh) and the fuel. Tell them in one sentence what was read and ask them to check it. ${CONTINUE}`,
    };
  }
  return {
    patch: null,
    note: `We couldn't use this bill reading: ${reading}`,
    forAgent: `The homeowner uploaded a file, but it couldn't be used: ${reading} Explain briefly and ask them to tell you the yearly consumption instead, or skip it. ${CONTINUE}`,
  };
}

export function radiatorEvent(r: RadiatorResult, count: number): UploadEvent {
  if (!r.is_radiator_photo) {
    return {
      note: "We couldn't see a radiator in this photo.",
      forAgent: `The homeowner sent a photo, but no radiator was visible. Ask for a side view with the valve and pipes, or let them skip it. ${CONTINUE}`,
    };
  }
  const size = usableSize(r) ? `type ${r.radiator_type}, about ${r.estimated_height_mm} × ${r.estimated_length_mm} mm, ${count} like this` : `type or size unclear, so it won't count towards the radiator check`;
  const pipes = r.pipe_system_guess === "unknown" ? "pipe system can't be told from this photo" : `pipe system looks ${r.pipe_system_guess} (${r.pipe_system_confidence} confidence)`;
  return {
    note: `From your photo: ${size}; ${pipes}.`,
    forAgent: `The homeowner sent a radiator photo. The app read: ${size}; ${pipes}.${r.photo_tips ? ` Photo tip: ${r.photo_tips}` : ""} Tell them briefly, ask if there are other radiator types to photograph. ${CONTINUE}`,
  };
}

export function outdoorEvent(r: OutdoorResult): UploadEvent {
  if (!r.is_outdoor_photo) {
    return {
      note: "This doesn't look like the outside of a house or garden.",
      forAgent: `The homeowner sent a photo that doesn't show the outside of the house. Ask for another one or let them skip it. ${CONTINUE}`,
    };
  }
  const spots = r.candidate_locations.join("; ") || "none found";
  const risks = r.risks.map((x) => `${x.risk} (${x.severity})`).join("; ") || "none spotted";
  return {
    note: `Possible spots for the outdoor unit: ${spots}. Risks: ${risks}.`,
    forAgent: `The homeowner sent a photo of the outdoor spot. The app read possible spots: ${spots}. Risks: ${risks}. The technician checks it on site anyway. Tell them briefly. ${CONTINUE}`,
  };
}
