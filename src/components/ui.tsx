import type { ReactNode } from "react";
import type { CheckStatus, Verdict } from "../engine/types";
import type { UploadStatus } from "../lib/uploads";

export const STATUS_ICON: Record<CheckStatus, IconName> = { ok: "check", info: "info", unknown: "question", warning: "alert", obstacle: "cross" };
export const STATUS_LABEL: Record<CheckStatus, string> = {
  ok: "fine",
  info: "good to know",
  unknown: "unclear",
  warning: "check first",
  obstacle: "obstacle",
};
export const STATUS_COLOR: Record<CheckStatus, string> = {
  ok: "var(--green)",
  info: "var(--info)",
  unknown: "var(--grey)",
  warning: "var(--yellow)",
  obstacle: "var(--red)",
};
/** Least to most severe. */
export const SEVERITY: CheckStatus[] = ["ok", "info", "unknown", "warning", "obstacle"];

export const eur = (v: number) => `${(Math.round(v / 10) * 10).toLocaleString("en")} €`;
export const kw = (v: number) => `${v.toFixed(1)} kW`;

export const Pill = ({ v }: { v: Verdict }) => <span className={`pill pill-${v}`}>{v}</span>;

/** Segmented single choice. `null` is a valid option value ("Don't know"). */
export function Seg<T extends string | number | boolean | null>(props: {
  label: string;
  value: T | undefined;
  options: [T, string][];
  onChange: (v: T) => void;
}) {
  return (
    <div className="seg" role="radiogroup" aria-label={props.label}>
      {props.options.map(([v, text]) => (
        <button key={String(v)} type="button" role="radio" aria-checked={v === props.value} onClick={() => props.onChange(v)}>
          {text}
        </button>
      ))}
    </div>
  );
}

/** Line icons: thin strokes, round caps, 24 × 24. */
const ICONS = {
  bill: (
    <>
      <path d="M6 3h8l5 5v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z" />
      <path d="M14 3v5h5M8.5 12.5h7M8.5 16h7" />
    </>
  ),
  camera: (
    <>
      <path d="M4 8h3l1.5-2h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" />
      <circle cx="12" cy="13" r="3.5" />
    </>
  ),
  unit: (
    <>
      <rect x="3" y="5.5" width="18" height="12.5" rx="1.5" />
      <circle cx="10" cy="11.75" r="3.75" />
      <path d="M10 8v7.5M6.25 11.75h7.5M16.5 9h1.5M16.5 11.75h1.5M16.5 14.5h1.5M6 18v2.5M18 18v2.5" />
    </>
  ),
  home: (
    <>
      <path d="M3 11l9-7 9 7M5 9.5V20h14V9.5" />
      <path d="M9 13.5l2 2 4-4" />
    </>
  ),
  pin: (
    <>
      <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" />
      <circle cx="12" cy="10" r="2.4" />
    </>
  ),
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  info: <path d="M12 10.5V17M12 7h.01" />,
  question: <path d="M9.5 9.2a2.6 2.6 0 1 1 3.6 2.4c-.7.3-1.1.9-1.1 1.6v.5M12 17.2h.01" />,
  alert: <path d="M12 6.5v7M12 17.5h.01" />,
  cross: <path d="M7 7l10 10M17 7L7 17" />,
  arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
  back: <path d="M19 12H5M11 6l-6 6 6 6" />,
  spinner: <path d="M12 3a9 9 0 1 0 9 9" />,
  mic: (
    <>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7" />
    </>
  ),
  micOff: (
    <>
      <path d="M15 9.5V6a3 3 0 0 0-5.6-1.5M9 9v2a3 3 0 0 0 4.6 2.5" />
      <path d="M5.5 11a6.5 6.5 0 0 0 10.9 4.8M18.5 11c0 .7-.1 1.4-.3 2M12 17.5V21M8.5 21h7M4 4l16 16" />
    </>
  ),
};
export type IconName = keyof typeof ICONS;

export const Icon = ({ name }: { name: IconName }) => (
  <svg viewBox="0 0 24 24" className="ico" aria-hidden>
    {ICONS[name]}
  </svg>
);

/** A big tap target that opens the file picker (or the camera on phones). */
export function DropButton(props: {
  icon: IconName;
  title: string;
  hint: string;
  accept: string;
  capture?: boolean;
  status: UploadStatus;
  onFile: (f: File) => void;
}) {
  const busy = props.status.state === "busy";
  return (
    <div>
      <label className={`drop${busy ? " busy" : ""}`}>
        <span className="icon">
          <Icon name={busy ? "spinner" : props.icon} />
        </span>
        <b>{busy ? "Reading…" : props.title}</b>
        <span className="small muted">{props.hint}</span>
        <input
          type="file"
          accept={props.accept}
          capture={props.capture ? "environment" : undefined}
          hidden
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) props.onFile(f);
            e.target.value = "";
          }}
        />
      </label>
      {props.status.state === "error" && <p className="error">{props.status.message}</p>}
    </div>
  );
}

export function Card({ title, aside, children }: { title?: ReactNode; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="card">
      {title && (
        <h3>
          {title} {aside && <span className="aside">{aside}</span>}
        </h3>
      )}
      {children}
    </section>
  );
}
