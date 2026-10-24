import type { Assessment, BuildingInput, Verdict } from "../../engine/types";
import { isSet, type FieldSource, type Sources } from "../../lib/sources";
import { eur, Icon, kw } from "../ui";

const VERDICT_LABEL: Record<Verdict, string> = { green: "Likely suitable", yellow: "Check first", red: "Not ready as is" };
const CONFIDENCE_LEVEL = { low: 1, medium: 2, high: 3 } as const;
const SOURCE_SUMMARY: Record<FieldSource, string> = {
  bill: "from your bill",
  photo: "from photos",
  you: "from you",
  range: "picked from a range",
  chat: "from the chat",
  example: "example data",
};

/** "Based on 3 values from your bill · 5 from you · 1 estimated by us". */
function basedOn(a: Assessment, sources: Sources, input: BuildingInput): string | null {
  const counts = new Map<string, number>();
  const add = (label: string) => counts.set(label, (counts.get(label) ?? 0) + 1);
  for (const src of ["bill", "photo", "chat", "you", "range", "example"] as FieldSource[]) {
    for (const [k, v] of Object.entries(sources)) if (v === src && isSet(input[k as keyof BuildingInput])) add(SOURCE_SUMMARY[src]);
  }
  for (const x of Object.values(a.assumedInputs)) add(`${x!.kind} by us`);
  if (!counts.size) return null;
  return `Based on ${[...counts].map(([label, n]) => `${n} ${label}`).join(" · ")}`;
}

export function Hero({ a, sources, input, title }: { a: Assessment; sources: Sources; input: BuildingInput; title: string }) {
  const level = CONFIDENCE_LEVEL[a.confidence];
  const based = basedOn(a, sources, input);
  return (
    <section className={`hero ${a.verdict}`}>
      <div className="light" aria-hidden>
        {(["red", "yellow", "green"] as Verdict[]).map((c) => (
          <i key={c} className={a.verdict === c ? `on ${c}` : ""} />
        ))}
      </div>
      <div>
        <h2>{VERDICT_LABEL[a.verdict]}</h2>
        <p>{a.headline}</p>
        <p className="small muted meta">
          <span className="tag">{title}</span> Confidence{" "}
          <span className="conf" aria-label={`${a.confidence} confidence`}>
            {[1, 2, 3].map((n) => (
              <b key={n} className={n <= level ? "on" : ""} />
            ))}
          </span>{" "}
          {a.confidence}
          {based && ` · ${based}`}
        </p>
      </div>
    </section>
  );
}

export function Kpis({ a }: { a: Assessment }) {
  const { heatLoad: L, costs: c } = a;
  const save = c && c.todayEur != null ? { low: c.todayEur - c.heatPumpRangeEur.high, high: c.todayEur - c.heatPumpRangeEur.low } : null;
  return (
    <div className="kpis">
      <div className="kpi">
        <div className="small muted">Heat pump size</div>
        <div className="v">{L.best != null ? kw(L.best) : "unknown"}</div>
        <div className="small muted">{L.range ? `range ${L.range.low.toFixed(0)}–${L.range.high.toFixed(0)} kW` : "add your bill"}</div>
      </div>
      <div className="kpi">
        <div className="small muted">Running costs</div>
        <div className="v">{c ? eur(c.heatPumpEur) : "n/a"}</div>
        <div className="small muted">{c?.todayEur != null ? `per year · today ${eur(c.todayEur)}` : "per year"}</div>
      </div>
      <div className="kpi">
        <div className="small muted">You could save</div>
        <div className={`v${save && save.high > 0 ? " save" : ""}`}>
          {save ? (save.low > 0 ? `${eur(save.low)}+` : save.high > 0 ? `up to ${eur(save.high)}` : "none") : "n/a"}
        </div>
        <div className="small muted">{save ? (save.low > 0 ? `up to ${eur(save.high)} per year` : "per year") : "no comparison price"}</div>
      </div>
    </div>
  );
}

export function NextStep({ a, onMore }: { a: Assessment; onMore: () => void }) {
  const [first, ...rest] = a.nextSteps;
  return (
    <section className="card next">
      <span className="n" aria-hidden>
        {first ? "1" : <Icon name="check" />}
      </span>
      <div>
        <b>Your next step</b>
        <p className="flush">{first ?? "Ask a heat pump installer for an on-site visit, and take this result with you."}</p>
        {!!rest.length && (
          <button type="button" className="link small" onClick={onMore}>
            + {rest.length} more thing{rest.length > 1 ? "s" : ""} you can do
          </button>
        )}
      </div>
    </section>
  );
}
