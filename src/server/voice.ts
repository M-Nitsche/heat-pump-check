import { AccessToken, RoomAgentDispatch, RoomConfiguration } from "livekit-server-sdk";
import { AGENT_NAME, DEV_AGENT_NAME, MAX_SESSION_MINUTES } from "../shared/voice";
import { isLocal } from "./http";

// LiveKit room tokens for the chat and voice agent. Every spoken minute costs OpenAI money and
// nothing here limits who may ask for a token, so put /api/voice behind a login before you deploy
// it. The token dispatches the agent by name, so a hosted agent and a local `npm run voice` never
// pick up each other's rooms.

export interface VoiceEnv {
  LIVEKIT_URL?: string;
  LIVEKIT_API_KEY?: string;
  LIVEKIT_API_SECRET?: string;
  /** Override for the agent to dispatch; defaults are in src/shared/voice.ts. */
  LIVEKIT_AGENT_NAME?: string;
}

/** A little longer than one conversation may last. */
const TOKEN_TTL = `${MAX_SESSION_MINUTES + 5}m`;

export interface VoiceConfig {
  url: string;
  apiKey: string;
  apiSecret: string;
  agentName: string;
}

/** LiveKit settings from the secrets, or `livekit-server --dev` defaults on localhost; null when voice isn't set up. */
export function voiceConfig(env: VoiceEnv, requestUrl: URL): VoiceConfig | null {
  const local = isLocal(requestUrl.hostname);
  const agentName = env.LIVEKIT_AGENT_NAME || (local ? DEV_AGENT_NAME : AGENT_NAME);
  if (env.LIVEKIT_URL && env.LIVEKIT_API_KEY && env.LIVEKIT_API_SECRET) {
    return { url: env.LIVEKIT_URL, apiKey: env.LIVEKIT_API_KEY, apiSecret: env.LIVEKIT_API_SECRET, agentName };
  }
  return local ? { url: "ws://localhost:7880", apiKey: "devkey", apiSecret: "secret", agentName } : null;
}

/** A fresh room for one conversation, with the agent dispatched into it. */
export async function voiceToken(c: VoiceConfig) {
  const room = `hpr-${crypto.randomUUID().slice(0, 8)}`;
  const identity = `homeowner-${crypto.randomUUID().slice(0, 6)}`;
  const at = new AccessToken(c.apiKey, c.apiSecret, { identity, ttl: TOKEN_TTL });
  at.addGrant({ room, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true });
  at.roomConfig = new RoomConfiguration({ agents: [new RoomAgentDispatch({ agentName: c.agentName })] });
  return { url: c.url, token: await at.toJwt(), room, identity };
}
