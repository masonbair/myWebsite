export const focusRing =
  "outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-accent-ink";

/** Focus ring set further out, for round targets and charts whose edge sits on the outline. */
export const focusRingLoose =
  "outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-4 focus-visible:outline-accent-ink";

/** Focus ring for controls on fixed-color stickers (tea, accent, rose): night ink stays above 3:1 on those fills in both themes. */
export const focusRingOnColor =
  "outline-none focus-visible:outline-[3px] focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-night";

/** Focus ring for controls on night fills (the terminal tile): snow stays above 3:1 there in both themes. */
export const focusRingOnNight =
  "outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-snow";

/** Pill with an accent offset shadow that lifts on hover and presses in on click; add border, fill and a focus ring. */
export const stickerButtonShape = `group inline-flex items-center gap-3 rounded-full border-[2.5px] py-1.5 pr-1.5 pl-5 text-base font-bold whitespace-nowrap shadow-cta transition-[translate,box-shadow] duration-200 ease-spring hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-[6px_6px_0_var(--color-accent)] active:translate-x-[3px] active:translate-y-[3px] active:shadow-[1px_1px_0_var(--color-accent)] motion-reduce:transition-none`;

/** Ink pill: inverts with the theme. */
export const stickerButton = `${stickerButtonShape} border-line bg-ink text-canvas ${focusRing}`;

/** Round tea bubble at the end of a page's one main sticker button; nothing else gets a bubble. */
export const buttonBubble = "flex size-9 items-center justify-center rounded-full bg-tea text-night";

/** Small outlined label with near-square corners; add border, fill and text size (usually text-[11px]). */
export const tag =
  "inline-block rounded-sm border-2 px-2.5 py-0.5 leading-snug font-bold tracking-[0.04em] whitespace-nowrap";

/** Small pill that lifts on hover and presses flat on click; add fill, text color, size and a focus ring, or use `chipButton`. */
export const chipShape =
  "inline-flex items-center rounded-full border-[2.5px] border-line font-bold shadow-sticker-sm transition-[translate,box-shadow] duration-200 ease-spring hover:-translate-x-0.5 hover:-translate-y-0.5 active:translate-x-0.5 active:translate-y-0.5 active:shadow-none motion-reduce:transition-none";

/** The secondary button: a white small pill for every control that isn't a page's one main sticker button. */
export const chipButton = `${chipShape} h-10 gap-1.5 bg-surface px-4 text-sm text-ink ${focusRing}`;

/** Hover or focus label with exact values; add placement, show/hide, and either whitespace-nowrap or a max width. */
export const tooltip =
  "pointer-events-none rounded-md border-2 border-line bg-surface px-3 py-1.5 text-sm text-ink shadow-sticker-sm";

/** Chart legend square; add a border color (border-line, or border-night on fixed-color tiles) and a fill. */
export const swatch = "inline-block size-3 shrink-0 rounded-[3px] border-[1.5px]";
