import type { AnalyzeResultMap, AnalyzeTask } from "../shared/aiSchemas";
import { MAX_UPLOAD_BYTES } from "../shared/limits";
import { toBase64, toUploadableImage } from "./image";

export type { AnalyzeResultMap, AnalyzeTask };

export async function analyze<T extends AnalyzeTask>(
  task: T,
  file: File,
): Promise<{ result: AnalyzeResultMap[T]; previewUrl?: string }> {
  const isPdf = file.type === "application/pdf";
  if (isPdf && file.size > MAX_UPLOAD_BYTES) {
    throw new Error(`PDF is too large (max ${Math.round(MAX_UPLOAD_BYTES / 1e6)} MB). A photo of the first page works too.`);
  }
  const payload = isPdf ? { mediaType: "application/pdf", data: await toBase64(file) } : await toUploadableImage(file);
  const res = await fetch("/api/analyze", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ task, mediaType: payload.mediaType, data: payload.data }),
  });
  // 404: no Functions deployed; 502–504: the local proxy can't reach `npm run dev:api`.
  if (res.status === 404 || (res.status >= 502 && res.status <= 504)) {
    throw new Error("Reading files isn't available right now, so please type the values in instead. (Developers: start the AI service with `npm run dev:api`.)");
  }
  // A login page or proxy error answers with HTML, not JSON.
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error ?? `HTTP ${res.status}`);
  if (!body || typeof body.result !== "object" || body.result === null) {
    throw new Error("Unexpected answer from the AI service. Reload the page and try again.");
  }
  return { result: body.result, previewUrl: "previewUrl" in payload ? payload.previewUrl : undefined };
}
