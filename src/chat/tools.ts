import { assess } from "../engine/assess";
import type { Assessment, BuildingInput } from "../engine/types";
import { SOURCE_LABEL, type Sources } from "../lib/sources";
import { applies, applyAnswer, displayValue, isAnswered, markReviewed, nextStep, progressOf, DONT_KNOW, type Answer, type Progress, type Step } from "../questions/flow";
import { QUESTIONS } from "../questions/tree";
import type { AnalyzeTask } from "../shared/aiSchemas";
import type { ToolName } from "./toolSpecs";

// Runs the agent's tools against the app state. Pure: it returns the new state and the
// reply for the model, and the caller applies them. Replies only carry facts from the
// question tree and numbers from the engine, never anything the model made up.

export interface ToolState {
  input: BuildingInput;
  progress: Progress;
  sources: Sources;
}

export interface ToolOutcome {
  /** Fields to write into the app state, with source "chat". */
  patch: Partial<BuildingInput>;
  progress: Progress;
  reply: unknown;
  effect?: { upload?: AnalyzeTask; showResult?: true };
}

const round1 = (v: number) => Math.round(v * 10) / 10;
const round10 = (v: number) => Math.round(v / 10) * 10;

function stepReply(step: Step, b: BuildingInput, p: Progress) {
  switch (step.kind) {
    case "ask": {
      const q = step.question;
      const base = { type: q.kind === "upload" ? "upload" : "ask", question_id: q.id, label: q.label, ask: q.ask, help: q.help, why: q.why, dont_know: DONT_KNOW };
      switch (q.kind) {
        case "number":
          return { ...base, answer_with: "number", unit: q.unit, range: `${q.min}–${q.max}`, units: q.units?.map((u) => ({ id: u.id, label: u.label })), can_upload: q.upload };
        case "choice":
          return { ...base, answer_with: "choice id", choices: q.choices.map((c) => ({ id: c.id, label: c.label })), can_upload: q.upload };
        case "multi":
          return { ...base, answer_with: "list of choice ids, [] for none", choices: q.choices, none: q.noneLabel };
        case "upload":
          return { ...base, upload_kind: q.task, note: `Offer it; call request_upload with kind "${q.task}", or answer "${DONT_KNOW}" if they'd rather skip.` };
      }
      break;
    }
    case "review":
      return {
        type: "review",
        say: step.review.say,
        double_check: step.questions.map((q) => ({ question_id: q.id, label: q.label, current: displayValue(q, b, p) })),
      };
    case "no_go":
      return { type: "no_go", reasons: step.checks.map((c) => ({ title: c.title, detail: c.detail, homeowner_can: c.action })) };
    case "done":
      return { type: "done" };
  }
}

/** The next step for the model. Delivering a review counts as raising it, so it comes up once. */
function next(b: BuildingInput, p: Progress, a: Assessment) {
  const step = nextStep(b, p, a);
  const progress = step.kind === "review" ? markReviewed(p, step.review.id) : p;
  return { progress, next: stepReply(step, b, p) };
}

const now = (a: Assessment) => ({ colour: a.verdict, confidence: a.confidence, headline: a.headline });

function stateReply(s: ToolState, a: Assessment) {
  const { answered, total } = progressOf(s.input, s.progress);
  const facts = QUESTIONS.flatMap((q) => {
    const value = displayValue(q, s.input, s.progress);
    if (value == null) return [];
    const field = q.kind === "number" || q.kind === "multi" ? q.field : q.kind === "choice" ? (Object.keys(q.choices[0].patch)[0] as keyof BuildingInput) : undefined;
    const src = field ? s.sources[field] : undefined;
    return [{ question_id: q.id, label: q.label, value, ...(src ? { from: SOURCE_LABEL[src] } : {}) }];
  });
  // Every open question in one line each, so facts the homeowner volunteers early can be saved right away.
  const open = QUESTIONS.filter((q) => applies(q, s.input) && !isAnswered(q, s.input, s.progress)).map((q) => {
    const how =
      q.kind === "choice" || q.kind === "multi" ? q.choices.map((c) => c.id).join("|") : q.kind === "number" ? `number in ${q.unit}${q.units ? ` (units: ${q.units.map((u) => u.id).join("|")})` : ""}` : `upload ${q.task}`;
    return `${q.id}: ${q.label} [${how}]`;
  });
  return { progress: `${answered} of ${total} questions answered`, now: now(a), answered: facts, open_questions: open };
}

function resultReply(a: Assessment) {
  const L = a.heatLoad;
  return {
    colour: a.verdict,
    confidence: a.confidence,
    headline: a.headline,
    heat_pump_size_kw: L.best != null ? round1(L.best) : null,
    size_range_kw: L.range ? [round1(L.range.low), round1(L.range.high)] : null,
    size_method: L.method === "none" ? null : `${L.method === "area" ? "floor area × building age" : "consumption from the bill"}, because ${L.methodReason}`,
    water_temperature: { estimate: a.flow.reason, efficiency_jaz: a.flow.jaz, confidence: a.flow.confidence },
    running_costs_eur_per_year: a.costs
      ? {
          heat_pump: round10(a.costs.heatPumpEur),
          heat_pump_range: [round10(a.costs.heatPumpRangeEur.low), round10(a.costs.heatPumpRangeEur.high)],
          today: a.costs.todayEur != null ? round10(a.costs.todayEur) : null,
          prices: a.costs.fuelPriceLabel,
        }
      : null,
    checks: a.checks.map((c) => ({ status: c.status, title: c.title, detail: c.detail, homeowner_can: c.action, technician_checks: c.technician || undefined })),
    next_steps_for_homeowner: a.nextSteps,
    technician_must_check: a.technicianChecklist,
    assumptions: a.assumptions.map((x) => `${x.label}: ${x.value} (${x.source})`),
    not_covered_yet: "upfront cost, subsidies and payback",
  };
}

export function runTool(s: ToolState, name: ToolName | string, args: unknown): ToolOutcome {
  const keep = { patch: {}, progress: s.progress };
  switch (name) {
    case "get_state": {
      const a = assess(s.input);
      const n = next(s.input, s.progress, a);
      return { ...keep, progress: n.progress, reply: { ...stateReply(s, a), next: n.next } };
    }
    case "answer": {
      const answers = ((args as { answers?: Answer[] } | null)?.answers ?? []).filter((x) => x && typeof x.question_id === "string");
      let b = s.input;
      let p = s.progress;
      let patch: Partial<BuildingInput> = {};
      const saved: string[] = [];
      const errors: string[] = [];
      for (const ans of answers) {
        const r = applyAnswer(b, p, ans);
        if (!r.ok) {
          errors.push(r.error);
          continue;
        }
        b = { ...b, ...r.patch };
        p = r.progress;
        patch = { ...patch, ...r.patch };
        saved.push(r.saved);
      }
      if (!answers.length) errors.push("No answers given. Pass answers: [{ question_id, value, unit }].");
      const a = assess(b);
      const n = next(b, p, a);
      return { patch, progress: n.progress, reply: { saved, errors: errors.length ? errors : undefined, now: now(a), next: n.next } };
    }
    case "request_upload": {
      const kind = (args as { kind?: string } | null)?.kind;
      if (kind !== "bill" && kind !== "radiator" && kind !== "outdoor") {
        return { ...keep, reply: { error: 'kind must be "bill", "radiator" or "outdoor".' } };
      }
      return {
        ...keep,
        effect: { upload: kind },
        reply: { shown: true, note: "An upload button is now shown in the chat. Tell them they can take a photo or pick a file, then wait for the app's message about what was read." },
      };
    }
    case "continue_check": {
      const p = { ...s.progress, pastNoGo: true };
      const a = assess(s.input);
      const n = next(s.input, p, a);
      return { patch: {}, progress: n.progress, reply: { ok: true, next: n.next } };
    }
    case "get_result":
      return { ...keep, reply: resultReply(assess(s.input)) };
    case "show_result":
      return { ...keep, effect: { showResult: true }, reply: { shown: true } };
    default:
      return { ...keep, reply: { error: `Unknown tool "${name}".` } };
  }
}
