import { assess } from "./assess";
import { EFFICIENT_FLOW_C, MIN_COST_DELTA_EUR } from "./constants";
import { radiatorInventory } from "./flow";
import { extractSignals } from "./signals";
import type { Assessment, BuildingInput, Check, WhatIf, WhatIfResult } from "./types";

// "What would change the result?" Re-runs the engine on the input with one hypothetical
// change at a time. Scenarios only set inputs the engine already understands, so every
// outcome comes from the same rules as the real result; nothing here adds new numbers.

export interface Scenario {
  id: string;
  kind: WhatIf["kind"];
  title: string;
  /** One line on what it means in practice. */
  detail: string;
  apply: (b: BuildingInput) => BuildingInput;
}

/** Hypothetical changes that make sense for this home, given its current result. */
export function scenarioOptions(b: BuildingInput, a: Assessment): Scenario[] {
  const out: Scenario[] = [];
  if (!b.heat_distribution || b.heat_distribution === "underfloor" || b.heat_distribution === "none") return out;

  if (b.pipe_system === "single-pipe") {
    out.push({
      id: "convert-pipes",
      kind: "upgrade",
      title: "The single-pipe loop is converted to two-pipe",
      detail: "A larger job that the technician plans",
      apply: (x) => ({ ...x, pipe_system: "two-pipe" }),
    });
  } else if (b.pipe_system !== "two-pipe") {
    out.push({
      id: "confirm-two-pipe",
      kind: "check",
      title: "A technician confirms a two-pipe system",
      detail: "Each radiator has its own supply and return pipe",
      apply: (x) => ({ ...x, pipe_system: "two-pipe" }),
    });
  }

  const observed = b.flow_temperature_c != null || radiatorInventory(b, extractSignals(b)).complete;
  const atEfficientFlow = (x: BuildingInput): BuildingInput => ({ ...x, flow_temperature_c: EFFICIENT_FLOW_C });
  const tooHot = a.flow.flowClass === "55to60" || a.flow.flowClass === "gt60";
  if (tooHot && observed) {
    out.push({
      id: "upgrade-radiators",
      kind: "upgrade",
      title: `Larger radiators in the coldest rooms make ${EFFICIENT_FLOW_C} °C enough`,
      detail: "Usually only the rooms that warm up last",
      apply: atEfficientFlow,
    });
  } else if (!observed && (tooHot || a.flow.flowClass === "le55")) {
    out.push({
      id: "flow-test",
      kind: "check",
      title: `Your ${EFFICIENT_FLOW_C} °C test passes: every room stays warm`,
      detail: `Boiler set to ${EFFICIENT_FLOW_C} °C for a few cold days`,
      apply: atEfficientFlow,
    });
  }
  return out;
}

/** Checks that keep a result from green. Mirrors the verdict rule in assess.ts. */
export function blockingChecks(b: BuildingInput, a: Assessment): Check[] {
  return a.checks.filter(
    (c) =>
      c.status === "warning" ||
      c.status === "obstacle" ||
      c.id === "load-unknown" ||
      (c.id === "flow" && c.status === "unknown" && !b.heat_distribution),
  );
}

export function blockers(b: BuildingInput, a: Assessment): string[] {
  return blockingChecks(b, a).map((c) => c.title);
}

function outcome(id: string, kind: WhatIf["kind"], title: string, r: Assessment, base: Assessment): WhatIf {
  return {
    id,
    kind,
    title,
    verdict: r.verdict,
    confidence: r.confidence,
    heatPumpEur: r.costs?.heatPumpEur ?? null,
    heatPumpDeltaEur: r.costs && base.costs ? r.costs.heatPumpEur - base.costs.heatPumpEur : null,
  };
}

const changes = (w: WhatIf, base: Assessment) =>
  w.verdict !== base.verdict ||
  w.confidence !== base.confidence ||
  (w.heatPumpEur != null) !== (base.costs != null) ||
  Math.abs(w.heatPumpDeltaEur ?? 0) >= MIN_COST_DELTA_EUR;

export function whatIf(b: BuildingInput, base: Assessment = assess(b)): WhatIfResult {
  const applicable = scenarioOptions(b, base);
  const scenarios = applicable
    .map((s) => outcome(s.id, s.kind, s.title, assess(s.apply(b)), base))
    .filter((w) => changes(w, base));

  const all = applicable.reduce((x, s) => s.apply(x), b);
  const final = applicable.length ? assess(all) : base;
  const combinedOutcome = { ...outcome("combined", "upgrade", "All together", final, base), includes: applicable.map((s) => s.title) };
  const sameAs = (x: WhatIf, y: WhatIf) =>
    x.verdict === y.verdict && x.confidence === y.confidence && Math.abs((x.heatPumpEur ?? 0) - (y.heatPumpEur ?? 0)) < MIN_COST_DELTA_EUR;
  // Only worth showing when it adds something over every single scenario.
  const combined =
    applicable.length > 1 && changes(combinedOutcome, base) && !scenarios.some((s) => sameAs(s, combinedOutcome))
      ? combinedOutcome
      : null;

  return { scenarios, combined, remaining: final.verdict === "green" ? [] : blockers(all, final) };
}

/** The input with the given scenarios applied, in option order. */
export function applyScenarios(b: BuildingInput, options: Scenario[], ids: string[]): BuildingInput {
  return options.filter((o) => ids.includes(o.id)).reduce((x, o) => o.apply(x), b);
}
