import { json } from "../../../src/server/http";
import { voiceConfig, type VoiceEnv } from "../../../src/server/voice";

// GET /api/voice/health: whether "Talk it through" can work here.
export const onRequestGet: PagesFunction<VoiceEnv> = async ({ env, request }) => {
  const c = voiceConfig(env, new URL(request.url));
  return c ? json({ ok: true, agent: c.agentName }) : json({ ok: false, error: "voice isn't set up: LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET are missing" }, 503);
};
