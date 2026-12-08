"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { answerText, hasVisited, type PlaceStats } from "@/lib/places-ask";

const answerFor = (known: PlaceStats, q: string) => {
  const a = hasVisited(known, q.slice(0, 100));
  return a ? answerText(a) : "";
};

/** The "have I been to" box, answered in the browser so /places can stay a cached static page; without JavaScript, /places?q= is rewritten to /places/ask, which answers on the server. */
export function AskForm({
  known,
  asked: initialAsked,
  answer: initialAnswer,
  boxClass,
  className,
  inputClass,
  buttonClass,
  answerClass,
  button,
  hint,
}: {
  known: PlaceStats;
  asked: string;
  answer: string;
  boxClass: string;
  className: string;
  inputClass: string;
  buttonClass: string;
  answerClass: string;
  button: ReactNode;
  hint: ReactNode;
}) {
  const [asked, setAsked] = useState(initialAsked);
  const [answer, setAnswer] = useState(initialAnswer);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("q");
    if (!q) return;
    // Reads the link once after hydration; the static HTML can't know it.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAsked(q);
    setAnswer(answerFor(known, q));
  }, [known]);

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setAnswer(answerFor(known, asked));
    const url = new URL(window.location.href);
    if (asked.trim()) url.searchParams.set("q", asked.trim());
    else url.searchParams.delete("q");
    window.history.replaceState(null, "", url);
  }

  return (
    <>
      <div className={boxClass}>
        <form
          action="/places"
          method="get"
          onSubmit={onSubmit}
          className={className}
        >
          <label htmlFor="place-q" className="sr-only">
            A city or country
          </label>
          <input
            id="place-q"
            name="q"
            value={asked}
            onChange={(e) => setAsked(e.target.value)}
            maxLength={100}
            placeholder="Have I been to…?"
            autoComplete="off"
            className={inputClass}
          />
          <button type="submit" className={buttonClass}>
            {button}
          </button>
        </form>
      </div>
      {hint}
      <p role="status" className={answerClass}>
        {answer}
      </p>
    </>
  );
}
