import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import { AnalyzeRequest, BillResult, OutdoorResult, RadiatorResult, type AnalyzeTask } from "../../src/shared/aiSchemas";
import { IMAGE_TYPES, MAX_DATA_CHARS } from "../../src/shared/limits";

// POST /api/analyze — the only place an AI API key lives.
// The browser sends one image or PDF plus a task name; the model returns structured JSON.
// The rules engine (src/engine) turns that into numbers; the model never computes the verdict.
// It only answers the app itself, see the same-origin check below.
//
// Provider: AI_PROVIDER ("openai" | "anthropic") if set, otherwise OpenAI when
// OPENAI_API_KEY is present, otherwise Anthropic.

interface Env {
  AI_PROVIDER?: "openai" | "anthropic";
  OPENAI_API_KEY?: string;
  OPENAI_MODEL?: string;
  ANTHROPIC_API_KEY?: string;
}

const ANTHROPIC_MODEL = "claude-opus-5-5";
const OPENAI_DEFAULT_MODEL = "gpt-6-astra";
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
type Task = (typeof TASKS)[AnalyzeTask];

const isLocal = (hostname: string) => hostname === "localhost" || hostname === "127.0.0.1";

/** Same origin; in local dev the Vite proxy puts the page and the API on different localhost ports. */
function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("Origin");
  if (!origin) return false;
  const target = new URL(request.url);
  return origin === target.origin || (isLocal(new URL(origin).hostname) && isLocal(target.hostname));
}

/** Reads the body with a hard cap, whether or not the client sent Content-Length. */
async function readCapped(request: Request): Promise<string | null> {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let offset = 0;
  for (const c of chunks) {
    all.set(c, offset);
    offset += c.byteLength;
  }
  return new TextDecoder().decode(all);
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

interface FileInput {
  mediaType: string;
  data: string;
}
type AnalyzeResult = { ok: true; result: unknown } | { ok: false; status: number; error: string };

function pickProvider(env: Env): "openai" | "anthropic" | null {
  if (env.AI_PROVIDER === "openai") return env.OPENAI_API_KEY ? "openai" : null;
  if (env.AI_PROVIDER === "anthropic") return env.ANTHROPIC_API_KEY ? "anthropic" : null;
  if (env.OPENAI_API_KEY) return "openai";
  if (env.ANTHROPIC_API_KEY) return "anthropic";
  return null;
}

async function analyzeWithAnthropic(apiKey: string, t: Task, file: FileInput): Promise<AnalyzeResult> {
  const fileBlock =
    file.mediaType === "application/pdf"
      ? { type: "document" as const, source: { type: "base64" as const, media_type: "application/pdf" as const, data: file.data } }
      : {
          type: "image" as const,
          source: { type: "base64" as const, media_type: file.mediaType as (typeof IMAGE_TYPES)[number], data: file.data },
        };
  const client = new Anthropic({ apiKey });
  try {
    const message = await client.beta.messages.parse({
      model: ANTHROPIC_MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: t.effort, format: betaZodOutputFormat(t.schema) },
      messages: [{ role: "user", content: [fileBlock, { type: "text", text: t.prompt }] }],
    });
    if (message.stop_reason === "refusal") return { ok: false, status: 422, error: "the model declined to analyse this file" };
    if (!message.parsed_output) return { ok: false, status: 502, error: "could not parse model output" };
    return { ok: true, result: message.parsed_output };
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) return { ok: false, status: 429, error: "AI rate limit reached, try again shortly" };
    if (err instanceof Anthropic.APIError) return { ok: false, status: 502, error: `AI request failed (${err.status})` };
    throw err;
  }
}

async function analyzeWithOpenAI(apiKey: string, model: string, task: AnalyzeTask, t: Task, file: FileInput): Promise<AnalyzeResult> {
  const dataUrl = `data:${file.mediaType};base64,${file.data}`;
  const fileItem =
    file.mediaType === "application/pdf"
      ? { type: "input_file" as const, filename: "bill.pdf", file_data: dataUrl }
      : { type: "input_image" as const, image_url: dataUrl, detail: "high" as const };
  const client = new OpenAI({ apiKey });
  try {
    const response = await client.responses.parse({
      model,
      input: [{ role: "user", content: [fileItem, { type: "input_text", text: t.prompt }] }],
      text: { format: zodTextFormat(t.schema, task) },
    });
    if (!response.output_parsed) return { ok: false, status: 502, error: "could not parse model output" };
    return { ok: true, result: response.output_parsed };
  } catch (err) {
    if (err instanceof OpenAI.RateLimitError) return { ok: false, status: 429, error: "AI rate limit reached, try again shortly" };
    if (err instanceof OpenAI.APIError) return { ok: false, status: 502, error: `AI request failed (${err.status})` };
    throw err;
  }
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const provider = pickProvider(env);
  if (!provider) return json({ error: "no AI API key configured (OPENAI_API_KEY or ANTHROPIC_API_KEY)" }, 500);
  if (!isSameOrigin(request)) return json({ error: "origin not allowed" }, 403);

  const raw = await readCapped(request);
  if (raw == null) return json({ error: "file too large" }, 413);
  let parsed;
  try {
    parsed = AnalyzeRequest.safeParse(JSON.parse(raw));
  } catch {
    return json({ error: "invalid JSON" }, 400);
  }
  if (!parsed.success) {
    return json({ error: "expected {task: bill|radiator|outdoor, mediaType, data}; PDFs only for bills" }, 400);
  }
  const { task, mediaType, data } = parsed.data;
  const file = { mediaType, data };
  const out =
    provider === "openai"
      ? await analyzeWithOpenAI(env.OPENAI_API_KEY!, env.OPENAI_MODEL || OPENAI_DEFAULT_MODEL, task, TASKS[task], file)
      : await analyzeWithAnthropic(env.ANTHROPIC_API_KEY!, TASKS[task], file);
  if (!out.ok) return json({ error: out.error }, out.status);
  return json({ task, result: out.result });
};
