// Tests for one false alarm of review-check.mjs, the "Caption contrast" check: a caption on an opaque
// pill that sits over a photo shown as a print with a white border. The band that is measured takes
// in the border and the photo next to the pill; those pixels were counted as caption ink and measured
// against the pill colour ("the caption reads at 2.0:1" on cream words on a dark red pill).
// Only the words, inside the pill, are measured now.
// Run from the repo root: node --test .github/tests/capedge.test.mjs
// The built-frame tests need ffmpeg (CI installs it). The two tests on real videos read files on this
// PC only and are skipped with a message when those files are missing.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const scripts = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "skills", "mshmsh-video", "scripts");
const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0 && spawnSync("ffprobe", ["-version"]).status === 0;
const skip = !hasFfmpeg && "no ffmpeg";

const scratch = (t) => {
  const dir = mkdtempSync(join(tmpdir(), "mshmsh-video-capedge-"));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  return dir;
};
const put = (root, path, text) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};
const captionNote = (out) => out.match(/[^\n]*caption[^\n]*reads at[^\n]*/)?.[0];

// A 540x960 project with one narrated scene of 7 words, and a 4 s video drawn with ffmpeg filters.
// `files` go into the project; `captions` replaces the seven words of half a second each.
const inReview = (t, draw, { files = {}, captions: own } = {}) => {
  const dir = scratch(t);
  put(dir, "src/Root.tsx", '<Composition id="StoryVideo" width={540} height={960} defaultProps={{ platform: "reels" as const }} />\n');
  const text = "Most people watch with the sound off";
  put(dir, "src/story/story.json", JSON.stringify({ scenes: [{ id: "a", text }] }));
  const captions = own ?? text.split(" ").map((w, i) => ({ text: `${i ? " " : ""}${w}`, startMs: i * 500, endMs: i * 500 + 500 }));
  for (const [path, body] of Object.entries(files)) put(dir, path, body);
  put(dir, "src/story/voice.json", JSON.stringify({ fps: 30, transitionFrames: 0, totalFrames: 120, scenes: [{ id: "a", startSeconds: 0, durationInFrames: 120, voiceFrom: 0, voiceSeconds: 3.5, captions }] }));
  mkdirSync(join(dir, "out"));
  const made = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=black:s=540x960:r=30:d=4", "-vf", draw, "-c:v", "libx264", "-pix_fmt", "yuv420p", join(dir, "out", "v.mp4")], { encoding: "utf8" });
  assert.equal(made.status, 0, made.stderr);
  const r = spawnSync(process.execPath, [join(scripts, "review-check.mjs"), join("out", "v.mp4")], { cwd: dir, encoding: "utf8", timeout: 120000 });
  return `${r.stdout}${r.stderr}`;
};

// The layout of the real video: a mustard frame, a photo as a print (white border, tan picture) that
// fills most of the band the caption sits in, and the pill laid over the photo's left edge so that
// it reaches out onto the mustard. The words are bars in `ink`. The project is a Reels one, so the
// caption sits at y 588 and the band that is measured is y 569 to 671.
const MUSTARD = "0xE8A93A";
const PILL = "0x8B1E2D";
const box = (x, y, w, h, c) => `drawbox=x=${x}:y=${y}:w=${w}:h=${h}:color=${c}:t=fill`;
// Words, as a row of letters: strokes 6 px wide with 4 px between them.
const row = (x, y, w, h, c) => Array.from({ length: Math.round(w / 10) }, (_, i) => box(x + i * 10, y, 6, h, c));
const photo = [box(0, 0, 540, 960, MUSTARD), box(60, 250, 420, 440, "0xFFF8E8"), box(68, 258, 404, 424, "0xD4B48C")];
const pill = (ink) => [box(50, 585, 235, 44, PILL), ...row(62, 598, 210, 18, ink)];
const onPhoto = (ink) => [...photo, ...pill(ink)].join(",");

test("a readable caption on an opaque pill, with a white-bordered photo beside and behind it, gets no caption note", { skip }, (t) => {
  for (const ink of ["0xF5F1E8", "0xFFF3D6"]) {
    const out = inReview(t, onPhoto(ink));
    assert.equal(captionNote(out), undefined, `ink ${ink} was noted:\n${out}`);
  }
});

test("the same layout with the words too close to the pill colour (under 4.5:1) still gets a caption note", { skip }, (t) => {
  for (const ink of ["0xA84C5C", "0x7A1A28"]) {
    const out = inReview(t, onPhoto(ink));
    assert.match(out, /scene a, caption[^\n]*reads at [123]\.\d:1/, `ink ${ink} was not noted:\n${out}`);
  }
});

test("a bare caption on a flat colour under 4.5:1 still gets a note, with a photo in the frame or not", { skip }, (t) => {
  const bare = (ink) => [box(0, 0, 540, 960, MUSTARD), ...row(50, 598, 300, 18, ink)].join(",");
  assert.match(inReview(t, bare("0xF5F1E8")), /scene a, caption[^\n]*reads at [12]\.\d:1/);
  // The photo fills most of the band, and the words are bare on it: tan under cream.
  const bareOnPhoto = [...photo, ...row(100, 598, 300, 18, "0xF5F1E8")].join(",");
  assert.match(inReview(t, bareOnPhoto), /scene a, caption[^\n]*reads at [12]\.\d:1/);
  // And dark words on the mustard read fine.
  assert.equal(captionNote(inReview(t, bare("0x2B1B10"))), undefined);
});

test("a caption on a pill over a flat frame, with no photo, is read as before", { skip }, (t) => {
  const flat = (ink) => [box(0, 0, 540, 960, MUSTARD), ...pill(ink)].join(",");
  assert.equal(captionNote(inReview(t, flat("0xF5F1E8"))), undefined);
  assert.match(inReview(t, flat("0xA84C5C")), /scene a, caption[^\n]*reads at [123]\.\d:1/);
});

test("a pill of the same colour as the frame around the photo (t3 at 22.8 s) is not noted, and its words too close to it still are", { skip }, (t) => {
  // The frame has a pattern in a darker red, as the real one has, and the pill is its lighter red.
  const pattern = [588, 622].flatMap((y) => [box(490, y, 26, 28, "0x7B1820"), box(496, y + 6, 14, 16, PILL)]);
  const redFrame = (ink) => [box(0, 0, 540, 960, PILL), box(60, 250, 420, 440, "0xFFF8E8"), box(68, 258, 404, 424, "0xD4B48C"), ...pattern, ...pill(ink)].join(",");
  assert.equal(captionNote(inReview(t, redFrame("0xF5F1E8"))), undefined);
  assert.match(inReview(t, redFrame("0xA84C5C")), /scene a, caption[^\n]*reads at [123]\.\d:1/);
});

// --- a small box, a box on a wide patch, a box on its own colour --------------------------------------
// Four captions of a landscape 3D film were noted at 1.2:1 to 2.1:1; on the frames they are white on a dark
// box, 12:1. The box of a short caption ("One score.") was too small to be taken for one, a light platform
// behind the box was taken instead, and a line just above the box stretched it onto the panel it sits on.
// The layouts below are those frames, drawn at 960x540: the band that is measured is y 429 to 519.
const landscape = (t, draw, files = {}) => {
  const dir = scratch(t);
  for (const [path, body] of Object.entries(files)) put(dir, path, body);
  put(dir, "src/Root.tsx", '<Composition id="StoryVideo" width={960} height={540} />\n');
  const text = "Nine tests make one score";
  put(dir, "src/story/story.json", JSON.stringify({ scenes: [{ id: "a", text }] }));
  const captions = text.split(" ").map((w, i) => ({ text: `${i ? " " : ""}${w}`, startMs: i * 500, endMs: i * 500 + 500 }));
  put(dir, "src/story/voice.json", JSON.stringify({ fps: 30, transitionFrames: 0, totalFrames: 90, scenes: [{ id: "a", startSeconds: 0, durationInFrames: 90, voiceFrom: 0, voiceSeconds: 2.5, captions }] }));
  mkdirSync(join(dir, "out"));
  const made = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=black:s=960x540:r=30:d=3", "-vf", draw.join(","), "-c:v", "libx264", "-crf", "12", "-pix_fmt", "yuv420p", join(dir, "out", "v.mp4")], { encoding: "utf8" });
  assert.equal(made.status, 0, made.stderr);
  const r = spawnSync(process.execPath, [join(scripts, "review-check.mjs"), join("out", "v.mp4")], { cwd: dir, encoding: "utf8", timeout: 120000 });
  return `${r.stdout}${r.stderr}`;
};
// The caption's box, with a thin darker rim, and its words a little above the middle.
const captionBox = (x, w, colour, ink) => [box(x, 444, w, 37, colour), ...[x + 2, x + w - 4].map((side) => box(side, 446, 2, 33, "0x001418")), ...row(x + 10, 451, w - 20, 17, ink)];
const source = [box(0, 505, 240, 35, "0x0E2229"), ...Array.from({ length: 20 }, (_, i) => box(24 + i * 10, 515, 5, 14, "white"))]; // the line that names the source
const road = (ink) => [
  box(0, 0, 960, 540, "0x536766"), // the road, and the white marks on it
  box(265, 448, 9, 30, "0xEBF5DB"), box(480, 438, 9, 5, "0xEBF5DB"), box(670, 432, 66, 6, "0xEBF5DB"), box(880, 508, 60, 6, "0xEBF5DB"),
  ...source, ...captionBox(418, 124, "0x0A373E", ink),
];
const platform = (ink) => [
  box(0, 0, 960, 540, "0x797B6D"), // the ground, and two light platforms, one of them behind the caption
  box(323, 440, 354, 36, "0xD5BC99"), box(723, 436, 237, 38, "0xD5BC99"),
  ...source, ...captionBox(404, 152, "0x09373E", ink),
];
const panel = (ink) => [
  box(0, 0, 960, 540, "0x06292F"), // a dark panel, close to the box's own colour, and a line just above the box
  box(0, 0, 960, 433, "0x135B68"), box(110, 433, 740, 5, "0x124450"),
  ...source, ...captionBox(404, 152, "0x0B383F", ink),
];

test("a short caption in its own box gets no note: on a road, over a light platform, on a panel of nearly its colour", { skip }, (t) => {
  for (const [name, layout] of Object.entries({ road, platform, panel })) {
    assert.equal(captionNote(landscape(t, layout("0xFCFEFE"))), undefined, name);
  }
});

test("the same three with words too close to the box's colour still get one", { skip }, (t) => {
  for (const [name, layout] of Object.entries({ road, platform, panel })) {
    const out = landscape(t, layout("0x2C5F68"));
    assert.match(out, /scene a, caption[^\n]*reads at 1\.\d:1/, `${name}:\n${out}`);
  }
});

test("two lines of different length, each in its box, are read as one caption", { skip }, (t) => {
  const twoLines = (ink) => [box(0, 0, 540, 960, "0xD4B48C"), box(90, 578, 320, 44, PILL), box(90, 620, 130, 44, PILL), ...row(102, 591, 300, 18, ink), ...row(102, 633, 110, 18, ink)].join(",");
  assert.equal(captionNote(inReview(t, twoLines("0xF5F1E8"))), undefined);
  assert.match(inReview(t, twoLines("0xA84C5C")), /scene a, caption[^\n]*reads at [123]\.\d:1/);
});

test("a bare caption is read by its words, not by what is round them: felt, a card's shadow, a line of print", { skip }, (t) => {
  // Cream on green felt under a card (6:1) was noted at 1.2:1: the specks of the felt were most of the "ink".
  const felt = [box(0, 0, 540, 960, "0x4C5526"), "drawgrid=w=12:h=12:t=9:c=0x5E6833"];
  const shadow = Array.from({ length: 14 }, (_, i) => box(60, 570 + i * 3, 420, 3, `0x232B10@${(0.75 - i * 0.05).toFixed(2)}`));
  const under = (ink) => [...felt, ...shadow, ...row(50, 622, 240, 18, ink)].join(",");
  const print = (ink) => [...felt, ...row(50, 566, 400, 15, "0x7C8745"), ...row(50, 598, 240, 18, ink)].join(",");
  for (const wall of [under, print]) {
    assert.equal(captionNote(inReview(t, wall("0xFDF3DC"))), undefined);
    assert.match(inReview(t, wall("0x8A9455")), /scene a, caption[^\n]*reads at [12]\.\d:1/);
  }
});

test("where there are no words there is no note: a dotted wall, the edges of a phone", { skip }, (t) => {
  // Two adverts have their captions in another place; the wall and the phone were noted at 1.1:1.
  const dots = [box(0, 0, 540, 960, "0x262632"), "drawgrid=w=24:h=24:t=22:c=0x1B1B27"].join(",");
  const phone = [box(0, 0, 540, 960, "0x120F0C"), box(0, 0, 90, 960, "0x29160A"), box(115, 0, 6, 960, "0x1E1E21"), box(430, 0, 36, 960, "0x1E1E21"), box(442, 600, 12, 20, "0x120F0C"), box(466, 0, 74, 960, "0x29160A")].join(",");
  for (const wall of [dots, phone]) assert.equal(captionNote(inReview(t, wall)), undefined);
});

test("the caption is looked for where the project's own layout.ts puts it", { skip }, (t) => {
  // Here at 1400 on reels, y 700 in this small video; at the template's own place the picture has faint words.
  const files = { "src/layout.ts": "    const captionTop = (reels ? 1400 : 1470) * k;\n" };
  const sign = row(60, 598, 300, 18, "0x9A5A4C");
  const moved = (ink) => [box(0, 0, 540, 960, "0x7A4034"), ...sign, box(50, 697, 235, 44, "0x14110F"), ...row(62, 710, 200, 18, ink)].join(",");
  // The same place on a video for WhatsApp, whose number is the second one.
  const status = { "src/Root.tsx": '<Composition id="StoryVideo" width={540} height={960} defaultProps={{ platform: "whatsapp" as const }} />\n', "src/layout.ts": "    const captionTop = (reels ? 1176 : 1400) * k;\n" };
  for (const own of [files, status]) {
    assert.equal(captionNote(inReview(t, moved("0xF5F1E8"), { files: own })), undefined);
    assert.match(inReview(t, moved("0x3A332E"), { files: own }), /scene a, caption[^\n]*reads at 1\.\d:1/);
  }
  // And on a landscape one: at 700, y 350 here, with faint words at the template's 892.
  const wide = (ink) => [box(0, 0, 960, 540, "0x7A4034"), ...row(300, 451, 300, 17, "0x9A5A4C"), box(404, 346, 152, 37, "0x14110F"), ...row(414, 355, 132, 17, ink)];
  const layout = { "src/layout.ts": "      captionTop: 700 * k,\n" };
  assert.equal(captionNote(landscape(t, wide("0xF5F1E8"), layout)), undefined);
  assert.match(landscape(t, wide("0x3A332E"), layout), /scene a, caption[^\n]*reads at 1\.\d:1/);
});

test("a caption is measured while its page is on screen, not while it fades in or after it has left", { skip }, (t) => {
  // The middle word is short and its page still fades in (noted at 1.3:1), or it ends the page, which leaves
  // the screen 80 ms before the word is over.
  const says = (start, end) => "Most people watch with the sound off".split(" ").map((w, i) => ({ text: `${i ? " " : ""}${w}`, startMs: [0, 500, 1000, start, end, 2300, 2900][i], endMs: [500, 1000, start, end, 2300, 2900, 3500][i] }));
  const on = (ink, when) => row(62, 598, 210, 18, ink).map((b) => `${b}:enable='${when}'`).join(",");
  const fades = (ink) => [box(0, 0, 540, 960, PILL), on(ink, "not(between(t,1.55,1.75))"), on("0xA84C5C", "between(t,1.55,1.75)")].join(",");
  assert.equal(captionNote(inReview(t, fades("0xF5F1E8"), { captions: says(1500, 1650) })), undefined);
  assert.match(inReview(t, fades("0xA84C5C"), { captions: says(1500, 1650) }), /scene a, caption[^\n]*reads at [12]\.\d:1/);
  const leaves = [box(0, 0, 540, 960, PILL), on("0xA84C5C", "not(between(t,1.732,1.95))")].join(",");
  assert.match(inReview(t, leaves, { captions: says(1510, 1812) }), /scene a, caption[^\n]*reads at [12]\.\d:1/);
});

test("a sign in the picture beside the caption isn't the caption", { skip }, (t) => {
  const shop = [box(0, 0, 540, 960, PILL), box(330, 200, 210, 500, "0xD4B48C"), box(380, 600, 130, 50, "0xF1E3C8"), ...row(392, 616, 100, 18, "0xD9C7A6")];
  const beside = (ink) => [...shop, ...row(62, 598, 210, 18, ink)].join(",");
  assert.equal(captionNote(inReview(t, beside("0xF5F1E8"))), undefined);
  assert.match(inReview(t, beside("0xA84C5C")), /scene a, caption[^\n]*reads at [123]\.\d:1/);
});

test("words not yet spoken, dimmed too far, are noted beside bright ones", { skip }, (t) => {
  // Letters joined by a stroke, as Kurdish ones are, and nearly as tall as the line: such a word isn't a box
  // with its gaps for words.
  const round = (x, n, ink) => Array.from({ length: n }, (_, i) => [box(x + i * 20, 592, 14, 30, ink), box(x + 4 + i * 20, 600, 6, 14, "0x12131A")]).flat();
  const spoken = (dim) => [box(0, 0, 540, 960, "0x12131A"), ...round(50, 9, "0xFAFBFE"), box(50, 616, 174, 6, "0xFAFBFE"), ...round(240, 9, dim)].join(",");
  assert.match(inReview(t, spoken("0x55565D")), /scene a, caption[^\n]*reads at 2\.\d:1/);
  assert.equal(captionNote(inReview(t, spoken("0x9A9CA6"))), undefined);
});

test("a caption box so large that its colour is the most common one: the picture beside it isn't words", { skip }, (t) => {
  const large = (ink) => [box(0, 0, 540, 960, "0x96503C"), box(30, 572, 480, 96, PILL), ...row(50, 586, 430, 16, ink), ...row(50, 632, 380, 16, ink)].join(",");
  assert.equal(captionNote(inReview(t, large("0xF5F1E8"))), undefined);
  assert.match(inReview(t, large("0xA84C5C")), /scene a, caption[^\n]*reads at [123]\.\d:1/);
});

// --- the real videos (this PC only) -----------------------------------------------------------------
const runs = "C:/Users/mshmsh/Desktop/claude projects/My brain/Claude outputs/Design skills handoff files/.runs-video-2026-12-21";
const real = (name, video) => {
  test(`${name}'s real video has no caption note`, { skip }, (t) => {
    const file = `${runs}/${video}`;
    if (!existsSync(file)) return t.skip(`${file} is missing`);
    const src = join(dirname(dirname(file)), "src", "story");
    if (!existsSync(join(src, "voice.json"))) return t.skip(`${src} is missing`);
    const dir = scratch(t);
    mkdirSync(join(dir, "src", "story"), { recursive: true });
    for (const f of ["story.json", "voice.json"]) copyFileSync(join(src, f), join(dir, "src", "story", f));
    copyFileSync(join(dirname(src), "Root.tsx"), join(dir, "src", "Root.tsx")); // it says the platform: Reels
    const r = spawnSync(process.execPath, [join(scripts, "review-check.mjs"), file], { cwd: dir, encoding: "utf8", timeout: 600000 });
    assert.equal(captionNote(`${r.stdout}${r.stderr}`), undefined, `${r.stdout}${r.stderr}`);
  });
};
real("t3", "t3/work/out/pura-80th-v2-master.mp4");
real("d3", "d3/work/out/StoryVideo-v2-master.mp4");
