import { loadFont as loadHeading } from "@remotion/google-fonts/SpaceGrotesk";
import { loadFont as loadMono } from "@remotion/google-fonts/JetBrainsMono";

export const { fontFamily: headingFont } = loadHeading("normal", {
  weights: ["500", "700"],
  subsets: ["latin"],
});

export const { fontFamily: monoFont } = loadMono("normal", {
  weights: ["400", "500"],
  subsets: ["latin"],
});

// The template's own captions and music, for the "life with Claude" story. setup-project.mjs
// writes the ones design.md chose ("Captions:" and "Music:" lines). karaoke: the spoken word
// lights up in the accent; phrase: a phrase at a time in the text colour; none: no captions.
export const captionStyle: "karaoke" | "phrase" | "none" = "karaoke";
// bed: under the whole video, dipping under the voice; none: no music.
export const musicRole: "bed" | "none" = "bed";

export const colors = {
  background: "#141413",
  panel: "#1F1E1C",
  border: "#3A3833",
  text: "#F5F1E8",
  muted: "#A8A296",
  accent: "#D97757",
};
