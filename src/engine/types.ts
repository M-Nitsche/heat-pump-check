// What we know about a home: the basic building facts, plus optional
// facts the homeowner (or photo analysis) can add on top.

/** "none": no water-based system (stoves, night storage heaters). */
export type HeatDistribution = "radiators" | "underfloor" | "mixed" | "none";
export type EnergyCarrier = "gas" | "oil" | "district" | "electric";
export type PipeSystem = "two-pipe" | "single-pipe" | "unknown";
export type RenovationStatus = "unrenovated" | "partially" | "fully";
export type RadiatorType = "10" | "11" | "20" | "21" | "22" | "33";
export type OutdoorSpace = "yes" | "unsure" | "no";
export type OtherHeatSource = "wood_stove" | "solar_thermal";
export type SolarPv = "yes" | "planned" | "no";

export interface RadiatorObservation {
  type: RadiatorType;
  heightMm: number;
  lengthMm: number;
  count: number;
}

export interface BuildingInput {
  building_id?: string;
  construction_year: number | null;
  floor_area_m2: number | null;
  renovation_status: RenovationStatus | null;
  heat_distribution: HeatDistribution | null;
  annual_consumption_kwh: number | null;
  energy_carrier: EnergyCarrier | null;
  energy_carrier_detail?: string | null;
  radiator_info?: string | null;
  pipe_system: PipeSystem | null;
  flow_temperature_c: number | null;
  persons_in_household: number | null;
  hot_water_via_heating: boolean | null;
  rooms?: number | null;
  building_notes?: string | null;
  location?: string | null;
  radiators?: RadiatorObservation[];
  /** Is there a spot outside for the outdoor unit (about 1 × 1 m plus free space around it)? */
  outdoor_space?: OutdoorSpace | null;
  /** Would that spot be very close to a neighbour's windows or the property line? */
  outdoor_near_neighbours?: boolean | null;
  /** false: some rooms or floors (basement, attic) aren't heated. */
  all_rooms_heated?: boolean | null;
  /** true once the owner confirmed that floor_area_m2 only counts heated rooms. */
  floor_area_heated_only?: boolean | null;
  /** Heat sources besides the boiler; [] means none. */
  other_heat_sources?: OtherHeatSource[] | null;
  boiler_age_years?: number | null;
  /** Solar panels for electricity. Shown as context only: we have no sourced figure for what they save. */
  solar_pv?: SolarPv | null;
}

export interface Range {
  low: number;
  high: number;
}

export type CheckStatus = "ok" | "info" | "unknown" | "warning" | "obstacle";

export interface Check {
  id: string;
  status: CheckStatus;
  title: string;
  detail: string;
  /** Something a technician has to verify on site. */
  technician?: boolean;
  /** What the homeowner can do now to resolve or narrow this down. */
  action?: string;
}

export interface Assumption {
  label: string;
  value: string;
  source: string;
}

export interface AreaEstimate {
  band: string;
  wPerM2: Range;
  kw: Range;
  bandReason: string;
}

export interface ConsumptionEstimate {
  consumptionKwh: number;
  usefulHeatFactor: number;
  hotWaterKwh: number;
  kw: number;
  wPerM2: number | null;
  /** "lowerBound" when other heat sources or implausibly low values make it an underestimate. */
  reliability: "good" | "lowerBound";
  reliabilityReason?: string;
}

export interface HeatLoadResult {
  area: AreaEstimate | null;
  consumption: ConsumptionEstimate | null;
  best: number | null;
  range: Range | null;
  method: "consumption" | "area" | "none";
  methodReason: string;
  wPerM2: number | null;
  /** Ratio between the two estimates (max/min) when both exist. */
  divergence: number | null;
}

/** "none": no water-based heating, so there is no flow temperature to rate. */
export type FlowClass = "underfloor" | "le55" | "55to60" | "gt60" | "none";

export interface FlowResult {
  flowClass: FlowClass;
  /** null above 60 °C (the challenge gives no JAZ there) and without water-based heating, so no costs are shown. */
  jaz: number | null;
  reason: string;
  confidence: "low" | "medium" | "high";
}

export interface CostResult {
  todayEur: number | null;
  heatPumpEur: number;
  heatPumpRangeEur: Range;
  fuelPriceLabel: string | null;
  // The steps behind the numbers, so the UI can explain them without recomputing.
  /** Fuel bought per year (kWh): from the bill, or estimated from the heat load when there is no bill. */
  fuelKwh: number;
  fuelFromBill: boolean;
  /** Heat the home actually gets per year (heating + hot water); the heat pump must deliver the same. */
  usefulHeatKwh: number;
  /** Heat-pump electricity per year (kWh) at the chosen JAZ. */
  heatPumpElectricityKwh: number;
  fuelPriceEurPerKwh: number | null;
}

export interface CostItem {
  id: string;
  label: string;
  eur: Range;
  /** Why it is in the estimate, or when it is needed. */
  note: string;
  source: string;
}

export interface SubsidyScenario {
  id: "base" | "climate" | "income";
  label: string;
  rate: number;
  grantEur: Range;
  /** Whether the condition is met for this home, from what we know. */
  applies: "yes" | "maybe" | "no";
  condition: string;
}

export interface InvestmentResult {
  /** Heat pump size the unit price is based on (kW). */
  sizeKw: number;
  items: CostItem[];
  total: Range;
  /** Things that can add cost but can't be priced without an on-site visit. */
  notIncluded: string[];
  subsidies: SubsidyScenario[];
  /** Net cost with the subsidy that clearly applies (base, plus the climate bonus when the old heating qualifies). */
  netRate: number;
  net: Range;
  /** Net cost ÷ yearly savings on running costs; null when there are no savings to compare with. */
  paybackYears: Range | null;
  market: { low: number; high: number; mean: number };
}

export type Verdict = "green" | "yellow" | "red";

/** A value the engine filled in for an empty field: a default ("assumed") or derived from other inputs ("estimated"). */
export interface AssumedInput {
  value: string;
  kind: "assumed" | "estimated";
}
export type AssumedInputs = Partial<Record<keyof BuildingInput, AssumedInput>>;

export interface WhatIf {
  id: string;
  /** "check": something to confirm that may already be true. "upgrade": work that changes the house. */
  kind: "check" | "upgrade";
  title: string;
  verdict: Verdict;
  confidence: Assessment["confidence"];
  heatPumpEur: number | null;
  /** Change in yearly heat-pump running costs vs. the current result; null when either side has no costs. */
  heatPumpDeltaEur: number | null;
  /** For the combined scenario: titles of the scenarios it applies. */
  includes?: string[];
}

export interface WhatIfResult {
  scenarios: WhatIf[];
  /** All applicable scenarios at once, when there is more than one. */
  combined: WhatIf | null;
  /** Check titles that keep the result from green even with every scenario applied. */
  remaining: string[];
}

export interface Assessment {
  verdict: Verdict;
  headline: string;
  confidence: "low" | "medium" | "high";
  heatLoad: HeatLoadResult;
  flow: FlowResult;
  costs: CostResult | null;
  investment: InvestmentResult | null;
  checks: Check[];
  assumptions: Assumption[];
  technicianChecklist: string[];
  /** Homeowner actions from the checks, most important first. */
  nextSteps: string[];
  assumedInputs: AssumedInputs;
}
