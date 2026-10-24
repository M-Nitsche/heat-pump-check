import { allBuildings } from "../../src/data";
import { json } from "../../src/server/http";

// GET /api/examples — the example homes.
// Served separately, so they aren't part of the public JavaScript bundle.
export const onRequestGet: PagesFunction = async () => json(allBuildings);
