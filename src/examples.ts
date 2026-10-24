import type { DatasetBuilding } from "./data";

/** The example homes, or null when the endpoint isn't there; the app then simply starts empty. */
export async function loadExamples(): Promise<DatasetBuilding[] | null> {
  try {
    const res = await fetch("/api/examples", { redirect: "manual" });
    if (!res.ok) return null;
    const body = await res.json();
    return Array.isArray(body) ? (body as DatasetBuilding[]) : null;
  } catch {
    return null;
  }
}
