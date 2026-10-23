import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";

// POST /api/analyze — the only place the Anthropic API key lives.
// The browser sends one image or PDF plus a task name; Claude returns structured JSON.
// The rules engine (src/engine) turns that into numbers; Claude never computes the verdict.

interface Env {
  ANTHROPIC_API_KEY: string;
  ALLOWED_ORIGINS?: string;
}

const MODEL = "claude-opus-5-5";
const MAX_BODY_BYTES = 8 * 1024 * 1024;
const RATE_LIMIT = { windowMs: 60_000, max: 20 };
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;

const Confidence = z.enum(["low", "medium", "high"]);

const BillResult = z.object({
  is_energy_bill: z.boolean(),
  annual_consumption_kwh: z.number().nullable().describe("Heating fuel consumption for one year, converted to kWh"),
  original_value: z.number().nullable(),
  original_unit: z.enum(["kWh", "m3", "litre", "other"]).nullable(),
  energy_carrier: z.enum(["gas", "oil", "district", "electric"]).nullable(),
  energy_carrier_detail: z.string().nullable().describe("e.g. natural gas, LPG, heating oil"),
  billing_period_days: z.number().nullable(),
  total_cost_eur: z.number().nullable(),
  confidence: Confidence,
  notes: z.string().describe("What was read, and anything unclear, in one or two short sentences"),
});

const RadiatorResult = z.object({
  is_radiator_photo: z.boolean(),
  heating_type: z.enum(["panel_radiator", "column_radiator", "underfloor_manifold", "convector", "other", "unknown"]),
  radiator_type: z.enum(["10", "11", "20", "21", "22", "33", "unknown"]).describe("Panels + fin layers, e.g. 22"),
  estimated_height_mm: z.number().nullable(),
  estimated_length_mm: z.number().nullable(),
  pipe_system_guess: z.enum(["two-pipe", "single-pipe", "unknown"]),
  pipe_system_confidence: Confidence,
  cues: z.array(z.string()).describe("Visual cues behind the guesses"),
  photo_tips: z.string().nullable().describe("What photo would resolve remaining uncertainty"),
});

const OutdoorResult = z.object({
  is_outdoor_photo: z.boolean(),
  candidate_locations: z.array(z.string()),
  risks: z.array(z.object({ risk: z.string(), severity: z.enum(["low", "medium", "high"]) })),
  needs_technician: z.array(z.string()),
});

const TASKS = {
  bill: {
    schema: BillResult,
    effort: "low",
    prompt: `Read this German energy bill (Gas/Heizöl/Fernwärme). Extract the annual heating fuel consumption.
Convert to kWh if needed: 1 litre heating oil ≈ 10 kWh, 1 m³ natural gas ≈ 10 kWh (or use the bill's own conversion factor if printed).
If the billing period is not ~12 months, report the period length and do not extrapolate.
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
type TaskName = keyof typeof TASKS;

const hits = new Map<string, number[]>();
function rateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < RATE_LIMIT.windowMs);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > RATE_LIMIT.max;
}

function originAllowed(request: Request, env: Env): boolean {
  const origin = request.headers.get("Origin");
  if (!origin) return false;
  const { hostname } = new URL(origin);
  if (hostname === "localhost" || hostname === "127.0.0.1" || hostname.endsWith(".local")) return true;
  if (origin === new URL(request.url).origin) return true;
  const allowed = (env.ALLOWED_ORIGINS ?? "").split(",").map((o) => o.trim()).filter(Boolean);
  return allowed.includes(origin);
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.ANTHROPIC_API_KEY) return json({ error: "ANTHROPIC_API_KEY is not configured" }, 500);
  if (!originAllowed(request, env)) return json({ error: "origin not allowed" }, 403);
  if (rateLimited(request.headers.get("CF-Connecting-IP") ?? "local")) return json({ error: "too many requests" }, 429);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return json({ error: "file too large" }, 413);

  let body: { task?: string; mediaType?: string; data?: string };
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid JSON" }, 400);
  }
  const { task, mediaType, data } = body;
  if (!task || !(task in TASKS)) return json({ error: `task must be one of ${Object.keys(TASKS).join(", ")}` }, 400);
  if (!data || data.length > MAX_BODY_BYTES) return json({ error: "missing or oversized data" }, 400);
  const isPdf = mediaType === "application/pdf";
  if (!isPdf && !IMAGE_TYPES.includes(mediaType as (typeof IMAGE_TYPES)[number])) {
    return json({ error: "unsupported media type" }, 400);
  }
  if (isPdf && task !== "bill") return json({ error: "PDFs are only accepted for bills" }, 400);

  const t = TASKS[task as TaskName];
  const fileBlock = isPdf
    ? { type: "document" as const, source: { type: "base64" as const, media_type: "application/pdf" as const, data } }
    : {
        type: "image" as const,
        source: { type: "base64" as const, media_type: mediaType as (typeof IMAGE_TYPES)[number], data },
      };

  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  try {
    const message = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: t.effort, format: betaZodOutputFormat(t.schema) },
      messages: [{ role: "user", content: [fileBlock, { type: "text", text: t.prompt }] }],
    });
    if (message.stop_reason === "refusal") return json({ error: "the model declined to analyse this file" }, 422);
    if (!message.parsed_output) return json({ error: "could not parse model output" }, 502);
    return json({ task, result: message.parsed_output, model: message.model });
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) return json({ error: "AI rate limit reached, try again shortly" }, 429);
    if (err instanceof Anthropic.APIError) return json({ error: `AI request failed (${err.status})` }, 502);
    throw err;
  }
};
