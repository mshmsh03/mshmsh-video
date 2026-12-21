// Writes src/story/story.json's scenes from STORYBOARD.md, so the approved
// storyboard is the one place the words live: each row's id, its line (the
// captions' `text`) and its "On screen" note (the placeholder's `board`).
// Settings already in story.json survive: the voice and speed, and everything
// on a scene it doesn't write itself (`say`, `lead`, `hold`, `enter`,
// `silence`, `beats`, and any key you added), matched by id. Run it after
// every storyboard change, then make-voice (or make-timing, with no voice).
// From the project root:
//
//   node scripts/sync-story.mjs [--storyboard STORYBOARD.md] [--story src/story/story.json] [--fresh]
//
// --fresh drops the scenes already in story.json (setup-project uses it to
// replace the template's sample story). An optional "Enter" or "Transition"
// column sets `enter` (fade, slide, wipe, cut); an optional "Beats" column
// sets `beats`, the whole number of beats a scene lasts when the music is the
// clock (make-timing.mjs). An empty cell keeps the number already in story.json.
//
//   node scripts/sync-story.mjs --seconds
//
// goes the other way after make-voice: fills the storyboard's "Seconds" column
// with each scene's real time on screen from voice.json (make-timing writes
// it too), and changes nothing else. A scene's length in voice.json includes
// the transition it shares with the next scene; the column leaves that out, so
// the scenes add up to the video's length: five 3 s scenes with 0.5 s
// transitions read 3.0 each, 15.0 in all. Each is rounded to 0.1 s.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { musicStartMissing, musicStartScene, onScreenFrames } from "./setup-lib.mjs";

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const BOARD = arg("storyboard", "STORYBOARD.md");
const STORY = arg("story", "src/story/story.json");
const FRESH = process.argv.includes("--fresh");

const SECONDS = process.argv.includes("--seconds");
const cells = (line) =>
  line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());
const lines = readFileSync(BOARD, "utf8").split(/\r?\n/);
const headerAt = lines.findIndex((l) => /^\s*\|/.test(l) && /\bid\b/i.test(l) && /\bline\b|\btext\b/i.test(l));
if (headerAt < 0) throw new Error(`${BOARD} has no table with an "id" and a "Line" column`);
const header = cells(lines[headerAt]).map((h) => h.toLowerCase());
const col = (...names) => header.findIndex((h) => names.some((n) => h.startsWith(n)));
const ID = col("id");
const LINE = col("line", "text");
const ONSCREEN = col("on screen", "visual", "picture");
const ENTER = col("enter", "transition");
const BEATS = col("beats");

if (SECONDS) {
  const voice = JSON.parse(readFileSync(arg("voice", "src/story/voice.json"), "utf8"));
  const SEC = col("seconds");
  if (SEC < 0) throw new Error(`${BOARD} has no "Seconds" column`);
  // The time each scene is on screen as the viewer counts it: its length less the transition it shares
  // with the next scene, so the column adds up to the video's length (setup-lib.mjs, onScreenFrames).
  const length = Object.fromEntries(voice.scenes.map((sc, i) => [sc.id, (onScreenFrames(voice, i) / voice.fps).toFixed(1)]));
  let filled = 0;
  for (let i = headerAt + 2; i < lines.length && /^\s*\|/.test(lines[i]); i++) {
    const c = cells(lines[i]);
    const id = c[ID]?.replace(/[`"]/g, "");
    if (!(id in length)) continue;
    while (c.length <= SEC) c.push("");
    c[SEC] = length[id];
    lines[i] = `| ${c.join(" | ")} |`;
    filled++;
  }
  writeFileSync(BOARD, lines.join("\n"));
  console.log(`Filled ${filled} scene lengths in ${BOARD}${voice.draft ? " (draft timings: run again after the real voice)" : ""}.`);
  process.exit(0);
}

const unquote = (s) => s.replace(/^["“”'`]+|["“”'`]+$/g, "").replace(/\\\|/g, "|").trim();
const rows = [];
for (const line of lines.slice(headerAt + 1)) {
  if (!/^\s*\|/.test(line)) break;
  if (/^\s*\|[\s:|-]+\|?\s*$/.test(line)) continue; // the |---|---| row
  const c = cells(line);
  const id = unquote(c[ID] ?? "");
  const text = unquote(c[LINE] ?? "");
  if (!id || !text) continue;
  const beatsText = BEATS >= 0 ? unquote(c[BEATS] ?? "") : "";
  if (beatsText && !/^[1-9]\d*$/.test(beatsText)) throw new Error(`Scene "${id}": the Beats cell must be a whole number of beats, like 4 (got "${beatsText}")`);
  rows.push({ id, text, board: ONSCREEN >= 0 ? unquote(c[ONSCREEN] ?? "") : undefined, enter: ENTER >= 0 ? unquote(c[ENTER] ?? "").toLowerCase() : undefined, beats: beatsText ? Number(beatsText) : undefined });
}
if (!rows.length) throw new Error(`No rows with an id and a line in ${BOARD}`);
const dupes = rows.map((r) => r.id).filter((id, i, all) => all.indexOf(id) !== i);
if (dupes.length) throw new Error(`Scene ids must be unique: ${[...new Set(dupes)].join(", ")}`);

const story = existsSync(STORY)
  ? JSON.parse(readFileSync(STORY, "utf8"))
  : { voice: "af_heart", speed: 1.0, fps: 30, transitionFrames: 15, leadIn: 0.35, tail: 0.45, scenes: [] };
const before = FRESH ? [] : story.scenes ?? [];
story.scenes = rows.map((row, i) => {
  const old = before.find((s) => s.id === row.id) ?? {};
  // The row owns the id and the line; every other key the scene had stays.
  const { id: _id, text: _text, ...rest } = old;
  const scene = { id: row.id, text: row.text, ...rest };
  if (row.beats) scene.beats = row.beats;
  if (scene.hold === undefined) scene.hold = i === rows.length - 1 ? 2.2 : 0.6;
  if (row.enter && ["fade", "slide", "wipe", "cut"].includes(row.enter)) scene.enter = row.enter;
  // With an "On screen" column the storyboard owns the note, empty cells too; without one the old note stays.
  if (ONSCREEN >= 0) {
    if (row.board) scene.board = row.board;
    else delete scene.board;
  }
  return scene;
});
const dropped = before.filter((s) => !rows.some((r) => r.id === s.id)).map((s) => s.id);
writeFileSync(STORY, `${JSON.stringify(story, null, 2)}\n`);

// A music.start that names no scene (the template's sample says "beginning") is left as it is: the
// video starts the music on the first scene, and this line says so.
const musicStart = musicStartScene(story.music?.start, story.scenes.map((s) => s.id));
if (musicStart.missing) {
  console.log(`${musicStartMissing(musicStart.missing, musicStart.id)}. To start it on another scene, set "music": { "start": "<scene id>" } in ${STORY}.`);
}

const words = (t) => t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
let total = 0;
for (const s of story.scenes) {
  const n = words(s.say ?? s.text);
  total += n;
  console.log(`${s.id}: ${n} words${n > 26 ? "  (over 26: split it)" : n > 19 ? "  (over 19)" : ""}`);
}
console.log(`${story.scenes.length} scenes, ${total} words, about ${Math.round(total / 2.2)} s of voice${dropped.length ? `; removed: ${dropped.join(", ")}` : ""}`);
if (!process.argv.includes("--quiet")) console.log(`Wrote ${STORY}. Next: node scripts/make-voice.mjs${existsSync("src/story/voice.json") && JSON.parse(readFileSync("src/story/voice.json", "utf8")).draft ? " --draft" : ""}`);
