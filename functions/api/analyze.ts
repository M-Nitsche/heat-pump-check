import { AnalyzeRequest, BillResult, OutdoorResult, RadiatorResult } from "../../src/shared/aiSchemas";
import { MAX_DATA_CHARS } from "../../src/shared/limits";
import { structured, type AiEnv } from "../../src/server/ai";
import { isSameOrigin, json, readJson } from "../../src/server/http";
import { takeAiCall, type LimitEnv } from "../../src/server/limits";

// POST /api/analyze — reads one bill, radiator photo or outdoor photo into structured JSON.
// The rules engine (src/engine) turns that into numbers; the model never computes the verdict.

/** JSON envelope around the base64 payload. */
const MAX_BODY_BYTES = MAX_DATA_CHARS + 1024;

const TASKS = {
  bill: {
    schema: BillResult,
    effort: "low",
    prompt: `Read this German energy bill (Gas/Heizöl/Fernwärme). Extract the heating fuel consumption for the billing period as printed.
Convert to kWh if needed: 1 litre heating oil ≈ 10 kWh, 1 m³ natural gas ≈ 10 kWh (or use the bill's own conversion factor if printed).
Report the billing period length in days. Do not extrapolate to a year; that is done later.
Use null for anything not visible. Never guess numbers.`,
  },
  radiator: {
    schema: RadiatorResult,
    effort: "medium",
    prompt: `Assess this photo of a heating radiator (or heating distribution) for a heat-pump readiness check.
Panel radiator type: first digit = number of panels, second = number of convector fin layers (Typ 11/21/22/33). Count from the side/top if visible.
Estimate height and length in mm from visible references (wall sockets ~ 80 mm, door frames, tiles, window sills); null if impossible.
Pipe system, from what the photo shows:
- A supply valve at one end and a separate return connection at the other, with each pipe going its own way, suggests two-pipe.
- A single pipe that continues from one radiator to the next, or a short bridge between inlet and outlet, suggests single-pipe.
- A compact valve block fed from the floor fits both systems. Only a visible bypass screw on it hints at single-pipe.
Seeing two pipes at one radiator is no proof of a two-pipe system. Answer "unknown" whenever the photo leaves it open.`,
  },
  outdoor: {
    schema: OutdoorResult,
    effort: "medium",
    prompt: `This photo shows the outside of a house or garden. Where could an air-to-water heat pump outdoor unit (about 1 × 1 × 0.5 m) realistically go?
Consider: distance to the house wall/boiler room, free airflow, noise towards neighbours' windows and property lines, ground/foundation, access for installation, snow and drainage.
List concrete candidate spots and installation risks you can see. Anything you cannot judge from the photo goes in needs_technician.`,
  },
} as const;

export const onRequestPost: PagesFunction<AiEnv & LimitEnv> = async ({ request, env }) => {
  if (!isSameOrigin(request)) return json({ error: "origin not allowed" }, 403);
  const body = await readJson(request, MAX_BODY_BYTES);
  if (body instanceof Response) return body;
  const parsed = AnalyzeRequest.safeParse(body);
  if (!parsed.success) {
    return json({ error: "expected {task: bill|radiator|outdoor, mediaType, data}; PDFs only for bills" }, 400);
  }
  const { task, mediaType, data } = parsed.data;
  // The app is public: every call counts against a daily cap before it costs money.
  const limited = await takeAiCall(env, request.headers.get("CF-Connecting-IP") ?? "local");
  if (limited) return json({ error: limited }, 429);
  const t = TASKS[task];
  const out = await structured(env, { name: task, schema: t.schema, prompt: t.prompt, effort: t.effort, file: { mediaType, data } });
  if (!out.ok) return json({ error: out.error }, out.status);
  return json({ task, result: out.result });
};
