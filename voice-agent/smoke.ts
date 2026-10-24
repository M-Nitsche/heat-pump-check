import "./env.ts";
import { AudioFrame, AudioSource, LocalAudioTrack, Room, TrackPublishOptions, TrackSource } from "@livekit/rtc-node";
import { runTool, type ToolState } from "../src/chat/tools.ts";
import { TOOL_SPECS } from "../src/chat/toolSpecs.ts";
import { NO_PROGRESS } from "../src/questions/flow.ts";

// Voice end to end without a microphone: joins like the browser does (token from the local
// /api/voice/token, so the laptop agent heat-pump-check-dev answers), takes a push-to-talk
// turn with one synthesized sentence and prints what the agent heard and which tools it called.
// Needs `npm run voice` and `npm run dev:api` running. Costs one short text-to-speech call.
//   npx tsx smoke.ts "We heat with gas and have radiators."
//   npx tsx smoke.ts --noisy      (background chatter under and after the sentence, like a busy room)

const args = process.argv.slice(2);
const NOISY = args.includes("--noisy");
/** Like the browser: mic published muted before the agent joins, unmuted only during the turn. */
const MUTED_BETWEEN = args.includes("--muted-between");
const SAY = args.find((a) => !a.startsWith("--")) ?? "We heat with natural gas, and we have radiators in every room.";
const CHATTER = "So then we took the train back, and honestly the coffee there was terrible, but the talk after lunch was really good, did you see the demo with the robot arm?";
const RATE = 24_000;
const FRAME = RATE / 100;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();
const log = (...a: unknown[]) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a);

async function speech(text: string, voice = "alloy"): Promise<Int16Array> {
  const res = await fetch("https://api.openai.com/v1/audio/speech", {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ model: "gpt-4o-mini-tts", voice, input: text, response_format: "pcm" }),
  });
  if (!res.ok) throw new Error(`text-to-speech failed: ${res.status} ${await res.text()}`);
  return new Int16Array(await res.arrayBuffer());
}

const tokenRes = await fetch("http://localhost:8788/api/voice/token", { method: "POST", headers: { origin: "http://localhost:5173" } });
if (!tokenRes.ok) throw new Error(`token: ${tokenRes.status} (is npm run dev:api running?)`);
const { url, token, identity } = (await tokenRes.json()) as { url: string; token: string; identity: string };
let pcm = await speech(SAY);
// In a busy room the chatter goes on under the sentence and after the turn ends.
const chatter = NOISY ? await speech(CHATTER, "echo") : new Int16Array(RATE);
const mix = (speechPart: Int16Array, offset: number) =>
  speechPart.map((v, i) => Math.max(-32768, Math.min(32767, v + (NOISY ? chatter[(offset + i) % chatter.length] * 0.25 : 0))));
pcm = mix(pcm, 0);

let state: ToolState = { input: { construction_year: null, floor_area_m2: null, renovation_status: null, heat_distribution: null, annual_consumption_kwh: null, energy_carrier: null, pipe_system: null, flow_temperature_c: null, persons_in_household: null, hot_water_via_heating: null }, progress: NO_PROGRESS, sources: {} };
const room = new Room();
room.registerTextStreamHandler("lk.transcription", async (reader, from) => {
  const text = await reader.readAll();
  const final = reader.info.attributes?.["lk.transcription_final"] === "true";
  if (final && text.trim()) log(from.identity === identity ? "HEARD (you):" : "AGENT:", text.trim());
});

await room.connect(url, token, { autoSubscribe: true, dynacast: false });
for (const spec of TOOL_SPECS) {
  room.localParticipant!.registerRpcMethod(spec.name, async (data) => {
    const out = runTool(state, spec.name, JSON.parse(data.payload || "{}"));
    state = { ...state, input: { ...state.input, ...out.patch }, progress: out.progress };
    log(`tool ${spec.name}`, data.payload.slice(0, 160));
    return JSON.stringify(out.reply);
  });
}
const source = new AudioSource(RATE, 1);
const track = LocalAudioTrack.createAudioTrack("microphone", source);
const opts = new TrackPublishOptions();
opts.source = TrackSource.SOURCE_MICROPHONE;
if (MUTED_BETWEEN) {
  await room.localParticipant!.publishTrack(track, opts);
  track.mute();
}
log("connected; waiting for the greeting");
await sleep(9000);
if (!MUTED_BETWEEN) await room.localParticipant!.publishTrack(track, opts);
const agentId = [...room.remoteParticipants.values()].find((p) => p.identity.startsWith("agent"))?.identity;
if (!agentId) throw new Error("no agent in the room");
const rpc = (method: string) => room.localParticipant!.performRpc({ destinationIdentity: agentId, method, payload: "" });
const play = async (chunk: Int16Array) => {
  for (let i = 0; i + FRAME <= chunk.length; i += FRAME) await source.captureFrame(new AudioFrame(chunk.slice(i, i + FRAME), RATE, 1, FRAME));
};
await rpc("start_turn");
if (MUTED_BETWEEN) track.unmute();
log(`speaking (push to talk${NOISY ? ", busy room" : ""}${MUTED_BETWEEN ? ", muted between turns" : ""}): "${SAY}"`);
await play(pcm);
await play(mix(new Int16Array(RATE / 2), pcm.length));
if (MUTED_BETWEEN) track.mute();
await rpc("end_turn");
log("turn ended; the room keeps talking");
await play(mix(new Int16Array(RATE * 4), pcm.length + RATE / 2));
await sleep(15000);
log("answers saved:", JSON.stringify(Object.fromEntries(Object.entries(state.input).filter(([, v]) => v != null))));
await room.disconnect();
process.exit(0);
