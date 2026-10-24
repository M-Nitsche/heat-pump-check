import type { DatasetBuilding } from "../data";
import { assess } from "../engine/assess";
import { Icon } from "./ui";

const Mark = ({ ok }: { ok: boolean }) => (
  <span className={`mark ${ok ? "hit" : "miss"}`} role="img" aria-label={ok ? "matches" : "does not match"}>
    <Icon name={ok ? "check" : "cross"} />
  </span>
);

export function Calibration({ buildings }: { buildings: DatasetBuilding[] }) {
  return (
    <table className="calibration">
      <thead>
        <tr>
          <th>Building</th>
          <th>Our heat load</th>
          <th>Reference</th>
          <th>Our verdict</th>
          <th>Expected</th>
        </tr>
      </thead>
      <tbody>
        {buildings.map((b) => {
          const a = assess(b);
          const ref = b.reference_heating_load_kw;
          const inRange = ref != null && a.heatLoad.range && ref >= a.heatLoad.range.low && ref <= a.heatLoad.range.high;
          return (
            <tr key={b.building_id}>
              <td>
                {b.building_id} <span className="muted">{b.expected_verdict ? "dev" : "eval"}</span>
              </td>
              <td>
                {a.heatLoad.best?.toFixed(1)} kW <span className="muted">({a.heatLoad.range?.low.toFixed(1)}–{a.heatLoad.range?.high.toFixed(1)})</span>
              </td>
              <td>
                {ref != null ? (
                  <>
                    {ref} kW <Mark ok={!!inRange} />
                  </>
                ) : (
                  <span className="muted">hidden</span>
                )}
              </td>
              <td>
                <span className={`pill pill-${a.verdict}`}>{a.verdict}</span>
              </td>
              <td>
                {b.expected_verdict ? (
                  <>
                    <span className={`pill pill-${b.expected_verdict}`}>{b.expected_verdict}</span> <Mark ok={a.verdict === b.expected_verdict} />
                  </>
                ) : (
                  <span className="muted">hidden</span>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
