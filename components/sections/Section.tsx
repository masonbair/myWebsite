import type { ReactNode } from "react";

export const sectionShell = "mx-auto w-full max-w-[1400px] scroll-mt-2 px-4 pt-28 md:px-8 md:pt-36";

/** Page section with the shared container; `pt-28` keeps anchored headings clear of the floating nav. */
export function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={sectionShell}>
      <h2 id={`${id}-title`} className="text-4xl leading-none font-bold tracking-[-0.04em] text-ink md:text-5xl">
        {title}
      </h2>
      {children}
    </section>
  );
}

export function Chips({ items, className = "border-line bg-surface text-ink" }: { items: string[]; className?: string }) {
  if (items.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-1.5">
      {items.map((item) => (
        <li key={item} className={`rounded-sm border-2 px-2 py-0.5 text-xs font-semibold ${className}`}>
          {item}
        </li>
      ))}
    </ul>
  );
}
