import { BOILER_EFFICIENCY, FULL_LOAD_HOURS, PRICE_EUR_PER_KWH, PRICE_HP_ELECTRICITY_EUR_PER_KWH } from "./constants";
import type { BuildingInput, CostResult, FlowResult, HeatLoadResult } from "./types";

const JAZ_STEPS = [4.0, 3.5, 2.8];

export function estimateCosts(
  b: BuildingInput,
  load: HeatLoadResult,
  flow: FlowResult,
  hotWaterKwh: number,
): CostResult | null {
  // Same useful heat the boiler delivers today (heating + hot water), so the comparison is like for like.
  const fuelKwh =
    b.annual_consumption_kwh ??
    (load.best != null ? (load.best * FULL_LOAD_HOURS + hotWaterKwh) / BOILER_EFFICIENCY : null);
  if (fuelKwh == null) return null;
  const usefulHeat = fuelKwh * BOILER_EFFICIENCY;

  const carrier = b.energy_carrier;
  const price = carrier === "gas" || carrier === "oil" ? PRICE_EUR_PER_KWH[carrier] : null;
  const todayEur = price != null ? fuelKwh * price : null;

  const hp = (jaz: number) => (usefulHeat / jaz) * PRICE_HP_ELECTRICITY_EUR_PER_KWH;
  const i = JAZ_STEPS.indexOf(flow.jaz);
  const better = JAZ_STEPS[Math.max(0, i - 1)];
  const worse = JAZ_STEPS[Math.min(JAZ_STEPS.length - 1, i + 1)];
  const heatPumpEur = hp(flow.jaz);

  return {
    todayEur,
    heatPumpEur,
    heatPumpRangeEur: { low: hp(better), high: hp(worse) },
    savingsEur: todayEur != null ? todayEur - heatPumpEur : null,
    fuelPriceLabel:
      carrier === "gas" ? "natural gas 11 ct/kWh" : carrier === "oil" ? "heating oil 1.70 €/L (≈ 17 ct/kWh)" : null,
  };
}
