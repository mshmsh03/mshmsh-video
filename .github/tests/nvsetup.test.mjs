// Setup for a video with no narrator: setup-project.mjs must not run make-voice (it wrote silent
// public/voice/*.wav files and told the person to pick a voice), and must run make-timing only when
// story.json already has a grid (bpm or every) and beats. The decision is setupTiming() in setup-lib.mjs,
// so it is tested without the network. Run from the repo root:
//   node --test .github/tests/nvsetup.test.mjs

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import * as setup from "../../skills/mshmsh-video/scripts/setup-lib.mjs";

// Looked up by name, so a missing function fails its own tests and not the whole file.
const setupTiming = (...a) => setup.setupTiming(...a);

const SKILL = "skills/mshmsh-video";
const read = (path) => readFileSync(join(SKILL, path), "utf8").replace(/\r\n/g, "\n");

const scenes = (...beats) => beats.map((b, i) => ({ id: `s${i + 1}`, text: "Words", ...(b === undefined ? {} : { beats: b }) }));
const template = JSON.parse(read("assets/template/src/story/story.json"));
const flat = (plan) => JSON.stringify(plan.steps);

// Today's Next lines for a narrated video, word for word.
const NEXT_BOARD =
  "\nNext: npx remotion studio (the storyboard plays as an animatic), pick the voice by ear, then fill in src/story/scenes.tsx scene by scene.";
const NEXT_PLAIN =
  "\nNext: write src/story/story.json (or STORYBOARD.md, then node scripts/sync-story.mjs), node scripts/make-voice.mjs --draft, npx remotion studio, then fill in src/story/scenes.tsx.";

// --- 1. No narrator -----------------------------------------------------------------------------

test("no narrator, grid known (bpm and beats): make-timing runs, make-voice does not", () => {
  for (const fromBoard of [true, false]) {
    const plan = setupTiming({ voice: "none", bpm: 120, scenes: scenes(4, 8, 4) }, { narrated: false, fromBoard });
    assert.deepEqual(plan.steps, [["scripts/make-timing.mjs"]]);
    assert.doesNotMatch(flat(plan), /make-voice/);
  }
});

test("no narrator, a phrase length (every) and beats: make-timing runs", () => {
  const plan = setupTiming({ voice: "none", every: 4, scenes: scenes(1, 2) }, { narrated: false, fromBoard: true });
  assert.deepEqual(plan.steps, [["scripts/make-timing.mjs"]]);
});

test("no narrator, no grid yet: nothing runs and the plan says what to do", () => {
  for (const story of [
    { ...template, voice: "none" },
    { voice: "none", scenes: scenes(4, 4) },
    { voice: "none", bpm: 0, scenes: scenes(4, 4) },
    { voice: "none", bpm: "fast", scenes: scenes(4, 4) },
  ]) {
    const plan = setupTiming(story, { narrated: false, fromBoard: true });
    assert.deepEqual(plan.steps, [], JSON.stringify(story.bpm));
    assert.match(plan.note, /make-timing\.mjs/);
    assert.match(plan.note, /bpm|every/);
    assert.match(plan.note, /beats/);
  }
});

test("no narrator, a grid but a scene without whole beats: make-timing would stop, so it does not run", () => {
  for (const list of [scenes(4, undefined), scenes(4, 0), scenes(4, 2.5), scenes(4, "4"), []]) {
    const plan = setupTiming({ voice: "none", bpm: 100, scenes: list }, { narrated: false, fromBoard: true });
    assert.deepEqual(plan.steps, [], JSON.stringify(list));
  }
  assert.deepEqual(setupTiming({ voice: "none", bpm: 100 }, { narrated: false }).steps, []);
  assert.deepEqual(setupTiming(undefined, { narrated: false }).steps, []);
});

test("no narrator: the Next line names the music and make-timing, and has no voice in it", () => {
  const known = { voice: "none", bpm: 120, scenes: scenes(4, 4) };
  const unknown = { voice: "none", scenes: scenes(4, 4) };
  for (const story of [known, unknown]) {
    for (const fromBoard of [true, false]) {
      const { next } = setupTiming(story, { narrated: false, fromBoard });
      assert.match(next, /^\nNext: /);
      assert.match(next, /music/);
      assert.match(next, /make-timing\.mjs/);
      assert.match(next, /remotion studio/);
      assert.match(next, /scenes\.tsx/);
      assert.doesNotMatch(next, /voice/i, next);
    }
  }
  assert.match(setupTiming(unknown, { narrated: false, fromBoard: true }).next, /bpm|every/);
  assert.match(setupTiming(unknown, { narrated: false, fromBoard: false }).next, /story\.json/);
  assert.doesNotMatch(setupTiming(known, { narrated: false, fromBoard: true }).note ?? "", /./);
});

// --- 2. Narrated: as today ----------------------------------------------------------------------

test("narrated: make-voice --draft and today's Next lines, whatever the story holds", () => {
  const stories = [template, { ...template, bpm: 120, scenes: scenes(4, 4) }, { voice: "af_heart", scenes: [] }];
  for (const story of stories) {
    const board = setupTiming(story, { narrated: true, fromBoard: true });
    const plain = setupTiming(story, { narrated: true, fromBoard: false });
    assert.deepEqual(board.steps, [["scripts/make-voice.mjs", "--draft"]]);
    assert.deepEqual(plain.steps, [["scripts/make-voice.mjs", "--draft"]]);
    assert.equal(board.next, NEXT_BOARD);
    assert.equal(plain.next, NEXT_PLAIN);
    assert.equal(board.note, undefined);
  }
});

test("a call with no options is a narrated video", () => {
  assert.deepEqual(setupTiming(template).steps, [["scripts/make-voice.mjs", "--draft"]]);
  assert.equal(setupTiming(template).next, NEXT_PLAIN);
});

// --- 3. setup-project uses it; the docs say it ----------------------------------------------------

test("setup-project.mjs takes its timing step and Next line from setupTiming", () => {
  const source = read("scripts/setup-project.mjs");
  assert.match(source, /import \{[^}]*\bsetupTiming\b[^}]*\} from "\.\/setup-lib\.mjs"/);
  assert.match(source, /setupTiming\(/);
  assert.match(source, /setupTiming\([^\n]*\{ narrated: !NO_NARRATOR, fromBoard \}\)/);
  assert.doesNotMatch(source, /make-voice\.mjs/, "no make-voice call or text of its own: the plan holds it");
  assert.doesNotMatch(source, /pick the voice/);
  assert.match(source, /for \(const \[script, \.\.\.args\] of plan\.steps\) \{/);
  assert.match(source, /^log\(plan\.next\);$/m);
});

test("setup-project.mjs makes the plan from the story as it stands after the storyboard sync", () => {
  const source = read("scripts/setup-project.mjs");
  const sync = source.indexOf("sync-story.mjs");
  const plan = source.indexOf("setupTiming(");
  assert.ok(sync > 0 && plan > sync, "the plan reads story.json after sync-story filled the beats");
});

test("the docs say setup skips make-voice for a video with no narrator", () => {
  const production = read("references/production.md");
  assert.match(production, /setup-project\.mjs[^\n]*does not run `make-voice\.mjs`[^\n]*(?:writes no|no) voice files/);
  assert.match(production, /runs `make-timing\.mjs`[^\n]*(?:only|when)[^\n]*`bpm`|`bpm`[^\n]*`make-timing\.mjs`/);
  const toolbox = read("references/toolbox.md");
  const row = toolbox.split("\n").find((l) => l.startsWith("| `scripts/setup-project.mjs`")) ?? "";
  assert.match(row, /draft timings/);
  assert.match(row, /no narrator/);
  const skill = read("SKILL.md");
  assert.match(skill, /ends with draft timings[^\n]*no narrator/);
});

test("doctor.mjs sends a no-narrator project with no voice.json to make-timing, not make-voice", () => {
  const source = read("scripts/doctor.mjs");
  const line = source.split("\n").find((l) => l.includes('story.voice === "none"') && l.includes("voice.json")) ?? "";
  assert.match(line, /make-timing\.mjs/);
  assert.doesNotMatch(line, /make-voice/);
  assert.match(source, /make-voice\.mjs --draft \(estimated timings\)/, "a narrated project keeps its hint");
});
