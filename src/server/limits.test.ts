import { describe, expect, it } from "vitest";
import { AI_CALLS_PER_DAY, AI_CALLS_PER_VISITOR_PER_DAY, takeAiCall, type CounterStore } from "./limits";

const fakeStore = (): CounterStore & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, get: async (k) => data.get(k) ?? null, put: async (k, v) => void data.set(k, v) };
};
const NOW = new Date("2026-10-24T12:00:00Z");

describe("daily AI cap", () => {
  it("lets calls through until a visitor's limit, then explains", async () => {
    const env = { LIMITS: fakeStore() };
    for (let i = 0; i < AI_CALLS_PER_VISITOR_PER_DAY; i++) expect(await takeAiCall(env, "1.2.3.4", NOW)).toBeNull();
    expect(await takeAiCall(env, "1.2.3.4", NOW)).toContain("today's");
    expect(await takeAiCall(env, "5.6.7.8", NOW)).toBeNull();
  });
  it("stops everyone once the daily total is reached", async () => {
    const env = { LIMITS: fakeStore() };
    env.LIMITS.data.set("ai:2026-10-24", String(AI_CALLS_PER_DAY));
    expect(await takeAiCall(env, "9.9.9.9", NOW)).toContain(`${AI_CALLS_PER_DAY} analyses`);
  });
  it("starts fresh the next day and never stores raw IPs", async () => {
    const env = { LIMITS: fakeStore() };
    env.LIMITS.data.set("ai:2026-10-24", String(AI_CALLS_PER_DAY));
    expect(await takeAiCall(env, "1.2.3.4", new Date("2026-10-25T08:00:00Z"))).toBeNull();
    expect([...env.LIMITS.data.keys()].some((k) => k.includes("1.2.3.4"))).toBe(false);
  });
  it("is a no-op without a store", async () => {
    expect(await takeAiCall({}, "1.2.3.4", NOW)).toBeNull();
  });
});
