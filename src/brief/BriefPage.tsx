import { useEffect, useMemo, useState } from "react";
import { renderSVG } from "uqr";
import logo from "../assets/logo.webp";
import { ANSWERS, show } from "../components/report/Details";
import { SourceBadge } from "../components/SourceBadge";
import { eur, Icon, kw, Pill } from "../components/ui";
import { assess } from "../engine/assess";
import { briefUrl, decodeBrief, type BriefPayload } from "./encode";
import "./brief.css";

const VERDICT_LABEL = { green: "Likely suitable", yellow: "Check first", red: "Not ready as is" } as const;
const FLOW_LABEL = { underfloor: "≈ 35 °C (underfloor)", le55: "≤ 55 °C", "55to60": "55–60 °C", gt60: "> 60 °C", none: "no water-based heating" } as const;

/** The one-page installer brief at /brief#<answers>. Everything is rebuilt in the browser. */
export default function BriefPage() {
  const [payload, setPayload] = useState<BriefPayload | null | "loading">("loading");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const token = location.hash.slice(1);
    if (!token) return setPayload(null);
    decodeBrief(token).then(setPayload);
  }, []);

  const a = useMemo(() => (payload && payload !== "loading" ? assess(payload.input) : null), [payload]);
  const url = typeof location !== "undefined" ? briefUrl(location.origin, location.hash.slice(1)) : "";
  const qr = useMemo(() => (url ? renderSVG(url, { ecc: "M", border: 1 }) : ""), [url]);

  if (payload === "loading") return null;
  if (!payload || !a) {
    return (
      <div className="brief-page">
        <div className="brief-sheet">
          <h1>This brief link doesn't work</h1>
          <p className="muted">It may be cut off or changed. Ask the homeowner to send the link again, or open it with the QR code on the printed brief.</p>
          <a className="btn" href="/">
            Go to Heat Pump Ready?
          </a>
        </div>
      </div>
    );
  }

  const rows = payload.input.radiators?.length ? [...ANSWERS, ["Radiator photos", "radiators"] as (typeof ANSWERS)[number]] : ANSWERS;
  const shown = rows.map(([label, key, unit]) => [label, key, show(payload.input[key], unit)] as const);
  const answered = shown.filter((r): r is readonly [string, (typeof r)[1], string] => r[2] != null);
  const unknown = shown.filter(([, , v]) => v == null).map(([label]) => label.toLowerCase());
  // "Missing information" is covered by the "Not known yet" line under the answers.
  const open = a.checks.filter((c) => (c.status === "warning" || c.status === "obstacle" || c.status === "unknown") && c.id !== "missing");
  const made = payload.made ? new Date(payload.made).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : null;
  const { heatLoad: L, costs } = a;

  return (
    <div className="brief-page">
      <div className="brief-tools no-print">
        <a className="btn ghost" href="/">
          <Icon name="back" />
          Heat Pump Ready?
        </a>
        <span className="spacer" />
        <button type="button" className="btn" onClick={() => window.print()}>
          Print or save as PDF
        </button>
        <button
          type="button"
          className="btn ghost"
          onClick={async () => {
            if (navigator.share) {
              await navigator.share({ title: "Heat pump installer brief", url }).catch(() => undefined);
              return;
            }
            await navigator.clipboard.writeText(url);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? "Link copied" : "Share link"}
        </button>
      </div>

      <article className="brief-sheet">
        <header className="brief-head">
          <img src={logo} alt="" width={690} height={409} />
          <div>
            <h1>Installer brief</h1>
            <p className="muted">
              Heat Pump Ready? first check{made && ` · ${made}`}
              {payload.place?.area && ` · ${payload.place.street ?? payload.place.area}`}
            </p>
          </div>
        </header>

        <section className={`brief-verdict v-${a.verdict}`}>
          <Pill v={a.verdict} />
          <div>
            <h2>{VERDICT_LABEL[a.verdict]}</h2>
            <p>{a.headline}</p>
            <p className="muted small">Confidence: {a.confidence}. A first estimate from the homeowner's answers, not a heat-load calculation.</p>
          </div>
        </section>

        <section className="brief-kpis">
          <div>
            <span className="muted small">Heat load</span>
            <b>{L.best != null ? kw(L.best) : "unknown"}</b>
            {L.range && (
              <span className="small">
                range {kw(L.range.low)}–{kw(L.range.high)}, {L.method === "area" ? "from floor area × age" : "from consumption"}
              </span>
            )}
          </div>
          <div>
            <span className="muted small">Flow temperature</span>
            <b>{FLOW_LABEL[a.flow.flowClass]}</b>
            <span className="small">{a.flow.jaz != null ? `JAZ ${a.flow.jaz}` : a.flow.flowClass === "none" ? "new heat distribution needed" : "no JAZ above 60 °C"}</span>
          </div>
          <div>
            <span className="muted small">Running costs per year</span>
            <b>{costs ? eur(costs.heatPumpEur) : "n/a"}</b>
            <span className="small">{costs?.todayEur != null ? `today ${eur(costs.todayEur)}` : "challenge prices"}</span>
          </div>
        </section>

        <section>
          <h3>To check on site</h3>
          <ol className="brief-list">
            {a.technicianChecklist.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ol>
        </section>

        {open.length > 0 && (
          <section>
            <h3>Open points</h3>
            <ul className="brief-open">
              {open.map((c) => (
                <li key={c.id} className={`open-${c.status}`}>
                  <b>{c.title}</b>
                  {c.action && <span> · {c.action}</span>}
                </li>
              ))}
            </ul>
          </section>
        )}

        {payload.outdoor && (
          <section>
            <h3>Outdoor unit (from a photo, advice only)</h3>
            {payload.outdoor.spots.length > 0 && <p className="small">Possible spots: {payload.outdoor.spots.join("; ")}</p>}
            {payload.outdoor.risks.length > 0 && <p className="small">Risks seen: {payload.outdoor.risks.join("; ")}</p>}
          </section>
        )}

        <section>
          <h3>The homeowner's answers</h3>
          <dl className="brief-answers">
            {answered.map(([label, key, value]) => (
              <div key={key}>
                <dt>{label}</dt>
                <dd>
                  {value} <SourceBadge source={payload.sources[key]} />
                </dd>
              </div>
            ))}
          </dl>
          {unknown.length > 0 && <p className="small muted">Not known yet: {unknown.join(", ")}.</p>}
        </section>

        <footer className="brief-foot">
          <div className="qr" role="img" aria-label="QR code that opens this brief" dangerouslySetInnerHTML={{ __html: qr }} />
          <p className="small muted">
            Scan to open this brief on a phone. It's built from the homeowner's answers in the link itself; nothing is stored on a server. Numbers
            use the challenge's fixed prices and rules of thumb; the exact heat load, electrical capacity and the outdoor unit's place are
            checked on site.
          </p>
        </footer>
      </article>
    </div>
  );
}
