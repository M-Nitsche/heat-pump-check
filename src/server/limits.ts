// Hard daily cap on AI calls, because /api/analyze is public and every call costs money.
// Counters live in Workers KV (binding LIMITS). KV is eventually consistent, so the cap is approximate.

/** Minimal slice of the Workers KV API, so tests can pass a Map-backed fake. */
export interface CounterStore {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
}

export interface LimitEnv {
  LIMITS?: CounterStore;
}

export const AI_CALLS_PER_DAY = 100;
export const AI_CALLS_PER_VISITOR_PER_DAY = 10;
const TTL_SECONDS = 2 * 24 * 3600;

/** Visitors are counted by a hash of their IP; the IP itself is never stored. */
async function visitorKey(ip: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`visitor:${ip}`));
  return [...new Uint8Array(digest).slice(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Counts one AI call. Returns a message for the user when a limit is reached, else null. */
export async function takeAiCall(env: LimitEnv, ip: string, now = new Date()): Promise<string | null> {
  const store = env.LIMITS;
  if (!store) return null; // not configured (e.g. a bare local run without wrangler)
  const day = now.toISOString().slice(0, 10);
  const totalKey = `ai:${day}`;
  const visitor = `ai:${day}:${await visitorKey(ip)}`;
  const [total, mine] = (await Promise.all([store.get(totalKey), store.get(visitor)])).map((v) => Number(v ?? 0));
  if (total >= AI_CALLS_PER_DAY) {
    return `The AI has done its ${AI_CALLS_PER_DAY} analyses for today. Enter the values by hand, or try again tomorrow.`;
  }
  if (mine >= AI_CALLS_PER_VISITOR_PER_DAY) {
    return `You've used today's ${AI_CALLS_PER_VISITOR_PER_DAY} analyses. Enter the values by hand, or try again tomorrow.`;
  }
  await Promise.all([
    store.put(totalKey, String(total + 1), { expirationTtl: TTL_SECONDS }),
    store.put(visitor, String(mine + 1), { expirationTtl: TTL_SECONDS }),
  ]);
  return null;
}
