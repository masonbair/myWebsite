import { loadPlaceStats } from "@/lib/places";
import { ogImage, ogSize } from "@/lib/og";

export const alt = "Places Mason Bair has been";
export const size = ogSize;
export const contentType = "image/png";
export const revalidate = 3600;

export default async function Image() {
  const { countries, cities } = await loadPlaceStats();
  return ogImage({
    title: "Places I have been",
    line: `Mason Bair: ${countries.length} countries, ${cities.length} cities so far.`,
  });
}
