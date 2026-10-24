import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import type { AgentState, Conversation } from "../../chat/useConversation";
import type { Assessment, BuildingInput, Verdict } from "../../engine/types";
import type { Sources } from "../../lib/sources";
import { applies, displayValue, nextStep, progressOf, type Progress } from "../../questions/flow";
import { QUESTIONS, SECTIONS, type Question } from "../../questions/tree";
import { SourceBadge } from "../SourceBadge";
import { Icon } from "../ui";
import { ChatUpload, type UploadHandlers } from "./ChatUpload";
import { Mascot, moodOf } from "./Mascot";

const STATE_LABEL: Record<AgentState, string> = {
  initializing: "Getting ready…",
  idle: "Ready",
  listening: "Listening",
  thinking: "Thinking…",
  speaking: "Speaking",
};
const VERDICT_LABEL: Record<Verdict, string> = { green: "Likely suitable", yellow: "Check first", red: "Not ready as is" };

function fieldOf(q: Question): keyof BuildingInput | undefined {
  if (q.kind === "number" || q.kind === "multi") return q.field;
  if (q.kind === "choice") return Object.keys(q.choices[0].patch)[0] as keyof BuildingInput;
  return undefined;
}

/** What the conversation has filled in so far, section by section, with the live result on top. */
function LiveAnswers(props: { a: Assessment; input: BuildingInput; sources: Sources; progress: Progress; talking: boolean; onReport: () => void }) {
  const { a, input, sources, progress, onReport } = props;
  const step = nextStep(input, progress, a);
  const current = props.talking && step.kind === "ask" ? step.question.id : null;
  const { answered, total } = progressOf(input, progress);
  return (
    <aside className="live" aria-label="Your answers so far">
      <div className={`live-result ${a.verdict}`}>
        <div className="light mini" aria-hidden>
          {(["red", "yellow", "green"] as Verdict[]).map((c) => (
            <i key={c} className={a.verdict === c ? `on ${c}` : ""} />
          ))}
        </div>
        <div>
          <div className="small muted">Live result</div>
          <b>{VERDICT_LABEL[a.verdict]}</b>
          <div className="small muted">
            {a.confidence} confidence, {answered} of {total} answered
          </div>
        </div>
      </div>
      {SECTIONS.map((s) => {
        const qs = QUESTIONS.filter((q) => q.section === s.id && applies(q, input));
        if (!qs.length) return null;
        return (
          <div key={s.id} className="live-section">
            <h4>{s.title}</h4>
            {qs.map((q) => {
              const v = displayValue(q, input, progress);
              const f = fieldOf(q);
              return (
                <div key={q.id} className={`live-row${q.id === current ? " now" : ""}${v ? "" : " open"}`}>
                  <span>{q.label}</span>
                  <span>
                    {v ?? (q.id === current ? "asking…" : "…")} {v && f && <SourceBadge source={sources[f]} />}
                  </span>
                </div>
              );
            })}
          </div>
        );
      })}
      <button type="button" className="btn ghost" onClick={onReport}>
        See the full result
        <Icon name="arrow" />
      </button>
    </aside>
  );
}

export function TalkScreen(props: {
  conv: Conversation;
  a: Assessment;
  input: BuildingInput;
  sources: Sources;
  progress: Progress;
  uploads: Omit<UploadHandlers, "notify">;
  onReport: () => void;
}) {
  const { conv, a } = props;
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const connected = conv.status.state === "connected";
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [conv.messages.length]);

  function send(e: FormEvent) {
    e.preventDefault();
    conv.sendText(text);
    setText("");
  }

  return (
    <div className="talk">
      <section className={`chat${connected ? " on" : ""}`}>
        <div className="chat-head">
          <h2>Talk it through</h2>
        </div>

        {!connected ? (
          <div className="chat-start">
            <Mascot mood={conv.status.state === "connecting" ? "thinking" : "idle"} width={200} className="hello" />
            <p className="lead">
              Tell us about your home by voice or by typing, in any order. "I don't know" is always fine. The assistant only asks and explains: the
              result comes from the same rules as the guided check.
            </p>
            <div className="row">
              <button type="button" className="btn big accent" disabled={conv.status.state === "connecting"} onClick={() => conv.start(true)}>
                <Icon name={conv.status.state === "connecting" ? "spinner" : "mic"} />
                {conv.status.state === "connecting" ? "Connecting…" : "Start talking"}
              </button>
              <button type="button" className="btn big ghost" disabled={conv.status.state === "connecting"} onClick={() => conv.start(false)}>
                Type instead
              </button>
            </div>
            {conv.status.state === "error" && <p className="error">{conv.status.message}</p>}
            <p className="small muted">Your voice and messages go to OpenAI's realtime model to understand and answer you. Nothing is stored by us.</p>
          </div>
        ) : (
          <>
            <div className="messages" role="log" aria-live="polite">
              {conv.messages.map((m) =>
                "upload" in m ? (
                  <ChatUpload key={m.id} task={m.upload} {...props.uploads} notify={conv.notify} />
                ) : "note" in m ? (
                  <p key={m.id} className="msg app">
                    <Icon name="info" />
                    <span>{m.note}</span>
                  </p>
                ) : (
                  <p key={m.id} className={`msg ${m.from}${m.final ? "" : " live"}`}>
                    {m.text}
                  </p>
                ),
              )}
              <div ref={end} />
            </div>
            {/* The mascot sits by the input and stays in view while the transcript scrolls. */}
            <div className="stage">
              <Mascot mood={moodOf(conv.agentState)} />
              <div className="stage-main">
                <span className={`agent-state s-${conv.agentState}`} aria-live="polite">
                  <i aria-hidden /> {STATE_LABEL[conv.agentState]}
                </span>
                <form className="composer" onSubmit={send}>
                  <button
                    type="button"
                    className={`mic${conv.micOn ? " on" : ""}`}
                    style={{ "--level": Math.min(1, conv.level * 8) } as CSSProperties}
                    aria-pressed={conv.micOn}
                    onClick={conv.toggleMic}
                    aria-label={conv.micOn ? "Mute your microphone" : "Turn your microphone on"}
                    title={conv.micOn ? "Listening: just talk. Tap to mute." : "Turn your microphone on"}
                  >
                    <Icon name="mic" />
                  </button>
                  <input value={text} onChange={(e) => setText(e.target.value)} placeholder={conv.micOn ? "Just talk, or type here…" : "Type your answer…"} aria-label="Your message" />
                  <button type="submit" className="btn" disabled={!text.trim()}>
                    Send
                  </button>
                </form>
              </div>
            </div>
            {conv.voice && (
              <p className={`ptt-hint small${conv.micOn ? " on" : ""}`} aria-live="polite">
                {conv.micOn ? "Just talk: the assistant answers when you pause." : "Your microphone is muted. Tap it to talk again."}
              </p>
            )}
            <div className="chat-foot small">
              {conv.voice && conv.devices.length > 1 && (
                <label className="device">
                  Microphone
                  <select value={conv.deviceId ?? ""} onChange={(e) => void conv.selectDevice(e.target.value)}>
                    {conv.devices.map((d, i) => (
                      <option key={d.deviceId} value={d.deviceId}>
                        {d.label || `Microphone ${i + 1}`}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <button type="button" className="link" onClick={conv.toggleMute}>
                {conv.muted ? "Turn the assistant's voice on" : "Mute the assistant's voice"}
              </button>
              <button type="button" className="link" onClick={conv.stop}>
                End the conversation
              </button>
            </div>
          </>
        )}
      </section>
      <LiveAnswers a={a} input={props.input} sources={props.sources} progress={props.progress} talking={connected} onReport={props.onReport} />
    </div>
  );
}

/** Keeps the conversation reachable from other screens, e.g. after "show me my result". */
export function ConversationDock({ conv, onOpen }: { conv: Conversation; onOpen: () => void }) {
  if (conv.status.state !== "connected") return null;
  return (
    <div className="dock" role="region" aria-label="Conversation">
      <Mascot mood={moodOf(conv.agentState)} width={46} />
      <span className={`agent-state s-${conv.agentState}`}>{STATE_LABEL[conv.agentState]}</span>
      <button type="button" className="link" onClick={onOpen}>
        Back to the chat
      </button>
      <button type="button" className={`mic${conv.micOn ? " on" : ""}`} aria-pressed={conv.micOn} onClick={conv.toggleMic} aria-label={conv.micOn ? "Mute your microphone" : "Turn your microphone on"}>
        <Icon name="mic" />
      </button>
    </div>
  );
}
