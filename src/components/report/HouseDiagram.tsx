import { useState, type KeyboardEvent } from "react";
import type { Assessment, BuildingInput, Check, CheckStatus } from "../../engine/types";
import type { OutdoorEvidence } from "../../lib/evidence";
import { SEVERITY, STATUS_COLOR, STATUS_LABEL } from "../ui";
import { CheckRow } from "./Details";

// Each part of the house takes the colour of its most severe check.
type Spot = "envelope" | "radiators" | "pipes" | "boiler" | "outdoor";
const SPOTS: Record<Spot, { label: string; ids: string[] }> = {
  envelope: {
    label: "Walls, roof & heat load",
    ids: ["load", "load-unknown", "contradiction-high", "contradiction-low", "contradiction-low-explained", "insulation-hint", "load-large", "insulation-gate", "unheated-rooms"],
  },
  radiators: { label: "Heating surfaces", ids: ["flow", "radiators-partial", "valves"] },
  pipes: { label: "Pipes", ids: ["pipes"] },
  boiler: { label: "Boiler & hot water", ids: ["hot-water", "other-heat", "solar-thermal", "lpg", "carrier", "boiler-age"] },
  outdoor: { label: "Outdoor unit", ids: ["outdoor-space", "outdoor-neighbours"] },
};
const RADS: [number, number][] = [
  [120, 142],
  [220, 142],
  [120, 206],
  [220, 206],
];
const loopY = (ry: number) => (ry > 200 ? 232 : 168);
const RISK_STATUS: Record<"low" | "medium" | "high", CheckStatus> = { low: "info", medium: "warning", high: "warning" };

function spotChecks(a: Assessment, s: Spot): Check[] {
  return a.checks.filter((c) => SPOTS[s].ids.includes(c.id));
}
function worst(statuses: CheckStatus[]): CheckStatus {
  return statuses.reduce<CheckStatus>((w, x) => (SEVERITY.indexOf(x) > SEVERITY.indexOf(w) ? x : w), "ok");
}

export function HouseDiagram({ a, input, outdoor }: { a: Assessment; input: BuildingInput; outdoor: OutdoorEvidence | null }) {
  const [spot, setSpot] = useState<Spot>("radiators");
  const ufh = input.heat_distribution === "underfloor";
  const single = input.pipe_system === "single-pipe";
  const outdoorChecks: Check[] = [
    ...spotChecks(a, "outdoor"),
    ...(outdoor?.r.is_outdoor_photo
      ? outdoor.r.risks.map((r, i) => ({ id: `risk-${i}`, status: RISK_STATUS[r.severity], title: r.risk, detail: "" }))
      : []),
  ];
  const status = (s: Spot): CheckStatus =>
    s === "outdoor" ? (outdoorChecks.length ? worst(outdoorChecks.map((c) => c.status)) : "unknown") : spotChecks(a, s).length ? worst(spotChecks(a, s).map((c) => c.status)) : ufh && s === "pipes" ? "ok" : "unknown";
  const col = (s: Spot) => STATUS_COLOR[status(s)];
  const hot = (s: Spot) => ({
    className: `hot${spot === s ? " sel" : ""}`,
    onClick: () => setSpot(s),
    onKeyDown: (e: KeyboardEvent) => (e.key === "Enter" || e.key === " ") && setSpot(s),
    tabIndex: 0,
    role: "button",
    "aria-label": `${SPOTS[s].label}: ${STATUS_LABEL[status(s)]}`,
  });

  return (
    <div>
      <svg viewBox="0 0 400 260" width="100%" className="house" role="group" aria-label="Your home, coloured by what we found">
        <line x1={0} y1={240} x2={400} y2={240} stroke="var(--border)" strokeWidth={2} />
        <path {...hot("envelope")} d="M40 110 L170 30 L300 110 L300 240 L40 240 Z" fill={col("envelope")} fillOpacity={0.16} stroke={col("envelope")} strokeWidth={3} />
        <line x1={40} y1={178} x2={300} y2={178} stroke="var(--border)" strokeWidth={2} />
        {RADS.map(([rx, ry]) => (
          <rect key={`w${rx}${ry}`} x={rx} y={ry - 26} width={40} height={ry > 200 ? 18 : 20} rx={3} fill="var(--panel)" stroke="var(--border)" />
        ))}
        {ufh ? (
          <g {...hot("radiators")} fill="none" stroke={col("radiators")} strokeWidth={5}>
            {[234, 172].map((y) => (
              <path key={y} d={`M50 ${y} ${Array.from({ length: 12 }, () => "q10 -8 20 0").join(" ")}`} />
            ))}
          </g>
        ) : (
          <>
            {/* Single-pipe: one loop through every radiator. Two-pipe: supply (solid) and return (dashed). */}
            <g {...hot("pipes")} fill="none" stroke={col("pipes")} strokeWidth={single ? 4 : 3} strokeLinecap="round">
              {single ? (
                <path d="M92 222 H98 V232 H284 V168 H106 V198 H92" />
              ) : (
                <>
                  <path d="M92 222 H98 V232 H282 V168 H112" />
                  <path d="M92 230 H102 V237 H288 V173 H112" strokeDasharray="4 4" />
                </>
              )}
              {RADS.map(([rx, ry]) => (
                <path key={`p${rx}${ry}`} d={`M${rx + 6} ${ry + 20} V${loopY(ry)} M${rx + 34} ${ry + 20} V${loopY(ry) + (single ? 0 : 5)}`} />
              ))}
            </g>
            {RADS.map(([rx, ry]) => (
              <g key={`r${rx}${ry}`} {...hot("radiators")}>
                <rect x={rx} y={ry} width={40} height={20} rx={3} fill={col("radiators")} />
                {[8, 16, 24, 32].map((d) => (
                  <line key={d} x1={rx + d} x2={rx + d} y1={ry + 3} y2={ry + 17} stroke="var(--panel)" strokeWidth={1.5} />
                ))}
              </g>
            ))}
          </>
        )}
        <g {...hot("boiler")}>
          <rect x={52} y={188} width={40} height={46} rx={5} fill={col("boiler")} />
          <path d="M72 200c4 4.5 7 8 7 12a7 7 0 0 1-14 0c0-2.5 1.2-4.5 3-6 0 2.5 1 4 2.5 4.5-.5-4 .3-7.5 1.5-10.5z" fill="none" stroke="var(--panel)" strokeWidth={1.8} strokeLinejoin="round" />
        </g>
        <g {...hot("outdoor")}>
          <rect x={320} y={196} width={56} height={44} rx={6} fill="var(--panel)" stroke={col("outdoor")} strokeWidth={2.5} strokeDasharray="6 4" />
          <circle cx={348} cy={218} r={13} fill="none" stroke={col("outdoor")} strokeWidth={2} />
          <text x={348} y={188} fontSize={11} textAnchor="middle" className="mut">
            heat pump?
          </text>
        </g>
      </svg>
      <div className="legend">
        {SEVERITY.map((k) => (
          <span key={k}>
            <i style={{ background: STATUS_COLOR[k] }} />
            {STATUS_LABEL[k]}
          </span>
        ))}
      </div>
      <div className="spot" aria-live="polite">
        <b>{SPOTS[spot].label}</b>
        {spot === "outdoor" ? (
          <>
            {outdoor?.r.is_outdoor_photo && <p className="small flush">Possible spots: {outdoor.r.candidate_locations.join("; ") || "none found"}.</p>}
            {outdoorChecks.map((c) => (
              <CheckRow key={c.id} c={c} />
            ))}
            <p className="small muted flush">
              Where the unit can go (distance, noise towards neighbours, foundation) is always checked on site.
              {!outdoor && " A photo of your garden or wall in step 2 adds first hints here."}
            </p>
          </>
        ) : spotChecks(a, spot).length ? (
          spotChecks(a, spot).map((c) => <CheckRow key={c.id} c={c} />)
        ) : (
          <p className="small muted flush">{spot === "pipes" && ufh ? "Underfloor heating: no radiator pipes to check." : "Nothing to flag here."}</p>
        )}
      </div>
    </div>
  );
}
