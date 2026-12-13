// Every number the engine decides with, and where it comes from.
// "challenge" = a rule of thumb or fixed price given to all teams by the hackathon challenge (set by nuuEnergy).
// "ours" = our own assumption. The app lists both with each result.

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

// ours, tuned during the hackathon on three example buildings that are not part of this repository:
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

// ---------------------------------------------------------------------------------------------
// Upfront investment, German market, consumer prices incl. VAT, as researched in October 2026.
// "VZ RLP" = Verbraucherzentrale Rheinland-Pfalz evaluations of real offers for air-to-water heat
// pumps in single-family homes (160 offers Oct 2024–May 2025, 160 offers 2025/26).
// ---------------------------------------------------------------------------------------------

export interface EurRange {
  low: number;
  high: number;
}

/** ADAC: the heat pump unit alone costs about 8,000–16,000 €. ours: the split by size within that (above 14 kW extrapolated). */
export const HP_UNIT_EUR_BY_KW: (EurRange & { upToKw: number })[] = [
  { upToKw: 7, low: 8000, high: 11000 },
  { upToKw: 10, low: 9500, high: 13000 },
  { upToKw: 14, low: 11000, high: 15000 },
  { upToKw: 18, low: 13000, high: 17000 },
  { upToKw: Infinity, low: 15000, high: 20000 },
];
/** VZ RLP 2025: hot water in the offers averaged about 2,600 €. ours: the band around it. */
export const DHW_TANK_EUR: EurRange = { low: 2000, high: 3500 };
/** ours: a small buffer tank (VZ RLP: most offered buffers were ≤ 300 l); not every system needs one. */
export const BUFFER_TANK_EUR: EurRange = { low: 0, high: 1500 };
/** VZ RLP 2025: installation labour 2,350–12,500 €, mean about 7,000 €. ours: the typical band. */
export const LABOUR_EUR: EurRange = { low: 5500, high: 9500 };
/** VZ RLP (via 42watt, 2026): electrical installation median about 2,600 €. ours: the band around it. */
export const ELECTRICAL_EUR: EurRange = { low: 2000, high: 4000 };
/** Consumer guides (2026): a too small meter cabinet costs 800–1,500 €. Only some houses need it, hence 0 €. */
export const METER_CABINET_EUR: EurRange = { low: 0, high: 1500 };
/** Consumer guides (2026): foundation and mounting of the outdoor unit 300–1,500 €. */
export const FOUNDATION_EUR: EurRange = { low: 300, high: 1500 };
/** Consumer guides (2026): hydraulic balancing (method B) 500–1,500 €. */
export const BALANCING_EUR: EurRange = { low: 500, high: 1500 };
/** Consumer guides (2026): room-by-room heat load calculation 500–1,200 €. */
export const HEAT_LOAD_CALC_EUR: EurRange = { low: 500, high: 1200 };
/** ours: pipes, fittings, condensate drain and small parts that offers list as "other material". */
export const MATERIAL_EUR: EurRange = { low: 1000, high: 3000 };
/** Consumer guides (2026): removing a gas boiler about 300 € (ours: up to 800 €); oil boiler plus tank 800–4,000 €. */
export const REMOVAL_EUR: Record<"gas" | "oil" | "other", EurRange> = {
  gas: { low: 300, high: 800 },
  oil: { low: 1000, high: 4000 },
  other: { low: 300, high: 800 },
};
/** VZ RLP 2026: replacing a radiator averaged 679 €. ours: 600–900 € each. */
export const RADIATOR_REPLACEMENT_EUR: EurRange = { low: 600, high: 900 };
/** ours: how many radiators typically need replacing, by flow-temperature class. */
export const RADIATORS_TO_REPLACE: Record<"55to60" | "gt60", EurRange> = { "55to60": { low: 2, high: 4 }, gt60: { low: 4, high: 8 } };
/** VZ RLP 2025/26: 160 real offers ranged 21,099–54,168 €, mean about 36,400 €. Shown as a cross-check. */
export const MARKET_TOTAL_EUR = { low: 21099, high: 54168, mean: 36400 };

/**
 * KfW 358 "Ergänzungskredit Plus" (kfw.de, Merkblatt valid from 24 Sep 2026): loan for the rest of the cost with an
 * extra interest discount for owner-occupiers with a taxable household income up to 90,000 €; up to 120,000 € per
 * unit; only once a grant (458) is approved.
 */
export const KFW_358 = { incomeLimitEur: 90000, maxLoanPerUnitEur: 120000 } as const;

/** KfW 458 (kfw.de, rules from 21 Jul 2026). The cost cap applies until 31 Jan 2027, then falls by 750 € every half year. */
export const KFW_458 = {
  eligibleCostCapEur: 28000,
  capValidUntil: "31 Jan 2027",
  baseRate: 0.3,
  /** Replacing a working oil, coal, night-storage or gas single-flat (Etagen-) heating, or a gas heating ≥ 20 years old. */
  climateSpeedBonus: 0.16,
  /**
   * Income bonus for owner-occupiers (main home), by taxable household income averaged over the 2nd and 3rd year
   * before applying. With a child under 18 every limit is 10,000 € higher, once (not per child).
   */
  incomeBonus: [
    { upToEur: 30000, rate: 0.4 },
    { upToEur: 40000, rate: 0.3 },
    { upToEur: 50000, rate: 0.1 },
  ],
  childSupplementEur: 10000,
  incomeBonusMax: 0.4,
  /** The 80 % cap applies up to this income (plus the child supplement); above it 70 %. */
  lowIncomeCapUpToEur: 30000,
  maxRate: 0.7,
  maxRateLowIncome: 0.8,
} as const;
