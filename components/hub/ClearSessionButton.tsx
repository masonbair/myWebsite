"use client";

import { useState, useTransition } from "react";
import { clearSessionAction } from "@/app/hub/sessions-actions";
import { smallButton } from "./styles";

/** Clears one session, or every session when id is null. */
export function ClearSessionButton({ id, label }: { id: string | null; label: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function clear() {
    setError(null);
    startTransition(async () => {
      try {
        const result = await clearSessionAction(id);
        if (!result.ok) setError(result.error);
      } catch {
        setError("Could not clear. Try again.");
      }
    });
  }

  return (
    <span className="flex flex-col items-end gap-1">
      <button type="button" onClick={clear} disabled={pending} aria-busy={pending || undefined} aria-label={label} className={smallButton}>
        {pending ? "Clearing" : id === null ? "Clear all" : "Clear"}
      </button>
      {error && (
        <span role="alert" className="text-sm font-medium text-accent-ink">
          {error}
        </span>
      )}
    </span>
  );
}
