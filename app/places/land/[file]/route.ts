import { landSvg, type MapView } from "@/lib/world-map";

export const dynamic = "force-static";
export const dynamicParams = false;

const FILES: Record<string, MapView> = {
  "world.svg": "world",
  "europe.svg": "europe",
  "north-america.svg": "north-america",
};

export function generateStaticParams() {
  return Object.keys(FILES).map((file) => ({ file }));
}

export async function GET(_req: Request, { params }: RouteContext<"/places/land/[file]">) {
  const { file } = await params;
  return new Response(landSvg(FILES[file]), {
    headers: {
      "Content-Type": "image/svg+xml",
      "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
    },
  });
}
