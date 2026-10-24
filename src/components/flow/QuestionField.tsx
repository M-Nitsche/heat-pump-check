import type { AssumedInputs, BuildingInput } from "../../engine/types";
import type { Sources } from "../../lib/sources";
import { applyAnswer, currentChoice, dontKnowChoice, DONT_KNOW, isDontKnow, knownAgain, numberValue, type AnswerValue, type Progress } from "../../questions/flow";
import type { MultiQuestion, NumberQuestion, Question } from "../../questions/tree";
import { SourceBadge } from "../SourceBadge";
import { Seg } from "../ui";

// One question from src/questions/tree.ts as a wizard field. Choices and "don't know" go
// through the same applyAnswer as the chat, so both record answers the same way.

interface Props {
  q: Question;
  input: BuildingInput;
  progress: Progress;
  sources: Sources;
  assumed: AssumedInputs;
  onAnswer: (patch: Partial<BuildingInput>, progress: Progress) => void;
}

const fieldOf = (q: Question): keyof BuildingInput | undefined =>
  q.kind === "number" || q.kind === "multi" ? q.field : q.kind === "choice" ? (Object.keys(q.choices[0].patch)[0] as keyof BuildingInput) : undefined;

export function QuestionField(props: Props) {
  const { q, input, progress, sources, assumed } = props;
  const f = fieldOf(q);
  const id = `q-${q.id}`;
  const answer = (value: AnswerValue) => {
    const r = applyAnswer(input, progress, { question_id: q.id, value });
    if (r.ok) props.onAnswer(r.patch, r.progress);
  };
  return (
    <div className="q">
      <label htmlFor={q.kind === "number" && !q.presetsOnly ? id : undefined} className="label">
        {q.ask} {f && <SourceBadge source={sources[f]} assumed={assumed[f]} />}
      </label>
      {q.kind === "number" && <NumberField {...props} q={q} id={id} answer={answer} />}
      {q.kind === "choice" && (
        <Seg
          label={q.label}
          value={currentChoice(q, input)?.id ?? (isDontKnow(q, input, progress) ? DONT_KNOW : undefined)}
          options={[...q.choices.map((c): [string, string] => [c.id, c.label]), ...(dontKnowChoice(q) ? [] : ([[DONT_KNOW, "Don't know"]] as [string, string][]))]}
          onChange={answer}
        />
      )}
      {q.kind === "multi" && <MultiField q={q} input={input} progress={progress} answer={answer} />}
      {q.help && <div className="small muted">{q.help}</div>}
    </div>
  );
}

function NumberField({ q, input, progress, id, answer, onAnswer }: Props & { q: NumberQuestion; id: string; answer: (v: AnswerValue) => void }) {
  const v = numberValue(q, input);
  const unknown = isDontKnow(q, input, progress);
  // Typing writes straight through (partial numbers are fine); the engine ignores values outside its ranges.
  const write = (n: number | null) => onAnswer(q.write ? q.write(n, input) : { [q.field]: n }, knownAgain(progress, q.id));
  const out = v != null && (v < q.min || v > q.max);
  return (
    <>
      <div className="row tight">
        {q.presets && (
          <Seg
            label={q.label}
            value={unknown ? DONT_KNOW : (v ?? undefined)}
            options={[...q.presets, [DONT_KNOW, "Don't know"]] as [number | string, string][]}
            onChange={(x) => (x === DONT_KNOW ? answer(DONT_KNOW) : write(x as number))}
          />
        )}
        {!q.presetsOnly && (
          <span className="num">
            <input
              id={id}
              type="number"
              inputMode="numeric"
              placeholder={q.placeholder ?? (q.presets ? "or exact" : "")}
              value={v ?? ""}
              onChange={(e) => write(e.target.value === "" ? null : Number(e.target.value))}
            />
            {q.unit !== "year" && <span className="small muted">{q.unit}</span>}
          </span>
        )}
        {!q.presets && (
          <button type="button" className="chip" aria-pressed={unknown} onClick={() => answer(DONT_KNOW)}>
            Don't know
          </button>
        )}
      </div>
      {out && (
        <div className="small error">
          That looks off: we use values between {q.min.toLocaleString("en")} and {q.max.toLocaleString("en")}.
        </div>
      )}
    </>
  );
}

function MultiField({ q, input, progress, answer }: { q: MultiQuestion; input: BuildingInput; progress: Progress; answer: (v: AnswerValue) => void }) {
  const v = input[q.field];
  const toggle = (c: string) => answer(v?.includes(c as never) ? v.filter((x) => x !== c) : [...(v ?? []), c]);
  return (
    <div className="seg" role="group" aria-label={q.label}>
      {q.choices.map((c) => (
        <button key={c.id} type="button" role="checkbox" aria-checked={!!v?.includes(c.id)} onClick={() => toggle(c.id)}>
          {c.label}
        </button>
      ))}
      <button type="button" role="checkbox" aria-checked={v?.length === 0} onClick={() => answer([])}>
        {q.noneLabel}
      </button>
      <button type="button" role="checkbox" aria-checked={isDontKnow(q, input, progress)} onClick={() => answer(DONT_KNOW)}>
        Don't know
      </button>
    </div>
  );
}
