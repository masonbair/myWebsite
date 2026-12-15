import { musicStats, readPlays } from "@/lib/music-stats";
import { serviceClient } from "@/lib/supabase/server";

export async function GET() {
  const stats = musicStats(await readPlays(serviceClient()));
  return Response.json(stats, { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600" } });
}
