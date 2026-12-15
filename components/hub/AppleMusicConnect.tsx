"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { primaryButton, quietButton } from "@/components/hub/styles";

const MUSICKIT_SRC = "https://js-cdn.music.apple.com/musickit/v3/musickit.js";

type MusicKitInstance = { authorize(): Promise<string> };
type MusicKitGlobal = {
  configure(o: { developerToken: string; app: { name: string; build: string } }): Promise<MusicKitInstance>;
};

function loadMusicKit(): Promise<MusicKitGlobal> {
  const w = window as unknown as { MusicKit?: MusicKitGlobal };
  if (w.MusicKit) return Promise.resolve(w.MusicKit);
  return new Promise((resolve, reject) => {
    document.addEventListener("musickitloaded", () => (w.MusicKit ? resolve(w.MusicKit) : reject(new Error("MusicKit missing"))), { once: true });
    const s = document.createElement("script");
    s.src = MUSICKIT_SRC;
    s.async = true;
    s.onerror = () => reject(new Error("Could not load Apple's sign-in."));
    document.head.append(s);
  });
}

/** Opens Apple's sign-in and saves the token it returns, so the site can read Mason's recently played songs. */
export function AppleMusicConnect({ again }: { again: boolean }) {
  const router = useRouter();
  const [music, setMusic] = useState<MusicKitInstance | null>(null);
  const [state, setState] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });

  // Ready before the click: browsers block Apple's sign-in window unless it opens straight from one.
  useEffect(() => {
    let live = true;
    (async () => {
      const keyRes = await fetch("/api/music/connect");
      const key = (await keyRes.json()) as { developerToken?: string; error?: string };
      if (!key.developerToken) throw new Error(key.error ?? "No developer token.");
      const kit = await loadMusicKit();
      const instance = await kit.configure({ developerToken: key.developerToken, app: { name: "masonbair.com", build: "1.0" } });
      if (live) setMusic(instance);
    })().catch((err: unknown) => live && setState({ busy: false, error: err instanceof Error ? err.message : String(err) }));
    return () => {
      live = false;
    };
  }, []);

  async function connect() {
    if (!music) return;
    setState({ busy: true, error: null });
    try {
      const userToken = await music.authorize();
      if (!userToken) throw new Error("Apple's sign-in was closed before it finished.");
      const saved = await fetch("/api/music/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userToken }),
      });
      if (!saved.ok) throw new Error(((await saved.json().catch(() => ({}))) as { error?: string }).error ?? `Saving failed (${saved.status}).`);
      setState({ busy: false, error: null });
      router.refresh();
    } catch (err) {
      setState({ busy: false, error: err instanceof Error ? err.message : String(err) });
    }
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <button type="button" onClick={connect} disabled={state.busy || !music} className={again ? quietButton : primaryButton}>
        {state.busy ? "Waiting for Apple…" : !music && !state.error ? "Loading Apple sign-in…" : again ? "Sign in again" : "Sign in to Apple Music"}
      </button>
      <p className="text-sm text-mute">Use the Apple ID your music is on. It doesn&apos;t need to match your developer account.</p>
      {state.error && (
        <p role="alert" className="text-sm font-semibold text-ink">
          {state.error}
        </p>
      )}
    </div>
  );
}
