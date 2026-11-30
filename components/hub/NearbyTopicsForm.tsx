"use client";

import { useState, useTransition } from "react";
import { saveTopicsAction } from "@/app/hub/nearby-actions";
import { field, primaryButton } from "./styles";

export function NearbyTopicsForm({ initial }: { initial: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = String(new FormData(event.currentTarget).get("topics") ?? "");
    setError(null);
    setSaved(false);
    startTransition(async () => {
      try {
        const result = await saveTopicsAction(text);
        if (!result.ok) return setError(result.error);
        setSaved(true);
      } catch {
        setError("Could not save. Try again.");
      }
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <label htmlFor="nearby-topics" className="text-sm font-medium text-ink">
        What to look for
      </label>
      <textarea
        id="nearby-topics"
        name="topics"
        defaultValue={initial}
        rows={6}
        spellCheck={false}
        aria-describedby="nearby-topics-help"
        className={`${field} h-auto w-full py-2 font-mono text-sm leading-relaxed`}
      />
      <p id="nearby-topics-help" className="text-sm text-mute">
        One group per line: a name, a colon, then search phrases. Sundays search each group on its own, so up to 6 groups.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} aria-busy={pending || undefined} className={primaryButton}>
          Save topics
        </button>
        {error && (
          <p role="alert" className="text-sm font-medium text-accent-ink">
            {error}
          </p>
        )}
        {saved && (
          <p role="status" className="text-sm text-mute">
            Saved. The next search uses these.
          </p>
        )}
      </div>
    </form>
  );
}
