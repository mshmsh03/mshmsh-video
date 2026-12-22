// Tests for review-check.mjs, render.mjs and the template's layout: caption reading speed, flashes,
// the colour tags of a render, and captions inside the apps' safe zone. Run from the repo root:
//   node --test .github/tests/*.test.mjs
// The checks on a rendered file need ffmpeg and ffprobe; without them they are skipped (CI installs them).

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const skill = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "skills", "mshmsh-video");
const scripts = join(skill, "scripts");
const template = join(skill, "assets", "template", "src");
const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0 && spawnSync("ffprobe", ["-version"]).status === 0;

const scratch = (t) => {
  const dir = mkdtempSync(join(tmpdir(), "mshmsh-video-review-"));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  return dir;
};
const put = (root, path, text) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};
const review = (dir, ...args) => {
  const r = spawnSync(process.execPath, [join(scripts, "review-check.mjs"), ...args], { cwd: dir, encoding: "utf8", timeout: 120000 });
  return `${r.stdout}${r.stderr}`;
};

// A project as make-voice.mjs leaves it: story.json, and voice.json with each word's time.
const project = (t, scenes) => {
  const dir = scratch(t);
  const fps = 30;
  put(dir, "src/Root.tsx", "<Composition id=\"StoryVideo\" width={1080} height={1920} />\n");
  const voice = { fps, transitionFrames: 0, scenes: [], totalFrames: 0 };
  let start = 0;
  for (const s of scenes) {
    const frames = Math.round((s.seconds + 2.5) * fps);
    const words = s.text.split(/\s+/);
    const each = (s.seconds * 1000) / words.length;
    voice.scenes.push({
      id: s.id, startSeconds: start / fps, durationInFrames: frames, voiceFrom: 0, voiceSeconds: s.seconds,
      captions: words.map((w, i) => ({ text: `${i ? " " : ""}${w}`, startMs: Math.round(i * each), endMs: Math.round((i + 1) * each) })),
    });
    start += frames;
  }
  voice.totalFrames = start;
  put(dir, "src/story/story.json", JSON.stringify({ voice: "edge:en-US-AriaNeural", scenes: scenes.map(({ id, text }) => ({ id, text })) }));
  put(dir, "src/story/voice.json", JSON.stringify(voice));
  return dir;
};

// --- Caption reading speed --------------------------------------------------------------------
test("a scene whose captions run faster than about 20 characters a second gets a note", (t) => {
  const fast = "Fresh bread every morning, tea until noon, and cheese from the hills nearby."; // 76 characters
  const dir = project(t, [
    { id: "calm", text: "Bread from the corner bakery.", seconds: 2.5 }, // 29 characters: 12 a second
    { id: "rush", text: fast, seconds: 2.4 }, // about 32 a second
  ]);
  const out = review(dir);
  assert.match(out, /scene rush[^\n]*characters a second/, out);
  assert.doesNotMatch(out, /scene calm[^\n]*characters a second/, out);
});

// --- The template's safe zone -------------------------------------------------------------------
test("the template keeps two lines of captions and the chapter label inside the apps' safe zone on reels", () => {
  const layout = readFileSync(join(template, "layout.ts"), "utf8");
  const narration = readFileSync(join(template, "story", "Narration.tsx"), "utf8");
  const top = Number(layout.match(/const captionTop = \(reels \? (\d+)/)?.[1]);
  const size = Number(layout.match(/captionSize: (\d+) \* k,/)?.[1]);
  const lineHeight = Number(layout.match(/captionLineHeight = \{ latin: ([\d.]+)/)?.[1]);
  const chapter = Number(layout.match(/chapterTop: \(reels \? (\d+)/)?.[1]);
  assert.ok(top && size && lineHeight && chapter, `read captionTop ${top}, captionSize ${size}, lineHeight ${lineHeight}, chapterTop ${chapter}`);
  const bottom = top + 2 * size * lineHeight;
  assert.ok(bottom <= 1330, `two lines of captions end at y ${bottom.toFixed(0)}; the apps cover everything below about y 1330`);
  assert.ok(chapter >= 288, `the chapter label starts at y ${chapter}; YouTube keeps the top 288 px for its own buttons`);
});

test("Sorani and Arabic captions and titles get room between their lines, and captions still end above y 1330 on reels", () => {
  const layout = readFileSync(join(template, "layout.ts"), "utf8");
  const narration = readFileSync(join(template, "story", "Narration.tsx"), "utf8");
  const title = readFileSync(join(template, "story", "Title.tsx"), "utf8");
  const [, latin, arabic] = (layout.match(/captionLineHeight = \{ latin: ([\d.]+), arabic: ([\d.]+) \}/) ?? []).map(Number);
  assert.ok(latin && arabic, "layout.ts names the line heights for Latin and Arabic-script captions");
  // Measured in Chrome, IBM Plex Sans Arabic 700 at 64 px (the template's Sorani font): a Sorani
  // line's ink is 90 px tall (English 59), and two lines' letters overlap by 25 px at 1.18; at 1.6 they clear.
  assert.ok(arabic >= 1.6, `Arabic-script line height ${arabic}: two Sorani lines' letters collide below 1.6`);
  assert.match(narration, /lineHeight: rtl \? captionLineHeight\.arabic : captionLineHeight\.latin/, "captions take the Arabic-script line height when they read right to left");
  // Its size is also larger (arabicScale), so it moves up by two lines of the larger, taller kind less two Latin ones.
  assert.match(narration, /2 \* \(size \* captionLineHeight\.arabic - latinSize \* captionLineHeight\.latin\)/, "a right-to-left caption moves up by what its taller, larger lines add");
  assert.match(title, /lineHeight: isRtl\(text\) \? captionLineHeight\.arabic/, "titles take the Arabic-script line height too");
  const top = Number(layout.match(/const captionTop = \(reels \? (\d+)/)?.[1]);
  const scale = 1.12; // arabicScale in story/captionLook.ts
  const bottom = top - 2 * (64 * scale * arabic - 64 * latin) + 2 * 64 * scale * arabic;
  assert.ok(bottom <= 1330, `two Sorani caption lines end at y ${bottom.toFixed(0)} on reels`);
});

test("a caption moved low by a scene is measured by its bottom, not its top", (t) => {
  const dir = project(t, [{ id: "one", text: "Bread from the corner bakery.", seconds: 2.5 }]);
  put(dir, "src/Root.tsx", "<Composition id=\"StoryVideo\" width={1080} height={1920} defaultProps={{ platform: \"reels\" }} />\n");
  put(dir, "src/story/scenes/Low.tsx", "export const Low = () => <BeatScene captionTop={1300} />;\n");
  const out = review(dir);
  assert.match(out, /Low\.tsx:1[^\n]*caption/i, out);
});

// --- render.mjs asks for tagged BT.709 colour -------------------------------------------------
test("render.mjs renders in BT.709, so colours don't shift in players and on YouTube", (t) => {
  const dir = scratch(t);
  const r = spawnSync(process.execPath, [join(scripts, "render.mjs"), "--print-command"], { cwd: dir, encoding: "utf8", timeout: 30000 });
  const out = `${r.stdout}${r.stderr}`;
  assert.equal(r.status, 0, out);
  assert.match(out, /--color-space=bt709/, out);
  assert.match(out, /--pixel-format=yuv420p/, out);
  const own = spawnSync(process.execPath, [join(scripts, "render.mjs"), "--print-command", "--", "--color-space=bt2020-ncl"], { cwd: dir, encoding: "utf8", timeout: 30000 });
  assert.doesNotMatch(`${own.stdout}`, /--color-space=bt709/, "a colour space the person asks for is kept");
});

// --- Checks on a rendered file ----------------------------------------------------------------
const make = (dir, name, args) => {
  const file = join(dir, name);
  const r = spawnSync("ffmpeg", ["-v", "error", "-y", ...args, file], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return file;
};

test("a render that flashes more than 3 times a second gets a note, a steady one doesn't", { skip: !hasFfmpeg && "no ffmpeg" }, (t) => {
  const dir = scratch(t);
  // White and black, two frames each at 30 fps: 7.5 flashes a second.
  const flashing = make(dir, "flashing.mp4", ["-f", "lavfi", "-i", "color=c=gray:s=108x192:r=30:d=2", "-vf", "geq=lum='if(lt(mod(N\\,4)\\,2)\\,235\\,16)':cb=128:cr=128", "-pix_fmt", "yuv420p", "-c:v", "libx264"]);
  const steady = make(dir, "steady.mp4", ["-f", "lavfi", "-i", "color=c=0x606060:s=108x192:r=30:d=2", "-pix_fmt", "yuv420p", "-c:v", "libx264"]);
  // The note, not the file name: "8 flashes in one second (WCAG 2.3.1 allows 3)".
  assert.match(review(dir, flashing), /\d+ flashes in one second/);
  assert.doesNotMatch(review(dir, steady), /flashes in one second/);
});

// A 108x192 film in scenes of 8 s: a card on a flat ground, and where the captions go (from y 147) a line. `card` is how
// far the card has moved and `line` how long the line is, L seconds into the scene.
const TALKING = "20+12*mod(floor(L*3),6)"; // another length three times a second
const standing = (t, scenes, { story = {}, files = {}, text = "Six words are said right here.", y = 150 } = {}) => {
  const dir = project(t, scenes.map(({ id }) => ({ id, text, seconds: 5.5 })));
  put(dir, "src/story/story.json", JSON.stringify({ ...JSON.parse(readFileSync(join(dir, "src/story/story.json"), "utf8")), ...story }));
  for (const [path, content] of Object.entries(files)) put(dir, path, content);
  const pick = (what) => scenes.reduceRight((rest, s, i) => {
    const now = `(${s[what].replace(/L/g, `(T-${8 * i})`)})`;
    return rest ? `if(lt(T,${8 * (i + 1)}),${now},${rest})` : now;
  }, "");
  const lum = `60+60*between(X-${pick("card")},20,60)*between(Y,40,100)+100*between(Y,${y},${y + 10})*lt(X,${pick("line")})`.replace(/,/g, "\\,");
  const film = make(dir, "film.mp4", ["-f", "lavfi", "-i", `color=c=gray:s=108x192:r=10:d=${8 * scenes.length}`, "-vf", `geq=lum='${lum}':cb=128:cr=128`, "-pix_fmt", "yuv420p", "-c:v", "libx264"]);
  return review(dir, film);
};
const stillNotes = (out) => out.split("\n").filter((l) => /hardly changes|nothing changes/.test(l));

test("a picture that stands still while only the captions change gets a note; a short hold and a slow move don't", { skip: !hasFfmpeg && "no ffmpeg" }, (t) => {
  const out = standing(t, [
    { id: "parked", card: "6*max(0,L-5.5)", line: TALKING },
    { id: "short", card: "6*min(2,L)+6*max(0,L-5.5)", line: TALKING }, // still for 3.5 s: time to read a card
    { id: "slow", card: "2*L", line: TALKING }, // 2% of the width a second
    { id: "frozen", card: "6*max(0,L-5)", line: `if(lt(L,5),40,${TALKING})` }, // the captions stand still too
    { id: "blank", card: "6*max(0,L-3.4)", line: `if(lt(L,3.4),40,${TALKING})` },
  ]);
  const notes = stillNotes(out);
  assert.match(notes.find((l) => /parked/.test(l)) ?? out, /P1 t=0\.0s · scene parked · the picture hardly changes for 5\.[5-7] s[^\n]*captions/);
  assert.match(notes.find((l) => /frozen/.test(l)) ?? out, /P1 t=24\.0s · scene frozen · the picture hardly changes for 5\.[0-2] s/);
  assert.match(notes.find((l) => /nothing changes/.test(l)) ?? out, /P1 t=32\.0s · picture · nothing changes on screen for 3\.[345] s/);
  assert.equal(notes.length, 3, `one note a stretch, and none for the short hold or the slow move:\n${notes.join("\n")}`);
});

test("Kurdish and Arabic captions start higher, so the picture above them ends higher too", { skip: !hasFfmpeg && "no ffmpeg" }, (t) => {
  const scenes = [{ id: "one", card: "6*max(0,L-6)", line: TALKING }];
  const files = { "src/layout.ts": readFileSync(join(template, "layout.ts"), "utf8") };
  // On this small film they start at y 139, an English one's at 147.
  assert.equal(stillNotes(standing(t, scenes, { files, text: "شەش وشە لێرەدا دەوترێن، هەموو ڕۆژێک.", y: 140 })).length, 1);
  assert.deepEqual(stillNotes(standing(t, scenes, { files, y: 140 })), [], "with an English caption that is still the picture");
});

test("where no captions are shown, what moves at the bottom is the picture", { skip: !hasFfmpeg && "no ffmpeg" }, (t) => {
  const scenes = [{ id: "one", card: "6*max(0,L-6)", line: TALKING }];
  assert.equal(stillNotes(standing(t, scenes)).length, 1);
  assert.deepEqual(stillNotes(standing(t, scenes, { story: { captions: false } })), []);
  const theme = 'export const captionStyle: "karaoke" | "phrase" | "none" = "none";\n';
  assert.deepEqual(stillNotes(standing(t, scenes, { files: { "src/theme.ts": theme } })), []);
});

test("a render tagged full range or BT.601 gets a note about its colour, a BT.709 one doesn't", { skip: !hasFfmpeg && "no ffmpeg" }, (t) => {
  const dir = scratch(t);
  const old = make(dir, "old.mp4", ["-f", "lavfi", "-i", "color=c=0xE8702A:s=108x192:r=30:d=1", "-pix_fmt", "yuvj420p", "-colorspace", "bt470bg", "-color_range", "pc", "-c:v", "libx264"]);
  const good = make(dir, "good.mp4", ["-f", "lavfi", "-i", "color=c=0xE8702A:s=108x192:r=30:d=1", "-vf", "scale=out_color_matrix=bt709:out_range=tv", "-pix_fmt", "yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv", "-c:v", "libx264"]);
  assert.match(review(dir, old), /BT\.709/);
  assert.doesNotMatch(review(dir, good), /BT\.709/);
});

test("a caption's words not yet spoken can still be read ahead: at least 4.5:1 on the template's own colours", () => {
  const narration = readFileSync(join(template, "story", "Narration.tsx"), "utf8");
  const theme = readFileSync(join(template, "theme.ts"), "utf8");
  const dim = Number(narration.match(/export const upcomingOpacity = ([\d.]+);/)?.[1]);
  assert.ok(dim > 0 && dim < 1, "Narration.tsx has no upcomingOpacity constant");
  assert.match(narration, /opacity: captionStyle === "karaoke" && ms < word\.startMs \? upcomingOpacity : 1/);
  const hex = (name) => theme.match(new RegExp(`${name}: "(#[0-9A-Fa-f]{6})"`))?.[1];
  const [bg, fg] = [hex("background"), hex("text")];
  assert.ok(bg && fg, "theme.ts has no background or text colour");
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const lum = (c) => {
    const [r, g, b] = c.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  // A word at that opacity is the text colour blended over the background.
  const word = rgb(fg).map((v, i) => v * dim + rgb(bg)[i] * (1 - dim));
  const ratio = (lum(word) + 0.05) / (lum(rgb(bg)) + 0.05);
  assert.ok(ratio >= 4.5, `upcoming words at ${dim} read at ${ratio.toFixed(2)}:1`);
  assert.ok(dim <= 0.6, `at ${dim} the spoken and the upcoming words look alike`);
});
