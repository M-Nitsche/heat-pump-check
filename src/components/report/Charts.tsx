import { CONSUMPTION_UNCERTAINTY, EFFICIENT_FLOW_C, JAZ, PRICE_HP_ELECTRICITY_EUR_PER_KWH } from "../../engine/constants";
import type { Assessment, EnergyCarrier, FlowClass } from "../../engine/types";
import { useWidth } from "../../lib/useWidth";
import { eur } from "../ui";

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
/** How far the "at least" arrow reaches for a lower-bound consumption estimate (drawing only). */
const LOWER_BOUND_ARROW = 1.6;

/** Both heat-load methods on one kW axis, so agreement or a contradiction is visible at a glance. */
export function LoadStrip({ a }: { a: Assessment }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const L = a.heatLoad;
  if (L.best == null || !L.range) {
    return (
      <div ref={ref}>
        <p className="muted">Not enough data for a heat-load estimate yet. Add your bill, or the floor area and construction year.</p>
      </div>
    );
  }
  const { area, consumption: cons, range, best } = L;
  const lowerBound = cons?.reliability === "lowerBound";
  const consHigh = cons ? cons.kw * (lowerBound ? LOWER_BOUND_ARROW : 1 + CONSUMPTION_UNCERTAINTY) : 0;
  const max = Math.ceil((Math.max(range.high, area?.kw.high ?? 0, consHigh, 8) * 1.08) / 5) * 5;
  const W = Math.max(280, width), x0 = 14, x1 = W - 14;
  const x = (k: number) => x0 + (Math.min(k, max) / max) * (x1 - x0);
  const ticks = Array.from({ length: max / 5 + 1 }, (_, i) => i * 5);
  // Label every 10 kW when 5 kW steps are too close for "20 kW" to fit.
  const labelEvery = x(5) - x(0) < 44 ? 10 : 5;
  const contradiction = a.checks.find((c) => c.id.startsWith("contradiction"));

  return (
    <div ref={ref}>
      <svg viewBox={`0 0 ${W} 214`} width={W} className="chart" role="img" aria-label={`Heat load: our estimate about ${best.toFixed(1)} kW`}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={x(t)} x2={x(t)} y1={18} y2={186} stroke="var(--border)" />
            {t % labelEvery === 0 && (
              <text x={x(t)} y={204} fontSize={12} textAnchor={t === 0 ? "start" : t === max ? "end" : "middle"} className="mut">
                {t} kW
              </text>
            )}
          </g>
        ))}
        {area && (
          <g>
            <text x={x0} y={14} fontSize={12.5} fontWeight={600}>
              From floor area × building age
            </text>
            <rect x={x(area.kw.low)} y={22} width={x(area.kw.high) - x(area.kw.low)} height={20} rx={6} fill="var(--band)" />
            <text x={Math.min(x(area.kw.high) + 6, W - 70)} y={37} fontSize={12} className="mut">
              {area.kw.low.toFixed(1)}–{area.kw.high.toFixed(1)}
            </text>
          </g>
        )}
        {cons && cons.kw > 0 && (
          <g>
            <text x={x0} y={70} fontSize={12.5} fontWeight={600}>
              From your bill{lowerBound ? " (at least)" : ""}
            </text>
            {lowerBound ? (
              <>
                <line x1={x(cons.kw)} x2={x(cons.kw * LOWER_BOUND_ARROW)} y1={88} y2={88} stroke="var(--info)" strokeWidth={3} strokeDasharray="4 4" />
                <path d={`M${x(cons.kw * LOWER_BOUND_ARROW)} 82 l8 6 -8 6z`} fill="var(--info)" />
              </>
            ) : (
              <line x1={x(cons.kw * (1 - CONSUMPTION_UNCERTAINTY))} x2={x(cons.kw * (1 + CONSUMPTION_UNCERTAINTY))} y1={88} y2={88} stroke="var(--info)" strokeWidth={3} />
            )}
            <circle cx={x(cons.kw)} cy={88} r={7} fill="var(--info)" />
            <text x={x(cons.kw)} y={112} fontSize={12} textAnchor="middle" className="mut">
              {cons.kw.toFixed(1)}
            </text>
          </g>
        )}
        <text x={x0} y={136} fontSize={12.5} fontWeight={600}>
          Our estimate
        </text>
        <rect x={x(range.low)} y={146} width={Math.max(4, x(range.high) - x(range.low))} height={12} rx={6} fill="none" stroke="var(--text)" strokeWidth={1.5} />
        <circle cx={x(best)} cy={152} r={10} fill="var(--accent)" />
        <text x={x(best)} y={180} fontSize={13} fontWeight={700} textAnchor="middle">
          ~{best.toFixed(1)} kW
        </text>
      </svg>
      <p className="chart-note">
        {contradiction ? (
          <>
            <b>{contradiction.title}.</b> {contradiction.detail}
          </>
        ) : (
          `${cap(L.methodReason)}.`
        )}
      </p>
    </div>
  );
}

/** Today vs. heat pump per year; the whisker is one efficiency class better or worse. */
export function CostBars({ a, carrier }: { a: Assessment; carrier: EnergyCarrier | null }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const c = a.costs;
  if (!c) {
    return (
      <div ref={ref}>
        <p className="muted">
          {a.flow.jaz == null
            ? "No running costs: above 60 °C flow temperature the hackathon challenge gave no efficiency value, and we don't guess."
            : "Add your yearly consumption or the floor area and year to see running costs."}
        </p>
      </div>
    );
  }
  const max = Math.max(c.todayEur ?? 0, c.heatPumpRangeEur.high) * 1.12;
  const W = Math.max(280, width), x0 = 96;
  const x = (e: number) => x0 + (e / max) * (W - x0 - 64);
  const r = c.heatPumpRangeEur;
  return (
    <div ref={ref}>
      <svg viewBox={`0 0 ${W} ${c.todayEur != null ? 112 : 60}`} width={W} className="chart" role="img" aria-label="Running costs per year">
        {c.todayEur != null && (
          <g>
            <text x={0} y={30} fontSize={13} fontWeight={600}>
              Today
            </text>
            <text x={0} y={46} fontSize={11.5} className="mut">
              {carrier === "oil" ? "heating oil" : "gas"}
            </text>
            <rect x={x0} y={18} width={x(c.todayEur) - x0} height={26} rx={6} fill="var(--grey)" />
            <text x={x(c.todayEur) + 6} y={36} fontSize={13} fontWeight={700}>
              {eur(c.todayEur)}
            </text>
          </g>
        )}
        <g transform={c.todayEur != null ? "" : "translate(0 -52)"}>
          <text x={0} y={82} fontSize={13} fontWeight={600}>
            Heat pump
          </text>
          <text x={0} y={98} fontSize={11.5} className="mut">
            JAZ {a.flow.jaz}
          </text>
          <rect x={x0} y={70} width={x(c.heatPumpEur) - x0} height={26} rx={6} fill="var(--accent)" />
          <line x1={x(r.low)} x2={x(r.high)} y1={83} y2={83} stroke="var(--text)" strokeWidth={2} />
          {[r.low, r.high].map((e, i) => (
            <line key={i} x1={x(e)} x2={x(e)} y1={76} y2={90} stroke="var(--text)" strokeWidth={2} />
          ))}
          <text x={x(Math.max(c.heatPumpEur, r.high)) + 6} y={88} fontSize={13} fontWeight={700}>
            {eur(c.heatPumpEur)}
          </text>
        </g>
      </svg>
      <p className="chart-note">Same heat as today, incl. hot water. Fixed prices from the hackathon challenge: electricity {Math.round(PRICE_HP_ELECTRICITY_EUR_PER_KWH * 100)} ct/kWh, {c.fuelPriceLabel ?? "no comparison price for this fuel"}.</p>
    </div>
  );
}

const ZONES: [number, number, string, string, string][] = [
  [30, 40, "≈ 35 °C floor", `JAZ ${JAZ.underfloor.toFixed(1)}`, "var(--green)"],
  [40, EFFICIENT_FLOW_C, `≤ ${EFFICIENT_FLOW_C} °C`, `JAZ ${JAZ.le55.toFixed(1)}`, "var(--green)"],
  [EFFICIENT_FLOW_C, 60, `${EFFICIENT_FLOW_C}–60`, `JAZ ${JAZ["55to60"].toFixed(1)}`, "var(--yellow)"],
  [60, 70, "> 60 °C", "no value", "var(--red)"],
];
const SPAN: Record<Exclude<FlowClass, "none">, [number, number]> = { underfloor: [32, 38], le55: [45, 55], "55to60": [55, 60], gt60: [60, 68] };

/** Where this home sits between "ideal" and "inefficient" flow temperature. */
export function FlowScale({ a, measured }: { a: Assessment; measured: boolean }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const W = Math.max(280, width);
  const x = (t: number) => 10 + ((t - 30) / 40) * (W - 20);
  if (a.flow.flowClass === "none") return <p className="chart-note">{cap(a.flow.reason)}, so there is no water temperature to rate yet.</p>;
  const [lo, hi] = SPAN[a.flow.flowClass];
  return (
    <div ref={ref}>
      <svg viewBox={`0 0 ${W} 100`} width={W} className="chart" role="img" aria-label={`Flow temperature: ${a.flow.reason}`}>
        {ZONES.map(([from, to, label, jaz, color]) => (
          <g key={label}>
            <rect x={x(from)} y={34} width={x(to) - x(from) - 2} height={18} rx={4} fill={color} opacity={0.28} />
            <text x={(x(from) + x(to)) / 2} y={70} fontSize={11.5} textAnchor="middle">
              {label}
            </text>
            <text x={(x(from) + x(to)) / 2} y={86} fontSize={11} textAnchor="middle" className="mut">
              {jaz}
            </text>
          </g>
        ))}
        <rect x={x(lo)} y={30} width={x(hi) - x(lo)} height={26} rx={6} fill="none" stroke="var(--text)" strokeWidth={2} strokeDasharray={measured ? undefined : "5 4"} />
        <text x={(x(lo) + x(hi)) / 2} y={20} fontSize={12.5} fontWeight={700} textAnchor="middle">
          {measured ? "your value" : "our estimate"}
        </text>
      </svg>
      <p className="chart-note">{cap(a.flow.reason)}. Lower water temperature means less electricity.</p>
    </div>
  );
}
