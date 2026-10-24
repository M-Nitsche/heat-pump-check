import type { ReactNode } from "react";

// Option pictures for the guided check, drawn like the icons in ui.tsx: navy strokes, round caps,
// sky-blue for the part that matters. 120 × 80, ground line at y = 72.

const ground = <path d="M6 72h108" />;
const fill = "var(--aqua-soft)";
const accent = "var(--aqua)";

/** A pitched-roof house: body from (x, y) w × h, roof peak `r` above the body. */
function house(x: number, y: number, w: number, h: number, r: number, body?: string) {
  return (
    <>
      <rect x={x} y={y} width={w} height={h} fill={body ?? "none"} />
      <path d={`M${x - 5} ${y + 2}L${x + w / 2} ${y - r}L${x + w + 5} ${y + 2}`} />
    </>
  );
}

function radiator(x: number, y: number, w: number) {
  return (
    <>
      <rect x={x} y={y} width={w} height={12} rx={1.5} />
      <path d={Array.from({ length: Math.floor(w / 5) - 1 }, (_, i) => `M${x + 5 * (i + 1)} ${y + 2}v8`).join("")} />
    </>
  );
}

function stove(x: number, y: number) {
  return (
    <>
      <rect x={x} y={y} width={12} height={14} rx={1.5} />
      <path d={`M${x + 6} ${y - 1}v-6`} />
      <path d={`M${x + 6} ${y + 11}c-3-2-2-5 0-7c2 2 3 5 0 7z`} fill={accent} stroke="none" />
    </>
  );
}

const ILLUSTRATIONS = {
  "dist-none": (
    <>
      <path d="M12 72V30L60 10L108 30V72zM12 50h96M60 30v42" />
      {stove(28, 56)}
      {stove(80, 56)}
      {stove(28, 34)}
      {stove(80, 34)}
    </>
  ),
  "fuel-gas": (
    <>
      <path d="M20 10v62M20 10h-6" />
      <rect x={42} y={12} width={36} height={44} rx={3} fill={fill} />
      <path d="M60 46c-6-4-5-11 0-16c5 5 6 12 0 16z" fill={accent} stroke="none" />
      <path d="M48 56v16M56 56v16M64 56v16M72 56v16" />
    </>
  ),
  "fuel-oil": (
    <>
      {ground}
      <rect x={18} y={28} width={30} height={44} rx={2} fill={fill} />
      <path d="M24 36h18M24 42h18" />
      <rect x={60} y={36} width={46} height={36} rx={8} />
      <path d="M83 46c-4 6-6 9-6 12a6 6 0 0 0 12 0c0-3-2-6-6-12z" fill={accent} stroke="none" />
      <path d="M48 50h12" />
    </>
  ),
  "fuel-district": (
    <>
      {ground}
      <rect x={44} y={20} width={32} height={30} rx={2} fill={fill} />
      <path d="M52 50v26M68 50v26" />
      <path d="M52 76H10" stroke={accent} />
      <path d="M68 76H10" />
      <path d="M50 30h20M50 36h20" />
    </>
  ),
  "fuel-electric": (
    <>
      <rect x={42} y={12} width={36} height={48} rx={3} fill={fill} />
      <path d="M63 22l-9 15h9l-6 14 12-18h-9l6-11z" fill={accent} stroke="none" />
      <path d="M50 60v12M70 60v12" />
    </>
  ),
  "fuel-lpg": (
    <>
      {ground}
      <path d="M8 72V30h18v42" />
      <rect x={40} y={42} width={66} height={22} rx={11} fill={fill} />
      <path d="M50 64v8M96 64v8M73 42v-6h6" />
    </>
  ),
  "hot-water-yes": (
    <>
      {ground}
      <rect x={18} y={14} width={30} height={40} rx={3} />
      <rect x={60} y={18} width={34} height={54} rx={10} fill={fill} />
      <path d="M48 30h12M48 40h12" stroke={accent} />
      <path d="M77 34c-4 6-6 9-6 12a6 6 0 0 0 12 0c0-3-2-6-6-12z" fill={accent} stroke="none" />
    </>
  ),
  "hot-water-no": (
    <>
      <rect x={46} y={8} width={28} height={30} rx={3} fill={fill} />
      <path d="M63 17l-5 8h5l-3 7 7-10h-5l3-5z" fill={accent} stroke="none" />
      <path d="M60 38v12h-8M30 54h60l-6 16H36z" />
    </>
  ),
  "era-pre1949": (
    <>
      {ground}
      {house(36, 34, 48, 38, 28, fill)}
      <path d="M72 18V8h7v16" />
      <path d="M44 42h7v9h-7zM69 42h7v9h-7zM56 58h8v14h-8z" />
      <path d="M36 62h20M64 62h20M36 52h8M76 52h8" />
    </>
  ),
  "era-1949": (
    <>
      {ground}
      <rect x={30} y={34} width={60} height={38} fill={fill} />
      <path d="M25 36L60 20L95 36" />
      <path d="M38 42h12v8H38zM70 42h12v8H70zM55 56h10v16H55z" />
    </>
  ),
  "era-1979": (
    <>
      {ground}
      <rect x={30} y={40} width={60} height={32} fill={fill} />
      <path d="M18 44L60 18L102 44" />
      <path d="M38 48h14v10H38zM68 48h14v10H68zM45 48v10M75 48v10M56 58h8v14h-8z" />
    </>
  ),
  "era-1995": (
    <>
      {ground}
      {house(30, 38, 60, 34, 22, fill)}
      <path d="M50 30v-8h20v8" />
      <path d="M38 46h10v10H38zM72 46h10v10H72zM54 56h12v16H54z" />
    </>
  ),
  "era-2002": (
    <>
      {ground}
      <rect x={28} y={28} width={64} height={44} fill={fill} />
      <path d="M24 28h72" />
      <rect x={36} y={36} width={30} height={20} fill="var(--panel)" />
      <path d="M51 36v20M74 52h10v20H74z" />
    </>
  ),
  "reno-windows": (
    <>
      <rect x={36} y={12} width={48} height={56} rx={2} fill={fill} />
      <rect x={42} y={18} width={36} height={44} />
      <path d="M60 18v44M42 40h36" />
      <path d="M46 22l6 6" stroke={accent} />
    </>
  ),
  "reno-walls": (
    <>
      {ground}
      <rect x={30} y={22} width={50} height={50} />
      <path d="M80 22h10v50H80" fill={fill} />
      <path d="M80 30h10M80 40h10M80 50h10M80 60h10" stroke={accent} />
      <path d="M40 30h12v10H40z" />
    </>
  ),
  "reno-none": (
    <>
      {ground}
      {house(36, 36, 48, 36, 22)}
      <path d="M44 44h8v8h-8zM68 44h8v8h-8zM56 56h8v16h-8z" />
    </>
  ),
  "dist-radiators": (
    <>
      <path d="M10 66h100" />
      <rect x={44} y={14} width={32} height={26} />
      <path d="M60 14v26" />
      {radiator(40, 48, 40)}
      <path d="M44 60v6M76 60v6" />
    </>
  ),
  "dist-underfloor": (
    <>
      <path d="M10 60h100" />
      <rect x={44} y={10} width={32} height={26} />
      <path d="M60 10v26" />
      <path d="M14 66h88a3 3 0 0 1 0 6H18a3 3 0 0 0 0 6" stroke={accent} />
      <path d="M14 66v-2" stroke={accent} />
    </>
  ),
  "dist-both": (
    <>
      <path d="M10 60h100M60 10v62" />
      {radiator(18, 40, 30)}
      <path d="M66 66h38a3 3 0 0 1 0 6H70" stroke={accent} />
      <rect x={76} y={16} width={8} height={30} rx={1.5} />
      <path d="M76 22h8M76 28h8M76 34h8M76 40h8" />
    </>
  ),
  "rad-panel": (
    <>
      <path d="M10 68h100" />
      <rect x={22} y={26} width={76} height={30} rx={2} fill={fill} />
      <path d="M24 32h72M24 38h72M24 44h72M24 50h72" />
      <path d="M30 56v12M90 56v12" />
    </>
  ),
  thermometer: (
    <>
      <path d="M6 50h108M6 60h108" />
      <circle cx={60} cy={34} r={20} fill="var(--panel)" />
      <path d="M60 54v-2M60 34l11-9" stroke={accent} />
      <path d="M44 34h4M72 34h4M60 18v4M48 22l3 3M72 22l-3 3" />
      <circle cx={60} cy={34} r={2} fill="currentColor" />
    </>
  ),
  "pv-yes": (
    <>
      {ground}
      <rect x={34} y={42} width={52} height={30} />
      <path d="M26 44L60 16L94 44" />
      <path d="M62 20l26 22M66 23v9l18 15M74 30l-14 12M80 35l-14 12" stroke={accent} />
      <path d="M52 56h8v16h-8z" />
      <circle cx={100} cy={16} r={6} stroke={accent} />
    </>
  ),
  "pv-planned": (
    <>
      {ground}
      <rect x={34} y={42} width={52} height={30} />
      <path d="M26 44L60 16L94 44" />
      <path d="M62 20l26 22M66 23v9l18 15" stroke={accent} strokeDasharray="3 3" />
      <path d="M52 56h8v16h-8z" />
    </>
  ),
  "dont-know": (
    <>
      <circle cx={60} cy={40} r={22} strokeDasharray="4 4" />
      <path d="M53 34.5a7.5 7.5 0 1 1 10.4 6.9c-2 .9-3.4 2.6-3.4 4.6v1.5M60 54.5h.01" strokeWidth={3} />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type IllustrationName = keyof typeof ILLUSTRATIONS;

export const Illustration = ({ name }: { name: IllustrationName }) => (
  <svg viewBox="0 0 120 80" className="illu" aria-hidden>
    {ILLUSTRATIONS[name]}
  </svg>
);

/** House outline that grows with the floor-area band (0 = smallest). */
export function AreaHouse({ step }: { step: number }) {
  const w = 26 + step * 9;
  const h = 18 + step * 4;
  const x = 60 - w / 2;
  return (
    <svg viewBox="0 0 120 80" className="illu" aria-hidden>
      {ground}
      {house(x, 72 - h, w, h, 8 + step * 3, fill)}
    </svg>
  );
}

/**
 * Top view of the outdoor spot: your house with the unit on its wall, the property line and the
 * neighbour's window. No number on the distance on purpose: the rules differ by place.
 */
export function OutdoorPlan() {
  return (
    <svg viewBox="0 0 260 140" className="illu plan" role="img" aria-label="Top view: the outdoor unit beside your house, a few metres from the property line and the neighbour's window">
      {/* Your house, roof ridge across the middle */}
      <rect x={14} y={20} width={92} height={96} fill={fill} />
      <path d="M14 68h92" />
      <text x={60} y={50} textAnchor="middle">Your house</text>
      {/* Outdoor unit on the side wall */}
      <rect x={108} y={82} width={16} height={10} rx={1.5} fill={accent} stroke="none" />
      <text x={110} y={106}>outdoor unit</text>
      {/* Distance from the unit to the neighbour's window */}
      <path d="M130 87h70M134 83l-4 4 4 4M196 83l4 4-4 4" strokeWidth={1.5} />
      <text x={154} y={78} textAnchor="middle" className="em">
        a few metres
      </text>
      {/* Property line */}
      <path d="M186 6v122" strokeDasharray="5 5" strokeWidth={1.5} />
      <text x={186} y={138} textAnchor="middle">property line</text>
      {/* Neighbour's house with a window facing you */}
      <rect x={204} y={32} width={54} height={84} />
      <path d="M204 78v18" stroke={accent} strokeWidth={5} strokeLinecap="butt" />
      <text x={231} y={58} textAnchor="middle">Neighbour</text>
      <text x={212} y={110}>window</text>
    </svg>
  );
}
