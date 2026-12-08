"use client";

import dynamic from "next/dynamic";

/**
 * Agentation's toolbar for annotating the UI and copying feedback to a coding agent.
 * Development only: in a production build NODE_ENV is inlined as "production", so the
 * import below is dead code and the package never reaches the browser.
 */
const Agentation =
  process.env.NODE_ENV === "development"
    ? dynamic(() => import("agentation").then((m) => m.Agentation), { ssr: false })
    : () => null;

export function DevAgentation() {
  return <Agentation />;
}
