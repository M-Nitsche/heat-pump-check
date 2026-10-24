import type { ReactNode } from "react";
import type { CheckStatus, Verdict } from "../engine/types";
import type { UploadStatus } from "../lib/uploads";

export const STATUS_ICON: Record<CheckStatus, string> = { ok: "✓", info: "i", unknown: "?", warning: "!", obstacle: "✕" };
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

/** A big tap target that opens the file picker (or the camera on phones). */
export function DropButton(props: {
  icon: string;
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
        <span className="icon" aria-hidden>
          {busy ? "⏳" : props.icon}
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
