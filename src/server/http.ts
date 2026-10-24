// Request helpers shared by all Pages Functions. They only answer
// the app itself, see the same-origin check below.

export const isLocal = (hostname: string) => hostname === "localhost" || hostname === "127.0.0.1";

/** Same origin; in local dev the Vite proxy puts the page and the API on different localhost ports. */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("Origin");
  if (!origin) return false;
  const target = new URL(request.url);
  return origin === target.origin || (isLocal(new URL(origin).hostname) && isLocal(target.hostname));
}

/** Reads the body with a hard cap, whether or not the client sent Content-Length. */
export async function readCapped(request: Request, maxBytes: number): Promise<string | null> {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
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

/** Parses a capped JSON body; returns a Response on failure. */
export async function readJson(request: Request, maxBytes: number): Promise<unknown | Response> {
  const raw = await readCapped(request, maxBytes);
  if (raw == null) return json({ error: "request too large" }, 413);
  try {
    return JSON.parse(raw);
  } catch {
    return json({ error: "invalid JSON" }, 400);
  }
}

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** Any failure as JSON with a message people can act on; never a bare platform error page. */
export function errorResponse(err: unknown): Response {
  const status = typeof (err as { status?: unknown })?.status === "number" ? (err as { status: number }).status : null;
  const message = err instanceof Error ? err.message : String(err);
  if (status === 404 || status === 410) return json({ error: "That issue no longer exists (deleted or moved). Reload the board." }, 404);
  if (status === 401 || status === 403) return json({ error: `GitHub refused the lab token (${status}). Check GITHUB_TOKEN permissions.` }, 502);
  if (status === 422) return json({ error: `GitHub rejected the change: ${message}` }, 422);
  if (status != null && status >= 500) return json({ error: `GitHub is having trouble (${status}). Try again in a moment.` }, 503);
  if (status != null) return json({ error: message }, status);
  console.error(err);
  return json({ error: `Server error: ${message}` }, 500);
}
