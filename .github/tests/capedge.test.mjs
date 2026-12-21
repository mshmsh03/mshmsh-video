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
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
};
const put = (root, path, text) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};
const captionNote = (out) => out.match(/[^\n]*caption[^\n]*reads at[^\n]*/)?.[0];

// A 540x960 project with one narrated scene of 7 words, and a 4 s video drawn with ffmpeg filters.
const inReview = (t, draw) => {
  const dir = scratch(t);
  put(dir, "src/Root.tsx", '<Composition id="StoryVideo" width={540} height={960} defaultProps={{ platform: "reels" as const }} />\n');
  const text = "Most people watch with the sound off";
  put(dir, "src/story/story.json", JSON.stringify({ scenes: [{ id: "a", text }] }));
  const captions = text.split(" ").map((w, i) => ({ text: `${i ? " " : ""}${w}`, startMs: i * 500, endMs: i * 500 + 500 }));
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
const photo = [box(0, 0, 540, 960, MUSTARD), box(60, 250, 420, 440, "0xFFF8E8"), box(68, 258, 404, 424, "0xD4B48C")];
const pill = (ink) => [box(50, 585, 235, 44, PILL), box(62, 598, 210, 18, ink)];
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
  const bare = (ink) => [box(0, 0, 540, 960, MUSTARD), box(50, 598, 300, 18, ink)].join(",");
  assert.match(inReview(t, bare("0xF5F1E8")), /scene a, caption[^\n]*reads at [12]\.\d:1/);
  // The photo fills most of the band, and the words are bare on it: tan under cream.
  const bareOnPhoto = [...photo, box(100, 598, 300, 18, "0xF5F1E8")].join(",");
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
  const redFrame = (ink) => [box(0, 0, 540, 960, PILL), box(60, 250, 420, 440, "0xFFF8E8"), box(68, 258, 404, 424, "0xD4B48C"), ...pill(ink).slice(1)].join(",");
  assert.equal(captionNote(inReview(t, redFrame("0xF5F1E8"))), undefined);
  assert.match(inReview(t, redFrame("0xA84C5C")), /scene a, caption[^\n]*reads at [123]\.\d:1/);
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
