// Request helpers shared by all Pages Functions. They only answer
// the app itself, see the same-origin check below.

const isLocal = (hostname: string) => hostname === "localhost" || hostname === "127.0.0.1";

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
