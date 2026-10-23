import type { Assessment, CheckStatus } from "../engine/types";

const VERDICT_LABEL = { green: "Likely suitable", yellow: "Check first", red: "Not ready as is" } as const;
const STATUS_ICON: Record<CheckStatus, string> = { ok: "✓", info: "i", unknown: "?", warning: "!", obstacle: "✕" };

const eur = (v: number) => `${Math.round(v / 10) * 10} €`;
const kw = (v: number) => `${v.toFixed(1)} kW`;

export function ResultCard({ a }: { a: Assessment }) {
  const { heatLoad: hl, costs } = a;
  return (
    <div className="result">
      <div className={`verdict verdict-${a.verdict}`}>
        <span className="dot" aria-hidden />
        <div>
          <h2>{VERDICT_LABEL[a.verdict]}</h2>
          <p>{a.headline}</p>
          <p className="muted">Confidence: {a.confidence}</p>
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
