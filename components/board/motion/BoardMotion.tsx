"use client";

import { useEffect } from "react";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { Doodle } from "./Doodle";
import { SunClock } from "./SunClock";
import { TerminalMount } from "./TerminalMount";
import { useLean } from "./useLean";
import { useStickerBurst } from "./useStickerBurst";

/** The board's live effects; loaded only after first paint by LazyBoardMotion. */
/** `scope`: selector of the container whose tiles lean; `doodle` is off where there's no board to draw on. */
export function BoardMotion({
  sunOffsetMinutes,
  scope = "[data-board-grid]",
  doodle = true,
}: {
  sunOffsetMinutes: number | null;
  scope?: string;
  doodle?: boolean;
}) {
  const reduce = useReducedMotion();
  useLean(reduce, scope);
  useStickerBurst(reduce);

  useEffect(() => {
    document.documentElement.dataset.boardMotion = "ready";
    return () => {
      delete document.documentElement.dataset.boardMotion;
    };
  }, []);

  return (
    <>
      {doodle && <Doodle />}
      {sunOffsetMinutes !== null && <SunClock offsetMinutes={sunOffsetMinutes} />}
      <TerminalMount />
    </>
  );
}
