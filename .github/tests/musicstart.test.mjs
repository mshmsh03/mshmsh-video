// Tests for story.json's music.start: a scene id that names no scene (the template's sample says
// "beginning", and a new storyboard replaces the sample scenes) is never silent. sync-story.mjs and
// review-check.mjs say it in one line, and the render (story/text.ts) and review-check fall back to the
// same place on purpose: the first scene. A start that names a real scene behaves as before. Run from
// the repo root:
//   node --test .github/tests/*.test.mjs

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const skill = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "skills", "mshmsh-video");
const scripts = join(skill, "scripts");
const template = join(skill, "assets", "template", "src");

const scratch = (t) => {
  const dir = mkdtempSync(join(tmpdir(), "mshmsh-video-musicstart-"));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  return dir;
};
const put = (root, path, text) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};
const run = (dir, script, ...args) => {
  const r = spawnSync(process.execPath, [join(scripts, script), ...args], { cwd: dir, encoding: "utf8", timeout: 120000 });
  return `${r.stdout}${r.stderr}`;
};

const STORYBOARD = [
  "| id | Line | On screen |",
  "|---|---|---|",
  "| hook | Nobody told me it would be this easy. | A phone, close up |",
  "| middle | Then I tried it myself. | The first try |",
  "| end | And that is all it took. | The result |",
  "",
].join("\n");

// A project with the template's sample story.json settings and a new storyboard.
const synced = (t, music) => {
  const dir = scratch(t);
  put(dir, "STORYBOARD.md", STORYBOARD);
  put(dir, "src/story/story.json", JSON.stringify({ voice: "af_heart", fps: 30, ...(music ? { music } : {}), scenes: [{ id: "freeze", text: "Old." }, { id: "beginning", text: "Old two." }] }));
  return dir;
};
const musicOf = (dir) => JSON.parse(readFileSync(join(dir, "src/story/story.json"), "utf8")).music;

// A project as make-voice.mjs leaves it, with music settings.
const reviewed = (t, music) => {
  const dir = scratch(t);
  const fps = 30;
  const ids = ["hook", "middle", "end"];
  put(dir, "src/Root.tsx", "<Composition id=\"StoryVideo\" width={1080} height={1920} />\n");
  put(dir, "src/story/story.json", JSON.stringify({ voice: "edge:en-US-AriaNeural", music, scenes: ids.map((id) => ({ id, text: "Hello there my friends." })) }));
  put(dir, "src/story/voice.json", JSON.stringify({
    fps, transitionFrames: 0, totalFrames: 3 * 150,
    scenes: ids.map((id, i) => ({
      id, startSeconds: i * 5, durationInFrames: 150, voiceFrom: 0, voiceSeconds: 3,
      captions: "Hello there my friends.".split(" ").map((w, j) => ({ text: `${j ? " " : ""}${w}`, startMs: j * 500, endMs: j * 500 + 450 })),
    })),
  }));
  return dir;
};
const musicNotes = (out) => out.split(/\r?\n/).filter((l) => /music\.start/.test(l));

test("sync-story says when music.start names no scene, and what the music will do", (t) => {
  const dir = synced(t, { start: "beginning", gain: 0.5, duck: 0.6 });
  const out = run(dir, "sync-story.mjs", "--fresh");
  const lines = musicNotes(out);
  assert.equal(lines.length, 1, `one line about music.start, got:\n${out}`);
  assert.match(lines[0], /"beginning"/, "names the id that is missing");
  assert.match(lines[0], /"hook"/, "names the scene the music starts on instead");
  assert.match(lines[0], /first scene/);
});

test("sync-story leaves story.json's music settings alone when it warns", (t) => {
  const dir = synced(t, { start: "beginning", gain: 0.5, duck: 0.6 });
  run(dir, "sync-story.mjs", "--fresh");
  assert.deepEqual(musicOf(dir), { start: "beginning", gain: 0.5, duck: 0.6 });
});

test("sync-story says nothing about music.start when it names a real scene, or is left out", (t) => {
  const real = synced(t, { start: "middle", gain: 0.5, duck: 0.6 });
  assert.deepEqual(musicNotes(run(real, "sync-story.mjs", "--fresh")), []);
  assert.deepEqual(musicOf(real), { start: "middle", gain: 0.5, duck: 0.6 });
  const none = synced(t, { gain: 0.5, duck: 0.6 });
  assert.deepEqual(musicNotes(run(none, "sync-story.mjs", "--fresh")), []);
  const noMusic = synced(t, undefined);
  assert.deepEqual(musicNotes(run(noMusic, "sync-story.mjs", "--fresh")), []);
});

test("sync-story without --fresh says nothing when the storyboard still has the start scene", (t) => {
  // "beginning" is still in the story's scenes after a re-sync that keeps it: no warning.
  const dir = synced(t, { start: "beginning" });
  put(dir, "STORYBOARD.md", STORYBOARD.replace("| middle |", "| beginning |"));
  assert.deepEqual(musicNotes(run(dir, "sync-story.mjs")), []);
});

test("sync-story --quiet, the way setup-project runs it, still says it", (t) => {
  const dir = synced(t, { start: "beginning" });
  assert.equal(musicNotes(run(dir, "sync-story.mjs", "--fresh", "--quiet")).length, 1);
});

test("review-check notes a music.start that names no scene, and says where the music starts instead", (t) => {
  const dir = reviewed(t, { start: "beginning", gain: 0.5, duck: 0.6 });
  const lines = musicNotes(run(dir, "review-check.mjs"));
  assert.equal(lines.length, 1, `one note about music.start, got ${lines.length}`);
  assert.match(lines[0], /"beginning"/);
  assert.match(lines[0], /"hook"/);
  assert.match(lines[0], /first scene/);
});

test("review-check has no note about music.start when it names a real scene or is left out", (t) => {
  assert.deepEqual(musicNotes(run(reviewed(t, { start: "end" }), "review-check.mjs")), []);
  assert.deepEqual(musicNotes(run(reviewed(t, { gain: 0.5 }), "review-check.mjs")), []);
  assert.deepEqual(musicNotes(run(reviewed(t, undefined), "review-check.mjs")), []);
});

// The render (story/text.ts, loaded the way captions.test.mjs loads it) and the scripts (setup-lib.mjs)
// must pick the same scene, and so the same second, for every start.
const loadRender = async (t) => {
  const dir = scratch(t);
  writeFileSync(join(dir, "text.ts"), readFileSync(join(template, "story", "text.ts"), "utf8"));
  return import(pathToFileURL(join(dir, "text.ts")).href);
};

test("the render and the scripts start the music on the same scene, for a missing start too", async (t) => {
  const render = await loadRender(t);
  const lib = await import(pathToFileURL(join(scripts, "setup-lib.mjs")).href);
  assert.equal(typeof render.musicStartId, "function", "story/text.ts has no musicStartId");
  assert.equal(typeof lib.musicStartScene, "function", "setup-lib.mjs has no musicStartScene");
  const ids = ["hook", "middle", "end"];
  const startSeconds = { hook: 0, middle: 5, end: 10 };
  for (const start of ["hook", "middle", "end", "beginning", "", undefined, "Hook", " middle"]) {
    const fromRender = render.musicStartId(start, ids);
    const fromScripts = lib.musicStartScene(start, ids).id;
    assert.equal(fromRender, fromScripts, `start ${JSON.stringify(start)}: render ${fromRender}, scripts ${fromScripts}`);
    assert.ok(fromRender in startSeconds);
  }
  assert.equal(startSeconds[render.musicStartId("beginning", ids)], 0, "a missing start means frame 0, the first scene");
  assert.equal(startSeconds[render.musicStartId("middle", ids)], 5, "a real start is where it was");
  assert.equal(lib.musicStartScene("beginning", ids).missing, "beginning");
  assert.equal(lib.musicStartScene("middle", ids).missing, undefined);
  assert.equal(lib.musicStartScene(undefined, ids).missing, undefined);
});

test("StoryVideo.tsx and review-check both take the music's start from those functions", () => {
  const video = readFileSync(join(template, "story", "StoryVideo.tsx"), "utf8");
  assert.ok(/musicStartId\(/.test(video), "StoryVideo.tsx doesn't use musicStartId");
  assert.ok(!/cfg\.start \? startFrame\(cfg\.start\) : 0/.test(video), "StoryVideo.tsx still starts at frame 0 for an unknown id");
  const check = readFileSync(join(scripts, "review-check.mjs"), "utf8");
  assert.ok(/musicStartScene\(/.test(check), "review-check.mjs doesn't use musicStartScene");
});
