import { lazy, Suspense, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { addressAt, searchAddress, type Place } from "../../lib/geocode";
import { serviceAreaOf } from "../../lib/serviceArea";
import { Icon } from "../ui";
import type { Point } from "./AddressMap";
import { StepFrame, type StepProps } from "./Wizard";

const AddressMap = lazy(() => import("./AddressMap"));

/** Shortest query worth sending to the geocoder. */
const MIN_QUERY = 3;
const DEBOUNCE_MS = 250;

// Where the home is, first: the example service area is Munich and Hamburg. Anywhere else
// the check still runs to the end and counts as a request for later. The
// address never reaches the engine; it doesn't change the verdict.
export function StepAddress(props: StepProps & { address: Place | null; onAddress: (p: Place | null) => void }) {
  const { address, onAddress } = props;
  const lookup = useRef<AbortController | null>(null);

  function choose(p: Place | null) {
    lookup.current?.abort();
    onAddress(p);
  }

  // A tap on the map puts the pin there at once, then finds the address text for that spot.
  async function onPick({ lat, lon }: Point) {
    lookup.current?.abort();
    const ctl = (lookup.current = new AbortController());
    const coords = `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
    onAddress({ label: `Pinned on the map (${coords})`, main: "Pinned on the map", context: coords, lat, lon, city: null, precise: false });
    try {
      const near = await addressAt(lat, lon, ctl.signal);
      if (near && !ctl.signal.aborted) onAddress({ ...near, lat, lon });
    } catch {
      // Keep the pinned spot; the area check only needs the coordinates.
    }
  }

  return (
    <StepFrame step="address" title="Where is your home?" intro="We install around Munich and Hamburg so far. Anywhere else, you can still do the check." go={props.go}>
      <AddressSearch value={address} onSelect={choose} />
      <div className="map-frame">
        <Suspense fallback={<div className="map" aria-hidden />}>
          <AddressMap point={address} zoom={address?.precise ? 17 : 12} onPick={onPick} />
        </Suspense>
      </div>
      <p className="small muted map-hint">Tap the map or drag the pin to put it on your house.</p>
      <div role="status" aria-live="polite">
        {address && <AreaNote address={address} />}
      </div>
    </StepFrame>
  );
}

/** Whether this address lies in the service area; outside, the check becomes a future request. */
export function AreaNote({ address, compact }: { address: Place; compact?: boolean }) {
  const area = serviceAreaOf(address.lat, address.lon);
  if (area) {
    return (
      <div className={`read area-note${compact ? " compact" : ""}`}>
        <Icon name="check" />
        <div>
          <b>We install in the {area.name} area.</b> <span className={compact ? "muted" : "small muted label"}>{address.label}</span>
        </div>
      </div>
    );
  }
  const where = address.city ?? "your area";
  return (
    <div className={`read warn area-note${compact ? " compact" : ""}`}>
      <Icon name="pin" />
      <div>
        <b>{compact ? `Future request for ${where}.` : `We don't install in ${where} yet.`}</b>{" "}
        {compact
          ? "Installations are only offered around Munich and Hamburg so far. Your result stays valid for later."
          : "We're starting in Munich and Hamburg. You can still finish the check: we mark it as a future request."}
      </div>
    </div>
  );
}

type SearchState = "idle" | "busy" | "none" | "error";

/** Search-as-you-type over OpenStreetMap addresses, as an ARIA combobox. */
function AddressSearch({ value, onSelect }: { value: Place | null; onSelect: (p: Place | null) => void }) {
  const id = useId();
  const listId = `${id}-list`;
  const [text, setText] = useState(value?.label ?? "");
  // Only what the homeowner typed is searched, not a label we filled in after a choice.
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Place[]>([]);
  const [state, setState] = useState<SearchState>("idle");
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setText(value?.label ?? "");
    setQuery("");
  }, [value?.label]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < MIN_QUERY) {
      setResults([]);
      setState("idle");
      return;
    }
    // Older results stay up until newer ones arrive, so the list doesn't flicker while typing.
    const ctl = new AbortController();
    const t = setTimeout(async () => {
      setState("busy");
      try {
        const found = await searchAddress(q, ctl.signal);
        setResults(found);
        setActive(0);
        setState(found.length ? "idle" : "none");
      } catch {
        if (!ctl.signal.aborted) setState("error");
      }
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [query]);

  const showList = open && query.trim().length >= MIN_QUERY && (results.length > 0 || state !== "idle");
  const choose = (p: Place) => {
    setOpen(false);
    setQuery("");
    setText(p.label);
    onSelect(p);
  };

  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!results.length) return;
      e.preventDefault();
      setOpen(true);
      setActive((i) => (i + (e.key === "ArrowDown" ? 1 : results.length - 1)) % results.length);
    } else if (e.key === "Enter" && showList && results[active]) {
      e.preventDefault();
      choose(results[active]);
    } else if (e.key === "Escape" && showList) {
      e.preventDefault();
      setOpen(false);
    }
  }

  return (
    <div className="q addr">
      <label htmlFor={id} className="label">
        Your address
      </label>
      <div className="addr-box">
        <Icon name="pin" />
        <input
          id={id}
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={showList}
          aria-controls={listId}
          aria-activedescendant={showList && results[active] ? `${listId}-${active}` : undefined}
          autoComplete="off"
          spellCheck={false}
          placeholder="Street and number, town"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKey}
        />
        {text && (
          <button
            type="button"
            className="addr-clear"
            aria-label="Clear the address"
            onClick={() => {
              setText("");
              setQuery("");
              onSelect(null);
            }}
          >
            <Icon name="cross" />
          </button>
        )}
        {showList && (
          <ul id={listId} role="listbox" aria-label="Matching addresses" className="addr-list">
            {results.map((p, i) => {
              const area = serviceAreaOf(p.lat, p.lon);
              return (
                <li
                  key={p.label}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  // Keeps the input focused, so the blur doesn't close the list before the click lands.
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => choose(p)}
                >
                  <span>
                    <b>{p.main}</b>
                    {p.context && <span className="muted"> {p.context}</span>}
                  </span>
                  {area && <span className="addr-area">{area.name} area</span>}
                </li>
              );
            })}
            {!results.length && (
              <li className="addr-msg" aria-disabled>
                {state === "busy"
                  ? "Searching…"
                  : state === "none"
                    ? "No address found. Try street and town, or just the postcode."
                    : "Address search isn't available right now. Tap your house on the map, or skip this step."}
              </li>
            )}
          </ul>
        )}
      </div>
      <div className="small muted">Looked up in OpenStreetMap through komoot's Photon service, not stored by us. A postcode is enough.</div>
    </div>
  );
}
