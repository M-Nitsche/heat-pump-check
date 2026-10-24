import { hasOpenAiKey } from "./env.ts";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { AccessToken } from "livekit-server-sdk";

// Hands the browser a short-lived LiveKit token for a fresh room; the agent joins every new
// room automatically. Listens on localhost only and is never deployed: Vite proxies
// /voice to it in dev, so on the public site the voice option simply doesn't appear.

const PORT = Number(process.env.VOICE_TOKEN_PORT ?? 8789);
const PUBLIC_URL = process.env.LIVEKIT_PUBLIC_URL ?? process.env.LIVEKIT_URL!.replace("127.0.0.1", "localhost");

async function token() {
  const room = `hpr-${randomUUID().slice(0, 8)}`;
  const identity = `homeowner-${randomUUID().slice(0, 6)}`;
  const at = new AccessToken(process.env.LIVEKIT_API_KEY, process.env.LIVEKIT_API_SECRET, { identity, ttl: "30m" });
  at.addGrant({ room, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true });
  return { url: PUBLIC_URL, token: await at.toJwt(), room, identity };
}

const send = (res: import("node:http").ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
};

createServer(async (req, res) => {
  if (req.url === "/voice/health") return send(res, 200, { ok: true, agentKey: hasOpenAiKey() });
  if (req.url === "/voice/token" && req.method === "POST") return send(res, 200, await token());
  send(res, 404, { error: "not found" });
}).listen(PORT, "127.0.0.1", () => {
  console.log(`voice token server on http://127.0.0.1:${PORT} (LiveKit ${PUBLIC_URL})`);
  if (!hasOpenAiKey()) console.warn("OPENAI_API_KEY is missing: add it to heatpump-ready/.dev.vars, or the agent can't talk.");
});
