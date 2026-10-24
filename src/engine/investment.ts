import {
  BALANCING_EUR,
  BUFFER_TANK_EUR,
  DHW_TANK_EUR,
  ELECTRICAL_EUR,
  FOUNDATION_EUR,
  HEAT_LOAD_CALC_EUR,
  HP_UNIT_EUR_BY_KW,
  KFW_458,
  LABOUR_EUR,
  LARGE_LOAD_KW,
  MARKET_TOTAL_EUR,
  MATERIAL_EUR,
  METER_CABINET_EUR,
  RADIATOR_REPLACEMENT_EUR,
  RADIATORS_TO_REPLACE,
  REMOVAL_EUR,
  type EurRange,
} from "./constants";
import type { BuildingInput, CostItem, CostResult, FlowResult, HeatLoadResult, InvestmentResult, SubsidyScenario } from "./types";

// What installing a heat pump costs up front in Germany, as a range per item, minus the KfW 458
// subsidy. Every figure comes from constants.ts; items that not every home needs start at 0 €.

const VZ = "Verbraucherzentrale Rheinland-Pfalz, real offers 2025/26";
const GUIDES = "German consumer guides, 2026";
const OURS = "our assumption";

const sum = (items: CostItem[]): EurRange => ({
  low: items.reduce((s, i) => s + i.eur.low, 0),
  high: items.reduce((s, i) => s + i.eur.high, 0),
});
const times = (r: EurRange, n: EurRange): EurRange => ({ low: r.low * n.low, high: r.high * n.high });

function climateBonusApplies(b: BuildingInput): Pick<SubsidyScenario, "applies" | "condition"> {
  switch (b.energy_carrier) {
    case "oil":
      return { applies: "yes", condition: "You replace a working oil heating." };
    case "gas":
      return { applies: "maybe", condition: "Only if your gas heating is at least 20 years old, or a gas heater for a single flat (Etagenheizung)." };
    case "electric":
      return { applies: "maybe", condition: "Only if you replace night storage heaters." };
    case "district":
      return { applies: "no", condition: "Not for replacing district heating." };
    default:
      return { applies: "maybe", condition: "Applies when replacing a working oil heating, or a gas heating at least 20 years old." };
  }
}

const thousands = (eur: number) => `${(eur / 1000).toLocaleString("en")},000 €`;
const pct = (rate: number) => `${Math.round(rate * 100)} %`;

/** KfW's income tiers in plain words, built from the constants so text and numbers can't drift apart. */
export function incomeBonusCondition(): string {
  const k = KFW_458;
  const tiers = k.incomeBonus.map((t) => `+${pct(t.rate)} up to ${thousands(t.upToEur)}`).join(", ");
  return (
    `For owner-occupiers (main home), by taxable household income: ${tiers}. ` +
    `With a child under 18, each limit is ${thousands(k.childSupplementEur)} higher (once, not per child). ` +
    `Up to ${pct(k.maxRate)} in total; ${pct(k.maxRateLowIncome)} up to ${thousands(k.lowIncomeCapUpToEur)} ` +
    `(${thousands(k.lowIncomeCapUpToEur + k.childSupplementEur)} with a child).`
  );
}

export function estimateInvestment(
  b: BuildingInput,
  load: HeatLoadResult,
  flow: FlowResult,
  costs: CostResult | null,
  pipesSingle: boolean,
): InvestmentResult | null {
  if (load.best == null) return null;
  const sizeKw = load.best;
  const unit = HP_UNIT_EUR_BY_KW.find((x) => sizeKw <= x.upToKw)!;

  const items: CostItem[] = [
    { id: "unit", label: `Heat pump, about ${Math.ceil(sizeKw)} kW`, eur: unit, note: "Outdoor unit and indoor module, sized to your heat load.", source: `ADAC; size split ${OURS}` },
  ];
  if (b.hot_water_via_heating !== false) {
    items.push({ id: "dhw", label: "Hot water tank", eur: DHW_TANK_EUR, note: "The heat pump also makes your hot water.", source: VZ });
  }
  items.push(
    { id: "buffer", label: "Buffer tank", eur: BUFFER_TANK_EUR, note: "Not every system needs one.", source: OURS },
    { id: "labour", label: "Installation work", eur: LABOUR_EUR, note: "Mounting, connecting and commissioning.", source: VZ },
    { id: "material", label: "Pipes and other material", eur: MATERIAL_EUR, note: "Fittings, condensate drain, small parts.", source: OURS },
    { id: "electrical", label: "Electrical work", eur: ELECTRICAL_EUR, note: "Power supply and controls for the heat pump.", source: VZ },
    { id: "meter", label: "Meter cabinet upgrade", eur: METER_CABINET_EUR, note: "Only if your meter cabinet is too small. A technician checks.", source: GUIDES },
    { id: "foundation", label: "Foundation for the outdoor unit", eur: FOUNDATION_EUR, note: "Concrete base or wall bracket.", source: GUIDES },
    { id: "balancing", label: "Hydraulic balancing", eur: BALANCING_EUR, note: "So every room gets enough warm water; required for the subsidy.", source: GUIDES },
    { id: "heatload", label: "Room-by-room heat load calculation", eur: HEAT_LOAD_CALC_EUR, note: "Sizes the heat pump exactly.", source: GUIDES },
  );
  const carrier = b.energy_carrier === "gas" || b.energy_carrier === "oil" ? b.energy_carrier : "other";
  items.push({
    id: "removal",
    label: carrier === "oil" ? "Removing the oil boiler and tank" : "Removing the old heating",
    eur: REMOVAL_EUR[carrier],
    note: carrier === "oil" ? "Includes emptying and dismantling the oil tank." : "Dismantling and disposal.",
    source: GUIDES,
  });
  if (flow.flowClass === "55to60" || flow.flowClass === "gt60") {
    const n = RADIATORS_TO_REPLACE[flow.flowClass];
    items.push({
      id: "radiators",
      label: `${n.low}–${n.high} larger radiators`,
      eur: times(RADIATOR_REPLACEMENT_EUR, n),
      note: "For the rooms that get warm last, so lower water temperatures are enough. Your 55 °C test shows how many.",
      source: `${VZ} (price); number ${OURS}`,
    });
  }

  const notIncluded: string[] = [];
  if (b.heat_distribution === "none") {
    notIncluded.push("Radiators or underfloor heating with their pipes: your home has no water-based heating yet, which needs its own quote.");
  }
  if (pipesSingle) notIncluded.push("Changes to the single-pipe system, if needed: only a technician on site can price them.");
  if (sizeKw > LARGE_LOAD_KW) notIncluded.push("A second unit or a larger system for such a high heat load.");
  notIncluded.push("A stronger grid connection, in the rare case the house has no three-phase power.");

  const total = sum(items);
  const eligible = (eur: number) => Math.min(eur, KFW_458.eligibleCostCapEur);
  const grant = (rate: number): EurRange => ({ low: rate * eligible(total.low), high: rate * eligible(total.high) });
  const climate = climateBonusApplies(b);
  const climateRate = KFW_458.baseRate + KFW_458.climateSpeedBonus;
  const subsidies: SubsidyScenario[] = [
    {
      id: "base",
      label: "Base grant",
      rate: KFW_458.baseRate,
      grantEur: grant(KFW_458.baseRate),
      applies: "yes",
      condition: "For a heat pump in an existing home.",
    },
    { id: "climate", label: "Plus climate speed bonus", rate: climateRate, grantEur: grant(climateRate), ...climate },
    {
      id: "income",
      label: "Plus income bonus",
      rate: KFW_458.maxRate,
      grantEur: grant(KFW_458.maxRate),
      applies: "maybe",
      condition: incomeBonusCondition(),
    },
  ];

  const netRate = climate.applies === "yes" ? climateRate : KFW_458.baseRate;
  const g = grant(netRate);
  const net = { low: total.low - g.low, high: total.high - g.high };
  const yearly = costs?.todayEur != null ? costs.todayEur - costs.heatPumpEur : null;
  const paybackYears = yearly != null && yearly > 0 ? { low: net.low / yearly, high: net.high / yearly } : null;

  return { sizeKw, items, total, notIncluded, subsidies, netRate, net, paybackYears, market: MARKET_TOTAL_EUR };
}
