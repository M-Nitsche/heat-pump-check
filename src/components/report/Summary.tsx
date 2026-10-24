import { useState } from "react";
import type { Assessment, BuildingInput, Verdict } from "../../engine/types";
import { eur, Icon, kw } from "../ui";
import { KpiExplainer, VerdictExplainer, type Kpi } from "./Explain";

const VERDICT_LABEL: Record<Verdict, string> = { green: "Likely suitable", yellow: "Check first", red: "Not ready as is" };
const CONFIDENCE_LEVEL = { low: 1, medium: 2, high: 3 } as const;
/** Thousands, for the tile: 24,300 → "24k". */
const k = (v: number) => `${Math.round(v / 1000)}k`;

export function Hero({ a, input, title, hasWhatIf }: { a: Assessment; input: BuildingInput; title: string; hasWhatIf: boolean }) {
  const [open, setOpen] = useState(false);
  const level = CONFIDENCE_LEVEL[a.confidence];
  return (
    <section className={`hero ${a.verdict}`}>
      <div className="light" aria-hidden>
        {(["red", "yellow", "green"] as Verdict[]).map((c) => (
          <i key={c} className={a.verdict === c ? `on ${c}` : ""} />
        ))}
      </div>
      <div className="hero-body">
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
        </p>
        <button type="button" className="explain-toggle" aria-expanded={open} aria-controls="verdict-explain" onClick={() => setOpen(!open)}>
          {open ? "Hide the explanation" : "How did we decide?"}
        </button>
        {open && (
          <div id="verdict-explain">
            <VerdictExplainer a={a} input={input} hasWhatIf={hasWhatIf} />
          </div>
        )}
      </div>
    </section>
  );
}

export function Kpis({ a, input }: { a: Assessment; input: BuildingInput }) {
  const [open, setOpen] = useState<Kpi | null>(null);
  const { heatLoad: L, costs: c } = a;
  const save = c && c.todayEur != null ? { low: c.todayEur - c.heatPumpRangeEur.high, high: c.todayEur - c.heatPumpRangeEur.low } : null;
  const tile = (which: Kpi, label: string, value: string, sub: string, valueClass = "") => (
    <button
      type="button"
      className={`kpi${open === which ? " open" : ""}`}
      aria-expanded={open === which}
      aria-controls="kpi-explain"
      onClick={() => setOpen(open === which ? null : which)}
    >
      <span className="small muted">{label}</span>
      <span className={`v${valueClass}`}>{value}</span>
      <span className="small muted">{sub}</span>
      <span className="kpi-how">{open === which ? "Hide" : "How is this calculated?"}</span>
    </button>
  );
  return (
    <>
      <div className="kpis">
        {tile("size", "Heat pump size", L.best != null ? kw(L.best) : "unknown", L.range ? `range ${L.range.low.toFixed(0)}–${L.range.high.toFixed(0)} kW` : "add your bill")}
        {tile("costs", "Running costs", c ? eur(c.heatPumpEur) : "n/a", c?.todayEur != null ? `per year · today ${eur(c.todayEur)}` : "per year")}
        {tile(
          "savings",
          "You could save",
          save ? (save.low > 0 ? `${eur(save.low)}+` : save.high > 0 ? `up to ${eur(save.high)}` : "none") : "n/a",
          save ? (save.low > 0 ? `up to ${eur(save.high)} per year` : "per year") : "no comparison price",
          save && save.high > 0 ? " save" : "",
        )}
        {tile(
          "invest",
          "Upfront cost",
          a.investment ? `${Math.round(a.investment.total.low / 1000)}–${k(a.investment.total.high)} €` : "n/a",
          a.investment ? `after subsidy from ${eur(a.investment.net.low)}` : "add your bill",
        )}
        {/* Inside the grid: CSS places it under the row on wide screens, right under its tile on phones. */}
        {open && (
          <section className={`card kpi-explain for-${open}`} id="kpi-explain">
            <KpiExplainer which={open} a={a} input={input} />
            <button type="button" className="link small" onClick={() => setOpen(null)}>
              Close
            </button>
          </section>
        )}
      </div>
    </>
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
