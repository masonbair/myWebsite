"use client";

import { useSyncExternalStore } from "react";
import { randomCatColor, randomPlayerName } from "@/lib/cat";
import { startSharedGame } from "@/lib/leaderboard";

type GameState = {
  score: number;
  playing: boolean;
  leaderboardOpen: boolean;
  /** Picked after mount so server and client HTML match. */
  color: string | null;
  playerName: string;
  /** Last score sent to a leaderboard, so one run cannot be saved twice. */
  savedScore: number;
  /** Ties this visit's saves to one entry in the local leaderboard. */
  session: string;
};

const serverState: GameState = { score: 0, playing: false, leaderboardOpen: false, color: null, playerName: "", savedScore: 0, session: "" };

// Module-level store: the score pill lives in the server-rendered Nav, the cat in the page.
let state = serverState;
// Not render state: only read once, when the real pill replaces the static one.
let placeholderFocused = false;
// Not retried on failure: a later start time would make the score already earned look impossible.
let startToken: Promise<string | null> | null = null;
const listeners = new Set<() => void>();

function set(patch: Partial<GameState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useGame() {
  return useSyncExternalStore(subscribe, () => state, () => serverState);
}

export const game = {
  init: () => state.color ?? set({ color: randomCatColor(), playerName: randomPlayerName(), session: crypto.randomUUID() }),
  scorePoint: () => set({ score: state.score + 1 }),
  togglePlay: () => {
    startToken ??= startSharedGame();
    set({ playing: !state.playing });
  },
  /** The shared board's token for this visit's game, or null when the game was started offline. */
  startToken: () => startToken ?? Promise.resolve(null),
  setLeaderboardOpen: (leaderboardOpen: boolean) => set({ leaderboardOpen }),
  isLeaderboardOpen: () => state.leaderboardOpen,
  setPlaceholderFocused: (focused: boolean) => {
    placeholderFocused = focused;
  },
  /** True once, if the static pill had focus when the real one replaced it. */
  takePlaceholderFocus: () => {
    const had = placeholderFocused;
    placeholderFocused = false;
    return had;
  },
  /** Records a saved score and keeps its name, so a later save updates the same entry. */
  markSaved: (savedScore: number, playerName: string) => set({ savedScore, playerName }),
};
