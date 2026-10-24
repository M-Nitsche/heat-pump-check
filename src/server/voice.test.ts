import { describe, expect, it } from "vitest";
import { AGENT_NAME, DEV_AGENT_NAME } from "../shared/voice";
import { voiceConfig, voiceToken } from "./voice";

const prod = new URL("https://example.com/api/voice/token");
const local = new URL("http://localhost:8788/api/voice/token");
const secrets = { LIVEKIT_URL: "wss://example.livekit.cloud", LIVEKIT_API_KEY: "key", LIVEKIT_API_SECRET: "a-secret-long-enough-for-hs256-signing" };

const claims = (jwt: string) => JSON.parse(atob(jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));

describe("voice tokens", () => {
  it("isn't available on a deployment without the LiveKit secrets", () => {
    expect(voiceConfig({}, prod)).toBeNull();
  });
  it("dispatches the hosted agent when deployed and the dev agent on localhost", () => {
    expect(voiceConfig(secrets, prod)?.agentName).toBe(AGENT_NAME);
    expect(voiceConfig(secrets, local)?.agentName).toBe(DEV_AGENT_NAME);
    expect(voiceConfig({ ...secrets, LIVEKIT_AGENT_NAME: "other" }, prod)?.agentName).toBe("other");
  });
  it("falls back to `livekit-server --dev` on localhost only", () => {
    expect(voiceConfig({}, local)).toMatchObject({ url: "ws://localhost:7880", apiKey: "devkey" });
  });
  it("issues a token for one fresh room with the agent dispatched into it", async () => {
    const t = await voiceToken(voiceConfig(secrets, prod)!);
    const c = claims(t.token);
    expect(c.video).toMatchObject({ room: t.room, roomJoin: true, canPublish: true });
    expect(c.roomConfig.agents[0].agentName).toBe(AGENT_NAME);
    expect(c.sub).toBe(t.identity);
  });
});
