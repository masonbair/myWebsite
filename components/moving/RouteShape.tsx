import type { RouteShape as Shape } from "@/lib/garmin/fit";

/** A run's outline with no map behind it, so it shows the shape of the run but not where it was. */
export function RouteShape({ route, label }: { route: Shape; label: string }) {
  const d = route.points.map(([x, y], i) => `${i ? "L" : "M"}${x} ${y}`).join("");
  return (
    <svg viewBox={`-6 -6 ${route.width + 12} ${Math.max(route.height, 18) + 12}`} className="block h-auto w-full" role="img" aria-label={label}>
      <path d={d} fill="none" stroke="var(--color-night)" strokeWidth={2.6} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
