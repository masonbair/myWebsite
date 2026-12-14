"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { DayActivity, StepDay } from "@/lib/garmin/moving";

const CELL = 13;
const GAP = 3;
const TOP = 18;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const LEVELS = [5000, 10000, 15000, 20000];
const OPACITY = [0.12, 0.3, 0.5, 0.72, 1];

const fmt = (n: number) => n.toLocaleString("en-US");
const level = (steps: number) => OPACITY[LEVELS.filter((l) => steps >= l).length];
const utc = (iso: string) => new Date(`${iso}T12:00:00Z`);

function label(day: StepDay, acts: DayActivity[] | undefined) {
  const d = utc(day.date);
  const moves = (acts ?? []).map((a) => `${a.type === "run" ? "Ran" : "Walked"} ${a.km.toFixed(1)} km`);
  return { when: `${WEEKDAYS[d.getUTCDay()]}, ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`, moves, goalMet: day.steps >= day.goal };
}

type Tip = { i: number; x: number; y: number };

/** A square per day of the year, darker for more steps; hovering, tapping or arrowing onto a day shows its steps. */
export function StepsYear({ year, days, activities }: { year: number; days: StepDay[]; activities: Record<string, DayActivity[]> }) {
  const [tip, setTip] = useState<Tip | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  // On a phone the grid scrolls sideways; open it on today instead of January.
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, []);
  const first = Date.UTC(year, 0, 1);
  const offset = new Date(first).getUTCDay();
  const cells = days.map((day) => {
    const idx = Math.round((Date.parse(`${day.date}T00:00:00Z`) - first) / 86_400_000) + offset;
    return { day, x: Math.floor(idx / 7) * (CELL + GAP), y: TOP + (idx % 7) * (CELL + GAP) };
  });
  const width = 53 * (CELL + GAP);
  const height = TOP + 7 * (CELL + GAP);
  const monthLabels = MONTHS.map((m, i) => {
    const idx = Math.round((Date.UTC(year, i, 1) - first) / 86_400_000) + offset;
    return { m, x: Math.floor(idx / 7) * (CELL + GAP) };
  });

  function showAt(i: number, el: Element) {
    const box = el.getBoundingClientRect();
    setTip({ i, x: box.left + box.width / 2, y: box.top });
  }
  function onPointer(e: PointerEvent<SVGSVGElement>) {
    const i = (e.target as Element).getAttribute?.("data-i");
    if (i !== null && i !== undefined) showAt(Number(i), e.target as Element);
  }
  function onKey(e: KeyboardEvent<SVGSVGElement>) {
    const step = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (step === undefined) return;
    e.preventDefault();
    const next = Math.min(days.length - 1, Math.max(0, (tip?.i ?? days.length - 1) + step));
    const el = e.currentTarget.querySelector(`[data-i="${next}"]`);
    if (el) showAt(next, el);
  }

  const active = tip ? cells[tip.i] : null;
  const info = active ? label(active.day, activities[active.day.date]) : null;

  return (
    <div ref={scroller} onScroll={() => setTip(null)} className="-mx-1 overflow-x-auto px-1 pb-1">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="block h-auto w-full min-w-[640px] touch-manipulation rounded-sm outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-solid focus-visible:outline-accent-ink"
        role="img"
        aria-label={`Steps for each day of ${year}. Use the arrow keys to read a day.`}
        tabIndex={0}
        onPointerOver={onPointer}
        onPointerDown={onPointer}
        onPointerLeave={(e) => e.pointerType === "mouse" && setTip(null)}
        onFocus={(e) => {
          if (!e.currentTarget.matches(":focus-visible")) return;
          const el = e.currentTarget.querySelector(`[data-i="${days.length - 1}"]`);
          if (el) showAt(days.length - 1, el);
        }}
        onBlur={() => setTip(null)}
        onKeyDown={onKey}
      >
        {monthLabels.map(({ m, x }) => (
          <text key={m} x={x} y={11} className="fill-mute text-[11px] font-semibold">
            {m}
          </text>
        ))}
        {cells.map(({ day, x, y }, i) => (
          <g key={day.date}>
            <rect
              data-i={i}
              x={x}
              y={y}
              width={CELL}
              height={CELL}
              rx={3}
              fill="var(--color-accent)"
              fillOpacity={level(day.steps)}
              stroke={tip?.i === i ? "var(--color-ink)" : "color-mix(in srgb, var(--color-line) 18%, transparent)"}
              strokeWidth={tip?.i === i ? 2 : 1}
            />
            {activities[day.date] && <circle cx={x + CELL / 2} cy={y + CELL / 2} r={2.6} fill="var(--color-night)" pointerEvents="none" />}
          </g>
        ))}
      </svg>
      <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[13px] text-mute">
        Fewer
        {[0.12, 0.5, 1].map((o) => (
          <span key={o} className="inline-block size-3 rounded-[3px] border border-line/25" style={{ background: `color-mix(in srgb, var(--color-accent) ${o * 100}%, transparent)` }} />
        ))}
        more steps · a dot is a run or walk
      </div>
      {active && info && tip && (
        <div
          role="status"
          className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-[calc(100%+8px)] rounded-md border-2 border-line bg-surface px-3 py-2 text-sm whitespace-nowrap text-ink shadow-sticker-sm"
          style={{ left: Math.min(Math.max(tip.x, 90), (typeof window === "undefined" ? 9999 : window.innerWidth) - 90), top: tip.y }}
        >
          <p className="font-semibold">{info.when}</p>
          <p>
            <span className="font-bold">{fmt(active.day.steps)}</span> steps
            {info.goalMet && <span className="text-mute"> · over my goal</span>}
          </p>
          {info.moves.map((m) => (
            <p key={m} className="text-mute">
              {m}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
