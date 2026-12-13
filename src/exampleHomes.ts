import homes from "../data/example_homes.json";
import type { BuildingInput } from "./engine/types";

/** A made-up home to try the app with. None of them describes a real building. */
export interface ExampleHome extends BuildingInput {
  building_id: string;
  name: string;
  location: string;
}

export const EXAMPLE_HOMES = homes as ExampleHome[];

/** What the engine gets to see of an example home: the facts, without its label. */
export function toInput({ name: _name, location: _location, ...input }: ExampleHome): BuildingInput {
  return input;
}
