import { musicStatus } from "@/lib/apple-music";
import { serviceClient } from "@/lib/supabase/server";

// Asked for by the browser after the page loads, so a slow Apple answer never holds up the page.
export async function GET() {
  const status = await musicStatus(serviceClient()).catch(() => null);
  const track = status?.state === "ok" ? status.track : null;
  return Response.json({ track }, { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } });
}
