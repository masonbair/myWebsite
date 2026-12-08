import type { ReactNode } from "react";

/** The "have I been to" form; works without JavaScript by reloading /places with ?q=. */
export function AskForm({
  asked,
  className,
  inputClass,
  buttonClass,
  button,
}: {
  asked: string;
  className: string;
  inputClass: string;
  buttonClass: string;
  button: ReactNode;
}) {
  return (
    <form action="/places" method="get" className={className}>
      <label htmlFor="place-q" className="sr-only">
        A city or country
      </label>
      <input id="place-q" name="q" defaultValue={asked} maxLength={100} placeholder="Have I been to…?" autoComplete="off" className={inputClass} />
      <button type="submit" className={buttonClass}>
        {button}
      </button>
    </form>
  );
}
