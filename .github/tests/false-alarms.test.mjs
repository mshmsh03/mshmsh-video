// Tests for two false alarms of review-check.mjs found by the 2026-12-20 test round:
//   1. "frame 0: black or nearly empty" fired on a frame with one big number on a flat background;
//   2. "one word spans N s: a pause was matched to the wrong break" fired on every number, which
//      is spoken as several words ("three hundred and ten").
// Run from the repo root: node --test .github/tests/false-alarms.test.mjs
// The frame-0 tests need ffmpeg (CI installs it). The tests on the round's own videos are skipped
// with a message when those files are missing.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const scripts = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "skills", "mshmsh-video", "scripts");
const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0 && spawnSync("ffprobe", ["-version"]).status === 0;
const skip = !hasFfmpeg && "no ffmpeg";

const scratch = (t) => {
  const dir = mkdtempSync(join(tmpdir(), "mshmsh-video-alarms-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
};
const put = (root, path, text) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};
const review = (dir, ...args) => {
  const r = spawnSync(process.execPath, [join(scripts, "review-check.mjs"), ...args], { cwd: dir, encoding: "utf8", timeout: 180000 });
  return `${r.stdout}${r.stderr}`;
};

// A project whose voice.json holds exactly the captions given: [text, startMs, endMs] per word.
const withWords = (t, words) => {
  const dir = scratch(t);
  const fps = 30;
  const last = words[words.length - 1][2];
  const frames = Math.round((last / 1000 + 2) * fps);
  put(dir, "src/Root.tsx", "<Composition id=\"StoryVideo\" width={1080} height={1920} />\n");
  put(dir, "src/story/story.json", JSON.stringify({ voice: "edge:en-US-AriaNeural", scenes: [{ id: "one", text: words.map((w) => w[0]).join(" ") }] }));
  put(dir, "src/story/voice.json", JSON.stringify({
    fps, transitionFrames: 0, totalFrames: frames,
    scenes: [{
      id: "one", startSeconds: 0, durationInFrames: frames, voiceFrom: 0, voiceSeconds: last / 1000,
      captions: words.map(([text, startMs, endMs], i) => ({ text: `${i ? " " : ""}${text}`, startMs, endMs })),
    }],
  }));
  return dir;
};
// "In 1968, she ..." with one chosen word held for `held` ms.
const sentence = (word, held) => [["In", 0, 200], ["the", 200, 400], [word, 400, 400 + held], ["bakery", 400 + held, 900 + held], ["opened", 900 + held, 1400 + held]];
const spans = (out) => [...out.matchAll(/scene [^,\n]+, "([^"]+)" · one word spans ([\d.]+) s/g)].map((m) => `${m[1]} ${m[2]}`);

// --- 2. A number is spoken as several words -------------------------------------------------
test("numbers are allowed the time they are spoken in: 'three hundred and ten' is not one word held too long", (t) => {
  for (const [word, held] of [["310", 1350], ["150.", 1050], ["2019,", 1100], ["2025.", 1000], ["1968,", 1000], ["1968", 1150], ["230.", 1000], ["65.", 900]]) {
    const out = review(withWords(t, sentence(word, held)));
    assert.deepEqual(spans(out), [], `${word} held ${held} ms was flagged:\n${out}`);
  }
});

test("a number held far longer than it takes to say is still flagged, and so is a plain word held over a second", (t) => {
  for (const [word, held] of [["310", 2400], ["1968,", 2400], ["65.", 2000], ["7", 1600], ["Erbil,", 1100], ["bread", 1150], ["café.", 1300]]) {
    const out = review(withWords(t, sentence(word, held)));
    assert.equal(spans(out).length, 1, `${word} held ${held} ms was not flagged:\n${out}`);
  }
});

test("a number of 1 to 3 digits in Arabic-Indic or Persian digits is read the same way as one in ASCII", (t) => {
  assert.deepEqual(spans(review(withWords(t, sentence("٣١٠", 1350)))), []);
  assert.deepEqual(spans(review(withWords(t, sentence("۱۵۰.", 1050)))), []);
});

// The round's own builds: story.json and voice.json are copied (the folders are read only, and
// review-check writes out/review-check.md where it runs).
const round = "C:/Users/mshmsh/mshmsh-code-workspace/round-video/out/videos.txt";
const roundVideos = existsSync(round)
  ? readFileSync(round, "utf8").trim().split(/\r?\n/).map((l) => l.trim().split(/\s+/)).map(([name, ...path]) => ({ name, video: path.join(" ") }))
  : [];
const isNumber = (w) => /^[\d٠-٩۰-۹][\d٠-٩۰-۹,.:%]*$/u.test(w.replace(/[^\p{L}\p{N}.,:%]/gu, ""));

test("the round's four builds: no number is flagged as a word held too long", (t) => {
  if (!roundVideos.length) return t.skip(`${round} is missing`);
  for (const { name, video } of roundVideos) {
    const src = join(dirname(dirname(video)), "src", "story");
    if (!existsSync(join(src, "voice.json"))) { t.diagnostic(`${name}: ${src} is missing, skipped`); continue; }
    const dir = scratch(t);
    mkdirSync(join(dir, "src", "story"), { recursive: true });
    for (const f of ["story.json", "voice.json"]) copyFileSync(join(src, f), join(dir, "src", "story", f));
    const flagged = spans(review(dir)).filter((s) => isNumber(s.split(" ")[0]));
    assert.deepEqual(flagged, [], `${name}`);
  }
});

// --- 1. Frame 0 -------------------------------------------------------------------------------
const NAVY = "0x0b1530";
const W = 1080, H = 1920; // 2 073 600 px
// Each piece is a drawbox filter; the share of the frame it covers is in the name.
const ring = (t, color = "white") => `drawbox=x=300:y=700:w=480:h=420:t=${t}:c=${color}:replace=1`; // t=45 is 3.5%, t=70 is 5.1%
const frame0 = (dir, name, bg, ...filters) => {
  const file = join(dir, `${name}.mp4`);
  const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `color=c=${bg}:s=${W}x${H}:r=30:d=1`, ...(filters.length ? ["-vf", filters.join(",")] : []), "-pix_fmt", "yuv420p", "-c:v", "libx264", file], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return file;
};
const project = (t) => withWords(t, sentence("bread", 400));
const frame0Note = (out) => out.match(/P0[^\n]*frame 0[^\n]*/)?.[0];

test("a black frame, a flat colour frame, a frame with a 1 px speck, and one with only a small caption are called empty", { skip }, (t) => {
  const dir = project(t);
  const cases = {
    black: frame0(dir, "black", "black"),
    navy: frame0(dir, "navy", NAVY),
    speck: frame0(dir, "speck", NAVY, "drawbox=x=540:y=960:w=1:h=1:t=fill:c=white"),
    caption: frame0(dir, "caption", NAVY, "drawbox=x=290:y=1500:w=500:h=20:t=fill:c=white"), // 0.5%
    faint: frame0(dir, "faint", NAVY, ring(70, "0x1a2850")), // a big shape, hardly lighter than the background
    dim: frame0(dir, "dim", NAVY, ring(70, "0x505050")), // clearly there, but dark grey on navy
    cream: frame0(dir, "cream-flat", "0xf3ead8"), // a flat light frame
    glow: frame0(dir, "glow", NAVY, "geq=lum='34+30*X/1080':cb=128:cr=128", "drawbox=x=540:y=960:w=40:h=40:t=fill:c=white"), // a soft glow and a small square (0.08%): nothing on it
  };
  for (const [name, file] of Object.entries(cases)) {
    assert.ok(frame0Note(review(dir, file)), `${name} was not called empty`);
  }
});

test("one big bold number or word (3 to 6% of the frame) on a flat background is a good first frame", { skip }, (t) => {
  const dir = project(t);
  const cases = {
    "navy, 3.5%": frame0(dir, "n35", NAVY, ring(45)),
    "navy, 5.1%": frame0(dir, "n51", NAVY, ring(70)),
    "navy, orange ink": frame0(dir, "orange", NAVY, ring(70, "0xff7a1a")),
    "pure black, 3.5%": frame0(dir, "b35", "black", ring(45)),
    "cream, dark ink": frame0(dir, "cream", "0xf3ead8", ring(70, "0x222222")),
  };
  for (const [name, file] of Object.entries(cases)) {
    const out = review(dir, file);
    assert.equal(frame0Note(out), undefined, `${name} was called empty:\n${out}`);
  }
});

test("a face or a picture filling the frame is a good first frame too", { skip }, (t) => {
  const dir = project(t);
  const file = frame0(dir, "picture", NAVY, "geq=lum='128+100*sin(X/60)*sin(Y/90)':cb=128:cr=128");
  assert.equal(frame0Note(review(dir, file)), undefined);
});

// t1 and d2 are the two round builds whose first frame is one big number (the real frame 0 is copied
// out of the delivered file without re-encoding it).
for (const name of ["t1", "d2"]) {
  test(`${name}'s real frame 0 (one big number on a flat background) is not called empty`, { skip }, (t) => {
    const found = roundVideos.find((v) => v.name === name);
    if (!found || !existsSync(found.video)) return t.skip(`the round's ${name} video is missing`);
    const dir = project(t);
    const cut = join(dir, `${name}-first.mp4`);
    const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-i", found.video, "-t", "1", "-c:v", "copy", "-an", cut], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    const out = review(dir, cut);
    assert.equal(frame0Note(out), undefined, out);
  });
}
