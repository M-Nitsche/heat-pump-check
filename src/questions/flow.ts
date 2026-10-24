import { assess } from "../engine/assess";
import type { Assessment, BuildingInput, Check } from "../engine/types";
import { QUESTIONS, REVIEWS, questionById, type Choice, type ChoiceQuestion, type NumberQuestion, type Question, type Review } from "./tree";

// Walks the question tree: in order, skipping what doesn't apply or is already answered,
// looping back once when the engine flags a contradiction, and stopping early when the
// engine finds a no-go. Pure functions, so the wizard, the chat and the tests share them.

export interface Progress {
  /** Questions answered with "don't know". */
  unknown: string[];
  /** Uploads that were sent or declined. */
  done: string[];
  /** Reviews already raised once. */
  reviewed: string[];
  /** The homeowner chose to go on after a no-go. */
  pastNoGo: boolean;
  /** Skipped for now: not answered, not asked again until the homeowner comes back to them. */
  later: string[];
}

export const NO_PROGRESS: Progress = { unknown: [], done: [], reviewed: [], pastNoGo: false, later: [] };

/** The answer value that means "don't know" (or "skip" for an upload). */
export const DONT_KNOW = "dont_know";

const same = (x: unknown, y: unknown) => (x ?? null) === (y ?? null);
const matches = (patch: Partial<BuildingInput>, b: BuildingInput) =>
  Object.entries(patch).every(([k, v]) => same(b[k as keyof BuildingInput], v));
const without = (list: string[], id: string) => list.filter((x) => x !== id);
const withId = (list: string[], id: string) => (list.includes(id) ? list : [...list, id]);

export const applies = (q: Question, b: BuildingInput) => !q.when || q.when(b);

export function currentChoice(q: ChoiceQuestion, b: BuildingInput): Choice | null {
  return q.choices.find((c) => (c.is ? c.is(b) : matches(c.patch, b))) ?? null;
}

/** The choice that doubles as "don't know" (e.g. "Not sure"), if any. */
export const dontKnowChoice = (q: ChoiceQuestion) => (q.dontKnow ? q.choices.find((c) => matches(c.patch, q.dontKnow as BuildingInput)) : undefined);

/** Whether the answer on record is "don't know" (a stored dontKnow value counts, unless a choice doubles as it). */
export function isDontKnow(q: Question, b: BuildingInput, p: Progress): boolean {
  if (p.unknown.includes(q.id)) return true;
  return q.kind === "choice" && !!q.dontKnow && !dontKnowChoice(q) && matches(q.dontKnow, b);
}

/** Forgets a "don't know" once a real value is typed in. */
export const knownAgain = (p: Progress, id: string): Progress => (p.unknown.includes(id) ? { ...p, unknown: without(p.unknown, id) } : p);

export function numberValue(q: NumberQuestion, b: BuildingInput): number | null {
  if (q.read) return q.read(b);
  const v = b[q.field];
  return typeof v === "number" ? v : null;
}

export function isAnswered(q: Question, b: BuildingInput, p: Progress): boolean {
  if (p.unknown.includes(q.id) || p.done.includes(q.id)) return true;
  switch (q.kind) {
    case "number":
      return numberValue(q, b) != null;
    case "choice":
      return currentChoice(q, b) != null || (!!q.dontKnow && matches(q.dontKnow, b));
    case "multi":
      return b[q.field] != null;
    case "upload":
      return q.answered ? q.answered(b) : false;
  }
}

/** The answer in words, or null when not answered. */
export function displayValue(q: Question, b: BuildingInput, p: Progress): string | null {
  if (p.unknown.includes(q.id)) return "don't know";
  switch (q.kind) {
    case "number": {
      const v = numberValue(q, b);
      if (v == null) return null;
      return q.unit === "year" ? String(v) : `${v.toLocaleString("en")} ${q.unit}`;
    }
    case "choice": {
      const c = currentChoice(q, b);
      if (c) return c.label;
      return q.dontKnow && matches(q.dontKnow, b) ? "don't know" : null;
    }
    case "multi": {
      const v = b[q.field];
      if (v == null) return null;
      return v.length ? q.choices.filter((c) => v.includes(c.id)).map((c) => c.label).join(", ") : q.noneLabel;
    }
    case "upload":
      if (q.answered?.(b)) return "sent";
      return p.done.includes(q.id) ? "done" : null;
  }
}

export type Step =
  | { kind: "no_go"; checks: Check[] }
  | { kind: "review"; review: Review; questions: Question[] }
  | { kind: "ask"; question: Question }
  | { kind: "done" };

/** "core": only the questions that decide the result; "all": core first, then the details. */
export type Pass = "core" | "all";

/** Questions still to ask in this pass, most important first; skipped ones wait until asked for. */
export function openQuestions(b: BuildingInput, p: Progress, pass: Pass = "all"): Question[] {
  const open = QUESTIONS.filter((q) => applies(q, b) && !isAnswered(q, b, p) && !p.later.includes(q.id));
  const core = open.filter((q) => q.core);
  return pass === "core" ? core : [...core, ...open.filter((q) => !q.core)];
}

export function nextStep(b: BuildingInput, p: Progress, a: Assessment = assess(b), pass: Pass = "all"): Step {
  const obstacles = a.checks.filter((c) => c.status === "obstacle");
  if (obstacles.length && !p.pastNoGo) return { kind: "no_go", checks: obstacles };
  const review = REVIEWS.find((r) => !p.reviewed.includes(r.id) && a.checks.some((c) => c.id === r.check));
  if (review) {
    return { kind: "review", review, questions: review.questions.map(questionById).filter((q): q is Question => !!q && applies(q, b)) };
  }
  const [q] = openQuestions(b, p, pass);
  return q ? { kind: "ask", question: q } : { kind: "done" };
}

/** Questions that apply to this home, and how many of them are answered. */
export function progressOf(b: BuildingInput, p: Progress) {
  const open = QUESTIONS.filter((q) => applies(q, b));
  return { answered: open.filter((q) => isAnswered(q, b, p)).length, total: open.length };
}

export type AnswerValue = number | string | boolean | string[] | null;
export interface Answer {
  question_id: string;
  value: AnswerValue;
  /** For number questions with several units, e.g. "litres_oil". */
  unit?: string | null;
}
export type Applied =
  | { ok: true; question: Question; patch: Partial<BuildingInput>; progress: Progress; saved: string }
  | { ok: false; error: string };

const fail = (error: string): Applied => ({ ok: false, error });
const norm = (v: unknown) => String(v).trim().toLowerCase();

function clearPatch(q: Question, b: BuildingInput): Partial<BuildingInput> {
  switch (q.kind) {
    case "number":
      return q.write ? q.write(null, b) : { [q.field]: null };
    case "choice":
      return q.dontKnow ?? Object.fromEntries(q.choices.flatMap((c) => Object.keys(c.patch)).map((k) => [k, null]));
    case "multi":
      return { [q.field]: null };
    case "upload":
      return {};
  }
}

/** Turns one answer into input changes. Validates against the tree, so out-of-range or unknown values are rejected, not guessed. */
export function applyAnswer(b: BuildingInput, p: Progress, ans: Answer): Applied {
  const q = questionById(ans.question_id);
  if (!q) return fail(`Unknown question_id "${ans.question_id}". Use one from get_state.`);
  const said = (text: string) => `${q.label}: ${text}`;

  if (ans.value === DONT_KNOW || ans.value === null) {
    const answered = { ...p, later: without(p.later, q.id) };
    const progress = q.kind === "upload" ? { ...answered, done: withId(p.done, q.id) } : { ...answered, unknown: withId(p.unknown, q.id) };
    return { ok: true, question: q, patch: clearPatch(q, b), progress, saved: said(q.kind === "upload" ? "skipped" : "don't know") };
  }
  const progress = { ...p, unknown: without(p.unknown, q.id), later: without(p.later, q.id) };

  switch (q.kind) {
    case "number": {
      const raw = typeof ans.value === "number" ? ans.value : Number(String(ans.value).replace(/[\s,](?=\d{3}\b)/g, "").replace(",", "."));
      if (!Number.isFinite(raw)) return fail(`${q.label} needs a number, got "${String(ans.value)}".`);
      const unit = q.units?.find((u) => u.id === ans.unit) ?? q.units?.[0];
      if (ans.unit && q.units && !q.units.some((u) => u.id === ans.unit)) {
        return fail(`Unknown unit "${ans.unit}" for ${q.label}. Use one of: ${q.units.map((u) => u.id).join(", ")}.`);
      }
      const v = Math.round(raw * (unit?.factor ?? 1));
      if (v < q.min || v > q.max) {
        return fail(`${v.toLocaleString("en")} ${q.unit} is outside what we can use for ${q.label.toLowerCase()} (${q.min}–${q.max.toLocaleString("en")}). Ask again, or record "don't know".`);
      }
      const patch = q.write ? q.write(v, b) : { [q.field]: v };
      const converted = unit && unit.factor !== 1 ? ` (from ${raw.toLocaleString("en")} ${unit.label})` : "";
      return { ok: true, question: q, patch, progress, saved: said(`${q.unit === "year" ? v : `${v.toLocaleString("en")} ${q.unit}`}${converted}`) };
    }
    case "choice": {
      const c = q.choices.find((x) => norm(x.id) === norm(ans.value) || norm(x.label) === norm(ans.value));
      if (!c) return fail(`"${String(ans.value)}" isn't a choice for ${q.label}. Use one of: ${q.choices.map((x) => x.id).join(", ")}, or "${DONT_KNOW}".`);
      return { ok: true, question: q, patch: c.patch, progress, saved: said(c.label) };
    }
    case "multi": {
      const ids = Array.isArray(ans.value) ? ans.value.map(norm) : norm(ans.value) === "none" ? [] : [norm(ans.value)];
      const bad = ids.filter((id) => !q.choices.some((c) => c.id === id));
      if (bad.length) return fail(`Unknown ${q.label.toLowerCase()}: ${bad.join(", ")}. Use any of: ${q.choices.map((c) => c.id).join(", ")}, or [] for none.`);
      const value = q.choices.filter((c) => ids.includes(c.id)).map((c) => c.id);
      return { ok: true, question: q, patch: { [q.field]: value }, progress, saved: said(value.length ? q.choices.filter((c) => value.includes(c.id)).map((c) => c.label).join(", ") : q.noneLabel) };
    }
    case "upload":
      return fail(`${q.label} is an upload: call request_upload with kind "${q.task}", or answer "${DONT_KNOW}" to skip it.`);
  }
}

/** Puts a question aside without an answer; it comes back when the homeowner asks for it. */
export const markLater = (p: Progress, id: string): Progress => ({ ...p, later: withId(p.later, id) });

/** Marks an upload question as handled once its file was read. */
export const markDone = (p: Progress, id: string): Progress => ({ ...p, done: withId(p.done, id), later: without(p.later, id) });
export const markReviewed = (p: Progress, id: string): Progress => ({ ...p, reviewed: withId(p.reviewed, id) });
