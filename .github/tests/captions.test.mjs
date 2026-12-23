// Tests for caption legibility in the template's <Narration>: words not yet spoken, a backing that keeps
// the caption readable over a white, a black and a mid-grey frame, line height and size for Arabic-script
// captions, Latin words and digits isolated inside a right-to-left line, and review-check noting a caption
// under 4.5:1. Run from the repo root:
//   node --test .github/tests/*.test.mjs
//
// The measuring tests render real stills of the template with Remotion in a scratch copy outside the repo
// (the first run installs Remotion there, a few minutes; Google Fonts and Chrome are needed). Without them
// those tests are skipped and the static ones still run.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { deleteFolder, ownTempFolder } from "../../skills/mshmsh-video/scripts/find-browser.mjs";

const skill = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "skills", "mshmsh-video");
const template = join(skill, "assets", "template", "src");
const scripts = join(skill, "scripts");
const read = (...p) => readFileSync(join(template, ...p), "utf8");
// assert.match prints the whole file when it fails; say only what is missing.
const has = (text, re, what) => assert.ok(re.test(text), what ?? `no match for ${re}`);
const hasNot = (text, re, what) => assert.ok(!re.test(text), what ?? `still matches ${re}`);

// --- colour maths ------------------------------------------------------------------------------------
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lum = (c) => {
  const [r, g, b] = c.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

// --- the scratch Remotion project --------------------------------------------------------------------
const CHROMES = process.platform === "win32"
  ? ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"]
  : process.platform === "darwin"
    ? ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"]
    : ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser"];
const chrome = process.env.REMOTION_BROWSER_EXECUTABLE ?? CHROMES.find((p) => existsSync(p));
const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;
const scratchRoot = process.env.CAPTIONS_SCRATCH ?? join(tmpdir(), "mshmsh-video-captions-scratch");
const PACKAGES = ["remotion", "@remotion/bundler", "@remotion/renderer", "@remotion/media", "@remotion/google-fonts", "@remotion/transitions", "@remotion/animated-emoji", "react", "react-dom"];
const installed = () => existsSync(join(scratchRoot, "node_modules", "@remotion", "renderer"));
const skipRender = (!hasFfmpeg && "no ffmpeg") || (!chrome && "no Chrome") || (process.env.CAPTIONS_NO_RENDER && "CAPTIONS_NO_RENDER set");

const sec = (ms) => ({ startMs: ms, endMs: ms + 300 });
const wordsOf = (text, from = 500) => text.split(" ").map((w, i) => ({ text: (i ? " " : "") + w, ...sec(from + i * 300) }));
// Three pages, each a scene of the test's voice.json: the research's English page, its Sorani page, and
// a Sorani page that names a tool in Latin letters more often than it uses Arabic ones.
const PAGES = {
  en: "Most people watch with the sound off today",
  ckb: "ئایا ئەمڕۆ لە Instagram دیتووتە لە 2026؟",
  mixed: "ئایا Visual Studio Code ئاسانە؟ ئەمە باشە و ئاسانە",
  q: "ئا ؟",
  lat: "Instagram",
};
const voice = {
  fps: 30,
  transitionFrames: 15,
  totalFrames: 300,
  scenes: Object.entries(PAGES).map(([id, text]) => ({ id, src: "", voiceFrom: 0, voiceSeconds: 8, startSeconds: 0, durationInFrames: 300, captions: wordsOf(text) })),
};
const FRAME_SPEAKING = 22; // 0.73 s: the first word is being said, the rest are still to come
const FRAME_SPOKEN = 96; // 3.2 s: every word has been said, the page is still up

const entry = `import { AbsoluteFill, Composition, registerRoot } from "remotion";
import { Narration } from "./story/Narration";
const Cap = ({ scene, bg, scrim, maxChars }: { scene: string; bg: string; scrim?: boolean; maxChars?: number }) => (
  <AbsoluteFill style={{ background: bg }}>
    <Narration id={scene} scrim={scrim} maxChars={maxChars} />
  </AbsoluteFill>
);
registerRoot(() => <Composition id="Cap" component={Cap} width={1080} height={1920} fps={30} durationInFrames={300} defaultProps={{ scene: "en", bg: "#9a9a9a" }} />);
`;

let stage; // one bundle for the whole file
const prepare = async () => {
  if (!installed()) {
    mkdirSync(scratchRoot, { recursive: true });
    writeFileSync(join(scratchRoot, "package.json"), '{"name":"scratch","private":true}');
    const r = spawnSync("npm", ["i", "--no-audit", "--no-fund", "--loglevel=error", ...PACKAGES], { cwd: scratchRoot, encoding: "utf8", shell: process.platform === "win32", timeout: 1500000 });
    if (r.status !== 0) throw new Error(`npm install in ${scratchRoot} failed: ${r.stderr}`);
  }
  const dir = mkdtempSync(join(scratchRoot, "run-"));
  process.on("exit", () => deleteFolder(dir));
  cpSync(template, join(dir, "src"), { recursive: true });
  writeFileSync(join(dir, "src", "story", "voice.json"), JSON.stringify(voice));
  // The template's fonts have no Arabic letters; a Sorani project loads IBM Plex Sans Arabic after the heading font.
  const theme = readFileSync(join(template, "theme.ts"), "utf8")
    .replace("export const { fontFamily: headingFont } = loadHeading(", "const { fontFamily: latinFont } = loadHeading(")
    .replace('import { loadFont as loadMono }', 'import { loadFont as loadArabic } from "@remotion/google-fonts/IBMPlexSansArabic";\nimport { loadFont as loadMono }');
  writeFileSync(join(dir, "src", "theme.ts"), `${theme}\nconst { fontFamily: arabicFont } = loadArabic("normal", { weights: ["500", "700"], subsets: ["arabic"] });\nexport const headingFont = \`\${latinFont}, \${arabicFont}, sans-serif\`;\n`);
  writeFileSync(join(dir, "src", "TestEntry.tsx"), entry);
  const need = createRequire(join(scratchRoot, "package.json"));
  // For the browsers' folders. The bundle goes in dir. No webpack cache: its name comes from dir's path, so no
  // run could use another's, and each left 280 MB behind.
  ownTempFolder();
  const { bundle } = need("@remotion/bundler");
  const renderer = need("@remotion/renderer");
  const serveUrl = await bundle({ entryPoint: join(dir, "src", "TestEntry.tsx"), outDir: join(dir, "bundle"), enableCaching: false, webpackOverride: (c) => ({ ...c, resolve: { ...c.resolve, modules: [join(scratchRoot, "node_modules"), "node_modules"] }, resolveLoader: { modules: [join(scratchRoot, "node_modules"), "node_modules"] } }) });
  return { dir, serveUrl, renderer };
};
const still = async (name, frame, props) => {
  stage ??= prepare();
  const { dir, serveUrl, renderer } = await stage;
  const inputProps = { scene: "en", bg: "#9a9a9a", ...props };
  const composition = await renderer.selectComposition({ serveUrl, id: "Cap", inputProps, browserExecutable: chrome });
  const output = join(dir, `${name}.png`);
  await renderer.renderStill({ composition, serveUrl, output, frame, inputProps, browserExecutable: chrome, imageFormat: "png" });
  if (process.env.CAPTIONS_KEEP) cpSync(output, join(process.env.CAPTIONS_KEEP, `${name}.png`));
  const raw = spawnSync("ffmpeg", ["-v", "error", "-i", output, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1 << 28 }).stdout;
  return { w: 1080, h: 1920, data: raw, name, bg: hex(inputProps.bg) };
};

// --- measuring a still -------------------------------------------------------------------------------
const at = (img, x, y) => [img.data[(y * img.w + x) * 3], img.data[(y * img.w + x) * 3 + 1], img.data[(y * img.w + x) * 3 + 2]];
const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
// What the caption added to the frame: its box, its backing colour (the colour that fills most of the box,
// else the frame itself) and the ink: everything in the box (less its edge) that is not the backing.
const caption = (img) => {
  const counts = new Map();
  let [x0, y0, x1, y1] = [img.w, img.h, -1, -1];
  for (let y = 1000; y < img.h; y++) {
    for (let x = 0; x < img.w; x++) {
      const c = at(img, x, y);
      if (dist(c, img.bg) <= 6) continue;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      const key = c.join(",");
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  assert.ok(x1 >= 0, `${img.name}: no caption on the frame`);
  const [top, n] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  const backed = n / ((x1 - x0 + 1) * (y1 - y0 + 1)) > 0.5;
  const back = backed ? top.split(",").map(Number) : img.bg;
  const pad = backed ? 6 : 0;
  const box = { x0: x0 + pad, y0: y0 + pad, x1: x1 - pad, y1: y1 - pad };
  // Inside a backing, ink is what is not the backing colour between the backing's own pixels of that row (so
  // a shorter line's frame-coloured sides, and the soft edge of the box, are not ink).
  const spans = new Map();
  const span = (y) => {
    if (!spans.has(y)) {
      let [lo, hi] = [-1, -1];
      for (let x = x0; x <= x1; x++) if (dist(at(img, x, y), back) <= 6) { lo = lo < 0 ? x : lo; hi = x; }
      spans.set(y, [lo, hi]);
    }
    return spans.get(y);
  };
  const ink = (x, y) => {
    if (backed) {
      const [lo, hi] = span(y);
      if (lo < 0 || x < lo || x > hi) return false;
    }
    return dist(at(img, x, y), back) > 40;
  };
  return { img, back, backed, box, ink };
};
const runs = (flags, minGap) => {
  const out = [];
  let start = -1, last = -1;
  flags.forEach(([i, on]) => {
    if (!on) return;
    if (start < 0) start = last = i;
    else if (i - last > minGap + 1) { out.push([start, last]); start = i; }
    last = i;
  });
  if (start >= 0) out.push([start, last]);
  return out;
};
// The caption's lines: ink rows split at the widest run of empty rows, which is the gap between the two
// lines (Arabic dots float a few rows clear of their letters, so a smaller gap is not a line break).
const lines = (cap) => {
  const ink = [];
  for (let y = cap.box.y0; y <= cap.box.y1; y++) {
    let on = false;
    for (let x = cap.box.x0; x <= cap.box.x1 && !on; x++) on = cap.ink(x, y);
    if (on) ink.push(y);
  }
  let [at, widest] = [-1, 0];
  ink.forEach((y, i) => {
    if (i > 0 && y - ink[i - 1] - 1 > widest) { widest = y - ink[i - 1] - 1; at = i; }
  });
  if (at < 0) return [{ top: ink[0], bottom: ink.at(-1) }];
  return [{ top: ink[0], bottom: ink[at - 1] }, { top: ink[at], bottom: ink.at(-1) }];
};
const wordsOnLine = (cap, line) => {
  const cols = [];
  for (let x = cap.box.x0; x <= cap.box.x1; x++) {
    let on = false;
    for (let y = line.top; y <= line.bottom && !on; y++) on = cap.ink(x, y);
    cols.push([x, on]);
  }
  return runs(cols, 11).map(([a, b]) => ({ left: a, right: b, top: line.top, bottom: line.bottom }));
};
// The colour of a word's ink at its fullest: the pixel furthest from the backing.
const inkColour = (cap, word) => {
  let best = cap.back, far = -1;
  for (let y = word.top; y <= word.bottom; y++) {
    for (let x = word.left; x <= word.right; x++) {
      const c = at(cap.img, x, y);
      const d = dist(c, cap.back);
      if (d > far) { far = d; best = c; }
    }
  }
  return best;
};
// A word's ink as 1s and 0s: pixels at least half as far from the backing as the word's strongest pixel,
// so a dimmed word and a bright one cut the same shape.
const mask = (cap, word) => {
  let peak = 0;
  for (let y = word.top; y <= word.bottom; y++) {
    for (let x = word.left; x <= word.right; x++) peak = Math.max(peak, dist(at(cap.img, x, y), cap.back));
  }
  const out = [];
  for (let y = word.top; y <= word.bottom; y++) {
    const row = [];
    for (let x = word.left; x <= word.right; x++) row.push(dist(at(cap.img, x, y), cap.back) >= peak / 2 ? 1 : 0);
    out.push(row);
  }
  return out;
};
// Overlap of two ink masks, each cut to the ink in it.
const trim = (m) => {
  const rows = m.map((r, y) => (r.some(Boolean) ? y : -1)).filter((y) => y >= 0);
  const cols = m[0].map((_, x) => (m.some((r) => r[x]) ? x : -1)).filter((x) => x >= 0);
  return m.slice(rows[0], rows.at(-1) + 1).map((r) => r.slice(cols[0], cols.at(-1) + 1));
};
// The best overlap of the two over shifts of up to 3 px (soft edges move a mask by a pixel or two).
const overlap = (a, b) => {
  const [p, q] = [trim(a), trim(b)];
  let best = 0;
  for (let dy = -3; dy <= 3; dy++) {
    for (let dx = -3; dx <= 3; dx++) {
      let both = 0, either = 0;
      for (let y = Math.min(0, dy); y < Math.max(p.length, q.length + dy); y++) {
        for (let x = Math.min(0, dx); x < Math.max(p[0].length, q[0].length + dx); x++) {
          const [u, v] = [p[y]?.[x] ?? 0, q[y - dy]?.[x - dx] ?? 0];
          both += u & v;
          either += u | v;
        }
      }
      best = Math.max(best, both / either);
    }
  }
  return best;
};

const withScript = { skip: skipRender };
// CAPTIONS_KEEP=<folder> also keeps the stills there and prints what was measured.
const report = (...what) => process.env.CAPTIONS_KEEP && console.log("measured:", ...what);
const BACKGROUNDS = { white: "#ffffff", black: "#000000", grey: "#9a9a9a" };

// --- the research's test brief, on real stills -------------------------------------------------------
test("a word not yet spoken reads at 4.5:1 or more against what is behind it, over #9a9a9a, in English and in Sorani", withScript, async () => {
  for (const [scene, end] of [["en", "right"], ["ckb", "left"]]) {
    const cap = caption(await still(`unspoken-${scene}`, FRAME_SPEAKING, { scene, bg: BACKGROUNDS.grey, maxChars: 60 }));
    const all = lines(cap);
    assert.equal(all.length, 2, `${scene}: the page should run to two lines, it has ${all.length}`);
    const last = wordsOnLine(cap, all.at(-1));
    const word = end === "right" ? last.at(-1) : last[0];
    const r = ratio(inkColour(cap, word), cap.back);
    report(scene, "word to come over #9a9a9a:", r.toFixed(2));
    assert.ok(r >= 4.5, `${scene}: the last word, not yet said, reads at ${r.toFixed(2)}:1 over #9a9a9a`);
  }
});

test("the gap between the lowest ink of line 1 and the highest of line 2 is more than 0 px, 8 or more, in English and Sorani", withScript, async () => {
  for (const scene of ["en", "ckb"]) {
    // Without the backing, so the box edges don't count as ink.
    const cap = caption(await still(`gap-${scene}`, FRAME_SPEAKING, { scene, bg: BACKGROUNDS.grey, scrim: false, maxChars: 60 }));
    const all = lines(cap);
    assert.equal(all.length, 2, `${scene}: the ink makes ${all.length} line(s): the letters of two lines touch if 1`);
    const gap = all[1].top - all[0].bottom - 1;
    report(scene, "gap between the lines:", gap, "px");
    assert.ok(gap >= 8, `${scene}: ${gap} px between the lines`);
  }
});

test("the question mark ends a Sorani line at its left end, also when the page names a tool in Latin letters more often than it uses Arabic ones", withScript, async () => {
  const glyph = caption(await still("question-mark", FRAME_SPEAKING, { scene: "q", bg: BACKGROUNDS.grey, scrim: false }));
  const [qWord] = wordsOnLine(glyph, lines(glyph)[0]);
  const reference = mask(glyph, qWord);
  for (const scene of ["ckb", "mixed"]) {
    const cap = caption(await still(`question-${scene}`, FRAME_SPEAKING, { scene, bg: BACKGROUNDS.grey, scrim: false, maxChars: 60 }));
    const last = lines(cap).at(-1);
    const row = wordsOnLine(cap, last);
    const [first, final] = [row[0], row.at(-1)];
    const patch = (from) => mask(cap, { top: last.top, bottom: last.bottom, left: from, right: from + reference[0].length - 1 });
    const atLeft = overlap(patch(first.left), reference);
    const atRight = overlap(patch(final.right - reference[0].length + 1), reference);
    if (scene === "mixed") {
      // "Visual Studio Code" reads left to right as one phrase: its first word is wider than its last.
      const first = wordsOnLine(cap, lines(cap)[0]);
      assert.ok(first.length >= 4, `line 1 has ${first.length} words, not 4`);
      assert.ok(first[0].right - first[0].left > first[2].right - first[2].left, "the Latin phrase reads backwards: Code Studio Visual");
    }
    assert.ok(atLeft > 0.7 && atLeft > atRight, `${scene}: the left end looks ${(atLeft * 100).toFixed(0)}% like a ؟, the right end ${(atRight * 100).toFixed(0)}%`);
  }
});

test("the caption keeps 4.5:1 over a white frame, a black frame and #9a9a9a: the spoken word, the words before it and the words to come", withScript, async () => {
  for (const [name, bg] of Object.entries(BACKGROUNDS)) {
    for (const [scene, end] of [["en", "right"], ["ckb", "left"]]) {
      const speaking = caption(await still(`speaking-${scene}-${name}`, FRAME_SPEAKING, { scene, bg, maxChars: 60 }));
      const all = lines(speaking);
      const [firstLine, lastLine] = [wordsOnLine(speaking, all[0]), wordsOnLine(speaking, all.at(-1))];
      // The word being said opens the first line; the words to come close the last one.
      const now = end === "right" ? firstLine[0] : firstLine.at(-1);
      const coming = end === "right" ? lastLine.at(-1) : lastLine[0];
      for (const [what, word] of [["the word being said", now], ["a word to come", coming]]) {
        const r = ratio(inkColour(speaking, word), speaking.back);
        report(scene, name, what, r.toFixed(2));
        assert.ok(r >= 4.5, `${scene} over ${name}: ${what} reads at ${r.toFixed(2)}:1`);
      }
      const spoken = caption(await still(`spoken-${scene}-${name}`, FRAME_SPOKEN, { scene, bg, maxChars: 60 }));
      for (const line of lines(spoken)) {
        for (const word of wordsOnLine(spoken, line)) {
          const r = ratio(inkColour(spoken, word), spoken.back);
          assert.ok(r >= 4.5, `${scene} over ${name}: a word already said reads at ${r.toFixed(2)}:1`);
        }
      }
    }
  }
});

test("an Arabic-script page ends where an English one does, though its lines are taller", withScript, async () => {
  const bottom = async (scene) => lines(caption(await still(`end-${scene}`, FRAME_SPOKEN, { scene, bg: BACKGROUNDS.grey, scrim: false, maxChars: 60 }))).at(-1).bottom;
  const [en, ckb] = [await bottom("en"), await bottom("ckb")];
  assert.ok(Math.abs(en - ckb) <= 60, `the English page ends at y ${en}, the Sorani page at y ${ckb}`);
});

test("an Arabic-script page is set 10 to 20% larger: the same Latin word is that much wider in it", withScript, async () => {
  const widest = async (name, scene, extra = {}) => {
    const cap = caption(await still(name, FRAME_SPEAKING, { scene, bg: BACKGROUNDS.grey, scrim: false, maxChars: 60, ...extra }));
    return Math.max(...wordsOnLine(cap, lines(cap)[0]).map((w) => w.right - w.left + 1));
  };
  const [alone, inSorani] = [await widest("size-lat", "lat"), await widest("size-ckb", "ckb")];
  report("Instagram:", alone, "px alone,", inSorani, "px in the Sorani page");
  assert.ok(inSorani / alone >= 1.08 && inSorani / alone <= 1.25, `"Instagram" is ${alone} px wide alone and ${inSorani} px in the Sorani page`);
});

test("Arabic-script captions are set 10 to 20% larger and at a line height of 1.6 to 1.9", async () => {
  const heights = read("layout.ts").match(/captionLineHeight = \{ latin: ([\d.]+), arabic: ([\d.]+) \}/);
  assert.ok(heights, "layout.ts has no captionLineHeight");
  assert.ok(Number(heights[2]) >= 1.6 && Number(heights[2]) <= 1.9, `the Arabic line height is ${heights[2]}`);
  const file = join(mkdtempSync(join(tmpdir(), "mshmsh-video-scale-")), "captionLook.ts");
  writeFileSync(file, read("story", "captionLook.ts"));
  const { arabicScale } = await import(pathToFileURL(file).href);
  rmSync(dirname(file), { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  assert.ok(arabicScale >= 1.1 && arabicScale <= 1.2, `the Arabic size scale is ${arabicScale}`);
});

// --- the code, read as text --------------------------------------------------------------------------
test("the backing is on by default and chosen by contrast, not a fixed 0.38", () => {
  const narration = read("story", "Narration.tsx");
  hasNot(narration, /rgba\(0, 0, 0, 0\.38\)/);
  has(narration, /scrim = true/);
  has(narration, /captionBacking\(/);
});

test("a right-to-left caption is a dir=rtl container and isolates Latin words and digits", () => {
  const narration = read("story", "Narration.tsx");
  has(narration, /dir=\{rtl \? "rtl" : "ltr"\}/);
  has(narration, /<bdi[^>]*dir="ltr"/);
});

test("captionStyle karaoke, phrase and none keep their meaning", () => {
  const narration = read("story", "Narration.tsx");
  has(narration, /captionStyle !== "none"/);
  has(narration, /captionStyle === "karaoke" && ms >= word\.startMs && ms < word\.endMs/);
  has(narration, /captionStyle === "karaoke" && ms < word\.startMs \? upcomingOpacity : 1/);
});

const textModule = async () => {
  const dir = mkdtempSync(join(tmpdir(), "mshmsh-video-bidi-"));
  writeFileSync(join(dir, "text.ts"), readFileSync(join(template, "story", "text.ts"), "utf8"));
  try {
    return await import(pathToFileURL(join(dir, "text.ts")).href);
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
};

test("bidiRuns cuts a word into Latin or digit runs and the rest, keeping what joins a run (. - ' :) inside it", async () => {
  const { bidiRuns } = await textModule();
  assert.equal(typeof bidiRuns, "function", "story/text.ts has no bidiRuns");
  assert.deepEqual(bidiRuns("Instagram"), [{ text: "Instagram", ltr: true }]);
  assert.deepEqual(bidiRuns("2026؟"), [{ text: "2026", ltr: true }, { text: "؟", ltr: false }]);
  assert.deepEqual(bidiRuns("بینیتان"), [{ text: "بینیتان", ltr: false }]);
  assert.deepEqual(bidiRuns("mshmsh-video،"), [{ text: "mshmsh-video", ltr: true }, { text: "،", ltr: false }]);
  assert.deepEqual(bidiRuns("3.5!"), [{ text: "3.5", ltr: true }, { text: "!", ltr: false }]);
  assert.deepEqual(bidiRuns("لە(iPhone)"), [{ text: "لە(", ltr: false }, { text: "iPhone", ltr: true }, { text: ")", ltr: false }]);
});

test("bidiGroups puts Latin words that follow each other into one isolate, and every other word on its own", async () => {
  const { bidiGroups } = await textModule();
  assert.equal(typeof bidiGroups, "function", "story/text.ts has no bidiGroups");
  assert.deepEqual(bidiGroups(["ئایا", " Visual", " Studio", " Code", " ئاسانە؟"]), [
    { ltr: false, from: 0, to: 0 }, { ltr: true, from: 1, to: 3 }, { ltr: false, from: 4, to: 4 },
  ]);
  assert.deepEqual(bidiGroups(["2026؟", " Instagram"]), [{ ltr: false, from: 0, to: 0 }, { ltr: true, from: 1, to: 1 }]);
  assert.deepEqual(bidiGroups(["لە", " بەرنامە"]), [{ ltr: false, from: 0, to: 0 }, { ltr: false, from: 1, to: 1 }]);
});

test("a Sorani scene sets every page right to left, even one that names a tool more often than it uses Arabic letters", async () => {
  const { isRtl, sceneRtl } = await textModule();
  assert.equal(isRtl("ئایا Visual Studio Code ئاسانە؟"), false, "the page alone reads as left to right: that is the trap");
  assert.equal(typeof sceneRtl, "function", "story/text.ts has no sceneRtl");
  assert.equal(sceneRtl(["ئایا Visual Studio Code ئاسانە؟", "ئەمە باشە."]), true);
  assert.equal(sceneRtl(["Open the app.", "and the دکان sign"]), false);
});

test("the caption helper picks a backing that holds 4.5:1 over white, black and #9a9a9a for the text, the accent and a dimmed word", async () => {
  const dir = mkdtempSync(join(tmpdir(), "mshmsh-video-look-"));
  try {
    const file = join(dir, "captionLook.ts");
    assert.ok(existsSync(join(template, "story", "captionLook.ts")), "story/captionLook.ts is missing");
    writeFileSync(file, readFileSync(join(template, "story", "captionLook.ts"), "utf8"));
    const { captionBacking } = await import(pathToFileURL(file).href);
    for (const colours of [
      { text: "#F5F1E8", accent: "#D97757", background: "#141413" },
      { text: "#1A1A1A", accent: "#B3261E", background: "#FAF7F0" },
      { text: "#FFFFFF", accent: "#3B82F6", background: "#0B3D91" },
    ]) {
      const { color, alpha } = captionBacking(colours, 0.6);
      assert.ok(alpha > 0 && alpha <= 1);
      const back = hex(color);
      for (const frame of Object.values(BACKGROUNDS)) {
        const under = hex(frame).map((v, i) => v * (1 - alpha) + back[i] * alpha);
        for (const key of ["text", "accent"]) assert.ok(ratio(hex(colours[key]), under) >= 4.5, `${key} ${colours[key]} over ${frame}`);
        const dim = hex(colours.text).map((v, i) => v * 0.6 + under[i] * 0.4);
        assert.ok(ratio(dim, under) >= 4.5, `a dimmed ${colours.text} word over ${frame}`);
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});

test("the docs that describe captions say the new numbers", () => {
  const production = readFileSync(join(skill, "references", "production.md"), "utf8");
  has(production, /captionBacking/);
  has(production, /bdi/);
  hasNot(readFileSync(join(skill, "references", "storyboard-and-gates.md"), "utf8"), /scrim sized to the text at 30 to 40% opacity/);
});

// --- review-check ------------------------------------------------------------------------------------
const inReview = (t, draw) => {
  const dir = mkdtempSync(join(tmpdir(), "mshmsh-video-capreview-"));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const put = (path, text) => {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  };
  put("src/Root.tsx", '<Composition id="StoryVideo" width={540} height={960} />\n');
  const text = "Most people watch with the sound off";
  put("src/story/story.json", JSON.stringify({ scenes: [{ id: "a", text }] }));
  const captions = text.split(" ").map((w, i) => ({ text: `${i ? " " : ""}${w}`, startMs: i * 500, endMs: i * 500 + 500 }));
  put("src/story/voice.json", JSON.stringify({ fps: 30, transitionFrames: 0, totalFrames: 120, scenes: [{ id: "a", startSeconds: 0, durationInFrames: 120, voiceFrom: 0, voiceSeconds: 3.5, captions }] }));
  mkdirSync(join(dir, "out"));
  const made = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `color=c=black:s=540x960:r=30:d=4`, "-vf", draw, "-c:v", "libx264", "-pix_fmt", "yuv420p", join(dir, "out", "v.mp4")], { encoding: "utf8" });
  assert.equal(made.status, 0, made.stderr);
  const r = spawnSync(process.execPath, [join(scripts, "review-check.mjs"), join("out", "v.mp4")], { cwd: dir, encoding: "utf8", timeout: 120000 });
  return `${r.stdout}${r.stderr}`;
};
// Two lines of "words" as bars at the layout's caption position (y 735 at 540 wide) on a frame colour.
const bars = (frame, ink) =>
  `drawbox=x=0:y=0:w=540:h=960:color=${frame}:t=fill,drawbox=x=30:y=745:w=300:h=14:color=${ink}:t=fill,drawbox=x=30:y=775:w=220:h=14:color=${ink}:t=fill`;
const withFfmpeg = { skip: !hasFfmpeg && "no ffmpeg" };

test("review-check notes a caption that reads under 4.5:1 against a flat background, and stays quiet at 4.5:1 or more", withFfmpeg, (t) => {
  assert.match(inReview(t, bars("0x9a9a9a", "0xF5F1E8")), /scene a, caption[^\n]*reads at 2\.\d:1/);
  assert.match(inReview(t, bars("0xffffff", "0xF5F1E8")), /scene a, caption[^\n]*reads at 1\.\d:1/);
  assert.doesNotMatch(inReview(t, bars("0x141413", "0xF5F1E8")), /caption[^\n]*reads at/);
});

test("review-check leaves a caption over a busy picture, or on its own dark backing, alone", withFfmpeg, (t) => {
  // Noise behind the words is not one flat colour: nothing is measured.
  assert.doesNotMatch(inReview(t, `geq=lum='128+110*sin(X*0.07)*sin(Y*0.11)':cb=128:cr=128,${bars("0x9a9a9a", "0xF5F1E8").replace(/^drawbox[^,]*,/, "")}`), /caption[^\n]*reads at/);
  // A backing box on a grey frame: the box against the frame and the words against the box both read.
  const boxed = "drawbox=x=0:y=0:w=540:h=960:color=0x9a9a9a:t=fill,drawbox=x=20:y=735:w=340:h=70:color=0x141413:t=fill,drawbox=x=30:y=745:w=300:h=14:color=0xF5F1E8:t=fill,drawbox=x=30:y=775:w=220:h=14:color=0xF5F1E8:t=fill";
  assert.doesNotMatch(inReview(t, boxed), /caption[^\n]*reads at/);
});

test("review-check agrees with the stills: the template's caption over a white frame passes with its backing and is noted without", withScript, async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "mshmsh-video-capreal-"));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  mkdirSync(join(dir, "src", "story"), { recursive: true });
  mkdirSync(join(dir, "out"));
  writeFileSync(join(dir, "src", "Root.tsx"), '<Composition id="StoryVideo" width={1080} height={1920} />\n');
  const scene = voice.scenes.find((s) => s.id === "en");
  writeFileSync(join(dir, "src", "story", "story.json"), JSON.stringify({ scenes: [{ id: "en", text: PAGES.en }] }));
  writeFileSync(join(dir, "src", "story", "voice.json"), JSON.stringify({ ...voice, scenes: [{ ...scene, startSeconds: 0 }] }));
  const run = async (name, props) => {
    // The caption of a still at the frame review-check samples: the middle word, just lit.
    const frame = Math.round((scene.captions[4].startMs / 1000 + 0.1) * 30);
    const img = await still(name, frame, { scene: "en", bg: BACKGROUNDS.white, maxChars: 60, ...props });
    writeFileSync(join(dir, `${name}.rgb`), img.data);
    const made = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", "1080x1920", "-i", join(dir, `${name}.rgb`), "-vf", "loop=loop=119:size=1,trim=end_frame=120,setpts=N/30/TB", "-r", "30", "-c:v", "libx264", "-pix_fmt", "yuv420p", join(dir, "out", `${name}.mp4`)], { encoding: "utf8" });
    assert.equal(made.status, 0, made.stderr);
    const r = spawnSync(process.execPath, [join(scripts, "review-check.mjs"), join("out", `${name}.mp4`)], { cwd: dir, encoding: "utf8", timeout: 300000 });
    return `${r.stdout}${r.stderr}`;
  };
  hasNot(await run("review-backed", {}), /caption[^\n]*reads at/);
  has(await run("review-bare", { scrim: false }), /scene en, caption[^\n]*reads at [123]\.\d:1/);
});
