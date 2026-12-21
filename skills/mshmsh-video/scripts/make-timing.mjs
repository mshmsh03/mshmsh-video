// Scene lengths from the music's beat grid, for a video with no narration
// (production.md, "No narration: the music is the clock"). Run from the
// project root:
//
//   node scripts/make-timing.mjs [--story src/story/story.json] [--out src/story/voice.json]
//     [--every <seconds>]
//
// story.json needs a whole number of "beats" per scene and a grid: "bpm" (from
// `hf beats`), or, when `hf beats` finds no beat (calm piano, pads), a phrase
// length: --every 4 on the command line, or "every": 4 in story.json (used
// when there is no "bpm"). It is the seconds one phrase lasts, and a phrase is
// 4 beats (a bar), so 4.0 s is 60 BPM. --every wins over a "bpm" in story.json.
// "fps" and "transitionFrames" default to 30 and 15. Trim the music so one of
// its beats falls on frame 0. Each scene starts exactly on its beat: every
// frame is computed from the beat's index, never by adding rounded beats,
// which drifts.
//
// It writes the same shape make-voice.mjs writes, with no voice, to
// src/story/voice.json: the file the template (story/voice.ts), review-check
// and stills.mjs already read, so the render sees these scene lengths with
// nothing to wire by hand. It won't overwrite a voice.json that holds a real
// voice (write elsewhere with --out). It warns when a scene is too short to
// read its "text" (0.5 s + 0.3 s a word).

import { existsSync, readFileSync, writeFileSync } from "node:fs";

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const storyPath = arg("story", "src/story/story.json");
const outPath = arg("out", "src/story/voice.json");

const story = JSON.parse(readFileSync(storyPath, "utf8"));
const fps = story.fps ?? 30;
const transitionFrames = story.transitionFrames ?? 15;
// The grid: --every, else bpm, else the story's "every".
const everyGiven = arg("every", story.bpm > 0 ? undefined : story.every);
const every = everyGiven === undefined ? undefined : Number(everyGiven);
if (every !== undefined && !(every > 0)) throw new Error(`"every" is the seconds one phrase lasts, like --every 4 (got ${JSON.stringify(everyGiven)})`);
if (every === undefined && !(story.bpm > 0)) {
  throw new Error(`${storyPath} needs "bpm" (hf beats <track> --json), or, when hf beats finds no beat, a phrase length: --every 4 (seconds a phrase lasts)`);
}
const bpm = every === undefined ? story.bpm : Number((240 / every).toFixed(4));
const framesPerBeat = (fps * 60) / bpm;
const frameAt = (beat) => Math.round(beat * framesPerBeat);

// Only its own earlier file or a draft is replaced, never a voice that was made.
if (!process.argv.includes("--out") && existsSync(outPath)) {
  let old = null;
  try {
    old = JSON.parse(readFileSync(outPath, "utf8"));
  } catch {}
  if (old && !old.draft && old.scenes?.some((s) => s.voiceSeconds > 0)) {
    throw new Error(`${outPath} holds a real voice (make-voice.mjs wrote it). Write the timing elsewhere with --out <file>, or delete that file first.`);
  }
}

let beat = 0;
const scenes = story.scenes.map((scene, i) => {
  if (!Number.isInteger(scene.beats) || scene.beats < 1) {
    throw new Error(`Scene "${scene.id}" needs a whole number of "beats"`);
  }
  const start = frameAt(beat);
  const next = frameAt(beat + scene.beats);
  beat += scene.beats;
  // The scene overlaps the next one by the transition, so the next starts on
  // its beat; a next scene that enters on a hard cut ("enter": "cut") doesn't.
  const last = i === story.scenes.length - 1;
  const cutNext = !last && story.scenes[i + 1].enter === "cut";
  const words = (scene.text ?? "").split(/\s+/).filter(Boolean).length;
  const need = words ? 0.5 + 0.3 * words : 0;
  const shown = (next - start) / fps;
  console.log(
    `${scene.id}: beat ${beat - scene.beats}, ${scene.beats} beats, ${shown.toFixed(2)}s` +
      (words ? `, ${words} words need ${need.toFixed(1)}s${shown < need ? "  TOO SHORT" : ""}` : ""),
  );
  return {
    id: scene.id,
    src: null,
    durationInFrames: next - start + (last || cutNext ? 0 : transitionFrames),
    overlap: i === 0 || scene.enter === "cut" ? 0 : transitionFrames,
    voiceFrom: 0,
    voiceSeconds: 0,
    startSeconds: Number((start / fps).toFixed(4)),
    captions: [],
  };
});

const totalFrames = frameAt(beat);
writeFileSync(outPath, `${JSON.stringify({ fps, transitionFrames, bpm, totalFrames, scenes }, null, 2)}\n`);
console.log(`${scenes.length} scenes, ${beat} beats, ${(totalFrames / fps).toFixed(2)}s = ${totalFrames} frames -> ${outPath}`);
