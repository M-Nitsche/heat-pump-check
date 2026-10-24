import { KWH_PER_LITRE_OIL, KWH_PER_M3_GAS, MODERN_BUILD_YEAR } from "../engine/constants";
import type { BuildingInput } from "../engine/types";
import type { AnalyzeTask } from "../shared/aiSchemas";

// The screening questionnaire (v2) as data: sections in order, each question with the
// input fields it fills. The wizard renders it and the chat bot walks it, so changing the
// tree here changes both. Questions only collect facts; the verdict always comes from
// src/engine/assess.ts.

export type SectionId = "heating" | "outdoor" | "demand" | "radiators" | "money";

export interface Section {
  id: SectionId;
  title: string;
}

export const SECTIONS: Section[] = [
  { id: "heating", title: "Heating today" },
  { id: "outdoor", title: "Outdoor space" },
  { id: "demand", title: "Your home" },
  { id: "radiators", title: "Radiators" },
  { id: "money", title: "Money" },
];

export interface Choice {
  id: string;
  label: string;
  patch: Partial<BuildingInput>;
  /** Whether the current input shows this choice. Defaults to "every patched field has the patched value". */
  is?: (b: BuildingInput) => boolean;
}

export interface Unit {
  id: string;
  label: string;
  /** Multiplier to the question's base unit. */
  factor: number;
}

interface Base {
  id: string;
  /** Short name for summaries ("Year built"). */
  label: string;
  section: SectionId;
  /** The question, as the wizard shows it and the bot asks it. */
  ask: string;
  /** Short plain-English help: what it means and how to find out. */
  help?: string;
  /** Why it matters for the result. The bot uses it to explain, the wizard as a hint. */
  why: string;
  /** Only asked when this holds, e.g. radiator questions only with radiators. */
  when?: (b: BuildingInput) => boolean;
  /**
   * Asked first, before any detail question: what decides the colour and the heat pump size, and
   * what most homeowners can answer on the spot. The rest only sharpens the result.
   */
  core?: true;
}

export interface NumberQuestion extends Base {
  kind: "number";
  field: keyof BuildingInput;
  unit: string;
  min: number;
  max: number;
  placeholder?: string;
  /** Other units the answer may come in, converted with fixed factors. */
  units?: Unit[];
  /** Quick picks for the wizard. Each value sits inside its band; the engine only uses the band. */
  presets?: [number, string][];
  /** The wizard shows only the quick picks, no number box. */
  presetsOnly?: boolean;
  /** An upload that can answer this question instead. */
  upload?: AnalyzeTask;
  read?: (b: BuildingInput) => number | null;
  write?: (v: number | null, b: BuildingInput) => Partial<BuildingInput>;
}

export interface ChoiceQuestion extends Base {
  kind: "choice";
  choices: Choice[];
  /** What "don't know" stores. Without it, every patched field is cleared. If a choice has the same patch, that choice is the "don't know". */
  dontKnow?: Partial<BuildingInput>;
  upload?: AnalyzeTask;
}

export interface MultiQuestion extends Base {
  kind: "multi";
  field: "other_heat_sources";
  choices: { id: NonNullable<BuildingInput["other_heat_sources"]>[number]; label: string }[];
  noneLabel: string;
}

export interface UploadQuestion extends Base {
  kind: "upload";
  task: AnalyzeTask;
  /** Answered once this holds (uploads without an input field are tracked as done instead). */
  answered?: (b: BuildingInput) => boolean;
}

export type Question = NumberQuestion | ChoiceQuestion | MultiQuestion | UploadQuestion;

const hasRadiators = (b: BuildingInput) => b.heat_distribution !== "underfloor" && b.heat_distribution !== "none";
const hasOutdoorSpot = (b: BuildingInput) => b.outdoor_space !== "no";
const RADIATOR_COUNT = /(\d+)\s+radiators?\b/i;

export const QUESTIONS: Question[] = [
  // 1. Heating today
  {
    id: "carrier",
    core: true,
    label: "Heating fuel",
    section: "heating",
    kind: "choice",
    ask: "What do you heat with today?",
    why: "It sets today's heating cost, which we compare with the heat pump.",
    choices: [
      { id: "gas", label: "Natural gas", patch: { energy_carrier: "gas" }, is: (b) => b.energy_carrier === "gas" && !/\bLPG\b|flüssiggas/i.test(b.energy_carrier_detail ?? "") },
      { id: "oil", label: "Heating oil", patch: { energy_carrier: "oil" } },
      { id: "lpg", label: "LPG", patch: { energy_carrier: "gas", energy_carrier_detail: "LPG" }, is: (b) => b.energy_carrier === "gas" && /\bLPG\b|flüssiggas/i.test(b.energy_carrier_detail ?? "") },
      { id: "district", label: "District heating", patch: { energy_carrier: "district" } },
      { id: "electric", label: "Electric", patch: { energy_carrier: "electric" } },
    ],
  },
  {
    id: "delivery",
    core: true,
    label: "Heat delivery",
    section: "heating",
    kind: "choice",
    ask: "How is the heat delivered in your rooms?",
    why: "It decides the water temperature the heat pump needs. Without water pipes it's not a simple swap.",
    choices: [
      { id: "underfloor", label: "Underfloor or ceiling", patch: { heat_distribution: "underfloor" } },
      { id: "radiators", label: "Radiators", patch: { heat_distribution: "radiators" } },
      { id: "both", label: "Both", patch: { heat_distribution: "mixed" } },
      { id: "none", label: "No water system (stoves, night storage)", patch: { heat_distribution: "none" } },
    ],
  },

  // 2. Outdoor space
  {
    id: "outdoor_space",
    core: true,
    label: "Spot for the outdoor unit",
    section: "outdoor",
    kind: "choice",
    ask: "Is there a spot outside for the outdoor unit, roughly 1 × 1 m with some free space around it?",
    help: "A side wall, the garden, a flat roof or next to the carport can all work.",
    why: "No spot at all is the most common deal-breaker for an air-source heat pump.",
    dontKnow: { outdoor_space: "unsure" },
    choices: [
      { id: "yes", label: "Yes", patch: { outdoor_space: "yes" } },
      { id: "unsure", label: "Not sure", patch: { outdoor_space: "unsure" } },
      { id: "no", label: "No", patch: { outdoor_space: "no" } },
    ],
  },
  {
    id: "outdoor_photo",
    label: "Photo of the spot",
    section: "outdoor",
    kind: "upload",
    task: "outdoor",
    ask: "Would you like to send a photo of that spot?",
    why: "The technician checks it anyway, but a photo shows first risks early.",
    when: hasOutdoorSpot,
  },
  {
    id: "neighbours",
    label: "Distance to neighbours",
    section: "outdoor",
    kind: "choice",
    ask: "How close is that spot to the neighbour's windows or the property line?",
    why: "Noise limits apply at the neighbour's windows, so a very close spot needs a check.",
    when: hasOutdoorSpot,
    choices: [
      { id: "far", label: "Far enough", patch: { outdoor_near_neighbours: false } },
      { id: "close", label: "Very close", patch: { outdoor_near_neighbours: true } },
    ],
  },

  // 3. Heat demand
  {
    id: "year",
    core: true,
    label: "Year built",
    section: "demand",
    kind: "number",
    field: "construction_year",
    unit: "year",
    min: 1800,
    max: new Date().getFullYear() + 1,
    placeholder: "e.g. 1975",
    ask: "When was the house built?",
    help: "A rough year is fine, e.g. the decade.",
    why: "The building age sets the typical heat demand per m².",
  },
  {
    id: "renovation",
    core: true,
    label: "Renovation",
    section: "demand",
    kind: "choice",
    ask: "Has the house been renovated: new windows, roof or wall insulation?",
    why: "Insulation lowers the heat demand. An old house that was never insulated likely needs some insulation first.",
    when: (b) => b.construction_year == null || b.construction_year < MODERN_BUILD_YEAR,
    choices: [
      { id: "none", label: "No", patch: { renovation_status: "unrenovated" } },
      { id: "some", label: "Some of it", patch: { renovation_status: "partially" } },
      { id: "full", label: "Fully", patch: { renovation_status: "fully" } },
    ],
  },
  {
    id: "area",
    core: true,
    label: "Heated living space",
    section: "demand",
    kind: "number",
    field: "floor_area_m2",
    unit: "m²",
    min: 20,
    max: 2000,
    placeholder: "e.g. 140",
    ask: "How large is the heated living space, in m²?",
    why: "Floor area × building age is the first way we estimate the heat pump size.",
  },
  {
    id: "all_rooms_heated",
    label: "All rooms heated",
    section: "demand",
    kind: "choice",
    ask: "Are all rooms heated, including the basement, attic and any unused floors?",
    why: "Only heated rooms count. An unheated basement in the floor area makes the heat pump too large.",
    choices: [
      { id: "yes", label: "Yes, all heated", patch: { all_rooms_heated: true } },
      { id: "no", label: "No, some aren't", patch: { all_rooms_heated: false } },
    ],
  },
  {
    id: "area_heated_only",
    label: "Area counts heated rooms only",
    section: "demand",
    kind: "choice",
    ask: "Does your floor area count only the heated rooms?",
    why: "If it includes unheated space, we need the heated part only.",
    when: (b) => b.all_rooms_heated === false,
    choices: [
      { id: "yes", label: "Yes, heated rooms only", patch: { floor_area_heated_only: true } },
      // Clearing the area sends the flow back to the area question for the corrected value.
      { id: "no", label: "No, it includes unheated space", patch: { floor_area_heated_only: null, floor_area_m2: null }, is: () => false },
    ],
  },
  {
    id: "consumption",
    core: true,
    label: "Yearly consumption",
    section: "demand",
    kind: "number",
    field: "annual_consumption_kwh",
    unit: "kWh per year",
    min: 100,
    max: 500_000,
    placeholder: "e.g. 18000",
    units: [
      { id: "kwh", label: "kWh", factor: 1 },
      { id: "litres_oil", label: "litres of heating oil", factor: KWH_PER_LITRE_OIL },
      { id: "m3_gas", label: "m³ of gas", factor: KWH_PER_M3_GAS },
    ],
    upload: "bill",
    ask: "How much did you use in a year, from your latest full-year bill?",
    help: "kWh, litres of oil or m³ of gas all work. Uploading the bill is easiest.",
    why: "Real consumption is the best clue to the actual heat demand. Without it we estimate from the floor area only, with lower confidence.",
  },
  {
    id: "hot_water",
    label: "Hot water from the boiler",
    section: "demand",
    kind: "choice",
    ask: "Does the boiler also heat your hot water?",
    why: "Then part of the bill is hot water, which we take out before sizing the heating.",
    choices: [
      { id: "yes", label: "Yes", patch: { hot_water_via_heating: true } },
      { id: "no", label: "No, separately", patch: { hot_water_via_heating: false } },
    ],
  },
  {
    id: "persons",
    label: "People in the household",
    section: "demand",
    kind: "number",
    field: "persons_in_household",
    unit: "people",
    min: 1,
    max: 20,
    presets: [
      [1, "1"],
      [2, "2"],
      [3, "3"],
      [4, "4"],
      [5, "5+"],
    ],
    presetsOnly: true,
    ask: "How many people live there?",
    why: "Hot water use depends on the household size.",
    when: (b) => b.hot_water_via_heating !== false,
  },
  {
    id: "other_heat",
    label: "Other heat sources",
    section: "demand",
    kind: "multi",
    field: "other_heat_sources",
    ask: "Any other heat sources, like a wood stove or solar thermal panels?",
    why: "They lower today's bill, so the bill understates what the heat pump has to cover.",
    choices: [
      { id: "wood_stove", label: "Wood stove or fireplace" },
      { id: "solar_thermal", label: "Solar thermal" },
    ],
    noneLabel: "None",
  },

  // 4. Radiators
  {
    id: "pipes",
    label: "Pipe system",
    section: "radiators",
    kind: "choice",
    ask: "Is it a single-pipe or a two-pipe system?",
    help: "Single-pipe: one pipe runs from radiator to radiator. Two-pipe: each radiator has its own supply and return. Most people don't know, and that's fine.",
    why: "A single-pipe system often needs hotter water, so it always needs an on-site check.",
    when: hasRadiators,
    dontKnow: { pipe_system: "unknown" },
    upload: "radiator",
    choices: [
      { id: "two", label: "Two-pipe", patch: { pipe_system: "two-pipe" } },
      { id: "single", label: "Single-pipe", patch: { pipe_system: "single-pipe" } },
    ],
  },
  {
    id: "flow_temp",
    label: "Flow temperature on cold days",
    section: "radiators",
    kind: "number",
    field: "flow_temperature_c",
    unit: "°C",
    min: 25,
    max: 90,
    presets: [
      [55, "up to 55 °C"],
      [58, "55–60 °C"],
      [65, "above 60 °C"],
    ],
    ask: "What water temperature does the boiler show on cold days?",
    help: "The flow temperature on the boiler display or the heating curve. A rough number is fine.",
    why: "Up to 55 °C is efficient, 55–60 °C still works at a higher running cost, above 60 °C the radiators or insulation need work first.",
    when: hasRadiators,
  },
  {
    id: "radiator_photo",
    label: "Radiator photos",
    section: "radiators",
    kind: "upload",
    task: "radiator",
    ask: "Could you photograph each radiator type from the side, with the valve and pipes?",
    why: "Type and size tell us whether the radiators still cover the heat demand at 55 °C.",
    when: hasRadiators,
    answered: (b) => !!b.radiators?.length,
  },
  {
    id: "radiator_count",
    label: "Radiators in total",
    section: "radiators",
    kind: "number",
    field: "radiator_info",
    unit: "radiators",
    min: 1,
    max: 100,
    ask: "How many radiators are there in total?",
    why: "With photos of every radiator type and the total count, we can check them against the heat demand.",
    when: hasRadiators,
    read: (b) => {
      const m = (b.radiator_info ?? "").match(RADIATOR_COUNT);
      return m ? Number(m[1]) : null;
    },
    write: (v, b) => {
      const rest = (b.radiator_info ?? "").replace(RADIATOR_COUNT, "").replace(/^[\s,;]+/, "");
      return { radiator_info: v == null ? rest || null : [`${v} radiators`, rest].filter(Boolean).join(", ") };
    },
  },

  // 5. Money (shown, doesn't change the colour)
  {
    id: "boiler_age",
    label: "Boiler age",
    section: "money",
    kind: "number",
    field: "boiler_age_years",
    unit: "years",
    min: 0,
    max: 80,
    ask: "How old is your current boiler, roughly?",
    why: "If it's due for replacement anyway, now is a good moment to compare.",
  },
  {
    id: "pv",
    label: "Solar panels (PV)",
    section: "money",
    kind: "choice",
    ask: "Do you have solar panels that make electricity (PV)?",
    help: "Panels that heat water (solar thermal) don't count here; they're asked under other heat sources.",
    why: "A heat pump runs on electricity, so your own solar power can cover part of it, mostly in spring and autumn.",
    choices: [
      { id: "yes", label: "Yes", patch: { solar_pv: "yes" } },
      { id: "planned", label: "Planned", patch: { solar_pv: "planned" } },
      { id: "no", label: "No", patch: { solar_pv: "no" } },
    ],
  },
];

/** Engine checks that send the conversation back to earlier questions once, to double-check. */
export interface Review {
  id: string;
  check: string;
  say: string;
  questions: string[];
}

export const REVIEWS: Review[] = [
  {
    id: "consumption-high",
    check: "contradiction-high",
    say: "Your yearly consumption is much higher than typical for a house of this age and size. Let's double-check the floor area and whether all heated rooms are counted.",
    questions: ["area", "all_rooms_heated"],
  },
  {
    id: "consumption-low",
    check: "contradiction-low",
    say: "Your yearly consumption is lower than typical for a house of this age and size. That can be right, for example in a well-kept or attached house. Was it a full year with the house lived in as usual, and does the number cover the whole year, hot water included?",
    questions: ["consumption"],
  },
];

export const questionById = (id: string) => QUESTIONS.find((q) => q.id === id);
