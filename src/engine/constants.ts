// All figures are rules of thumb and fixed prices from the hackathon challenge unless marked otherwise.
// Keep every number here so the UI can show it as an assumption.

export const KWH_PER_LITRE_OIL = 10;
export const KWH_PER_M3_GAS = 10;
export const BOILER_EFFICIENCY = 0.88;
export const HOT_WATER_KWH_PER_PERSON = 1000;
export const FULL_LOAD_HOURS = 2000;
export const INSULATION_HINT_W_PER_M2 = 75;

export const PRICE_HP_ELECTRICITY_EUR_PER_KWH = 0.26;
export const PRICE_EUR_PER_KWH = { gas: 0.11, oil: 0.17 } as const;

export const JAZ = { underfloor: 4.0, le55: 3.5, "55to60": 2.8, gt60: 2.8 } as const;

/** Radiators deliver roughly half their rated (75 °C) output at 55 °C. */
export const RADIATOR_OUTPUT_FACTOR_55C = 0.5;

export const AREA_BANDS = {
  unrenovated_pre1979: { label: "Unrenovated, built before 1979", low: 120, high: 180 },
  y1980s_1990s: { label: "Built 1980s–1990s (or partially renovated older)", low: 80, high: 120 },
  renovated_2002plus: { label: "Renovated or built 2002+", low: 40, high: 60 },
  low_energy: { label: "Low-energy house / new build", low: 15, high: 40 },
} as const;
export type AreaBandKey = keyof typeof AREA_BANDS;

// Our own thresholds (not from the challenge), tuned on three real example buildings (not included). Shown in the UI.
/** Below this, consumption can't be a full year of heating for a non-passive house. */
export const IMPLAUSIBLY_LOW_W_PER_M2 = 20;
/** Estimates differing by more than this factor count as a contradiction. */
export const CONTRADICTION_RATIO = 1.4;
/** Specific load up to which existing panel radiators usually manage ≤ 55 °C. */
export const RADIATORS_OK_W_PER_M2 = 60;
/** Specific load above which radiators very likely need > 55 °C. */
export const RADIATORS_HOT_W_PER_M2 = 90;
/** Consumption-based estimate is shown with this ± band. */
export const CONSUMPTION_UNCERTAINTY = 0.15;

/** Approximate rated output (W) per m² of radiator face at 75/65/20 °C, by panel type. */
export const RADIATOR_W_PER_M2_FACE: Record<string, number> = {
  "10": 1100,
  "11": 1500,
  "20": 1800,
  "21": 2100,
  "22": 2900,
  "33": 4100,
};
