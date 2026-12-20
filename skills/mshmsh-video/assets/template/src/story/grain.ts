// Grain that keeps a gradient from turning into stripes. Chrome dithers a gradient as it
// draws it, so the render looks smooth, but TikTok, Instagram and YouTube compress every
// upload again and flatten that dither: a dark gradient then shows bands about 100 px wide.
// Fine grey noise laid over it in soft-light survives that compression and leaves the colour
// almost where it was (soft-light leaves white and black alone and changes mid-tones most).
//
// Measured on a 1080 x 1920 radial gradient from #101820 to #0A0F14 (and one from #1B2A4A to
// #0B1220), shot in Chrome, rendered at crf 18 and compressed again with x264 as an app would:
// without grain, 8 bands of about 100 px at crf 23, 26 and 28. With this grain (soft-light,
// 40%, coarse noise at baseFrequency 0.3): none at crf 23 or 26; at crf 28, 3 bands on the
// darkest gradient (review-check calls 5 or more stripes). Fine noise (0.8) or 25-35% banded
// again at crf 23: the second compression throws fine grain away first. Soft-light lightens
// dark colours more than it darkens them, so the noise sits a little below mid-grey
// (intercept -1.2): the background then moves about 1 level (3.5 at -1). The grain moves
// pixels by about 3 levels on a dark gradient and 6 on mid-grey, where it shows as a fine
// texture: over a lighter gradient, opacity 0.2 is enough.
// The same seed every frame: still grain costs far less bitrate than moving grain.
// The noise is an inline <svg>: drawn as a CSS background image, Chrome renders the same
// filter far fainter and the stripes stay.

export const GRAIN_OPACITY = 0.4;

// The layer: a style for the box that covers the frame, and the <svg> that goes inside it.
export const grainLayer = (width: number, height: number, opacity: number = GRAIN_OPACITY, seed: number = 7) => {
  // fractalNoise sits near 50% grey; the colour matrix makes it grey, then the transfer spreads
  // it over the whole range, a little towards black.
  const spread = ["R", "G", "B"].map((c) => `<feFunc${c} type="linear" slope="3" intercept="-1.2"/>`).join("");
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" style="display:block">` +
    `<filter id="grain-${seed}"><feTurbulence type="fractalNoise" baseFrequency="0.3" numOctaves="1" seed="${seed}" stitchTiles="stitch"/>` +
    `<feColorMatrix type="saturate" values="0"/><feComponentTransfer>${spread}</feComponentTransfer></filter>` +
    `<rect width="100%" height="100%" filter="url(#grain-${seed})"/></svg>`;
  return { style: { mixBlendMode: "soft-light", opacity } as const, svg };
};
