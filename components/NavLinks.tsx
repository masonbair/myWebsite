"use client";

import { ArrowUpRight } from "@phosphor-icons/react";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import type { NavLink } from "./NavMenu";
import { focusRing } from "./ui/sticker";

/** Which link names the page in view: the board on /, the coffee page on /coffee. */
export function isCurrent(href: string, path: string) {
  return (path === "/" && href === "/#") || href === path;
}

/** The link for the page in view; on / it follows the section scrolled to, so "About" lights up while reading About. */
export function useCurrentHref(links: NavLink[]) {
  const path = usePathname();
  const [section, setSection] = useState("/#");
  useEffect(() => {
    if (path !== "/") return;
    const ids = links.flatMap(({ href }) => (href.startsWith("/#") && href.length > 2 ? [href.slice(2)] : []));
    let frame = 0;
    const update = () => {
      frame = 0;
      const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      let found = "/#";
      for (const id of ids) {
        const el = document.getElementById(id);
        if (el && (atBottom || el.getBoundingClientRect().top <= window.innerHeight * 0.35)) found = `/#${id}`;
      }
      setSection(found);
    };
    const onScroll = () => (frame ||= requestAnimationFrame(update));
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("hashchange", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("hashchange", onScroll);
    };
  }, [path, links]);
  return path === "/" ? section : links.find(({ href }) => isCurrent(href, path))?.href;
}

/** Desktop links on one sticker strip; the current page shows outlined. */
export function NavLinks({ links }: { links: NavLink[] }) {
  const currentHref = useCurrentHref(links);
  return (
    <ul className="pointer-events-auto hidden items-center gap-0.5 rounded-md border-[2.5px] border-line bg-surface p-1 shadow-sticker-sm lg:flex">
      {links.map(({ label, href, external, highlight }) => {
        const current = href === currentHref;
        return (
          <li key={href}>
            <a
              href={href}
              aria-current={current ? "page" : undefined}
              {...(external && { target: "_blank", rel: "noopener noreferrer" })}
              className={`flex items-center gap-1 rounded-sm border-2 px-3 py-1 text-sm font-semibold whitespace-nowrap transition-colors duration-200 ease-spring ${
                highlight
                  ? `border-line bg-tea text-night ${current ? "underline decoration-2 underline-offset-4" : ""}`
                  : current
                    ? "border-line bg-canvas text-ink"
                    : "border-transparent text-mute hover:border-line/30 hover:text-ink"
              } ${focusRing}`}
            >
              {label}
              {external && <ArrowUpRight weight="bold" size={12} aria-hidden />}
            </a>
          </li>
        );
      })}
    </ul>
  );
}
