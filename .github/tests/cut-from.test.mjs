// Tests for cut-from.mjs: a second cut that starts later (or ends sooner)
// keeps the scene lengths and word times, counts its start times again from
// 0, copies the story folder only the first time, and refuses a scene it
// doesn't know. Run from the repo root:
//   node --test .github/tests/*.test.mjs

import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const SCRIPT = fileURLToPath(new URL("../../skills/mshmsh-video/scripts/cut-from.mjs", import.meta.url));

// A small narrated project: four scenes, a fade into b and d, a cut into c.
const project = (t) => {
  const root = mkdtempSync(join(tmpdir(), "mshmsh-video-cut-"));
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  mkdirSync(join(root, "src/story/scenes"), { recursive: true });
  const scene = (id, enter) => ({ id, text: `Line ${id}.`, enter });
  writeFileSync(
    join(root, "src/story/story.json"),
    JSON.stringify({
      fps: 30,
      transitionFrames: 15,
      music: { start: "a", gain: 0.5, duck: 0.6 },
      scenes: [scene("a", "fade"), scene("b", "fade"), scene("c", "cut"), scene("d", "fade")],
    }),
  );
  const timing = (id, durationInFrames, overlap, startSeconds) => ({
    id,
    src: `voice/${id}.wav`,
    durationInFrames,
    overlap,
    voiceFrom: 10,
    voiceSeconds: 2,
    startSeconds,
    captions: [{ text: "Line", startMs: 0, endMs: 400, timestampMs: 200, confidence: null }],
  });
  writeFileSync(
    join(root, "src/story/voice.json"),
    JSON.stringify({
      fps: 30,
      transitionFrames: 15,
      totalFrames: 90 + 120 + 60 + 150 - 15 - 15,
      scenes: [timing("a", 90, 0, 0), timing("b", 120, 15, 2.5), timing("c", 60, 0, 6.5), timing("d", 150, 15, 8)],
    }),
  );
  writeFileSync(join(root, "src/story/voice.ts"), "// the first cut's voice.ts\n");
  writeFileSync(join(root, "src/story/scenes/b.tsx"), "// scene b\n");
  return root;
};
const cut = (root, args) =>
  promisify(execFile)(process.execPath, [SCRIPT, ...args], { cwd: root }).then(
    (r) => ({ code: 0, out: r.stdout }),
    (e) => ({ code: e.code, out: `${e.stdout}${e.stderr}` }),
  );
const read = (root, path) => JSON.parse(readFileSync(join(root, path), "utf8"));

test("a cut from a later scene counts its times again from 0", async (t) => {
  const root = project(t);
  const r = await cut(root, ["b", "src/later"]);
  assert.equal(r.code, 0, r.out);
  assert.ok(existsSync(join(root, "src/later/voice.ts")), "the story folder was copied");
  assert.ok(existsSync(join(root, "src/later/scenes/b.tsx")), "with its subfolders");

  const story = read(root, "src/later/story.json");
  assert.deepEqual(story.scenes.map((s) => s.id), ["b", "c", "d"]);
  assert.equal(story.music.start, "b", "the music starts on the cut's first scene");
  assert.equal(story.music.gain, 0.5);

  const voice = read(root, "src/later/voice.json");
  assert.deepEqual(voice.scenes.map((s) => s.id), ["b", "c", "d"]);
  assert.equal(voice.scenes[0].overlap, 0, "nothing transitions into the first scene");
  assert.deepEqual(voice.scenes.map((s) => s.startSeconds), [0, 4, 5.5]);
  assert.equal(voice.totalFrames, 120 + 60 + 150 - 15);
  assert.equal(voice.scenes[2].durationInFrames, 150, "scene lengths stay");
  assert.deepEqual(voice.scenes[1].captions, read(root, "src/story/voice.json").scenes[2].captions, "word times stay");
});

test("running it again rewrites only the cut's story.json and voice.json", async (t) => {
  const root = project(t);
  assert.equal((await cut(root, ["b", "src/later"])).code, 0);
  writeFileSync(join(root, "src/later/voice.ts"), "// changed in the cut\n");
  const r = await cut(root, ["c", "src/later", "--to", "c"]);
  assert.equal(r.code, 0, r.out);
  assert.equal(readFileSync(join(root, "src/later/voice.ts"), "utf8"), "// changed in the cut\n");
  const voice = read(root, "src/later/voice.json");
  assert.deepEqual(voice.scenes.map((s) => s.id), ["c"]);
  assert.equal(voice.totalFrames, 60);
});

test("an unknown scene, or an end before the start, is refused", async (t) => {
  const root = project(t);
  const unknown = await cut(root, ["intro", "src/later"]);
  assert.notEqual(unknown.code, 0);
  assert.match(unknown.out, /No scene "intro"/);
  assert.ok(!existsSync(join(root, "src/later")), "nothing is written");
  const backwards = await cut(root, ["c", "src/later", "--to", "a"]);
  assert.notEqual(backwards.code, 0);
  assert.match(backwards.out, /comes before/);
});
