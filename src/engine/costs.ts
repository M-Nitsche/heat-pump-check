import { FULL_LOAD_HOURS, JAZ, PRICE_EUR_PER_KWH, PRICE_HP_ELECTRICITY_EUR_PER_KWH } from "./constants";
import type { BuildingInput, CostResult, FlowResult, HeatLoadResult } from "./types";

/** Best to worst, for the "one class better / worse" cost range. */
const JAZ_STEPS: number[] = Object.values(JAZ).sort((a, b) => b - a);

/**
 * Same useful heat the house gets today (heating + hot water), so the comparison is like for like.
 * No costs above 60 °C flow: the challenge gives no JAZ there.
 */
export function estimateCosts(
  b: BuildingInput,
  load: HeatLoadResult,
  flow: FlowResult,
  hotWaterKwh: number,
  usefulHeatFactor: number,
): CostResult | null {
  if (flow.jaz == null) return null;
  const fuelKwh =
    b.annual_consumption_kwh ?? (load.best != null ? (load.best * FULL_LOAD_HOURS + hotWaterKwh) / usefulHeatFactor : null);
  if (fuelKwh == null) return null;
  const usefulHeat = fuelKwh * usefulHeatFactor;

  const carrier = b.energy_carrier;
  const price = carrier === "gas" || carrier === "oil" ? PRICE_EUR_PER_KWH[carrier] : null;

  const hp = (jaz: number) => (usefulHeat / jaz) * PRICE_HP_ELECTRICITY_EUR_PER_KWH;
  const i = JAZ_STEPS.indexOf(flow.jaz);
  return {
    todayEur: price != null ? fuelKwh * price : null,
    heatPumpEur: hp(flow.jaz),
    heatPumpRangeEur: { low: hp(JAZ_STEPS[Math.max(0, i - 1)]), high: hp(JAZ_STEPS[Math.min(JAZ_STEPS.length - 1, i + 1)]) },
    fuelPriceLabel:
      carrier === "gas" ? "natural gas 11 ct/kWh" : carrier === "oil" ? "heating oil 1.70 €/L (≈ 17 ct/kWh)" : null,
    fuelKwh,
    fuelFromBill: b.annual_consumption_kwh != null,
    usefulHeatKwh: usefulHeat,
    heatPumpElectricityKwh: usefulHeat / flow.jaz,
    fuelPriceEurPerKwh: price,
  };
}
