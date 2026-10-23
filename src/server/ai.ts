import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import type { z } from "zod";
import type { IMAGE_TYPES } from "../shared/limits";

// One structured-output call to whichever provider is configured.
// Provider: AI_PROVIDER ("openai" | "anthropic") if set, otherwise OpenAI when
// OPENAI_API_KEY is present, otherwise Anthropic.

export interface AiEnv {
  AI_PROVIDER?: "openai" | "anthropic";
  OPENAI_API_KEY?: string;
  OPENAI_MODEL?: string;
  ANTHROPIC_API_KEY?: string;
}

const ANTHROPIC_MODEL = "claude-opus-5-5";
const OPENAI_DEFAULT_MODEL = "gpt-6-astra";

export interface AiFile {
  mediaType: string;
  data: string;
}
export interface AiRequest<S extends z.ZodType> {
  name: string;
  schema: S;
  prompt: string;
  effort: "low" | "medium" | "high";
  file?: AiFile;
}
export type AiResult<T> = { ok: true; result: T } | { ok: false; status: number; error: string };

export function hasProvider(env: AiEnv): boolean {
  return pickProvider(env) != null;
}

function pickProvider(env: AiEnv): "openai" | "anthropic" | null {
  if (env.AI_PROVIDER === "openai") return env.OPENAI_API_KEY ? "openai" : null;
  if (env.AI_PROVIDER === "anthropic") return env.ANTHROPIC_API_KEY ? "anthropic" : null;
  if (env.OPENAI_API_KEY) return "openai";
  if (env.ANTHROPIC_API_KEY) return "anthropic";
  return null;
}

export async function structured<S extends z.ZodType>(env: AiEnv, req: AiRequest<S>): Promise<AiResult<z.infer<S>>> {
  const provider = pickProvider(env);
  if (!provider) return { ok: false, status: 500, error: "no AI API key configured (OPENAI_API_KEY or ANTHROPIC_API_KEY)" };
  return provider === "openai"
    ? withOpenAI(env.OPENAI_API_KEY!, env.OPENAI_MODEL || OPENAI_DEFAULT_MODEL, req)
    : withAnthropic(env.ANTHROPIC_API_KEY!, req);
}

async function withAnthropic<S extends z.ZodType>(apiKey: string, req: AiRequest<S>): Promise<AiResult<z.infer<S>>> {
  const content: Anthropic.Beta.BetaContentBlockParam[] = [];
  if (req.file?.mediaType === "application/pdf") {
    content.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: req.file.data } });
  } else if (req.file) {
    content.push({
      type: "image",
      source: { type: "base64", media_type: req.file.mediaType as (typeof IMAGE_TYPES)[number], data: req.file.data },
    });
  }
  content.push({ type: "text", text: req.prompt });
  const client = new Anthropic({ apiKey });
  try {
    const message = await client.beta.messages.parse({
      model: ANTHROPIC_MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: req.effort, format: betaZodOutputFormat(req.schema) },
      messages: [{ role: "user", content }],
    });
    if (message.stop_reason === "refusal") return { ok: false, status: 422, error: "the model declined this request" };
    if (!message.parsed_output) return { ok: false, status: 502, error: "could not parse model output" };
    return { ok: true, result: message.parsed_output as z.infer<S> };
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) return { ok: false, status: 429, error: "AI rate limit reached, try again shortly" };
    if (err instanceof Anthropic.APIError) return { ok: false, status: 502, error: `AI request failed (${err.status})` };
    throw err;
  }
}

async function withOpenAI<S extends z.ZodType>(apiKey: string, model: string, req: AiRequest<S>): Promise<AiResult<z.infer<S>>> {
  const content: OpenAI.Responses.ResponseInputContent[] = [];
  if (req.file) {
    const dataUrl = `data:${req.file.mediaType};base64,${req.file.data}`;
    content.push(
      req.file.mediaType === "application/pdf"
        ? { type: "input_file", filename: "upload.pdf", file_data: dataUrl }
        : { type: "input_image", image_url: dataUrl, detail: "high" },
    );
  }
  content.push({ type: "input_text", text: req.prompt });
  const client = new OpenAI({ apiKey });
  try {
    const response = await client.responses.parse({
      model,
      input: [{ role: "user", content }],
      text: { format: zodTextFormat(req.schema, req.name) },
    });
    if (!response.output_parsed) return { ok: false, status: 502, error: "could not parse model output" };
    return { ok: true, result: response.output_parsed as z.infer<S> };
  } catch (err) {
    if (err instanceof OpenAI.RateLimitError) return { ok: false, status: 429, error: "AI rate limit reached, try again shortly" };
    if (err instanceof OpenAI.APIError) return { ok: false, status: 502, error: `AI request failed (${err.status})` };
    throw err;
  }
}
