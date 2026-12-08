import { llmsText } from "@/lib/llms";
import { loadPlaceStats } from "@/lib/places";

export const revalidate = 3600;

export async function GET() {
  const { countries, cities } = await loadPlaceStats();
  const text = llmsText({ countries: countries.map((c) => c.country), cityCount: cities.length });
  return new Response(text, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
