import { useCallback, useEffect, useRef, useState } from "react";
import type { RemoteParticipant, Room } from "livekit-client";
import type { AnalyzeTask } from "../shared/aiSchemas";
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
  const [micOn, setMicOn] = useState(false);
  const [muted, setMuted] = useState(false);
  const room = useRef<Room | null>(null);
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

  const stop = useCallback(async () => {
    const r = room.current;
    room.current = null;
    for (const el of audio.current) el.remove();
    audio.current = [];
    setMicOn(false);
    setAgentState("idle");
    setStatus({ state: "idle" });
    await r?.disconnect();
  }, []);

  const start = useCallback(
    async (withMic: boolean) => {
      if (room.current) return;
      setStatus({ state: "connecting" });
      setMessages((cur) => (cur.length ? [...cur, { id: nextId(), from: "app", note: "New conversation. Your answers so far are kept." }] : cur));
      try {
        const lk = await import("livekit-client");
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
      if (withMic) await setMic(true);
    },
    // setMic only uses refs and stable setters, so it needn't be a dependency.
    [stop, upsert],
  );

  /** A blocked microphone is not a broken conversation: say so and carry on in text. */
  async function setMic(on: boolean) {
    const r = room.current;
    if (!r) return;
    try {
      await r.localParticipant.setMicrophoneEnabled(on);
      setMicOn(on);
    } catch {
      setMicOn(false);
      push({ id: nextId(), from: "app", note: "Microphone access is blocked in this browser. Allow it in the site settings, or just type." });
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

  const toggleMic = useCallback(async () => {
    if (room.current) await setMic(!room.current.localParticipant.isMicrophoneEnabled);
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
      const a = agent();
      if (!room.current || !a) return;
      try {
        await room.current.localParticipant.performRpc({ destinationIdentity: a.identity, method: "app_event", payload: forAgent });
      } catch {
        /* the agent may be mid-reply; the note stays visible */
      }
    },
    [push],
  );

  const showUpload = useCallback((task: AnalyzeTask) => push({ id: nextId(), from: "app", upload: task }), [push]);

  useEffect(() => () => void room.current?.disconnect(), []);

  return { status, agentState, messages, micOn, muted, start, stop, sendText, toggleMic, toggleMute, notify, showUpload };
}

export type Conversation = ReturnType<typeof useConversation>;
