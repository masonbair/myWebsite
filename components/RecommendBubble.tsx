"use client";

import { CheckIcon, LightbulbIcon, XIcon } from "@phosphor-icons/react";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { field, panel, primaryButton, quietButton } from "@/components/hub/styles";
import { focusRing, focusRingOnColor } from "@/components/ui/sticker";
import { NAME_MAX, TEXT_MAX } from "@/lib/recommend-limits";

type Status = "idle" | "sending" | "sent" | "error" | "busy";

const errorText: Record<"error" | "busy", string> = {
  error: "That did not send. Please try again.",
  busy: "Lots of recommendations this hour. Please try again later.",
};

/** Corner sticker on public pages that lets a visitor send Mason a recommendation. */
export function RecommendBubble() {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<Status>("idle");
  const [text, setText] = useState("");
  const [name, setName] = useState("");
  const toggle = useRef<HTMLButtonElement>(null);
  const textBox = useRef<HTMLTextAreaElement>(null);
  const panelId = useId();
  const headingId = useId();

  useEffect(() => {
    if (open) textBox.current?.focus();
  }, [open]);

  function close() {
    setOpen(false);
    if (status === "sent") {
      setStatus("idle");
      setText("");
      setName("");
    }
    toggle.current?.focus();
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const website = new FormData(event.currentTarget).get("website");
    setStatus("sending");
    try {
      const res = await fetch("/api/recommend", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text, name, website }),
      });
      setStatus(res.ok ? "sent" : res.status === 429 ? "busy" : "error");
    } catch {
      setStatus("error");
    }
  }

  return (
    <div
      className="fixed bottom-4 left-4 z-[45] flex flex-col items-start gap-3 md:bottom-6 md:left-6"
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) close();
      }}
    >
      {open && (
        <section id={panelId} aria-labelledby={headingId} className={`${panel} w-[min(22rem,calc(100vw-2rem))] p-5 text-ink`}>
          <div className="flex items-start justify-between gap-3">
            <h2 id={headingId} className="text-lg leading-tight font-bold tracking-tight">
              Send me a recommendation
            </h2>
            <button type="button" onClick={close} aria-label="Close" className={`-mt-1 -mr-1 rounded-full p-1 text-mute hover:text-ink ${focusRing}`}>
              <XIcon size={18} weight="bold" aria-hidden />
            </button>
          </div>
          {status === "sent" ? (
            <div className="mt-3">
              <p className="flex items-center gap-2 font-semibold">
                <CheckIcon size={18} weight="bold" className="text-accent-ink" aria-hidden />
                Got it. Thank you!
              </p>
              <p className="mt-1 text-sm leading-relaxed text-mute">I read every one.</p>
              <button type="button" onClick={close} className={`${quietButton} mt-4`}>
                Close
              </button>
            </div>
          ) : (
            <form onSubmit={send} className="mt-1">
              <p className="text-sm leading-relaxed text-mute">
                A place I should travel to, a project to build, something to try. Tell me.
              </p>
              <label className="mt-4 block text-sm font-semibold">
                Your recommendation
                <textarea
                  ref={textBox}
                  required
                  minLength={3}
                  maxLength={TEXT_MAX}
                  rows={4}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="You should go to…"
                  className={`${field} mt-1.5 block h-auto w-full resize-none py-2 font-normal`}
                />
              </label>
              <label className="mt-3 block text-sm font-semibold">
                Your name <span className="font-normal text-mute">(optional)</span>
                <input
                  maxLength={NAME_MAX}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  autoComplete="given-name"
                  className={`${field} mt-1.5 block w-full font-normal`}
                />
              </label>
              <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden className="absolute -left-[9999px] size-px opacity-0" />
              {(status === "error" || status === "busy") && (
                <p role="alert" className="mt-3 text-sm font-semibold text-accent-ink">
                  {errorText[status]}
                </p>
              )}
              <button type="submit" disabled={status === "sending"} className={`${primaryButton} mt-4`}>
                {status === "sending" ? "Sending…" : "Send"}
              </button>
            </form>
          )}
        </section>
      )}
      <button
        ref={toggle}
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => (open ? close() : setOpen(true))}
        className={`inline-flex items-center gap-2 rounded-md border-2 border-line bg-accent px-3.5 py-2 text-sm font-semibold text-night shadow-sticker-sm transition-[translate,box-shadow] duration-200 ease-spring active:translate-x-0.5 active:translate-y-0.5 active:shadow-none motion-reduce:transition-none ${focusRingOnColor}`}
      >
        <LightbulbIcon size={18} weight="light" aria-hidden />
        Send me a recommendation
      </button>
    </div>
  );
}
