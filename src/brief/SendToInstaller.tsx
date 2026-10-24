import { useState } from "react";
import type { Outdoor } from "../components/flow/Uploads";
import { Card, Icon } from "../components/ui";
import type { BuildingInput } from "../engine/types";
import type { Place } from "../lib/geocode";
import type { Sources } from "../lib/sources";
import { areaOf, briefUrl, encodeBrief } from "./encode";

interface Props {
  /** The real answers: what-if switches are never part of the brief. */
  input: BuildingInput;
  sources: Sources;
  address: Place | null;
  outdoor: Outdoor | null;
}

/** The step after the result: a one-page brief for an installer, carried entirely in a link. */
export function SendToInstaller({ input, sources, address, outdoor }: Props) {
  const [withStreet, setWithStreet] = useState(false);
  const [state, setState] = useState<"idle" | "copied" | "error">("idle");

  async function link(): Promise<string> {
    const token = await encodeBrief({
      made: new Date().toISOString().slice(0, 10),
      input,
      sources,
      place: address ? { area: areaOf(address), street: withStreet && address.precise ? address.label : null } : null,
      outdoor:
        outdoor && outdoor.r.is_outdoor_photo
          ? { spots: outdoor.r.candidate_locations, risks: outdoor.r.risks.map((r) => r.risk), technician: outdoor.r.needs_technician }
          : null,
    });
    return briefUrl(location.origin, token);
  }

  return (
    <Card title="Send to an installer">
      <p className="flush">
        A one-page brief with your answers, our estimate and what the installer should check on site. They can read it without asking you
        everything again.
      </p>
      {address?.precise && (
        <label className="check-row small">
          <input type="checkbox" checked={withStreet} onChange={(e) => setWithStreet(e.target.checked)} />
          Include my street address (otherwise only postcode and town)
        </label>
      )}
      <div className="row">
        <button
          type="button"
          className="btn"
          onClick={async () => {
            // Open the tab first, inside the click, so pop-up blockers allow it.
            const tab = window.open("", "_blank");
            const url = await link();
            if (tab) tab.location.href = url;
            else location.href = url;
          }}
        >
          <Icon name="arrow" />
          Open the brief
        </button>
        <button
          type="button"
          className="btn ghost"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(await link());
              setState("copied");
            } catch {
              setState("error");
            }
            setTimeout(() => setState("idle"), 2000);
          }}
        >
          {state === "copied" ? "Link copied" : state === "error" ? "Couldn't copy" : "Copy link"}
        </button>
      </div>
      <p className="small muted">
        Your answers travel inside the link; nothing is stored on our server. Anyone with the link can read them, so share it only with the
        installer.
      </p>
    </Card>
  );
}
