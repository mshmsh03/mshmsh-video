// What keeps a caption readable, worked out from the theme's colours. No imports, so a test can load it.
//
// Words are drawn over footage nobody has seen yet. Light text with no backing reads at 2.5:1 over a mid-grey
// frame (#9a9a9a) and 1.1:1 over a white one. So the backing is opaque, and then what is behind it can't
// matter: the caption holds 4.5:1 over white, black, grey and anything else. Its colour is the theme's own
// background where that gives 4.5:1 for the text, the accent (the word being said) and a dimmed word (the
// words to come); on the template's near-black it vanishes into the plain background, over a picture it is a
// dark box. Where the background colour can't (a mid-tone brand colour), black or white does. Opaque also
// because two lines' boxes overlap by a few pixels, and a see-through one shows the overlap as a dark band.

type Colours = { readonly text: string; readonly accent: string; readonly background: string };
type Rgb = readonly [number, number, number];

// Arabic-script captions are set this much larger than Latin ones: their letters are smaller at the same size.
export const arabicScale = 1.12;

// WCAG's 4.5:1 with a little to spare, since Chrome rounds each colour channel.
const WANTED = 4.6;

const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as unknown as Rgb;
const luminance = (c: Rgb) => {
  const [r, g, b] = c.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrastRatio = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [0, 1, 2].map((i) => a[i] * (1 - t) + b[i] * t) as unknown as Rgb;
const hexOf = (c: Rgb) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;

// The backing's colour for these colours, and its opacity (always 1, see above). `upcoming` is the opacity
// of the words to come; `karaoke` says whether the accent and the dimmed words are used at all (a phrase
// caption is all in the text colour).
export const captionBacking = (colours: Colours, upcoming: number, karaoke = true) => {
  const [text, accent] = [rgb(colours.text), rgb(colours.accent)];
  const holds = (back: Rgb) => {
    // A dimmed word is the text colour at `upcoming` over the backing.
    const seen = karaoke ? [text, accent, mix(back, text, upcoming)] : [text];
    return seen.every((c) => contrastRatio(c, back) >= WANTED);
  };
  const own = rgb(colours.background);
  const contrasting: Rgb = luminance(text) > 0.4 ? [0, 0, 0] : [255, 255, 255];
  return { color: hexOf(holds(own) ? own : contrasting), alpha: 1 };
};
