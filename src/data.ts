import dev from "../data/buildings_dev.json";
import evaluation from "../data/buildings_eval.json";
import type { BuildingInput, Verdict } from "./engine/types";

export interface DatasetBuilding extends BuildingInput {
  building_id: string;
  reference_heating_load_kw?: number;
  expected_verdict?: Verdict;
}

export const devBuildings = dev as unknown as DatasetBuilding[];
export const evalBuildings = evaluation as unknown as DatasetBuilding[];
export const allBuildings = [...devBuildings, ...evalBuildings];
