// Every number the engine decides with. "challenge" = a rule of thumb or fixed price the
// hackathon challenge by nuuEnergy gave to all teams; "ours" = our own assumption, shown in the UI's assumptions list.

/** challenge: share of gas/oil that ends up as heat in an old boiler. ours: 1.0 for district/electric. */
export const USEFUL_HEAT_FACTOR = { gas: 0.88, oil: 0.88, district: 1, electric: 1 } as const;
export const HOT_WATER_KWH_PER_PERSON = 1000; // challenge
/** challenge: 1 L heating oil ≈ 10 kWh, 1 m³ gas ≈ 10 kWh. */
export const KWH_PER_LITRE_OIL = 10;
export const KWH_PER_M3_GAS = 10;
export const FULL_LOAD_HOURS = 2000; // challenge
export const INSULATION_HINT_W_PER_M2 = 75; // challenge

export const PRICE_HP_ELECTRICITY_EUR_PER_KWH = 0.26; // challenge
export const PRICE_EUR_PER_KWH = { gas: 0.11, oil: 0.17 } as const; // challenge

/** challenge: fixed JAZ per flow-temperature class. Above 60 °C there is no sourced value. */
export const JAZ = { underfloor: 4.0, le55: 3.5, "55to60": 2.8 } as const;

/** challenge: heat pumps run efficiently up to about this flow temperature (°C). */
export const EFFICIENT_FLOW_C = 55;

/** challenge: radiators deliver roughly half their rated (75 °C) output at 55 °C. */
export const RADIATOR_OUTPUT_FACTOR_55C = 0.5;
/** ours: and roughly 60 % at 60 °C. */
export const RADIATOR_OUTPUT_FACTOR_60C = 0.6;

/** challenge: W/m² by building age. The 15–40 W/m² low-energy row has no input that selects it, so it is left out. */
export const AREA_BANDS = {
  unrenovated_pre1979: { label: "Unrenovated, built before 1979", low: 120, high: 180 },
  y1980s_1990s: { label: "Built 1980s–1990s (or partially renovated older)", low: 80, high: 120 },
  renovated_2002plus: { label: "Renovated or built 2002+", low: 40, high: 60 },
} as const;
export type AreaBandKey = keyof typeof AREA_BANDS;

// ours, tuned on three real example buildings (not included):
/** Owner-stated U-values at or below these count as a modern envelope (W/(m²K)). */
export const MODERN_U_VALUE = { wall: 0.35, windows: 1.4 };
/** Below this, consumption can't be a full year of heating for a non-passive house. */
export const IMPLAUSIBLY_LOW_W_PER_M2 = 20;
/** Estimates differing by more than this factor count as a contradiction. */
export const CONTRADICTION_RATIO = 1.4;
/** The consumption-based estimate is shown with this ± band. */
export const CONSUMPTION_UNCERTAINTY = 0.15;
/** Specific load up to which existing panel radiators usually manage ≤ 55 °C. */
export const RADIATORS_OK_W_PER_M2 = 60;
/** Specific load above which radiators very likely need > 55 °C. */
export const RADIATORS_HOT_W_PER_M2 = 90;
/** Above this a single heat pump gets large; a cascade or envelope work first. */
export const LARGE_LOAD_KW = 30;
/** Fewer m² per room than this hints that the stated area misses heated space. */
export const MIN_M2_PER_ROOM = 12;
/** Share of hot water a solar thermal system covers. */
export const SOLAR_THERMAL_HOT_WATER_SHARE = 0.5;
/** ours: yearly cost changes below this (€) are not worth showing in what-if scenarios. */
export const MIN_COST_DELTA_EUR = 10;
/** Unrenovated houses built before this year get the insulation gate (the challenge's 120–180 W/m² row). */
export const INSULATION_GATE_YEAR = 1979;
/** ours: boilers usually last 20–25 years, so from this age a replacement is due anyway. */
export const BOILER_DUE_YEARS = 20;
/** challenge: from this construction year the age table already gives the modern band, so renovation doesn't matter. */
export const MODERN_BUILD_YEAR = 2002;
/** Household size assumed when unknown. */
export const DEFAULT_PERSONS = 2;

/** ours: approximate rated output (W) per m² of radiator face at 75/65/20 °C, by panel type. */
export const RADIATOR_W_PER_M2_FACE: Record<string, number> = {
  "10": 1100,
  "11": 1500,
  "20": 1800,
  "21": 2100,
  "22": 2900,
  "33": 4100,
};
