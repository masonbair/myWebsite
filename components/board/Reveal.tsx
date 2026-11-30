import type { CSSProperties, ReactNode } from "react";

/** Settles a home first-screen tile onto the board; `index` sets its place in the stagger, `tile` names it for the board's effects. */
export function Reveal({
  index,
  tile,
  className,
  children,
}: {
  index: number;
  tile?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div data-tile={tile} className={`reveal ${className ?? ""}`} style={{ "--i": index } as CSSProperties}>
      {children}
    </div>
  );
}
