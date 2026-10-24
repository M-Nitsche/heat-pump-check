import { useCallback, useEffect, useRef, useState } from "react";
import type { RemoteParticipant, Room } from "livekit-client";
import type { AnalyzeTask } from "../shared/aiSchemas";
import { levelMeter } from "./levelMeter";
import { TOOL_SPECS } from "./toolSpecs";

// Connects the browser to the local LiveKit voice agent. The agent calls our tools over RPC
// (answered by `onTool`), its speech arrives as audio plus live transcripts, and typed
// messages go to the same agent, so voice and text are one conversation.

export type AgentState = "initializing" | "listening" | "thinking" | "speaking" | "idle";

export type Message =
  | { id: string; from: "agent" | "you"; text: string; final: boolean }
  | { id: string; from: "app"; upload: AnalyzeTask }
  | { id: string; from: "app"; note: string };

export type Status = { state: "idle" } | { state: "connecting" } | { state: "connected" } | { state: "error"; message: string };

const TRANSCRIPTION_TOPIC = "lk.transcription";
/** Input level (RMS) that counts as "the mic picks something up"; ours, above room noise after the browser's noise suppression. */
const HEARD_LEVEL = 0.015;
/** If the mic has picked up nothing this long while the agent listens, we say so. */
const QUIET_MS = 8000;
/** Keeps the mic open this long after "done", so the last word isn't cut off. */
const END_TURN_TAIL_MS = 300;
const CHAT_TOPIC = "lk.chat";
let seq = 0;
const nextId = () => `m${++seq}`;

/** Whether voice is set up here. Without it the option never shows. */
export function useVoiceAvailable(): boolean {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    let live = true;
    fetch("/api/voice/health", { redirect: "manual" })
      .then((r) => r.ok && r.json())
      .then((j) => live && setOk(!!j?.ok))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  return ok;
}

export function useConversation(onTool: (name: string, args: unknown) => string) {
  const [status, setStatus] = useState<Status>({ state: "idle" });
  const [agentState, setAgentState] = useState<AgentState>("idle");
  const [messages, setMessages] = useState<Message[]>([]);
  /** A push-to-talk turn is open: set on the tap itself, so the button reacts at once. */
  const [talking, setTalking] = useState(false);
  const talkingRef = useRef(false);
  const [muted, setMuted] = useState(false);
  /** The homeowner chose to talk (not only type), so the screen explains tap to talk. */
  const [voice, setVoice] = useState(false);
  /** Live microphone volume, 0–1, for the level meter. */
  const [level, setLevel] = useState(0);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState<string | undefined>();
  const room = useRef<Room | null>(null);
  const lkRef = useRef<typeof import("livekit-client") | null>(null);
  const meter = useRef<(() => void) | null>(null);
  /** Whether the open turn picked up any sound at all. */
  const turnHeard = useRef(false);
  /** Made during a tap, so the browser lets it run; a context made later may stay suspended and read silence. */
  const audioCtx = useRef<AudioContext | null>(null);
  const agentStateRef = useRef<AgentState>("idle");
  agentStateRef.current = agentState;
  const audio = useRef<HTMLMediaElement[]>([]);
  const toolRef = useRef(onTool);
  toolRef.current = onTool;

  const push = useCallback((m: Message) => setMessages((cur) => [...cur, m]), []);
  /** Adds or extends a transcript bubble; the agent streams text in chunks per segment. */
  const upsert = useCallback((id: string, from: "agent" | "you", text: string, final: boolean, append: boolean) => {
    setMessages((cur) => {
      const i = cur.findIndex((m) => m.id === id);
      if (i < 0) return [...cur, { id, from, text, final }];
      const old = cur[i] as Extract<Message, { text: string }>;
      const next = [...cur];
      next[i] = { ...old, text: append ? old.text + text : text, final: final || old.final };
      return next;
    });
  }, []);

  const agent = (): RemoteParticipant | undefined => [...(room.current?.remoteParticipants.values() ?? [])].find((p) => p.isAgent);

  function stopMeter() {
    meter.current?.();
    meter.current = null;
    setLevel(0);
  }

  /** Measures the mic so people can see they're heard, and says so when nothing at all comes through. */
  function startMeter() {
    stopMeter();
    const r = room.current;
    const lk = lkRef.current;
    const ctx = audioCtx.current;
    const track = r && lk ? r.localParticipant.getTrackPublication(lk.Track.Source.Microphone)?.track : undefined;
    if (!lk || !ctx || !track || track.kind !== lk.Track.Kind.Audio) return;
    const m = levelMeter(ctx, track.mediaStreamTrack);
    let heard = false;
    let quietFor = 0;
    const timer = setInterval(() => {
      const v = m.read();
      setLevel(v);
      if (v > HEARD_LEVEL) heard = turnHeard.current = true;
      if (heard || agentStateRef.current !== "listening") return;
      quietFor += 100;
      if (quietFor === QUIET_MS) {
        push({ id: nextId(), from: "app", note: "We can't hear anything from your microphone. If you're talking, pick another microphone below or check your computer's sound input settings." });
      }
    }, 100);
    meter.current = () => {
      clearInterval(timer);
      m.stop();
    };
  }

  async function refreshDevices() {
    const lk = lkRef.current;
    const r = room.current;
    if (!lk || !r) return;
    setDevices(await lk.Room.getLocalDevices("audioinput", false));
    setDeviceId(r.getActiveDevice("audioinput"));
  }

  const stop = useCallback(async () => {
    const r = room.current;
    room.current = null;
    stopMeter();
    setDevices([]);
    setVoice(false);
    talkingRef.current = false;
    setTalking(false);
    for (const el of audio.current) el.remove();
    audio.current = [];
    setAgentState("idle");
    setStatus({ state: "idle" });
    await r?.disconnect();
  }, []);

  const start = useCallback(
    async (withMic: boolean) => {
      if (room.current) return;
      if (withMic) wakeAudio();
      setStatus({ state: "connecting" });
      setMessages((cur) => (cur.length ? [...cur, { id: nextId(), from: "app", note: "New conversation. Your answers so far are kept." }] : cur));
      try {
        const lk = await import("livekit-client");
        lkRef.current = lk;
        const res = await fetch("/api/voice/token", { method: "POST" });
        if (!res.ok) throw new Error(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "Couldn't start the conversation. Try again in a moment.");
        const { url, token, identity } = (await res.json()) as { url: string; token: string; identity: string };
        const r = new lk.Room({ adaptiveStream: true, dynacast: true });
        room.current = r;

        for (const spec of TOOL_SPECS) {
          r.registerRpcMethod(spec.name, async (data) => {
            let args: unknown = {};
            try {
              args = JSON.parse(data.payload || "{}");
            } catch {
              /* keep {} */
            }
            return toolRef.current(spec.name, args);
          });
        }
        r.registerTextStreamHandler(TRANSCRIPTION_TOPIC, async (reader, from) => {
          const a = reader.info.attributes ?? {};
          const id = a["lk.segment_id"] ?? reader.info.id;
          const who = from.identity === identity ? "you" : "agent";
          const final = a["lk.transcription_final"] === "true";
          // User speech arrives as whole interim/final updates, agent speech as streamed chunks.
          if (who === "you") {
            upsert(id, who, await reader.readAll(), final, false);
            return;
          }
          for await (const chunk of reader) upsert(id, who, chunk, false, true);
          upsert(id, who, "", true, true);
        });
        r.on(lk.RoomEvent.TrackSubscribed, (track) => {
          if (track.kind !== lk.Track.Kind.Audio) return;
          const el = track.attach();
          el.style.display = "none";
          document.body.appendChild(el);
          audio.current.push(el);
        });
        r.on(lk.RoomEvent.ParticipantAttributesChanged, (_changed, p) => {
          const s = p.attributes["lk.agent.state"];
          if (p !== r.localParticipant && s) setAgentState(s as AgentState);
        });
        r.on(lk.RoomEvent.MediaDevicesChanged, () => void refreshDevices());
        r.on(lk.RoomEvent.Reconnecting, () => setAgentState("initializing"));
        r.on(lk.RoomEvent.Reconnected, () => setAgentState("listening"));
        r.on(lk.RoomEvent.Disconnected, () => {
          if (room.current === r) stop();
        });

        await r.connect(url, token);
        await r.startAudio();
        setStatus({ state: "connected" });
      } catch (e) {
        await room.current?.disconnect();
        room.current = null;
        setStatus({ state: "error", message: (e as Error).message });
        return;
      }
      if (withMic && (await micOn())) setVoice(true);
    },
    // micOn only uses refs and stable setters, so it needn't be a dependency.
    [stop, upsert],
  );

  /** A blocked microphone is not a broken conversation: say so and carry on in text. */
  async function micOn(): Promise<boolean> {
    const r = room.current;
    if (!r) return false;
    if (r.localParticipant.isMicrophoneEnabled) return true;
    try {
      // The mic stays open for the whole voice session: a track that is muted when the agent
      // subscribes never delivers audio, and the turn RPCs below decide what counts anyway.
      await r.localParticipant.setMicrophoneEnabled(true);
      await refreshDevices();
      return true;
    } catch {
      setVoice(false);
      push({ id: nextId(), from: "app", note: "Microphone access is blocked in this browser. Allow it in the site settings, or just type." });
      return false;
    }
  }

  async function micLabel(): Promise<string> {
    const r = room.current;
    const lk = lkRef.current;
    if (!r || !lk) return "your microphone";
    const id = r.getActiveDevice("audioinput");
    const d = (await lk.Room.getLocalDevices("audioinput", false)).find((x) => x.deviceId === id);
    return d?.label ? `"${d.label}"` : "your microphone";
  }

  /** Called synchronously inside a tap. */
  function wakeAudio() {
    const ctx = (audioCtx.current ??= new AudioContext());
    if (ctx.state !== "running") void ctx.resume();
  }

  async function toAgent(method: string, payload = "") {
    const a = agent();
    if (!room.current || !a) return;
    try {
      await room.current.localParticipant.performRpc({ destinationIdentity: a.identity, method, payload });
    } catch {
      /* the agent may be restarting; the next turn tries again */
    }
  }

  const sendText = useCallback(
    async (text: string) => {
      const r = room.current;
      if (!r || !text.trim()) return;
      push({ id: nextId(), from: "you", text, final: true });
      await r.localParticipant.sendText(text, { topic: CHAT_TOPIC });
    },
    [push],
  );

  /**
   * Push to talk: the mic only sends while a turn is open, and closing it tells the agent to answer.
   * Voice detection can't tell the homeowner from a busy room, so the turn is theirs to end.
   */
  const toggleMic = useCallback(async () => {
    if (!room.current) return;
    wakeAudio();
    if (!talkingRef.current) {
      talkingRef.current = true;
      setTalking(true);
      if (!(await micOn())) {
        talkingRef.current = false;
        setTalking(false);
        return;
      }
      setVoice(true);
      turnHeard.current = false;
      // Drops whatever the open mic picked up before this tap.
      await toAgent("start_turn");
      startMeter();
      return;
    }
    talkingRef.current = false;
    setTalking(false);
    await new Promise((done) => setTimeout(done, END_TURN_TAIL_MS));
    stopMeter();
    if (turnHeard.current) {
      await toAgent("end_turn");
      return;
    }
    // A turn of pure silence: the browser is reading a microphone that delivers nothing.
    await toAgent("cancel_turn");
    push({ id: nextId(), from: "app", note: `We didn't hear anything in that turn: the browser got only silence from ${await micLabel()}. Pick another microphone below, or check your computer's sound input (device and input volume).` });
  }, []);

  const selectDevice = useCallback(async (id: string) => {
    const r = room.current;
    if (!r) return;
    await r.switchActiveDevice("audioinput", id);
    setDeviceId(id);
    if (talkingRef.current) startMeter();
  }, []);

  const toggleMute = useCallback(() => {
    setMuted((m) => {
      for (const el of audio.current) el.muted = !m;
      return !m;
    });
  }, []);

  /** Tells the agent about something that happened in the app (an upload was read) and shows it in the chat. */
  const notify = useCallback(
    async (note: string, forAgent: string) => {
      push({ id: nextId(), from: "app", note });
      await toAgent("app_event", forAgent);
    },
    [push],
  );

  const showUpload = useCallback((task: AnalyzeTask) => push({ id: nextId(), from: "app", upload: task }), [push]);

  useEffect(
    () => () => {
      void room.current?.disconnect();
      void audioCtx.current?.close();
    },
    [],
  );

  return { status, agentState, messages, micOn: talking, voice, muted, level, devices, deviceId, start, stop, sendText, toggleMic, toggleMute, selectDevice, notify, showUpload };
}

export type Conversation = ReturnType<typeof useConversation>;
