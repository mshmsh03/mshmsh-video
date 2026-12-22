// Tests for two helpers that read src/story/voice.json:
//  - sync-story.mjs --seconds writes each scene's time on screen into the storyboard's Seconds column. A
//    scene's durationInFrames includes the transition into the next scene (the overlap), so 3 s on screen
//    was written as 3.5. The column now adds up to the video's length.
//  - stills.mjs review starts its first sheet at frame 0, the cover frame the apps show. It started at
//    frame 9 (0.3 s after the scene's incoming transition, which the first scene does not have). The list
//    of review frames is reviewFrames() in setup-lib.mjs, so it runs without rendering.
// No rendering. Run from the repo root:
//   node --test .github/tests/*.test.mjs

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const skill = join(root, "skills", "mshmsh-video");
const scripts = join(skill, "scripts");
const lib = await import(pathToFileURL(join(scripts, "setup-lib.mjs")).href);

const scratch = (t) => {
  const dir = mkdtempSync(join(tmpdir(), "mshmsh-video-sheets-"));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  return dir;
};
const put = (dir, path, text) => {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), text);
};
const read = (path) => readFileSync(path, "utf8");

// A voice.json the way make-timing / make-voice write it: scenes that overlap the next by `overlap` frames.
// `shape` is [id, durationInFrames, overlapIntoThisScene]; a start is the one before it plus its duration
// minus this scene's overlap, as make-voice computes it.
const voiceOf = (shape, extra = {}) => {
  let cursor = 0;
  const scenes = shape.map(([id, durationInFrames, overlap], i) => {
    cursor -= overlap;
    const scene = { id, src: null, durationInFrames, overlap, voiceFrom: 0, voiceSeconds: 0, startSeconds: cursor / 30, captions: [] };
    cursor += durationInFrames;
    return scene;
  });
  return { fps: 30, transitionFrames: 15, totalFrames: cursor, scenes, ...extra };
};
// s2's: five 3 s scenes at 30 fps with 15-frame transitions. Each scene but the last runs 105 frames (90 on
// screen + the 15 it shares with the next); the last runs 90. 450 frames, 15 s.
const S2 = [["name", 105, 0], ["weekly", 105, 15], ["offer", 105, 15], ["where", 105, 15], ["handle", 90, 15]];

const board = (ids) =>
  [
    "# Storyboard",
    "",
    "| # | id | Line (text) | On screen | Seconds |",
    "|---|----|-------------|-----------|---------|",
    ...ids.map((id, i) => `| ${i + 1} | ${id} | words | picture | 9.9 |`),
    "",
  ].join("\n");
// Runs sync-story --seconds on a made-up voice.json and returns the Seconds cells as the file has them.
const secondsColumn = (t, voice) => {
  const dir = scratch(t);
  put(dir, "STORYBOARD.md", board(voice.scenes.map((s) => s.id)));
  put(dir, "src/story/voice.json", JSON.stringify(voice));
  const r = spawnSync(process.execPath, [join(scripts, "sync-story.mjs"), "--seconds"], { cwd: dir, encoding: "utf8", timeout: 60000 });
  assert.equal(r.status, 0, `${r.stdout}${r.stderr}`);
  const cells = read(join(dir, "STORYBOARD.md"))
    .split(/\r?\n/)
    .filter((l) => /^\|\s*\d+\s*\|/.test(l))
    .map((l) => l.split("|").map((c) => c.trim()).filter(Boolean).pop());
  return cells;
};

// --- 1. The Seconds column --------------------------------------------------------------------
test("--seconds writes 3 for each 3 s scene of s2, not 3.5", (t) => {
  const cells = secondsColumn(t, voiceOf(S2));
  assert.deepEqual(cells.map(Number), [3, 3, 3, 3, 3], cells.join(" "));
});

test("the Seconds column adds up to the video's length, within one frame", (t) => {
  const voice = voiceOf(S2);
  const sum = secondsColumn(t, voice).reduce((a, c) => a + Number(c), 0);
  assert.ok(Math.abs(sum - voice.totalFrames / voice.fps) <= 1 / voice.fps, `sum ${sum} s, video ${voice.totalFrames / voice.fps} s`);
});

test("a scene before a hard cut keeps all its frames (the next scene shares none)", (t) => {
  // a 4 s scene, then a cut to a 2 s scene, then a 15-frame transition to a 3 s one: 90 + ... as make-voice writes it
  const voice = voiceOf([["a", 120, 0], ["b", 60 + 15, 0], ["c", 90, 15]]);
  // a: 120 frames, nothing overlaps its end; b: 75 - 15 shared with c = 60; c: 90 (the last).
  assert.deepEqual(secondsColumn(t, voice), ["4.0", "2.0", "3.0"]);
});

test("a scene's overlap falls back to transitionFrames when the file has no overlap field", (t) => {
  const voice = voiceOf(S2);
  for (const s of voice.scenes) delete s.overlap;
  assert.deepEqual(secondsColumn(t, voice).map(Number), [3, 3, 3, 3, 3]);
});

test("a voice.json with no transitions is written as before (one decimal, the scene's whole length)", (t) => {
  const none = voiceOf([["a", 120, 0], ["b", 105, 0], ["c", 90, 0]], { transitionFrames: 0 });
  assert.deepEqual(secondsColumn(t, none), ["4.0", "3.5", "3.0"]);
  // No overlap and no transitionFrames at all (a hand-made file) is no transition too, not NaN.
  const bare = voiceOf([["a", 120, 0], ["b", 105, 0]]);
  delete bare.transitionFrames;
  for (const s of bare.scenes) delete s.overlap;
  assert.deepEqual(secondsColumn(t, bare), ["4.0", "3.5"]);
});

// --- 2. The review frames ---------------------------------------------------------------------
const all = (frames) => [...frames.scenes, ...frames.seams];

test("overlapFrames: the first scene shares nothing, a cut shares nothing, others take overlap or transitionFrames", () => {
  const voice = { transitionFrames: 15, scenes: [{ id: "a" }, { id: "b", overlap: 0 }, { id: "c", overlap: 9 }, { id: "d" }] };
  assert.deepEqual([0, 1, 2, 3].map((i) => lib.overlapFrames(voice, i)), [0, 0, 9, 15]);
});

test("reviewFrames is a function that needs no rendering", () => {
  assert.equal(typeof lib.reviewFrames, "function");
});

test("the review sheet starts at frame 0 and keeps every other frame it had (s2)", () => {
  const f = lib.reviewFrames(voiceOf(S2));
  assert.deepEqual(f.scenes, [
    ["start:name", 0], ["mid:name", 53],
    ["start:weekly", 114], ["mid:weekly", 143],
    ["start:offer", 204], ["mid:offer", 233],
    ["start:where", 294], ["mid:where", 323],
    ["start:handle", 384], ["mid:handle", 405],
  ]);
  assert.deepEqual(f.seams, [
    ["name>weekly before", 88], ["name>weekly middle", 97], ["name>weekly after", 107],
    ["weekly>offer before", 178], ["weekly>offer middle", 187], ["weekly>offer after", 197],
    ["offer>where before", 268], ["offer>where middle", 277], ["offer>where after", 287],
    ["where>handle before", 358], ["where>handle middle", 367], ["where>handle after", 377],
  ]);
  assert.equal(all(f)[0][1], 0, "the very first frame of the review is frame 0");
});

test("only the first scene's start moves; later starts keep their 0.3 s after the transition", () => {
  const f = lib.reviewFrames(voiceOf(S2));
  const starts = f.scenes.filter(([label]) => label.startsWith("start:")).map(([, frame]) => frame);
  assert.deepEqual(starts.slice(1), [114, 204, 294, 384]);
  assert.equal(starts[0], 0);
});

test("a hard cut keeps its three frames, and a cut after scene 1 does not move frame 0", () => {
  const voice = voiceOf([["a", 90, 0], ["b", 90, 0], ["c", 105, 15]]); // a|cut|b, b>c fades
  const f = lib.reviewFrames(voice);
  // starts: a 0, b 90, c 165 (b's 90 frames less the 15 it shares with c)
  assert.deepEqual(f.scenes, [["start:a", 0], ["mid:a", 45], ["start:b", 99], ["mid:b", 135], ["start:c", 189], ["mid:c", 218]]);
  assert.deepEqual(f.seams, [
    ["a>b before cut", 89], ["a>b after cut", 90], ["a>b after cut +2", 92],
    ["b>c before", 163], ["b>c middle", 172], ["b>c after", 182],
  ]);
});

test("a one-scene video has its start at frame 0 and no seams", () => {
  const f = lib.reviewFrames(voiceOf([["only", 120, 0]]));
  assert.deepEqual(f, { scenes: [["start:only", 0], ["mid:only", 60]], seams: [] });
});

test("stills.mjs review --list prints the frames it would render, starting at 0, and renders nothing", (t) => {
  const dir = scratch(t);
  put(dir, "src/story/voice.json", JSON.stringify(voiceOf(S2)));
  put(dir, "out/stills/review/scenes/000.png", "an earlier sheet");
  const r = spawnSync(process.execPath, [join(scripts, "stills.mjs"), "StoryVideo", "review", "--list"], { cwd: dir, encoding: "utf8", timeout: 60000 });
  assert.equal(r.status, 0, `${r.stdout}${r.stderr}`);
  const printed = r.stdout.trim().split(/\r?\n/).map((l) => l.split(/\s{2,}/));
  const f = lib.reviewFrames(voiceOf(S2));
  assert.deepEqual(printed, [...f.scenes, ...f.seams].map(([label, frame]) => [label, String(frame)]));
  assert.deepEqual(printed[0], ["start:name", "0"]);
  assert.equal(read(join(dir, "out/stills/review/scenes/000.png")), "an earlier sheet", "an earlier sheet is left alone");
  assert.ok(!existsSync(join(dir, "out/stills-bundle")), "nothing is bundled or rendered");
});

test("single specs are unchanged: start:<scene> is still 0.3 s after its transition, also for the first scene", (t) => {
  const dir = scratch(t);
  put(dir, "src/story/voice.json", JSON.stringify(voiceOf(S2)));
  const r = spawnSync(process.execPath, [join(scripts, "stills.mjs"), "StoryVideo", "start:name", "start:weekly", "mid:weekly", "end:weekly", "--list"], { cwd: dir, encoding: "utf8", timeout: 60000 });
  assert.equal(r.status, 0, `${r.stdout}${r.stderr}`);
  assert.deepEqual(r.stdout.trim().split(/\r?\n/).map((l) => l.split(/\s{2,}/)), [["start:name", "9"], ["start:weekly", "114"], ["mid:weekly", "143"], ["end:weekly", "177"]]);
});

// --- 3. The docs say what the column and the sheet are ----------------------------------------
test("the docs say the Seconds column is the time on screen and the review sheet starts at frame 0", () => {
  const board = read(join(skill, "references", "storyboard-and-gates.md"));
  assert.match(board, /on screen/i);
  assert.match(board, /adds up to the video/i);
  const stills = read(join(scripts, "stills.mjs"));
  assert.match(stills, /frame 0/);
  assert.match(read(join(scripts, "sync-story.mjs")), /transition/);
});
