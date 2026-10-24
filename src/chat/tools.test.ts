import { describe, expect, it } from "vitest";
import { assess } from "../engine/assess";
import type { BuildingInput } from "../engine/types";
import { NO_PROGRESS } from "../questions/flow";
import { TOOL_SPECS } from "./toolSpecs";
import { runTool, type ToolState } from "./tools";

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
const start: ToolState = { input: EMPTY, progress: NO_PROGRESS, sources: {} };
type Reply = Record<string, any>;

describe("chat tools", () => {
  it("handles every tool the agent is told about", () => {
    for (const t of TOOL_SPECS) {
      const out = runTool(start, t.name, t.name === "request_upload" ? { kind: "bill" } : { answers: [] });
      expect((out.reply as Reply).error, t.name).toBeUndefined();
    }
  });
  it("get_state names the first question with its choices", () => {
    const r = runTool(start, "get_state", {}).reply as Reply;
    expect(r.next).toMatchObject({ type: "ask", question_id: "carrier" });
    expect(r.next.choices.map((c: Reply) => c.id)).toContain("oil");
  });
  it("saves several answers at once and moves on", () => {
    const out = runTool(start, "answer", {
      answers: [
        { question_id: "carrier", value: "oil", unit: null },
        { question_id: "consumption", value: 1800, unit: "litres_oil" },
      ],
    });
    expect(out.patch).toMatchObject({ energy_carrier: "oil", annual_consumption_kwh: 18000 });
    const r = out.reply as Reply;
    expect(r.saved).toHaveLength(2);
    expect(r.next.question_id).toBe("delivery");
  });
  it("reports invalid answers instead of saving them", () => {
    const out = runTool(start, "answer", { answers: [{ question_id: "area", value: 3, unit: null }] });
    expect(out.patch).toEqual({});
    expect((out.reply as Reply).errors[0]).toContain("outside");
  });
  it("raises a review once", () => {
    const input = { ...EMPTY, energy_carrier: "gas" as const, heat_distribution: "underfloor" as const, outdoor_space: "yes" as const, construction_year: 2010, floor_area_m2: 120, annual_consumption_kwh: 38000 };
    const first = runTool({ ...start, input }, "get_state", {});
    expect((first.reply as Reply).next.type).toBe("review");
    const second = runTool({ ...start, input, progress: first.progress }, "get_state", {});
    expect((second.reply as Reply).next.type).not.toBe("review");
  });
  it("asks for uploads and the result screen through effects", () => {
    expect(runTool(start, "request_upload", { kind: "radiator" }).effect).toEqual({ upload: "radiator" });
    expect(runTool(start, "request_upload", { kind: "selfie" }).effect).toBeUndefined();
    expect(runTool(start, "show_result", {}).effect).toEqual({ showResult: true });
  });
  it("continue_check goes past a no-go", () => {
    const input = { ...EMPTY, heat_distribution: "none" as const };
    expect((runTool({ ...start, input }, "get_state", {}).reply as Reply).next.type).toBe("no_go");
    const out = runTool({ ...start, input }, "continue_check", {});
    expect(out.progress.pastNoGo).toBe(true);
    expect((out.reply as Reply).next.type).toBe("ask");
  });
  it("get_result only repeats the engine's numbers", () => {
    const input: BuildingInput = { ...EMPTY, construction_year: 1995, floor_area_m2: 150, heat_distribution: "radiators", annual_consumption_kwh: 20000, energy_carrier: "gas" };
    const r = runTool({ ...start, input }, "get_result", {}).reply as Reply;
    const a = assess(input);
    expect(r.colour).toBe(a.verdict);
    expect(r.heat_pump_size_kw).toBeCloseTo(a.heatLoad.best!, 1);
    expect(r.checks).toHaveLength(a.checks.length);
  });
});

describe("get_state for volunteered facts", () => {
  it("lists every open question with its allowed answers", () => {
    const r = runTool(start, "get_state", {}).reply as Reply;
    expect(r.open_questions).toEqual(expect.arrayContaining([expect.stringMatching(/^year: Year built \[number/), expect.stringMatching(/^delivery: .*radiators/)]));
    const after = runTool({ ...start, input: { ...EMPTY, construction_year: 1975 } }, "get_state", {}).reply as Reply;
    expect(after.open_questions.some((q: string) => q.startsWith("year:"))).toBe(false);
  });
});
