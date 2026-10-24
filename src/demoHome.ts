import type { BuildingInput } from "./engine/types";

/**
 * A made-up home for public visitors' "See an example result". Chosen to show the
 * interesting parts: a 1970s house where the pipe system is unknown, a wood stove that
 * makes the bill an underestimate, and what-if switches that can turn it green.
 */
export const DEMO_HOME: BuildingInput = {
  building_id: "demo",
  construction_year: 1976,
  floor_area_m2: 140,
  renovation_status: "partially",
  heat_distribution: "radiators",
  annual_consumption_kwh: 21000,
  energy_carrier: "gas",
  energy_carrier_detail: "natural gas",
  radiator_info: "11 radiators, valves not presettable",
  pipe_system: "unknown",
  flow_temperature_c: null,
  persons_in_household: 3,
  hot_water_via_heating: true,
  rooms: 6,
  building_notes: "New windows in 2012. Wood stove in the living room on cold weekends.",
};
