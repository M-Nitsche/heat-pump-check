import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import logo from "./assets/logo.webp";
import { runTool } from "./chat/tools";
import { useConversation, useVoiceAvailable } from "./chat/useConversation";
import { AnswersDrawer } from "./components/AnswersDrawer";
import { ConversationDock, TalkScreen } from "./components/chat/TalkScreen";
import { Calibration } from "./components/Calibration";
import { StepAddress } from "./components/flow/StepAddress";
import { Answers, unanswered } from "./components/flow/Answers";
import { Questions } from "./components/flow/Questions";
import { Intro, type Screen } from "./components/flow/Wizard";
import { Report } from "./components/report/Report";
import { Icon } from "./components/ui";
import type { DatasetBuilding } from "./data";
import { DEMO_HOME } from "./demoHome";
import { assess } from "./engine/assess";
import type { BuildingInput } from "./engine/types";
import { applyScenarios, scenarioOptions, whatIf } from "./engine/whatIf";
import { loadExamples } from "./examples";
import { markDone, NO_PROGRESS, type Pass, type Progress } from "./questions/flow";
import type { AnalyzeTask } from "./shared/aiSchemas";
import type { Place } from "./lib/geocode";
import { sourcesOf, withSource, type FieldSource, type Sources } from "./lib/sources";
import type { BillEvidence, OutdoorEvidence, RadiatorEvidence } from "./lib/evidence";

const EMPTY: BuildingInput = {
  construction_year: null,
  floor_area_m2: null,
  renovation_status: null,
  heat_distribution: null,
  annual_consumption_kwh: null,
  energy_carrier: null,
  pipe_system: null,
  flow_temperature_c: null,
  persons_in_household: null,
  hot_water_via_heating: null,
};
const DEMO_ID = "demo";
/** Upload questions an upload in the chat answers. A bill answers the consumption question through its value instead. */
const UPLOAD_QUESTION: Partial<Record<AnalyzeTask, string>> = { radiator: "radiator_photo", outdoor: "outdoor_photo" };

// Strip the dataset's reference answers so the engine only sees homeowner inputs.
function toInput(examples: DatasetBuilding[], id: string): BuildingInput {
  const b = examples.find((x) => x.building_id === id);
  if (!b) return EMPTY;
  const { reference_heating_load_kw: _ref, expected_verdict: _verdict, ...input } = b;
  return input;
}

export default function App() {
  // Example homes and calibration are optional: without them the app simply starts empty.
  const [examples, setExamples] = useState<DatasetBuilding[] | null>(null);
  const [screen, setScreen] = useState<Screen>("intro");
  const [presetId, setPresetId] = useState<string | null>(null);
  const [input, setInput] = useState<BuildingInput>(EMPTY);
  const [sources, setSources] = useState<Sources>({});
  const [active, setActive] = useState<string[]>([]);
  // What was uploaded and read, so the result can show which answer came from which file.
  const [bill, setBillState] = useState<BillEvidence | null>(null);
  const [radiatorPhotos, setRadiatorPhotos] = useState<RadiatorEvidence[]>([]);
  const [outdoor, setOutdoor] = useState<OutdoorEvidence | null>(null);
  // Kept beside the input, not in it: the address only decides whether the home lies in the service area, not the verdict.
  const [address, setAddress] = useState<Place | null>(null);
  const [drawer, setDrawer] = useState(false);
  // Bumped whenever the home changes, so steps remount and drop AI answers for the previous home.
  const [generation, setGeneration] = useState(0);
  // Where the conversation stands in the question tree ("don't know"s, uploads done, reviews raised).
  const [progress, setProgress] = useState<Progress>(NO_PROGRESS);
  // How the questions open: the core walk-through, the details, or one question from the overview.
  const [asking, setAsking] = useState<{ pass: Pass; only?: string; from: Screen; n: number }>({ pass: "core", from: "address", n: 0 });
  const voiceAvailable = useVoiceAvailable();

  useEffect(() => {
    loadExamples().then(setExamples);
  }, []);

  const base = useMemo(() => assess(input), [input]);
  const options = useMemo(() => scenarioOptions(input, base), [input, base]);
  const outcomes = useMemo(() => whatIf(input, base), [input, base]);
  // Switches that no longer apply after an edit are ignored, not lost.
  const activeIds = useMemo(() => active.filter((id) => options.some((o) => o.id === id)), [active, options]);
  const shownInput = useMemo(() => applyScenarios(input, options, activeIds), [input, options, activeIds]);
  const shown = useMemo(() => (activeIds.length ? assess(shownInput) : base), [shownInput, base, activeIds]);

  const go = useCallback((s: Screen) => {
    setScreen(s);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);
  const edit = useCallback((patch: Partial<BuildingInput>, source: FieldSource) => {
    setInput((cur) => ({ ...cur, ...patch }));
    setSources((s) => withSource(s, patch as BuildingInput, Object.keys(patch) as (keyof BuildingInput)[], source));
  }, []);
  const closeDrawer = useCallback(() => setDrawer(false), []);
  const ask = useCallback(
    (how: { pass: Pass; only?: string; from: Screen }) => {
      setAsking((cur) => ({ ...how, n: cur.n + 1 }));
      go("questions");
    },
    [go],
  );
  const addRadiatorPhoto = useCallback((e: Omit<RadiatorEvidence, "id">) => setRadiatorPhotos((cur) => [...cur, { ...e, id: Date.now() }]), []);
  const setBill = useCallback((next: BillEvidence | null) => {
    setBillState((cur) => {
      if (cur?.pdfUrl && cur.pdfUrl !== next?.pdfUrl) URL.revokeObjectURL(cur.pdfUrl);
      return next;
    });
  }, []);

  // The agent's tool calls arrive over RPC between renders, so they read and write through refs.
  const live = useRef({ input, progress, sources });
  live.current = { input, progress, sources };
  const onTool = useCallback(
    (name: string, args: unknown) => {
      const out = runTool(live.current, name, args);
      if (Object.keys(out.patch).length) {
        live.current = { ...live.current, input: { ...live.current.input, ...out.patch } };
        edit(out.patch, "chat");
      }
      live.current = { ...live.current, progress: out.progress };
      setProgress(out.progress);
      if (out.effect?.upload) conv.showUpload(out.effect.upload);
      if (out.effect?.showResult) go("report");
      return JSON.stringify(out.reply);
    },
    // `conv` is only read when the agent calls, after it exists; showUpload keeps its identity.
    [edit, go],
  );
  const conv = useConversation(onTool);
  const onUploadDone = useCallback((task: AnalyzeTask) => {
    const id = UPLOAD_QUESTION[task];
    if (id) setProgress((p) => markDone(p, id));
  }, []);

  function loadHome(id: string | null) {
    const next = id === DEMO_ID ? DEMO_HOME : id && examples ? toInput(examples, id) : EMPTY;
    setPresetId(id);
    setInput(next);
    setSources(id ? sourcesOf(next, "example") : {});
    setActive([]);
    setBill(null);
    setRadiatorPhotos([]);
    setOutdoor(null);
    setAddress(null);
    setProgress(NO_PROGRESS);
    setAsking((cur) => ({ pass: "core", from: "address", n: cur.n + 1 }));
    setGeneration((g) => g + 1);
  }

  const title = activeIds.length
    ? "What-if result"
    : presetId === DEMO_ID
      ? "Demo home (made up)"
      : presetId
        ? `Example home ${presetId}`
        : "Your result";

  const stepProps = { input, sources, assumed: base.assumedInputs, edit, go };
  let page;
  switch (screen) {
    case "intro":
      page = (
        <Intro
          onStart={() => {
            setAsking((cur) => ({ pass: "core", from: "address", n: cur.n + 1 }));
            go("address");
          }}
          onTalk={voiceAvailable ? () => go("talk") : undefined}
          onExample={() => {
            loadHome(DEMO_ID);
            go("report");
          }}
        />
      );
      break;
    case "address":
      page = <StepAddress {...stepProps} address={address} onAddress={setAddress} />;
      break;
    case "questions":
      page = (
        <Questions
          key={`${generation}-${asking.n}`}
          pass={asking.pass}
          only={asking.only}
          onOverview={() => go("answers")}
          input={input}
          sources={sources}
          assumed={base.assumedInputs}
          progress={progress}
          setProgress={setProgress}
          edit={edit}
          onBack={() => go(asking.from)}
          onDone={() => go("report")}
          bill={bill}
          onBill={setBill}
          outdoor={outdoor}
          onOutdoor={setOutdoor}
          onRadiatorUsed={addRadiatorPhoto}
          radiatorPhotos={radiatorPhotos}
          onRadiatorsCleared={() => setRadiatorPhotos([])}
        />
      );
      break;
    case "answers":
      page = (
        <Answers
          input={input}
          progress={progress}
          onEdit={(id) => ask({ pass: "all", only: id, from: "answers" })}
          onAnswerOpen={() => {
            // Questions put aside come back now that the homeowner asks for them.
            setProgress((p) => ({ ...p, later: [] }));
            ask({ pass: "all", from: "answers" });
          }}
          onResult={() => go("report")}
          onEditAll={() => setDrawer(true)}
        />
      );
      break;
    case "talk":
      page = (
        <TalkScreen
          conv={conv}
          a={base}
          input={input}
          sources={sources}
          progress={progress}
          uploads={{ input, edit, onOutdoor: setOutdoor, onBill: setBill, onRadiatorUsed: addRadiatorPhoto, onDone: onUploadDone }}
          onReport={() => go("report")}
        />
      );
      break;
    case "report":
      page = (
        <Report
          title={title}
          base={base}
          shown={shown}
          input={input}
          shownInput={shownInput}
          sources={sources}
          options={options}
          active={activeIds}
          onToggle={(id) => setActive((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]))}
          onResetWhatIf={() => setActive([])}
          outcomes={outcomes}
          bill={bill}
          radiatorPhotos={radiatorPhotos}
          outdoor={outdoor}
          address={address}
          open={unanswered(input, progress).length}
          onAnswers={() => go("answers")}
          onEdit={() => setDrawer(true)}
        />
      );
      break;
    case "calibration":
      page = examples ? (
        <section className="card">
          <h2>Calibration against reference values</h2>
          <p className="small muted">
            The example homes come with a reference heat load and verdict.
          </p>
          <div className="scroll-x">
            <Calibration buildings={examples} />
          </div>
          <button type="button" className="btn ghost" onClick={() => go("report")}>
            <Icon name="back" />
            Back to the result
          </button>
        </section>
      ) : (
        <section className="card">
          <p className="muted flush">The calibration view isn't available here.</p>
        </section>
      );
  }

  return (
    <div className="page">
      <header className="top">
        <div className="top-inner">
          <button type="button" className="brand" onClick={() => go("intro")} aria-label="Heat Pump Ready?, back to the start">
            <img src={logo} alt="" width={690} height={409} />
            <span className="sep" aria-hidden />
            <span className="name">Heat Pump Ready?</span>
          </button>
          {examples && (
            <div className="examples" role="group" aria-label="Example homes">
              <span className="small muted">Try an example:</span>
              {examples.map((b) => (
                <button
                  key={b.building_id}
                  type="button"
                  className="chip"
                  aria-pressed={presetId === b.building_id}
                  title={`${b.construction_year}, ${b.floor_area_m2} m², ${b.heat_distribution} (${b.expected_verdict ? "dev" : "eval"})`}
                  onClick={() => {
                    loadHome(b.building_id);
                    if (screen === "intro" || screen === "calibration") go("report");
                  }}
                >
                  {b.building_id}
                </button>
              ))}
            </div>
          )}
        </div>
      </header>

      <main className={screen === "intro" ? "full" : screen === "talk" ? "app wide" : "app"}>{page}</main>

      <footer>
        <div className="foot-inner">
          <img src={logo} alt="" width={690} height={409} />
          <nav className="foot-links small" aria-label="Result actions">
            {screen === "report" && (
              <button type="button" className="link" onClick={() => go("answers")}>
                Your answers
              </button>
            )}
            <button
              type="button"
              className="link"
              onClick={() => {
                conv.stop();
                loadHome(null);
                go("intro");
              }}
            >
              Start over
            </button>
            {examples && (
              <button type="button" className="link" onClick={() => go("calibration")}>
                Calibration view
              </button>
            )}
          </nav>
        </div>
      </footer>

      {screen !== "talk" && <ConversationDock conv={conv} onOpen={() => go("talk")} />}

      <AnswersDrawer
        open={drawer}
        onClose={closeDrawer}
        value={input}
        sources={sources}
        assumed={base.assumedInputs}
        onChange={(next, key) => edit({ [key]: next[key] }, "you")}
      />
    </div>
  );
}
