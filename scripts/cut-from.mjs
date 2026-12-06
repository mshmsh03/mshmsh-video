// A second cut that keeps the same narration: the video from one scene to the
// end (or to --to <id>), for "start at 0:20" or "without the intro". It writes
// the cut's own story.json and voice.json, with every time counted again from
// 0; the voice files are shared, so nothing is spoken again. A cut that changes
// words, order or format follows updates.md, "A second cut in the same project".
// Run from the Remotion project root:
//
//   node scripts/cut-from.mjs <first scene id> <cut folder> [--to <last scene id>]
//     [--story src/story/story.json] [--voice src/story/voice.json]
//   node scripts/cut-from.mjs push src/nointro
//
// A cut folder that doesn't exist yet starts as a copy of the story folder (its
// scenes, components and voice.ts), so the cut's scenes can change without
// touching the first cut. Run it again after every make-voice of the first cut:
// it rewrites only the cut's story.json and voice.json.

import { cpSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, relative } from "node:path";

const argv = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  if (i < 0) return fallback;
  const value = argv[i + 1];
  argv.splice(i, 2);
  return value;
};
const storyPath = flag("story", "src/story/story.json");
const voicePath = flag("voice", "src/story/voice.json");
const last = flag("to", null);
const [first, dir] = argv;
const fail = (message) => {
  console.error(message);
  process.exit(1);
};
if (!first || !dir) fail("Usage: node scripts/cut-from.mjs <first scene id> <cut folder> [--to <last scene id>]");

const readJson = (path) => {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    return fail(`Can't read ${path}: ${error.message}`);
  }
};
const story = readJson(storyPath);
const voice = readJson(voicePath);
const ids = story.scenes.map((s) => s.id);
const from = ids.indexOf(first);
const to = last ? ids.indexOf(last) : ids.length - 1;
if (from < 0) fail(`No scene "${first}" in ${storyPath} (scenes: ${ids.join(", ")})`);
if (to < 0) fail(`No scene "${last}" in ${storyPath} (scenes: ${ids.join(", ")})`);
if (to < from) fail(`"${last}" comes before "${first}"`);
const kept = new Set(ids.slice(from, to + 1));
const missing = [...kept].filter((id) => !voice.scenes.some((s) => s.id === id));
if (missing.length) fail(`${voicePath} has no timings for ${missing.join(", ")}: run make-voice first`);

const source = dirname(storyPath);
if (!existsSync(dir)) {
  cpSync(source, dir, { recursive: true });
  console.log(`${dir}: a copy of ${source}/ to start from`);
}

// The music starts on the cut's first scene when its start scene was cut.
const music = story.music ? { ...story.music } : undefined;
if (music?.start && !kept.has(music.start)) music.start = first;
const cutStory = { ...story, ...(music ? { music } : {}), scenes: story.scenes.slice(from, to + 1) };
writeFileSync(`${dir}/${basename(storyPath)}`, `${JSON.stringify(cutStory, null, 2)}\n`);

// The same scene lengths and word times; only the start times move, and the
// first scene has no transition into it.
let cursor = 0;
const scenes = voice.scenes
  .filter((s) => kept.has(s.id))
  .map((s, index) => {
    const overlap = index === 0 ? 0 : (s.overlap ?? 0);
    cursor -= overlap;
    const scene = { ...s, overlap, startSeconds: Number((cursor / voice.fps).toFixed(3)) };
    cursor += s.durationInFrames;
    return scene;
  });
writeFileSync(`${dir}/${basename(voicePath)}`, `${JSON.stringify({ ...voice, totalFrames: cursor, scenes }, null, 2)}\n`);

const name = basename(dir);
const pascal = name.replace(/(^|[^a-zA-Z0-9]+)([a-zA-Z0-9])/g, (_, __, c) => c.toUpperCase());
const importDir = `./${relative("src", dir).split("\\").join("/")}`;
console.log(`${dir}: ${scenes.length} scenes, "${first}" to "${scenes.at(-1).id}", ${(cursor / voice.fps).toFixed(2)} s (${cursor} frames)${voice.draft ? ", DRAFT timings" : ""}`);
console.log(`
Next:
1. Register it in src/Root.tsx (once):
     import { StoryVideo as ${pascal}Video } from "${importDir}/StoryVideo";
     import { STORY_VOICE as ${pascal.toUpperCase()}_VOICE } from "${importDir}/voice";
     <Composition id="${pascal}" component={${pascal}Video} durationInFrames={${pascal.toUpperCase()}_VOICE.totalFrames}
       fps={${pascal.toUpperCase()}_VOICE.fps} width={...} height={...} defaultProps={{ platform: ... }} />
2. Look at its frame 0, now the first frame and the thumbnail: a scene that
   animates in from the one before (a whip, a carried title) needs a settled
   start in ${dir}/.
3. node scripts/render.mjs ${pascal} --name ${name} --no-check, then check it with its own files:
     node scripts/review-check.mjs out/${name}-v1.mp4 --story ${dir}/${basename(storyPath)} --voice ${dir}/${basename(voicePath)}`);
