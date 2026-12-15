import { BatteryMedium, Cookie, MapPin, MusicNote } from "@phosphor-icons/react/dist/ssr";
import Image from "next/image";
import type { ReactNode } from "react";
import { BatteryIcon } from "@/components/BatteryIcon";
import { AppleMusicConnect } from "@/components/hub/AppleMusicConnect";
import { BakeForm } from "@/components/hub/BakeForm";
import { PhonePhotoCard } from "@/components/hub/PhonePhotoCard";
import { PlacePrivacySwitch } from "@/components/hub/PlacePrivacySwitch";
import { panel } from "@/components/hub/styles";
import { musicStatus, type MusicStatus } from "@/lib/apple-music";
import { isFresh, readLatestBattery, type PhoneBattery } from "@/lib/battery";
import { requireOwner } from "@/lib/auth/require-owner";
import { HUB_PHOTO_LIMIT, NO_PLACED_PHOTOS, readCollectorPhotos, readPlacedPhotos, type CollectorPhotoRow, type PlacedPhotos } from "@/lib/collector-photos";
import { MAX_BAKE_NAME } from "@/lib/hub/now-input";
import { formatLocation } from "@/lib/location";
import { loadNow, readNowRows, type Bake, type NowRows, type Place } from "@/lib/now";
import { serviceClient } from "@/lib/supabase/server";
import { timeAgo } from "@/lib/time";

export const metadata = { title: "Now" };

export default async function NowPage() {
  await requireOwner();
  const [now, db, photos, placed, music, battery] = await Promise.all([
    loadNow(),
    readNowRows(serviceClient()).catch(() => null),
    readCollectorPhotos(serviceClient(), { limit: HUB_PHOTO_LIMIT, includeHidden: true }).catch(() => null),
    readPlacedPhotos(serviceClient()).catch(() => NO_PLACED_PHOTOS),
    musicStatus(serviceClient()).catch((): MusicStatus => ({ state: "not-connected" })),
    readLatestBattery(serviceClient()).catch(() => undefined),
  ]);

  return (
    <main>
      <h1 className="text-3xl font-semibold tracking-tight">Now</h1>
      <p className="mt-2 max-w-[60ch] text-mute">What the Right Now board on the site shows. Changes here show up there right away.</p>

      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        <Section id="place" icon={<MapPin size={18} weight="light" aria-hidden />} title="Current place">
          {now.place ? <PlaceCard place={now.place} db={db} /> : <p className="text-sm text-mute">No place yet. The phone will send one once it is set up.</p>}
        </Section>
        <Section id="last-bake" icon={<Cookie size={18} weight="light" aria-hidden />} title="Last bake">
          {now.bake ? <BakeCard bake={now.bake} /> : <p className="text-sm text-mute">No bake logged yet.</p>}
        </Section>
        <Section id="apple-music" icon={<MusicNote size={18} weight="light" aria-hidden />} title="Apple Music">
          <MusicCard status={music} />
        </Section>
        <Section id="phone-battery" icon={<BatteryMedium size={18} weight="light" aria-hidden />} title="Phone battery">
          <BatteryCard battery={battery} />
        </Section>
      </div>

      <section aria-labelledby="phone-photos" className="mt-10">
        <h2 id="phone-photos" className="mb-1 px-1 text-lg font-semibold tracking-tight text-ink">
          Photos from the phone
        </h2>
        <p className="mb-4 max-w-[60ch] px-1 text-sm text-mute">
          New photos go on the site by themselves. Claude labels each one within about an hour and picks where it fits. Hide one to take it off everywhere within a few minutes.
        </p>
        <div className={`${panel} p-5 sm:p-6`}>
          <PhonePhotos photos={photos} placed={placed} />
        </div>
      </section>

      <section aria-labelledby="log-bake" className="mt-10">
        <h2 id="log-bake" className="mb-4 px-1 text-lg font-semibold tracking-tight text-ink">
          Log a bake
        </h2>
        <div className={`${panel} p-5 sm:p-6`}>
          <BakeForm maxName={MAX_BAKE_NAME} />
        </div>
      </section>
    </main>
  );
}

function Section({ id, icon, title, children }: { id: string; icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className={`${panel} flex flex-col gap-4 p-5 sm:p-6`}>
      <h2 id={id} className="flex items-center gap-2 text-sm font-semibold text-mute">
        <span className="grid size-8 place-items-center rounded-full bg-accent/15 text-accent-ink">{icon}</span>
        {title}
      </h2>
      {children}
    </section>
  );
}

function PlaceCard({ place, db }: { place: Place; db: NowRows | null }) {
  const full = [place.city, place.region, place.country].filter(Boolean).join(", ");
  return (
    <>
      <div>
        <p className="text-2xl leading-tight font-semibold tracking-tight text-balance text-ink">{full}</p>
        <p className="mt-1 text-sm text-mute">Updated {timeAgo(place.updatedAt)}</p>
      </div>
      <p className="rounded-2xl bg-canvas px-4 py-3 text-sm text-mute ring-1 ring-ink/5">
        The site shows <span className="font-semibold text-ink">{formatLocation(place)}</span>
      </p>
      {db?.place ? (
        <PlacePrivacySwitch isPrivate={db.place.private} sentPrivate={db.place.sentPrivate} />
      ) : (
        <p className="text-sm text-mute">
          {db
            ? "This place comes from the site's now.json file. Privacy can change once the phone sends a place."
            : "Could not reach the database, so privacy cannot change right now."}
        </p>
      )}
    </>
  );
}

function shownOn(assetId: string, placed: PlacedPhotos): string[] {
  const src = `/photos/${assetId}`;
  return [
    placed.slideshow.some((p) => p.src === src) && "slideshow",
    placed.coffee?.src === src && "coffee",
  ].filter((p): p is string => typeof p === "string");
}

function PhonePhotos({ photos, placed }: { photos: CollectorPhotoRow[] | null; placed: PlacedPhotos }) {
  if (!photos) return <p className="text-sm text-mute">Could not reach the database, so the photos cannot load right now.</p>;
  if (photos.length === 0) return <p className="text-sm text-mute">No photos yet. The phone sends the ones in its Website album.</p>;
  return (
    <ul className="grid grid-cols-2 gap-4 sm:grid-cols-[repeat(auto-fill,minmax(9rem,1fr))]">
      {photos.map((p) => (
        <PhonePhotoCard
          key={p.asset_id}
          assetId={p.asset_id}
          takenAt={p.taken_at}
          hidden={p.hidden}
          label={{ kind: p.labeled_at ? p.kind : null, description: p.description, shownOn: shownOn(p.asset_id, placed) }}
        />
      ))}
    </ul>
  );
}

function BakeCard({ bake }: { bake: Bake }) {
  return (
    <div className="flex items-center gap-4">
      {bake.photo && (
        <div className="relative size-20 shrink-0 overflow-hidden rounded-2xl ring-1 ring-ink/5">
          <Image src={bake.photo} alt={bake.name} fill sizes="80px" className="object-cover" />
        </div>
      )}
      <div className="min-w-0">
        <p className="text-2xl leading-tight font-semibold tracking-tight break-words text-ink">{bake.name}</p>
        <p className="mt-1 text-sm text-mute">
          Baked <time dateTime={bake.bakedAt}>{timeAgo(bake.bakedAt)}</time>
        </p>
      </div>
    </div>
  );
}

const SIGN_IN_DAYS = 180;

function MusicCard({ status }: { status: MusicStatus }) {
  if (status.state === "no-keys") return <p className="text-sm text-mute">The Apple Music keys are missing in Vercel.</p>;
  if (status.state === "not-connected") return <AppleMusicConnect again={false} />;
  const renewBy = new Date(Date.parse(status.savedAt) + SIGN_IN_DAYS * 86_400_000).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  if (status.state === "expired") {
    return (
      <>
        <p className="text-sm text-ink">Apple stopped accepting the sign-in. The site shows no song until you sign in again.</p>
        <AppleMusicConnect again />
      </>
    );
  }
  if (status.state === "error") return <p className="text-sm text-mute">Apple Music didn&apos;t answer just now. It tries again on the next visit.</p>;
  return (
    <>
      {status.track ? (
        <p className="text-sm text-ink">
          Last played: <span className="font-semibold">{status.track.name}</span> by {status.track.artist}
        </p>
      ) : (
        <p className="text-sm text-mute">Connected. No recently played songs yet.</p>
      )}
      <p className="text-sm text-mute">Signed in {timeAgo(status.savedAt)}. Apple usually asks again after about 6 months, around {renewBy}.</p>
      <AppleMusicConnect again />
    </>
  );
}

function BatteryCard({ battery }: { battery: PhoneBattery | null | undefined }) {
  if (battery === undefined) return <p className="text-sm text-mute">Couldn&apos;t read the battery just now.</p>;
  if (!battery) return <p className="text-sm text-mute">No reading yet. Open Collector on the phone and tap Run now.</p>;
  return (
    <>
      <p className="flex items-center gap-2 text-2xl font-bold text-ink">
        <BatteryIcon battery={battery} size={28} />
        {battery.level}%{battery.charging && <span className="text-base font-semibold text-mute">charging</span>}
      </p>
      <p className="text-sm text-mute">
        Sent {timeAgo(battery.at)}. {isFresh(battery) ? "The site shows it on the place tile." : "Over 3 hours old, so the site hides it until the phone sends a new one."}
      </p>
    </>
  );
}
