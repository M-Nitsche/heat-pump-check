import { isSameOrigin, json } from "../../../src/server/http";
import { voiceConfig, voiceToken, type VoiceEnv } from "../../../src/server/voice";

// POST /api/voice/token: a LiveKit token for a fresh room with the agent dispatched into it.
export const onRequestPost: PagesFunction<VoiceEnv> = async ({ env, request }) => {
  if (!isSameOrigin(request)) return json({ error: "forbidden" }, 403);
  const c = voiceConfig(env, new URL(request.url));
  if (!c) return json({ error: "voice isn't set up on this deployment" }, 503);
  const res = json(await voiceToken(c));
  res.headers.set("cache-control", "no-store");
  return res;
};
