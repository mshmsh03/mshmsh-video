import { Audio } from "@remotion/media";
import type React from "react";
import { Fragment } from "react";
import {
  Easing,
  Interactive,
  interpolate,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { captionLineHeight, useLayout } from "../layout";
import { captionStyle, colors, headingFont } from "../theme";
import { isRtl } from "./text";
import story from "./story.json";
import { sceneVoice, type SceneId } from "./voice";

// story.json "captions": false turns every caption off in this cut, for a
// version without subtitles; the voice still plays.
// theme.ts's captionStyle "none" (design.md's choice) turns them off in every cut.
const CAPTIONS = (story as { captions?: boolean }).captions !== false && captionStyle !== "none";

type Word = { text: string; startMs: number; endMs: number };
type Page = { words: Word[]; startMs: number; endMs: number };

// Periods that don't end a phrase (keep in sync with scripts/make-voice.mjs).
const ABBREVIATION = /^(Mr|Mrs|Ms|Dr|St|Jr|vs|etc|e\.g|i\.e|a\.m|p\.m)\.$/i;

// Short caption pages that break at punctuation, so each reads as a phrase. A
// phrase longer than `maxChars` splits into pages of even length, so no word is
// left alone on a page of its own.
const toPages = (words: Word[], maxChars: number): Page[] => {
  const phrases: Word[][] = [];
  let current: Word[] = [];
  for (const word of words) {
    current.push(word);
    if (
      /[.,:;?!،؛؟]$/.test(word.text) &&
      !ABBREVIATION.test(word.text.trim())
    ) {
      phrases.push(current);
      current = [];
    }
  }
  if (current.length > 0) phrases.push(current);

  const size = (ws: Word[]) =>
    ws
      .map((w) => w.text)
      .join("")
      .trim().length;
  const pages: Page[] = [];
  for (const phrase of phrases) {
    const count = Math.ceil(size(phrase) / maxChars);
    let rest = phrase;
    for (let k = count; k > 1 && rest.length > 1; k--) {
      const target = size(rest) / k;
      let cut = 1;
      while (
        cut < rest.length - 1 &&
        Math.abs(size(rest.slice(0, cut + 1)) - target) <
          Math.abs(size(rest.slice(0, cut)) - target)
      ) {
        cut++;
      }
      // Don't end a page on a little word that leads into the next ("لە", "و",
      // "of"), as long as the rest still fits and no page is left a single word.
      while (
        cut > 2 &&
        rest[cut - 1].text.trim().length <= 2 &&
        size(rest.slice(cut - 1)) <= (k - 1) * maxChars
      ) {
        cut--;
      }
      pages.push({
        words: rest.slice(0, cut),
        startMs: rest[0].startMs,
        endMs: rest[cut - 1].endMs,
      });
      rest = rest.slice(cut);
    }
    pages.push({
      words: rest,
      startMs: rest[0].startMs,
      endMs: rest[rest.length - 1].endMs,
    });
  }
  return pages;
};

type NarrationProps = {
  readonly id: SceneId;
  // Word ranges (first and last index) left out of the captions because the
  // scene shows those words itself.
  readonly hideWords?: readonly (readonly [number, number])[];
  readonly showCaptions?: boolean;
  // Position, size and line length default to the format and platform
  // (layout.ts): above the app's buttons on Reels, lower third in landscape.
  // `maxChars` is the most that fits on one line at that size and width.
  readonly top?: number;
  readonly left?: number;
  readonly right?: number;
  readonly fontSize?: number;
  readonly maxChars?: number;
  readonly align?: "start" | "center";
  // A soft backing sized to the words, for captions over a bright photo or
  // clip (storyboard-and-gates.md, "Captions that earn their place").
  readonly scrim?: boolean;
};

// Words of the caption page not yet spoken. Most viewers watch muted and read
// ahead: at 0.5 they read at 4.8:1 on the template's background (0.3 gave
// 2.5:1), and the spoken words still stand apart from them at 3.4:1.
export const upcomingOpacity = 0.5;

// The narrator's line for a scene, with captions that follow the voice.
export const Narration: React.FC<NarrationProps> = ({
  id,
  hideWords,
  showCaptions = true,
  top,
  left,
  right,
  fontSize,
  maxChars,
  align = "start",
  scrim = false,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const layout = useLayout();
  const scene = sceneVoice(id);
  const ms = ((frame - scene.voiceFrom) / fps) * 1000;
  const pages = toPages(
    scene.captions.filter(
      (_, i) => !hideWords?.some(([from, to]) => i >= from && i <= to),
    ),
    maxChars ?? layout.captionMaxChars,
  );
  const index = pages.findIndex((page, i) => {
    const next = pages[i + 1];
    return (
      ms >= page.startMs - 80 &&
      ms < (next ? next.startMs - 80 : page.endMs + 700)
    );
  });
  const page = pages[index];

  return (
    <>
      {scene.src ? (
        <Audio
          name="Narration"
          from={scene.voiceFrom}
          src={staticFile(scene.src)}
          premountFor={fps}
        />
      ) : null}
      {showCaptions && CAPTIONS && page ? (() => {
        const rtl = isRtl(page.words.map((w) => w.text).join(""));
        const size = fontSize ?? layout.captionSize;
        return (
        <Interactive.Div
          name="Captions"
          key={index}
          style={{
            position: "absolute",
            left: left ?? layout.left,
            right: right ?? layout.right,
            top:
              (top ?? layout.captionTop) -
              (rtl ? 2 * size * (captionLineHeight.arabic - captionLineHeight.latin) : 0),
            textAlign: align,
            direction: rtl ? "rtl" : "ltr",
            fontFamily: headingFont,
            fontSize: size,
            fontWeight: 700,
            lineHeight: rtl ? captionLineHeight.arabic : captionLineHeight.latin,
            color: colors.text,
            opacity: interpolate(
              ms,
              [page.startMs - 80, page.startMs + 80],
              [0, 1],
              {
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
              },
            ),
            translate: interpolate(
              ms,
              [page.startMs - 80, page.startMs + 200],
              ["0px 24px", "0px 0px"],
              {
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
                easing: Easing.bezier(0.16, 1, 0.3, 1),
              },
            ),
          }}
        >
          <span
            style={
              scrim
                ? {
                    backgroundColor: "rgba(0, 0, 0, 0.38)",
                    padding: "0.08em 0.3em",
                    borderRadius: "0.18em",
                    boxDecorationBreak: "clone",
                    WebkitBoxDecorationBreak: "clone",
                  }
                : undefined
            }
          >
            {page.words.map((word, i) => (
              // The space stays outside the word, so lines break between
              // words but never inside one ("mshmsh-video", "30-second").
              <Fragment key={i}>
                {i === 0 ? "" : (word.text.match(/^\s*/)?.[0] ?? "")}
                <span
                  style={{
                    whiteSpace: "nowrap",
                    // karaoke: the spoken word in the accent, the words to come dimmed;
                    // phrase: the whole phrase as it is, in the text colour.
                    color:
                      captionStyle === "karaoke" && ms >= word.startMs && ms < word.endMs
                        ? colors.accent
                        : colors.text,
                    opacity: captionStyle === "karaoke" && ms < word.startMs ? upcomingOpacity : 1,
                  }}
                >
                  {word.text.trim()}
                </span>
              </Fragment>
            ))}
          </span>
        </Interactive.Div>
        );
      })() : null}
    </>
  );
};
