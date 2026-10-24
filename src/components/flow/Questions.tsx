import { useState, type ReactNode } from "react";
import type { AssumedInputs, BuildingInput } from "../../engine/types";
import type { FieldSource, Sources } from "../../lib/sources";
import type { BillEvidence, RadiatorEvidence } from "../../lib/evidence";
import {
  applyAnswer,
  currentChoice,
  dontKnowChoice,
  DONT_KNOW,
  isDontKnow,
  markDone,
  markReviewed,
  nextStep,
  numberValue,
  progressOf,
  type AnswerValue,
  type Progress,
  type Step,
} from "../../questions/flow";
import { questionById, type ChoiceQuestion, type MultiQuestion, type NumberQuestion, type Question, type UploadQuestion } from "../../questions/tree";
import { SourceBadge } from "../SourceBadge";
import { Icon, Seg } from "../ui";
import { AreaHouse, Illustration, type IllustrationName } from "./Illustrations";
import { BillUpload, OutdoorUpload, RadiatorUpload, type Outdoor } from "./Uploads";

// The questionnaire from src/questions/tree.ts, one question per screen. The order, skips,
// reviews and no-go stops come from nextStep() and answers go through applyAnswer(), the same
// functions the chat uses, so the wizard and the bot always ask the same things.

export interface QuestionsProps {
  input: BuildingInput;
  sources: Sources;
  assumed: AssumedInputs;
  progress: Progress;
  setProgress: (p: Progress) => void;
  edit: (patch: Partial<BuildingInput>, source: FieldSource) => void;
  /** Leave the questions: back to the address step, or on to the result. */
  onBack: () => void;
  onDone: () => void;
  bill: BillEvidence | null;
  onBill: (b: BillEvidence) => void;
  outdoor: Outdoor | null;
  onOutdoor: (o: Outdoor) => void;
  onRadiatorUsed?: (e: Omit<RadiatorEvidence, "id">) => void;
  onRadiatorsCleared?: () => void;
}

/** Pictures for choices, by "question.choice". Questions without any show text cards. */
const CHOICE_ILLU: Record<string, IllustrationName> = {
  "carrier.gas": "fuel-gas",
  "carrier.oil": "fuel-oil",
  "carrier.lpg": "fuel-lpg",
  "carrier.district": "fuel-district",
  "carrier.electric": "fuel-electric",
  "delivery.underfloor": "dist-underfloor",
  "delivery.radiators": "dist-radiators",
  "delivery.both": "dist-both",
  "delivery.none": "dist-none",
  "renovation.none": "reno-none",
  "renovation.some": "reno-windows",
  "renovation.full": "reno-walls",
  "hot_water.yes": "hot-water-yes",
  "hot_water.no": "hot-water-no",
};
/** One larger picture above the answers. */
const QUESTION_ILLU: Record<string, IllustrationName> = { outdoor_space: "outdoor", flow_temp: "thermometer", radiator_photo: "rad-panel" };

/**
 * Wizard-only quick picks for questions the tree asks as plain numbers. Each value sits inside
 * its band, so the engine result is the same as for any year or area in that band; null opens
 * the number box (open-ended area bands have no middle close enough).
 */
const BANDS: Record<string, { picks: [number | null, string, ReactNode][]; exact: string }> = {
  year: {
    picks: [
      [1935, "Before 1949", <Illustration name="era-pre1949" />],
      [1965, "1949–1978", <Illustration name="era-1949" />],
      [1987, "1979–1994", <Illustration name="era-1979" />],
      [1998, "1995–2001", <Illustration name="era-1995" />],
      [2010, "2002 or later", <Illustration name="era-2002" />],
    ],
    exact: "I know the exact year",
  },
  area: {
    picks: [
      [null, "Under 100 m²", <AreaHouse step={0} />],
      [125, "100–150 m²", <AreaHouse step={1} />],
      [175, "150–200 m²", <AreaHouse step={2} />],
      [225, "200–250 m²", <AreaHouse step={3} />],
      [null, "Over 250 m²", <AreaHouse step={4} />],
    ],
    exact: "I know the exact number",
  },
};

interface Card<T> {
  value: T;
  label: string;
  illu?: ReactNode;
}

function Cards<T>(props: { label: string; cards: Card<T>[]; selected: (v: T) => boolean; onPick: (v: T) => void; compact?: boolean }) {
  return (
    <div className={`opts${props.compact ? " compact" : ""}`} role="group" aria-label={props.label}>
      {props.cards.map((c, i) => (
        <button key={`${String(c.value)}-${i}`} type="button" className="opt" aria-pressed={props.selected(c.value)} onClick={() => props.onPick(c.value)}>
          {c.illu}
          <b>{c.label}</b>
        </button>
      ))}
    </div>
  );
}

const dontKnowCard = <T,>(value: T, withPicture: boolean): Card<T> => ({ value, label: "Don't know", illu: withPicture ? <Illustration name="dont-know" /> : undefined });

interface FrameProps {
  progress?: { n: number; total: number };
  title: string;
  hint?: ReactNode;
  why?: string;
  onBack: () => void;
  next?: { label?: string; onClick: () => void; disabled?: boolean };
  children?: ReactNode;
}

function Frame(props: FrameProps) {
  const p = props.progress;
  return (
    <>
      {p && (
        <div className="qprogress" aria-label={`Question ${p.n} of ${p.total}`}>
          <span className="track" aria-hidden>
            <i style={{ transform: `scaleX(${p.n / p.total})` }} />
          </span>
          <span className="small muted">
            {p.n} of {p.total}
          </span>
        </div>
      )}
      <section className="step-body">
        <h2>{props.title}</h2>
        {props.hint && <div className="muted">{props.hint}</div>}
        {props.children}
        {props.why && (
          <details className="why">
            <summary>Why we ask</summary>
            <p className="small">{props.why}</p>
          </details>
        )}
        <div className="nav">
          <button type="button" className="btn ghost" onClick={props.onBack}>
            <Icon name="back" />
            Back
          </button>
          {props.next && (
            <button type="button" className="btn" disabled={props.next.disabled} onClick={props.next.onClick}>
              {props.next.label ?? "Continue"}
            </button>
          )}
        </div>
      </section>
    </>
  );
}

export function Questions(props: QuestionsProps) {
  const { input: b, progress } = props;
  // Questions shown so far, for Back. `revisit` is set while looking at an earlier one again.
  const [history, setHistory] = useState<string[]>([]);
  const [revisit, setRevisit] = useState<string | null>(null);

  const step: Step = revisit ? { kind: "ask", question: questionById(revisit)! } : nextStep(b, progress);
  const { answered, total } = progressOf(b, progress);

  function save(q: Question, patch: Partial<BuildingInput>, p: Progress, source: FieldSource = "you") {
    props.edit(patch, source);
    props.setProgress(p);
    setHistory((h) => (h.includes(q.id) ? h : [...h, q.id]));
    setRevisit(null);
    window.scrollTo({ top: 0 });
  }
  function answer(q: Question, value: AnswerValue, extra?: { unit?: string; source?: FieldSource }) {
    const r = applyAnswer(b, progress, { question_id: q.id, value, unit: extra?.unit });
    if (r.ok) save(q, r.patch, r.progress, value === DONT_KNOW ? "you" : (extra?.source ?? "you"));
  }
  function back() {
    const cur = step.kind === "ask" ? step.question.id : null;
    const i = cur ? history.indexOf(cur) : -1;
    const prev = i >= 0 ? history[i - 1] : history.at(-1);
    if (prev) {
      setRevisit(prev);
      window.scrollTo({ top: 0 });
    } else props.onBack();
  }

  if (step.kind === "done") {
    return <Frame title="That's everything" hint="Thanks. Your result is ready." onBack={back} next={{ label: "Show my result", onClick: props.onDone }} />;
  }

  if (step.kind === "no_go") {
    return (
      <Frame title="One thing stands in the way" onBack={back} next={{ label: "Show my result", onClick: props.onDone }}>
        <ul className="facts">
          {step.checks.map((c) => (
            <li key={c.id}>
              <b>{c.title}.</b> {c.detail}
            </li>
          ))}
        </ul>
        <p className="small">
          <button type="button" className="link" onClick={() => props.setProgress({ ...progress, pastNoGo: true })}>
            Continue with the questions anyway
          </button>
        </p>
      </Frame>
    );
  }

  if (step.kind === "review") {
    const done = () => props.setProgress(markReviewed(progress, step.review.id));
    return (
      <Frame title="Let's double-check" hint={step.review.say} onBack={back} next={{ label: "That's right", onClick: done }}>
        <ul className="facts">
          {step.questions.map((q) => (
            <li key={q.id}>
              <button
                type="button"
                className="link"
                onClick={() => {
                  done();
                  setRevisit(q.id);
                }}
              >
                Change: {q.label.toLowerCase()}
              </button>
            </li>
          ))}
        </ul>
      </Frame>
    );
  }

  const q = step.question;
  const shared = {
    props,
    frame: { progress: { n: Math.min(answered + 1, total), total }, title: q.ask, hint: q.help, why: q.why, onBack: back },
    answer,
    save,
  };
  switch (q.kind) {
    case "choice":
      return <ChoiceScreen key={q.id} {...shared} q={q} />;
    case "number":
      return <NumberScreen key={q.id} {...shared} q={q} />;
    case "multi":
      return <MultiScreen key={q.id} {...shared} q={q} />;
    case "upload":
      return <UploadScreen key={q.id} {...shared} q={q} />;
  }
}

interface ScreenProps<Q extends Question> {
  q: Q;
  props: QuestionsProps;
  frame: FrameProps;
  answer: (q: Question, value: AnswerValue, extra?: { unit?: string; source?: FieldSource }) => void;
  save: (q: Question, patch: Partial<BuildingInput>, p: Progress, source?: FieldSource) => void;
}

function Hero({ q }: { q: Question }) {
  const name = QUESTION_ILLU[q.id];
  return name ? (
    <div className="illu-hero">
      <Illustration name={name} />
    </div>
  ) : null;
}

/** The upload that can answer this question instead. */
function Fallback({ q, props }: { q: Question; props: QuestionsProps }) {
  const task = q.kind === "upload" ? q.task : q.kind === "choice" || q.kind === "number" ? q.upload : undefined;
  if (task === "radiator") {
    return <RadiatorUpload input={props.input} edit={props.edit} onRadiatorUsed={props.onRadiatorUsed} onRadiatorsCleared={props.onRadiatorsCleared} />;
  }
  if (task === "outdoor") return <OutdoorUpload outdoor={props.outdoor} onOutdoor={props.onOutdoor} />;
  return null;
}

function ChoiceScreen({ q, props, frame, answer }: ScreenProps<ChoiceQuestion>) {
  const b = props.input;
  const pictures = q.choices.some((c) => CHOICE_ILLU[`${q.id}.${c.id}`]);
  const picked = currentChoice(q, b)?.id ?? (isDontKnow(q, b, props.progress) ? DONT_KNOW : null);
  const cards: Card<string>[] = q.choices.map((c) => {
    const name = CHOICE_ILLU[`${q.id}.${c.id}`];
    return { value: c.id, label: c.label, illu: name ? <Illustration name={name} /> : undefined };
  });
  if (!dontKnowChoice(q)) cards.push(dontKnowCard(DONT_KNOW, pictures));
  return (
    <Frame {...frame}>
      <Hero q={q} />
      <Cards label={q.label} cards={cards} selected={(v) => picked === v} onPick={(v) => answer(q, v)} compact={!pictures} />
      {q.upload && (
        <details className="why">
          <summary>Not sure? Take a photo</summary>
          <Fallback q={q} props={props} />
        </details>
      )}
    </Frame>
  );
}

function NumberScreen({ q, props, frame, answer, save }: ScreenProps<NumberQuestion>) {
  const b = props.input;
  const bands = BANDS[q.id];
  const current = numberValue(q, b);
  const [typed, setTyped] = useState<number | null>(current);
  const [exact, setExact] = useState(!bands || (current != null && props.sources[q.field] !== "range"));
  // Bills show oil in litres; everything else usually in kWh.
  const [unit, setUnit] = useState(q.units ? (b.energy_carrier === "oil" ? "litres_oil" : q.units[0].id) : undefined);
  const out = typed != null && !q.units && (typed < q.min || typed > q.max);
  const submit = () => (typed == null ? answer(q, DONT_KNOW) : answer(q, typed, { unit }));

  if (bands && !exact) {
    return (
      <Frame {...frame}>
        <Cards
          label={q.label}
          cards={[...bands.picks.map(([value, label, illu]) => ({ value: value as number | null | string, label, illu })), dontKnowCard<number | null | string>(DONT_KNOW, true)]}
          selected={(v) => (v === DONT_KNOW ? isDontKnow(q, b, props.progress) : v != null && current === v && props.sources[q.field] === "range")}
          onPick={(v) => {
            if (v === DONT_KNOW) answer(q, DONT_KNOW);
            else if (v == null) setExact(true);
            else answer(q, v as number, { source: "range" });
          }}
        />
        <p className="small">
          <button type="button" className="link" onClick={() => setExact(true)}>
            {bands.exact}
          </button>
        </p>
      </Frame>
    );
  }

  const presets = q.presets && (
    <Cards
      label={q.label}
      cards={[...q.presets.map(([v, label]) => ({ value: v as number | string, label })), dontKnowCard<number | string>(DONT_KNOW, false)]}
      selected={(v) => (v === DONT_KNOW ? isDontKnow(q, b, props.progress) : current === v)}
      onPick={(v) => answer(q, v)}
      compact
    />
  );
  if (q.presetsOnly) {
    return (
      <Frame {...frame}>
        <Hero q={q} />
        {presets}
      </Frame>
    );
  }

  return (
    <Frame {...frame} next={{ label: typed == null ? "I don't know" : "Continue", onClick: submit, disabled: out }}>
      <Hero q={q} />
      {presets}
      {q.upload === "bill" && (
        // A usable reading fills the answer itself; record the step so Back finds it.
        <BillUpload edit={props.edit} bill={props.bill} onBill={props.onBill} onApplied={() => save(q, {}, props.progress, "bill")} />
      )}
      <div className="q">
        <label htmlFor={`q-${q.id}`}>
          {q.presets || q.upload ? "Or type it in" : q.label} <SourceBadge source={props.sources[q.field]} assumed={props.assumed[q.field]} />
        </label>
        <div className="row">
          <input
            id={`q-${q.id}`}
            type="number"
            inputMode="numeric"
            placeholder={q.placeholder}
            value={typed ?? ""}
            onChange={(e) => setTyped(e.target.value === "" ? null : Number(e.target.value))}
            onKeyDown={(e) => e.key === "Enter" && !out && submit()}
          />
          {q.units ? (
            <Seg label="Unit" value={unit} options={q.units.map((u) => [u.id, u.label] as [string, string])} onChange={setUnit} />
          ) : (
            q.unit !== "year" && <span className="small muted">{q.unit}</span>
          )}
        </div>
        {out && (
          <div className="small error">
            That looks off: we use values between {q.min.toLocaleString("en")} and {q.max.toLocaleString("en")}.
          </div>
        )}
      </div>
      {bands && (
        <p className="small">
          <button type="button" className="link" onClick={() => setExact(false)}>
            Pick a range instead
          </button>
        </p>
      )}
    </Frame>
  );
}

function MultiScreen({ q, props, frame, answer }: ScreenProps<MultiQuestion>) {
  const b = props.input;
  const [picked, setPicked] = useState<string[] | null | undefined>(isDontKnow(q, b, props.progress) ? null : (b[q.field] ?? undefined));
  const toggle = (id: string) => setPicked((cur) => (cur?.includes(id) ? cur.filter((x) => x !== id) : [...(cur ?? []), id]));
  return (
    <Frame {...frame} next={{ onClick: () => answer(q, picked === null ? DONT_KNOW : (picked ?? [])), disabled: picked === undefined }}>
      <Cards
        label={q.label}
        cards={[...q.choices.map((c) => ({ value: c.id as string, label: c.label })), { value: "none", label: q.noneLabel }, dontKnowCard(DONT_KNOW, false)]}
        selected={(v) => (v === DONT_KNOW ? picked === null : v === "none" ? picked?.length === 0 : !!picked?.includes(v))}
        onPick={(v) => (v === DONT_KNOW ? setPicked(null) : v === "none" ? setPicked([]) : toggle(v))}
        compact
      />
    </Frame>
  );
}

function UploadScreen({ q, props, frame, save }: ScreenProps<UploadQuestion>) {
  const sent = q.answered?.(props.input) ?? (q.task === "outdoor" && props.outdoor != null);
  return (
    <Frame {...frame} next={{ label: sent ? "Continue" : "Skip", onClick: () => save(q, {}, markDone(props.progress, q.id)) }}>
      <Hero q={q} />
      <Fallback q={q} props={props} />
    </Frame>
  );
}
