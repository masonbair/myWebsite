"use client";

import { ArrowLeft, ArrowRight } from "@phosphor-icons/react";
import { type ReactNode, useState } from "react";
import { focusRing } from "@/components/ui/sticker";

const arrow = `flex size-12 shrink-0 items-center justify-center rounded-full border-[2.5px] border-line bg-surface text-ink shadow-sticker-sm transition-[translate,box-shadow] duration-200 ease-spring hover:-translate-x-0.5 hover:-translate-y-0.5 active:translate-x-0.5 active:translate-y-0.5 active:shadow-none motion-reduce:transition-none ${focusRing}`;

/** One close-up map at a time, with arrows to step through them. */
export function CloseUpMaps({ maps, panelClass }: { maps: { title: string; map: ReactNode }[]; panelClass: string }) {
  const [at, setAt] = useState(0);
  const step = (by: number) => setAt((i) => (i + by + maps.length) % maps.length);
  const many = maps.length > 1;
  return (
    // Clipped sideways: a star's name near the edge (Puerto Rico) would widen the page on a phone.
    <section aria-labelledby="close-up-title" aria-roledescription="carousel" className="mt-4 flex flex-col gap-6 overflow-x-clip">
      <div className="flex items-center justify-center gap-4 md:gap-8">
        {many && (
          <button type="button" onClick={() => step(-1)} aria-label={`Show ${maps[(at - 1 + maps.length) % maps.length].title}`} className={arrow}>
            <ArrowLeft weight="bold" size={20} aria-hidden />
          </button>
        )}
        <h2 id="close-up-title" aria-live="polite" className="min-w-0 text-center text-3xl leading-tight font-medium tracking-[-0.03em] text-ink md:text-5xl">
          {maps[at].title} up close
        </h2>
        {many && (
          <button type="button" onClick={() => step(1)} aria-label={`Show ${maps[(at + 1) % maps.length].title}`} className={arrow}>
            <ArrowRight weight="bold" size={20} aria-hidden />
          </button>
        )}
      </div>
      {maps.map((m, i) => (
        <div key={m.title} hidden={i !== at} className={panelClass}>
          <div className="mx-auto max-w-3xl">{m.map}</div>
        </div>
      ))}
      {many && (
        <p aria-hidden className="flex justify-center gap-2">
          {maps.map((m, i) => (
            <span key={m.title} className={`size-2.5 rounded-full border-2 border-line ${i === at ? "bg-ink" : "bg-transparent"}`} />
          ))}
        </p>
      )}
    </section>
  );
}
