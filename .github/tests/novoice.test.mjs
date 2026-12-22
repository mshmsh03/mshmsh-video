// Tests for a video with no narration, timed by its music: make-timing.mjs writes the file the template and
// review-check read (src/story/voice.json), sync-story.mjs keeps each scene's `beats` (and any key it doesn't
// own) and reads a Beats column, and make-timing takes a phrase length (--every, in seconds) when `hf beats`
// finds no beat in calm music. Run from the repo root:
//   node --test .github/tests/*.test.mjs

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const skill = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "skills", "mshmsh-video");
const scripts = join(skill, "scripts");
const template = join(skill, "assets", "template", "src");

const scratch = (t) => {
  const dir = mkdtempSync(join(tmpdir(), "mshmsh-video-novoice-"));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  return dir;
};
const put = (root, path, text) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};
const json = (root, path) => JSON.parse(readFileSync(join(root, path), "utf8"));
const run = (dir, script, ...args) => {
  const r = spawnSync(process.execPath, [join(scripts, script), ...args], { cwd: dir, encoding: "utf8", timeout: 120000 });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
};

const ids = ["name", "weekly", "offer", "end"];
const beatsOf = [2, 3, 3, 1];
// A no-voice project: story.json with "beats" per scene and either a tempo or a phrase length.
const silent = (t, extra = { bpm: 60 }) => {
  const dir = scratch(t);
  put(dir, "src/Root.tsx", "<Composition id=\"StoryVideo\" width={1080} height={1920} />\n");
  put(dir, "src/story/story.json", JSON.stringify({
    voice: "none", fps: 30, transitionFrames: 15, ...extra,
    scenes: ids.map((id, i) => ({ id, text: "Fresh books every week", beats: beatsOf[i], enter: i ? "cut" : undefined })),
  }));
  return dir;
};
const frames = (voice) => voice.scenes.map((s) => [s.id, s.durationInFrames, s.startSeconds, s.overlap]);

// --- One place for the timing -----------------------------------------------------------------
test("make-timing writes src/story/voice.json by default, the file the template and review-check read", (t) => {
  const dir = silent(t);
  const r = run(dir, "make-timing.mjs");
  assert.equal(r.status, 0, r.out);
  assert.ok(existsSync(join(dir, "src/story/voice.json")), "src/story/voice.json is written");
  assert.ok(!existsSync(join(dir, "src/story/timing.json")), "no second timing file is left beside it");
  const voice = json(dir, "src/story/voice.json");
  assert.equal(voice.totalFrames, 9 * 30);
  assert.deepEqual(voice.scenes.map((s) => s.startSeconds), [0, 2, 5, 8]);
});

test("the template, review-check and render all read the file make-timing writes", (t) => {
  // The template's import.
  const imported = readFileSync(join(template, "story", "voice.ts"), "utf8").match(/import\s+\w+\s+from\s+"\.\/([\w-]+)\.json"/)?.[1];
  assert.equal(imported, "voice");
  // render.mjs runs review-check without --voice, so review-check's own default is what it reads.
  assert.ok(!/review-check\.mjs"[^\n]*--voice/.test(readFileSync(join(scripts, "render.mjs"), "utf8")), "render.mjs does not point review-check at another file");
  const dir = silent(t);
  assert.equal(run(dir, "make-timing.mjs").status, 0);
  // review-check with no --voice, as render runs it, must see make-timing's numbers: the last scene is
  // 1 beat = 1.0 s, and review-check says how long the ending holds from the timings it read.
  const out = run(dir, "review-check.mjs").out;
  assert.ok(!/voice\.json · missing/.test(out), out);
  assert.match(out, /scene end · the ending holds 1\.0 s/, out);
  // and the file the template imports is the one review-check read
  const scenes = json(dir, `src/story/${imported}.json`).scenes;
  assert.equal(scenes.at(-1).durationInFrames, 30);
});

test("--out still writes where it is told, and leaves voice.json alone", (t) => {
  const dir = silent(t);
  put(dir, "src/story/voice.json", JSON.stringify({ fps: 30, transitionFrames: 15, totalFrames: 1, scenes: [] }));
  const before = readFileSync(join(dir, "src/story/voice.json"), "utf8");
  const r = run(dir, "make-timing.mjs", "--out", "src/story/timing.json");
  assert.equal(r.status, 0, r.out);
  assert.equal(json(dir, "src/story/timing.json").scenes.length, 4);
  assert.equal(readFileSync(join(dir, "src/story/voice.json"), "utf8"), before);
});

test("an --out the person typed is written even over a voice.json (their choice)", (t) => {
  const dir = silent(t);
  put(dir, "src/story/voice.json", JSON.stringify({ fps: 30, scenes: [{ id: "name", voiceSeconds: 2, durationInFrames: 90 }] }));
  const r = run(dir, "make-timing.mjs", "--out", "src/story/voice.json");
  assert.equal(r.status, 0, r.out);
  assert.equal(json(dir, "src/story/voice.json").scenes.length, 4);
});

test("make-timing will not overwrite a voice.json that holds a real voice, and says how to go on", (t) => {
  const dir = silent(t);
  const real = JSON.stringify({ fps: 30, transitionFrames: 15, totalFrames: 90, scenes: [{ id: "name", src: "voice/name.wav", durationInFrames: 90, voiceFrom: 10, voiceSeconds: 2.1, startSeconds: 0, captions: [] }] });
  put(dir, "src/story/voice.json", real);
  const r = run(dir, "make-timing.mjs");
  assert.notEqual(r.status, 0);
  assert.match(r.out, /real voice/);
  assert.match(r.out, /--out/);
  assert.equal(readFileSync(join(dir, "src/story/voice.json"), "utf8"), real);
});

test("make-timing replaces its own earlier file and a draft voice.json", (t) => {
  const dir = silent(t);
  assert.equal(run(dir, "make-timing.mjs").status, 0);
  assert.equal(run(dir, "make-timing.mjs").status, 0, "its own file again");
  put(dir, "src/story/voice.json", JSON.stringify({ draft: true, fps: 30, transitionFrames: 15, totalFrames: 9, scenes: [{ id: "name", src: "x.wav", durationInFrames: 9, voiceFrom: 0, voiceSeconds: 0.3, startSeconds: 0, captions: [] }] }));
  assert.equal(run(dir, "make-timing.mjs").status, 0, "a draft");
  assert.equal(json(dir, "src/story/voice.json").scenes.length, 4);
});

// --- sync-story keeps the music timing --------------------------------------------------------
const board = (columns, rows) => [`| ${columns.join(" | ")} |`, `|${columns.map(() => "---").join("|")}|`, ...rows.map((r) => `| ${r.join(" | ")} |`), ""].join("\n");

test("sync-story keeps each scene's beats, and any other key it doesn't own", (t) => {
  const dir = silent(t);
  const story = json(dir, "src/story/story.json");
  story.scenes[1].pace = "slow";
  story.scenes[2].accent = "#b33";
  story.scenes[2].board = "an old note";
  writeFileSync(join(dir, "src/story/story.json"), JSON.stringify(story));
  put(dir, "STORYBOARD.md", board(["id", "Line"], ids.map((id) => [id, `Line of ${id}`])));
  const r = run(dir, "sync-story.mjs");
  assert.equal(r.status, 0, r.out);
  const after = json(dir, "src/story/story.json");
  assert.deepEqual(after.scenes.map((s) => s.beats), beatsOf);
  assert.equal(after.scenes[1].pace, "slow");
  assert.equal(after.scenes[2].accent, "#b33");
  assert.equal(after.scenes[2].board, "an old note", "no On screen column: the old note stays");
  assert.equal(after.scenes[0].text, "Line of name");
  assert.equal(after.bpm, 60);
});

test("with an On screen column the storyboard owns the note: a new one replaces it, an empty cell clears it", (t) => {
  const dir = silent(t);
  const story = json(dir, "src/story/story.json");
  story.scenes[0].board = "old note A";
  story.scenes[1].board = "old note B";
  writeFileSync(join(dir, "src/story/story.json"), JSON.stringify(story));
  put(dir, "STORYBOARD.md", board(["id", "Line", "On screen"], [["name", "A", "new note"], ["weekly", "B", ""]]));
  assert.equal(run(dir, "sync-story.mjs").status, 0);
  const after = json(dir, "src/story/story.json");
  assert.equal(after.scenes[0].board, "new note");
  assert.equal("board" in after.scenes[1], false);
});

test("sync-story reads a Beats column, keeps the old number where a cell is empty, and refuses a bad one", (t) => {
  const dir = silent(t);
  put(dir, "STORYBOARD.md", board(["id", "Line", "Beats"], [["name", "A", "4"], ["weekly", "B", ""], ["offer", "C", "2"], ["end", "D", "4"]]));
  const r = run(dir, "sync-story.mjs");
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(json(dir, "src/story/story.json").scenes.map((s) => s.beats), [4, 3, 2, 4]);
  for (const cell of ["two", "0", "2.5", "-1"]) {
    put(dir, "STORYBOARD.md", board(["id", "Line", "Beats"], [["name", "A", cell], ["weekly", "B", "3"]]));
    const bad = run(dir, "sync-story.mjs");
    assert.notEqual(bad.status, 0, cell);
    assert.match(bad.out, /Beats/, cell);
  }
});

test("a scene's beats survive a sync and then make-timing gives the same frames as before", (t) => {
  const dir = silent(t);
  assert.equal(run(dir, "make-timing.mjs").status, 0);
  const first = frames(json(dir, "src/story/voice.json"));
  put(dir, "STORYBOARD.md", board(["id", "Line"], ids.map((id) => [id, `Line of ${id}`])));
  assert.equal(run(dir, "sync-story.mjs").status, 0);
  assert.equal(run(dir, "make-timing.mjs").status, 0);
  assert.deepEqual(frames(json(dir, "src/story/voice.json")), first);
});

// --- A grid when hf beats finds none ----------------------------------------------------------
test("a phrase length of 4.0 s gives the same frames as 60 BPM, 4 beats a scene", (t) => {
  const four = [4, 4, 4, 4];
  const make = (extra, args = []) => {
    const dir = scratch(t);
    put(dir, "src/story/story.json", JSON.stringify({ voice: "none", fps: 30, transitionFrames: 15, ...extra, scenes: ids.map((id, i) => ({ id, text: "A line", beats: four[i] })) }));
    const r = run(dir, "make-timing.mjs", ...args);
    assert.equal(r.status, 0, r.out);
    return json(dir, "src/story/voice.json");
  };
  const bpm = make({ bpm: 60 });
  assert.equal(bpm.totalFrames, 16 * 30);
  const flag = make({}, ["--every", "4.0"]);
  const inStory = make({ every: 4 });
  assert.deepEqual(frames(flag), frames(bpm));
  assert.deepEqual(frames(inStory), frames(bpm));
  assert.equal(flag.totalFrames, bpm.totalFrames);
  assert.equal(flag.bpm, 60);
});

test("a phrase length that is not a whole number of frames a beat is rounded from each beat's index, not added up", (t) => {
  const dir = scratch(t);
  put(dir, "src/story/story.json", JSON.stringify({ voice: "none", fps: 30, scenes: ["a", "b", "c"].map((id) => ({ id, text: "Hi", beats: 1 })) }));
  assert.equal(run(dir, "make-timing.mjs", "--every", "3.5").status, 0);
  const voice = json(dir, "src/story/voice.json");
  // 3.5 s a phrase = 0.875 s a beat = 26.25 frames: frames 0, 26, 53 (52.5 rounds up), 79
  assert.deepEqual(voice.scenes.map((s) => s.durationInFrames - 15 * (s.id === "c" ? 0 : 1)), [26, 27, 26]);
  assert.equal(voice.totalFrames, 79);
});

test("--every beats a tempo in story.json, and a missing or bad grid says how to get one", (t) => {
  const dir = silent(t, { bpm: 120 });
  assert.equal(run(dir, "make-timing.mjs", "--every", "4").status, 0);
  assert.equal(json(dir, "src/story/voice.json").totalFrames, 9 * 30, "4 s a phrase = 60 BPM, not the story's 120");
  const none = silent(t, {});
  const r = run(none, "make-timing.mjs");
  assert.notEqual(r.status, 0);
  assert.match(r.out, /bpm/);
  assert.match(r.out, /--every/);
  // a story with both: the tempo is the measured one, so it stays
  const both = silent(t, { bpm: 120, every: 4 });
  assert.equal(run(both, "make-timing.mjs").status, 0);
  assert.equal(json(both, "src/story/voice.json").totalFrames, 9 * 15, "120 BPM = 15 frames a beat");
  for (const bad of ["0", "-4", "four"]) assert.notEqual(run(none, "make-timing.mjs", "--every", bad).status, 0, bad);
});

// --- The docs name what changed ----------------------------------------------------------------
test("the docs say where make-timing writes, the Beats column and the phrase length", (t) => {
  const read = (p) => readFileSync(join(skill, p), "utf8");
  const production = read("references/production.md");
  assert.ok(!/src\/story\/timing\.json/.test(production), "production.md no longer sends the reader to timing.json");
  assert.match(production, /--every/);
  assert.match(production, /calm/i);
  assert.match(read("references/storyboard-and-gates.md"), /Beats/);
  assert.match(read("SKILL.md"), /`beats`/);
  assert.match(read("references/toolbox.md"), /--every/);
});
