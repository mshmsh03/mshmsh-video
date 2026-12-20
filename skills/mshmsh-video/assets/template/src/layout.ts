import { createContext, useContext } from "react";
import { useVideoConfig } from "remotion";

// Where things go on screen, worked out from the composition's size and the
// platform it's posted to, so the same components fit 9:16, 16:9, 1:1 and 4:5
// without retyping positions (styles.md, "Formats and safe zones").
//
// "reels" (Reels, TikTok, Shorts): the apps lay their name, caption and buttons
// over the bottom and the right edge, and a bar over the top. Two lines of
// captions end above y 1330, the chapter label sits below YouTube's top 288 px,
// and the right margin is wider. An ad on Meta or YouTube keeps the bottom 672 px
// clear: styles.md, "Vertical safe zones", has each platform's numbers and source.
// "whatsapp": WhatsApp publishes no safe zone; captions sit lower there by choice.
// "landscape" and "feed" need no app margin.
export type Platform = "reels" | "whatsapp" | "landscape" | "feed";

// Line heights for captions (and titles in Arabic script). Kurdish and Arabic letters
// reach further up and down: in IBM Plex Sans Arabic 700 at 64 px a Sorani line's ink
// is 90 px tall (English 59), and two lines' letters overlap by 25 px at 1.18. At 1.6
// they clear (measured in Chrome, 2026-12-19). Arabic-script captions are also set 12%
// larger (`arabicScale`, story/captionLook.ts). A right-to-left caption moves up by what
// its taller, larger lines add, so two lines end where two Latin lines do.
export const captionLineHeight = { latin: 1.18, arabic: 1.6 };

export const PlatformContext = createContext<Platform | null>(null);

export type Layout = {
  readonly width: number;
  readonly height: number;
  readonly shape: "vertical" | "landscape" | "square";
  readonly platform: Platform;
  // Side margins; the right one is wider on Reels, under the app's buttons.
  readonly left: number;
  readonly right: number;
  readonly chapterTop: number;
  // The band the scene's visuals live in.
  readonly visualTop: number;
  readonly visualBottom: number;
  readonly captionTop: number;
  readonly captionSize: number;
  // About how many characters fit on one caption line at captionSize.
  readonly captionMaxChars: number;
  readonly titleSize: number;
  readonly labelSize: number;
  // The smallest text a viewer should have to read: 2.6% of the short side, and on a
  // landscape video 2.6% of the width (50 px at 1920), since it is mostly watched small,
  // in a portrait feed on a phone.
  readonly minText: number;
};

export const layoutFor = (
  width: number,
  height: number,
  platform?: Platform | null,
): Layout => {
  const ratio = height / width;
  // Everything below is designed at 1080 on the short side, then scaled.
  const k = Math.min(width, height) / 1080;
  const minText = Math.ceil(ratio < 0.75 ? 0.026 * width : 28 * k);
  if (ratio > 1.5) {
    const p = platform ?? "whatsapp";
    const reels = p === "reels";
    // Two lines at 64 px and line height 1.18 take 151 px: from 1176 they end at 1327.
    const captionTop = (reels ? 1176 : 1470) * k;
    return {
      width,
      height,
      shape: "vertical",
      platform: p,
      left: 100 * k,
      right: (reels ? 160 : 100) * k,
      chapterTop: (reels ? 288 : 180) * k,
      visualTop: 300 * k,
      visualBottom: captionTop - 70 * k,
      captionTop,
      captionSize: 64 * k,
      captionMaxChars: reels ? 24 : 26,
      titleSize: 120 * k,
      labelSize: 40 * k,
      minText,
    };
  }
  if (ratio < 0.75) {
    return {
      width,
      height,
      shape: "landscape",
      platform: platform ?? "landscape",
      left: 120 * k,
      right: 120 * k,
      chapterTop: 70 * k,
      visualTop: 160 * k,
      visualBottom: 840 * k,
      captionTop: 892 * k,
      captionSize: 56 * k,
      captionMaxChars: 46,
      titleSize: 96 * k,
      labelSize: Math.max(34 * k, minText),
      minText,
    };
  }
  // Square (1:1) and portrait feed (4:5).
  return {
    width,
    height,
    shape: "square",
    platform: platform ?? "feed",
    left: 90 * k,
    right: 90 * k,
    chapterTop: 80 * k,
    visualTop: 170 * k,
    visualBottom: height - 330 * k,
    captionTop: height - 290 * k,
    captionSize: 56 * k,
    captionMaxChars: 30,
    titleSize: 96 * k,
    labelSize: 34 * k,
    minText,
  };
};

export const useLayout = (): Layout => {
  const { width, height } = useVideoConfig();
  return layoutFor(width, height, useContext(PlatformContext));
};
