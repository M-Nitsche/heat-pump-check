import type { Assessment, BuildingInput, CheckStatus, Verdict, WhatIf, WhatIfResult } from "../engine/types";
import { isSet, type FieldSource, type Sources } from "../lib/sources";

const VERDICT_LABEL = { green: "Likely suitable", yellow: "Check first", red: "Not ready as is" } as const;
const STATUS_ICON: Record<CheckStatus, string> = { ok: "✓", info: "i", unknown: "?", warning: "!", obstacle: "✕" };

const eur = (v: number) => `${Math.round(v / 10) * 10} €`;
const kw = (v: number) => `${v.toFixed(1)} kW`;

const SUMMARY_LABEL: Record<FieldSource, string> = {
  bill: "from your bill",
  photo: "from photos",
  you: "entered by you",
  example: "from the example data",
};

/** "Based on 3 values from your bill · 5 entered by you · 1 assumed by us". */
function basedOn(a: Assessment, sources: Sources, input: BuildingInput): string | null {
  const counts = new Map<string, number>();
  const add = (label: string) => counts.set(label, (counts.get(label) ?? 0) + 1);
  for (const src of ["bill", "photo", "you", "example"] as FieldSource[]) {
    for (const [k, v] of Object.entries(sources)) if (v === src && isSet(input[k as keyof BuildingInput])) add(SUMMARY_LABEL[src]);
  }
  for (const x of Object.values(a.assumedInputs)) add(`${x!.kind} by us`);
  if (!counts.size) return null;
  return `Based on ${[...counts].map(([label, n]) => `${n} ${n === 1 ? "value" : "values"} ${label}`).join(" · ")}`;
}

const Pill = ({ v }: { v: Verdict }) => <span className={`pill pill-${v}`}>{v}</span>;

function Change({ w, a }: { w: WhatIf; a: Assessment }) {
  const delta = w.heatPumpDeltaEur;
  return (
    <span className="muted">
      {w.verdict === a.verdict ? (
        <>
          stays <Pill v={w.verdict} />
        </>
      ) : (
        <>
          <Pill v={a.verdict} /> → <Pill v={w.verdict} />
        </>
      )}
      {w.confidence !== a.confidence && ` · confidence ${a.confidence} → ${w.confidence}`}
      {delta != null && delta <= -10 && ` · running costs ~${eur(-delta)}/yr lower`}
      {delta == null && w.heatPumpEur != null && ` · running costs ~${eur(w.heatPumpEur)}/yr`}
    </span>
  );
}

function WhatIfList({ w, a }: { w: WhatIfResult; a: Assessment }) {
  if (!w.scenarios.length && !w.combined && !w.remaining.length) return null;
  return (
    <>
      <h3>What would change the result</h3>
      <ul className="whatif">
        {w.scenarios.map((s) => (
          <li key={s.id}>
            <span className={`kind kind-${s.kind}`}>{s.kind === "check" ? "if confirmed" : "if upgraded"}</span>
            <b>{s.title}</b>
            <Change w={s} a={a} />
          </li>
        ))}
        {w.combined && (
          <li>
            <span className="kind">all together</span>
            <b>{w.combined.includes?.map((t, i) => (i ? t[0].toLowerCase() + t.slice(1) : t)).join(" + ")}</b>
            <Change w={w.combined} a={a} />
          </li>
        )}
      </ul>
      {!!w.remaining.length && (
        <p className="hint">
          {w.scenarios.length || w.combined ? "Even then, still open: " : "Still open: "}
          {w.remaining.join("; ")}.
        </p>
      )}
    </>
  );
}

interface Props {
  a: Assessment;
  whatIf: WhatIfResult;
  sources: Sources;
  input: BuildingInput;
}

export function ResultCard({ a, whatIf, sources, input }: Props) {
  const { heatLoad: hl, costs } = a;
  const based = basedOn(a, sources, input);
  return (
    <div className="result">
      <div className={`verdict verdict-${a.verdict}`}>
        <span className="dot" aria-hidden />
        <div>
          <h2>{VERDICT_LABEL[a.verdict]}</h2>
          <p>{a.headline}</p>
          <p className="muted">Confidence: {a.confidence}</p>
          {based && <p className="muted">{based}</p>}
        </div>
      </div>

      <div className="kpis">
        <div>
          <span className="muted">Heat load</span>
          <b>{hl.best != null ? kw(hl.best) : "unknown"}</b>
          {hl.range && (
            <span className="muted">
              {kw(hl.range.low)}–{kw(hl.range.high)}
            </span>
          )}
        </div>
        <div>
          <span className="muted">Heating today</span>
          <b>{costs?.todayEur != null ? `${eur(costs.todayEur)}/yr` : "n/a"}</b>
        </div>
        <div>
          <span className="muted">With heat pump</span>
          <b>{costs ? `${eur(costs.heatPumpEur)}/yr` : "n/a"}</b>
          {costs && (
            <span className="muted">
              {eur(costs.heatPumpRangeEur.low)}–{eur(costs.heatPumpRangeEur.high)} · JAZ {a.flow.jaz}
            </span>
          )}
        </div>
      </div>

      <h3>Both estimates side by side</h3>
      <table className="methods">
        <tbody>
          <tr>
            <th>Floor area × age</th>
            <td>
              {hl.area ? `${kw(hl.area.kw.low)}–${kw(hl.area.kw.high)} (${hl.area.wPerM2.low}–${hl.area.wPerM2.high} W/m², ${hl.area.bandReason})` : "not enough data"}
            </td>
          </tr>
          <tr>
            <th>From consumption</th>
            <td>
              {hl.consumption
                ? `${kw(hl.consumption.kw)}: (${hl.consumption.consumptionKwh.toLocaleString("en")} kWh × ${hl.consumption.usefulHeatFactor} − ${Math.round(hl.consumption.hotWaterKwh).toLocaleString("en")} kWh hot water) ÷ 2,000 h${hl.consumption.reliability === "lowerBound" ? " (lower bound only)" : ""}`
                : "no consumption data"}
            </td>
          </tr>
        </tbody>
      </table>

      <h3>What we found</h3>
      <ul className="checks">
        {a.checks.map((c) => (
          <li key={c.id} className={`check-${c.status}`}>
            <span className="icon" aria-label={c.status}>
              {STATUS_ICON[c.status]}
            </span>
            <div>
              <b>{c.title}</b>
              <p>{c.detail}</p>
            </div>
          </li>
        ))}
      </ul>

      {!!a.nextSteps.length && (
        <>
          <h3>What you can do now</h3>
          <ol className="steps">
            {a.nextSteps.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ol>
        </>
      )}

      <WhatIfList w={whatIf} a={a} />

      <h3>A technician still has to check</h3>
      <ol className="tech">
        {a.technicianChecklist.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ol>

      <details>
        <summary>Assumptions</summary>
        <table className="assumptions">
          <tbody>
            {a.assumptions.map((x) => (
              <tr key={x.label}>
                <th>{x.label}</th>
                <td>{x.value}</td>
                <td className="muted">{x.source}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
