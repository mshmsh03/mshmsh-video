// Arabic-script text (Arabic, Kurdish Sorani, Persian) reads right to left.
// The script with more words decides, so a Sorani line that starts with "PHP"
// still reads right to left, and an English line with one Arabic word doesn't.
const RTL_LETTER = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/u;

export const isRtl = (text: string) => {
  const words = text.split(/\s+/).filter((w) => /\p{L}/u.test(w));
  const rtl = words.filter((w) => RTL_LETTER.test(w)).length;
  return rtl > 0 && rtl >= words.length - rtl;
};

export const dirOf = (text: string): "rtl" | "ltr" =>
  isRtl(text) ? "rtl" : "ltr";

// Letter-spacing and per-letter effects break the joined letters of
// Arabic-script text, so they apply to left-to-right text only.
export const letterSpacingFor = (text: string, spacing: string) =>
  isRtl(text) ? "normal" : spacing;

// A Sorani or Arabic scene reads right to left on every page, even a page that names a tool in Latin
// letters more often than it uses Arabic ones ("Visual Studio Code"): on its own that page counts as
// left to right, and its closing "؟" would land at the wrong end.
export const sceneRtl = (pages: readonly string[]) => isRtl(pages.join(" "));

// A word cut into Latin or digit runs and the rest, so a run can sit in its own left-to-right isolate
// (<bdi dir="ltr">) inside a right-to-left line, and the punctuation around it follows the line, not the
// run: "2026؟" is the digits, then a question mark that belongs at the line's left end. Joins inside a run
// (. - ' : / @ _ + & %) stay in it.
export const bidiRuns = (word: string): { text: string; ltr: boolean }[] => {
  const runs: { text: string; ltr: boolean }[] = [];
  let from = 0;
  for (const m of word.matchAll(/[\p{Script=Latin}0-9]+(?:[.\-'’:/@_+&%][\p{Script=Latin}0-9]+)*/gu)) {
    if (m.index > from) runs.push({ text: word.slice(from, m.index), ltr: false });
    runs.push({ text: m[0], ltr: true });
    from = m.index + m[0].length;
  }
  if (from < word.length) runs.push({ text: word.slice(from), ltr: false });
  return runs;
};

// Which words of a right-to-left page go together in one left-to-right isolate: consecutive words that are
// only Latin letters and digits ("Visual Studio Code"). Isolated one by one, the spaces between them follow
// the line and the phrase reads backwards ("Code Studio Visual"). Every other word is a group of its own.
export const bidiGroups = (words: readonly string[]) => {
  const groups: { ltr: boolean; from: number; to: number }[] = [];
  words.forEach((word, i) => {
    const runs = bidiRuns(word.trim());
    const ltr = runs.length === 1 && runs[0].ltr;
    const last = groups.at(-1);
    if (last && last.ltr && ltr) last.to = i;
    else groups.push({ ltr, from: i, to: i });
  });
  return groups;
};

// The scene the music bed starts on: story.json's music.start when a scene has that id, otherwise the
// first scene (frame 0). The template's sample says "beginning", and a new storyboard replaces the sample
// scenes, so the id can name nothing. scripts/setup-lib.mjs (musicStartScene) has the same rule for
// sync-story.mjs and review-check.mjs.
export const musicStartId = (start: string | undefined, ids: readonly string[]) =>
  start && ids.includes(start) ? start : ids[0];
