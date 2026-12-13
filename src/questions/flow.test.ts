import { describe, expect, it } from "vitest";
import { EXAMPLE_HOMES } from "../exampleHomes";
import { assess } from "../engine/assess";
import type { BuildingInput } from "../engine/types";
import { applyAnswer, DONT_KNOW, isAnswered, markLater, nextStep, NO_PROGRESS, openQuestions, progressOf, type Answer, type Progress } from "./flow";
import { QUESTIONS, SECTIONS } from "./tree";

const EMPTY: BuildingInput = {
  construction_year: null,
  floor_area_m2: null,
  renovation_status: null,
  heat_distribution: null,
  annual_consumption_kwh: null,
  energy_carrier: null,
  pipe_system: null,
  flow_temperature_c: null,
  persons_in_household: null,
  hot_water_via_heating: null,
};

/** Applies answers in order, like a conversation would. */
function run(answers: Answer[], start: BuildingInput = EMPTY, p: Progress = NO_PROGRESS) {
  let b = start;
  for (const ans of answers) {
    const r = applyAnswer(b, p, ans);
    if (!r.ok) throw new Error(r.error);
    b = { ...b, ...r.patch };
    p = r.progress;
  }
  return { b, p };
}
const ask = (b: BuildingInput, p: Progress = NO_PROGRESS) => {
  const s = nextStep(b, p);
  return s.kind === "ask" ? s.question.id : s.kind;
};

describe("the question tree", () => {
  it("has unique question ids and choice ids", () => {
    expect(new Set(QUESTIONS.map((q) => q.id)).size).toBe(QUESTIONS.length);
    for (const q of QUESTIONS) if (q.kind === "choice") expect(new Set(q.choices.map((c) => c.id)).size, q.id).toBe(q.choices.length);
  });
  it("lists questions section by section, in the questionnaire's order", () => {
    const order = QUESTIONS.map((q) => SECTIONS.findIndex((s) => s.id === q.section));
    expect(order.every((x) => x >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
});

describe("walking the tree", () => {
  it("starts with today's heating and follows the questionnaire order", () => {
    expect(ask(EMPTY)).toBe("carrier");
    const { b } = run([
      { question_id: "carrier", value: "gas" },
      { question_id: "delivery", value: "radiators" },
    ]);
    expect(ask(b)).toBe("outdoor_space");
  });
  it("skips the radiator section for underfloor heating", () => {
    const { b, p } = run([
      { question_id: "carrier", value: "gas" },
      { question_id: "delivery", value: "underfloor" },
      { question_id: "outdoor_space", value: "yes" },
      { question_id: "outdoor_photo", value: DONT_KNOW },
      { question_id: "neighbours", value: "far" },
      { question_id: "year", value: 2010 },
      { question_id: "area", value: 150 },
      { question_id: "all_rooms_heated", value: "yes" },
      { question_id: "consumption", value: 18000 },
      { question_id: "hot_water", value: "yes" },
      { question_id: "persons", value: 3 },
      { question_id: "other_heat", value: [] },
    ]);
    expect(ask(b, p)).toBe("boiler_age");
  });
  it("ends early on a no-go and goes on only when the homeowner wants to", () => {
    const { b, p } = run([
      { question_id: "carrier", value: "oil" },
      { question_id: "delivery", value: "radiators" },
      { question_id: "outdoor_space", value: "no" },
    ]);
    const s = nextStep(b, p);
    expect(s.kind).toBe("no_go");
    if (s.kind === "no_go") expect(s.checks.map((c) => c.id)).toContain("outdoor-space");
    // Questions about the spot no longer apply.
    expect(ask(b, { ...p, pastNoGo: true })).toBe("year");
  });
  it("treats no water-based heating as a no-go", () => {
    const { b } = run([{ question_id: "delivery", value: "none" }]);
    expect(nextStep(b, NO_PROGRESS).kind).toBe("no_go");
  });
  it("accepts don't know, moves on, and forgets it once the answer comes", () => {
    const first = run([{ question_id: "carrier", value: DONT_KNOW }]);
    expect(first.p.unknown).toContain("carrier");
    expect(ask(first.b, first.p)).toBe("delivery");
    const later = run([{ question_id: "carrier", value: "oil" }], first.b, first.p);
    expect(later.p.unknown).not.toContain("carrier");
    expect(later.b.energy_carrier).toBe("oil");
  });
  it("'not sure' about the outdoor spot is the don't-know answer there", () => {
    const { b } = run([{ question_id: "outdoor_space", value: DONT_KNOW }]);
    expect(b.outdoor_space).toBe("unsure");
  });
  it("converts litres of oil and m³ of gas with the challenge's factors", () => {
    expect(run([{ question_id: "consumption", value: 1800, unit: "litres_oil" }]).b.annual_consumption_kwh).toBe(18000);
    expect(run([{ question_id: "consumption", value: "1,800", unit: "m3_gas" }]).b.annual_consumption_kwh).toBe(18000);
  });
  it("rejects values outside the plausible range instead of guessing", () => {
    expect(applyAnswer(EMPTY, NO_PROGRESS, { question_id: "area", value: 5 }).ok).toBe(false);
    expect(applyAnswer(EMPTY, NO_PROGRESS, { question_id: "delivery", value: "heat pump" }).ok).toBe(false);
    expect(applyAnswer(EMPTY, NO_PROGRESS, { question_id: "nope", value: 1 }).ok).toBe(false);
  });
  it("loops back to the floor area when it includes unheated rooms", () => {
    const { b, p } = run([
      { question_id: "area", value: 220 },
      { question_id: "all_rooms_heated", value: "no" },
      { question_id: "area_heated_only", value: "no" },
    ]);
    expect(b.floor_area_m2).toBeNull();
    expect(QUESTIONS.findIndex((q) => q.id === ask(b, { ...p, pastNoGo: true }))).toBeLessThanOrEqual(QUESTIONS.findIndex((q) => q.id === "area"));
    const fixed = run([{ question_id: "area", value: 160 }, { question_id: "area_heated_only", value: "yes" }], b, p);
    expect(fixed.b.floor_area_m2).toBe(160);
    expect(assess(fixed.b).checks.some((c) => c.id === "unheated-rooms")).toBe(false);
  });
  it("raises a contradiction once, then carries on", () => {
    const { b, p } = run([
      { question_id: "carrier", value: "gas" },
      { question_id: "delivery", value: "underfloor" },
      { question_id: "outdoor_space", value: "yes" },
      { question_id: "year", value: 2010 },
      { question_id: "area", value: 120 },
      { question_id: "consumption", value: 38000 },
    ]);
    const s = nextStep(b, p);
    expect(s.kind).toBe("review");
    if (s.kind !== "review") return;
    expect(s.questions.map((q) => q.id)).toContain("area");
    expect(nextStep(b, { ...p, reviewed: [s.review.id] }).kind).toBe("ask");
  });
  it("stores the radiator count in the radiator notes without losing them", () => {
    const start = { ...EMPTY, heat_distribution: "radiators" as const, radiator_info: "valves not presettable" };
    const { b } = run([{ question_id: "radiator_count", value: 11 }], start);
    expect(b.radiator_info).toBe("11 radiators, valves not presettable");
    expect(run([{ question_id: "radiator_count", value: 9 }], b).b.radiator_info).toBe("9 radiators, valves not presettable");
  });
});

describe("the example homes", () => {
  for (const b of EXAMPLE_HOMES) {
    it(`${b.building_id}: only asks what isn't known yet`, () => {
      const answered = QUESTIONS.filter((q) => isAnswered(q, b, NO_PROGRESS)).map((q) => q.id);
      expect(answered).toEqual(expect.arrayContaining(["year", "area", "delivery"]));
      expect(answered.includes("consumption")).toBe(b.annual_consumption_kwh != null);
      expect(answered.includes("carrier")).toBe(b.energy_carrier != null);
      expect(progressOf(b, NO_PROGRESS).answered).toBeLessThan(progressOf(b, NO_PROGRESS).total);
    });
  }
});

describe("important questions first", () => {
  const core = [
    { question_id: "carrier", value: "gas" },
    { question_id: "delivery", value: "radiators" },
    { question_id: "outdoor_space", value: "yes" },
  ];
  it("asks every core question before any detail", () => {
    const { b, p } = run(core);
    expect(ask(b, p)).toBe("year");
    const ids = openQuestions(b, p).map((q) => q.id);
    const firstDetail = ids.findIndex((id) => !QUESTIONS.find((q) => q.id === id)!.core);
    expect(ids.slice(0, firstDetail)).toEqual(["year", "renovation", "area", "consumption"]);
  });
  it("the core pass is done once the core questions are answered", () => {
    const { b, p } = run([...core, { question_id: "year", value: 1985 }, { question_id: "renovation", value: "some" }, { question_id: "area", value: 140 }, { question_id: "consumption", value: 30000 }]);
    expect(nextStep(b, p, undefined, "core").kind).toBe("done");
    expect(ask(b, p)).toBe("outdoor_photo");
  });
  it("skipped questions wait, and come back as open once answered or asked for", () => {
    const { b, p } = run(core);
    const later = markLater(p, "year");
    expect(ask(b, later)).toBe("renovation");
    expect(openQuestions(b, later).map((q) => q.id)).not.toContain("year");
    const r = applyAnswer(b, later, { question_id: "year", value: 1990 });
    expect(r.ok && r.progress.later).toEqual([]);
  });
});

describe("solar panels question", () => {
  it("is a detail in the money section, asked after the core questions", () => {
    const pv = QUESTIONS.find((q) => q.id === "pv")!;
    expect(pv.section).toBe("money");
    expect(pv.core).toBeUndefined();
    const r = applyAnswer(EMPTY, NO_PROGRESS, { question_id: "pv", value: "planned" });
    expect(r.ok && r.patch).toEqual({ solar_pv: "planned" });
  });
});
