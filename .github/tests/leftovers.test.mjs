// What setup leaves behind in a project, found by a text-only Reel with no voice: the template's
// narrator in story.json, one font loaded three times in theme.ts, captions typed `never`, and
// a banned look the brief asked for. Run from the repo root:
//   node --test .github/tests/leftovers.test.mjs
// Set LEFTOVERS_NODE_MODULES to a project's node_modules (remotion, react, typescript) to also
// type-check the template with tsc.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import * as engines from "../../skills/mshmsh-video/scripts/voice-engines.mjs";
import * as setup from "../../skills/mshmsh-video/scripts/setup-lib.mjs";

// Looked up by name, so a missing function fails its own tests and not the whole file.
const { engineOf } = engines;
const noNarrator = (...a) => setup.noNarrator(...a);
const setupStory = (...a) => setup.setupStory(...a);
const uniqueFamilies = (...a) => setup.uniqueFamilies(...a);
const buildFontLoads = (...a) => setup.buildFontLoads(...a);

const SKILL = "skills/mshmsh-video";
const read = (path) => readFileSync(join(SKILL, path), "utf8").replace(/\r\n/g, "\n");
const scratch = (t) => {
  const dir = mkdtempSync(join(tmpdir(), "mshmsh-video-leftovers-"));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  return dir;
};

// --- 1. No narrator: no narrator's voice in story.json --------------------------------------

const templateStory = JSON.parse(read("assets/template/src/story/story.json"));

test("the template's own story.json still has its narrator", () => {
  assert.equal(templateStory.voice, "af_heart");
});

test("a no-narration design.md gives story.json no af_heart", () => {
  const story = setupStory(templateStory, { script: "latin", narrated: !noNarrator("- Narration: none, the five lines are titles\n") });
  assert.equal(story.voice, "none");
  assert.notEqual(story.voice, "af_heart");
  assert.deepEqual(story.scenes, templateStory.scenes);
});

test("a narrated brief still gets a voice", () => {
  const design = "- Captions: word-by-word, because it plays muted\n- Music: bed, because it is a promo\n";
  const brief = "- Voice and language: Free AI narrator, English\n";
  assert.equal(noNarrator(design, brief), false);
  assert.equal(setupStory(templateStory, { script: "latin", narrated: !noNarrator(design, brief) }).voice, "af_heart");
});

test("a Sorani narrated video keeps its voice and gets right to left", () => {
  const story = setupStory(templateStory, { script: "sorani", narrated: true });
  assert.equal(story.voice, "af_heart");
  assert.equal(story.direction, "rtl");
});

test("no narrator and Sorani: both are written", () => {
  const story = setupStory(templateStory, { script: "sorani", narrated: false });
  assert.equal(story.voice, "none");
  assert.equal(story.direction, "rtl");
});

test("how a video says it has no narrator", () => {
  // design.md lines, the brief's recap line, and design.md's own words (the test build's).
  assert.equal(noNarrator("- Voice: none\n"), true);
  assert.equal(noNarrator("- Narration: no narrator, music sets the pace\n"), true);
  assert.equal(noNarrator("# Design\n- Goal: x\n", "- Voice and language: No narration (captions and music only), Sorani\n"), true);
  assert.equal(noNarrator("- Captions: none, because there is no voice: the five lines are the titles\n"), true);
  assert.equal(noNarrator("- Music: bed, because a video without narration would be silent\n"), true);
});

test("words that only look like no narrator", () => {
  // An options line in a brief isn't a choice; "no voice cloning" is a rule about narrators.
  assert.equal(noNarrator("- Never: no voice cloning of the client\n- Voice: Kokoro af_heart\n"), false);
  assert.equal(noNarrator("- Never: no voice cloning of the client\n"), false);
  assert.equal(noNarrator("", "- Voice and language: My own voice, English\n"), false);
  assert.equal(noNarrator("", "- Voice and language: Nova, English\n"), false);
  // The brief's free text, or its option list, naming "no narration" is not the pick.
  assert.equal(noNarrator("", "Voice options were: free AI narrator / no narration / my own voice\n- Style: promo\n"), false);
  assert.equal(noNarrator("", ""), false);
  assert.equal(noNarrator(undefined, undefined), false);
});

test("an explicit Voice line beats a stray phrase", () => {
  assert.equal(noNarrator("- Voice: Free AI narrator\n- Never: no voice-over on the end card\n"), false);
});

test("the voice name none is its own engine, not Kokoro", () => {
  assert.equal(engineOf("none"), "none");
  assert.equal(engineOf("af_heart"), "kokoro");
});

test("make-voice refuses a story with no narrator, and still makes draft timings", (t) => {
  const dir = scratch(t);
  mkdirSync(join(dir, "src", "story"), { recursive: true });
  writeFileSync(
    join(dir, "src", "story", "story.json"),
    JSON.stringify({ voice: "none", fps: 30, transitionFrames: 15, leadIn: 0.35, tail: 0.45, scenes: [{ id: "a", text: "one two three", hold: 1 }] }),
  );
  const script = join(process.cwd(), SKILL, "scripts", "make-voice.mjs");
  const real = spawnSync(process.execPath, [script], { cwd: dir, encoding: "utf8" });
  assert.notEqual(real.status, 0, real.stdout);
  assert.match(real.stderr, /no narrator/);
  assert.match(real.stderr, /make-timing\.mjs/);
  const draft = spawnSync(process.execPath, [script, "--draft"], { cwd: dir, encoding: "utf8" });
  assert.equal(draft.status, 0, draft.stderr);
  assert.equal(JSON.parse(readFileSync(join(dir, "src", "story", "voice.json"), "utf8")).draft, true);
});

// --- 2. theme.ts loads each family once -----------------------------------------------------

const google = (names) => (name) => (names.includes(name) ? { id: name.replace(/[^A-Za-z0-9]/g, ""), info: { subsets: ["latin"], fonts: { normal: { 400: {}, 500: {}, 700: {}, 800: {} } } } } : null);
const roles = (a, b, c) => [
  { key: "heading", name: a, weights: ["500", "700", "800"], subset: "latin", fallback: "Space Grotesk" },
  { key: "mono", name: b, weights: ["400", "500"], subset: "latin", fallback: "JetBrains Mono" },
  { key: "body", name: c, weights: ["400", "500"], subset: "latin" },
];
const FAMILIES = ["Lora", "Inter", "Fraunces", "Space Grotesk", "JetBrains Mono"];

test("three roles in one family load it once", async () => {
  const out = await buildFontLoads(roles("Lora", "Lora", "Lora"), { googleFont: google(FAMILIES) });
  assert.equal(out.loads.length, 1, out.loads.join("\n"));
  assert.equal(out.imports.size, 1);
  assert.equal(new Set(Object.values(out.family)).size, 1);
  assert.deepEqual(Object.keys(out.family).sort(), ["body", "heading", "mono"]);
  // every weight the roles asked for, once
  assert.match(out.loads[0], /weights: \["400", "500", "700", "800"\]/);
});

test("three families load three", async () => {
  const out = await buildFontLoads(roles("Lora", "Inter", "Fraunces"), { googleFont: google(FAMILIES) });
  assert.equal(out.loads.length, 3, out.loads.join("\n"));
  assert.equal(out.imports.size, 3);
  assert.equal(new Set(Object.values(out.family)).size, 3);
});

test("two roles sharing a family and one apart load two", async () => {
  const out = await buildFontLoads(roles("Lora", "Inter", "Lora"), { googleFont: google(FAMILIES) });
  assert.equal(out.loads.length, 2);
  assert.equal(out.family.heading, out.family.body);
  assert.notEqual(out.family.heading, out.family.mono);
});

test("with font files saved, a shared family is downloaded and loaded once", async () => {
  const asked = [];
  const fontFiles = async (name) => {
    asked.push(name);
    return [{ file: "fonts/A-400.ttf", weight: "400" }, { file: "fonts/A-700.ttf", weight: "700" }];
  };
  const out = await buildFontLoads(roles("Aref", "Noto", "Noto"), { local: true, googleFont: google([]), fontFiles });
  assert.deepEqual(asked, ["Aref", "Noto"]);
  assert.equal(out.loads.length, 4); // two files each, two families
  assert.equal(out.loads.filter((l) => l.includes('family: "Noto"')).length, 2);
});

test("a Kurdish video: the font shared by body and script is loaded once, with both sets of letters", async () => {
  const noto = { id: "NotoNaskhArabic", info: { subsets: ["arabic", "latin"], fonts: { normal: { 400: {}, 500: {}, 700: {} } } } };
  const aref = { id: "ArefRuqaa", info: { subsets: ["arabic", "latin"], fonts: { normal: { 400: {}, 700: {} } } } };
  const googleFont = (name) => (name === "Noto Naskh Arabic" ? noto : name === "Aref Ruqaa" ? aref : null);
  const all = [
    ...roles("Aref Ruqaa", "Noto Naskh Arabic", "Noto Naskh Arabic"),
    { key: "script", name: "Noto Naskh Arabic", weights: ["500", "700"], subset: "arabic" },
  ];
  const out = await buildFontLoads(all, { script: "sorani", scriptName: "Noto Naskh Arabic", googleFont });
  assert.equal(out.loads.length, 2, out.loads.join("\n"));
  assert.equal(out.loads.filter((l) => l.includes("subsets: [\"latin\", \"arabic\"]")).length, 2);
  assert.deepEqual(out.ownArabic.sort(), ["body", "heading", "mono"]);
  assert.equal(out.family.script, out.family.body);
});

test("one family wanted for Latin by one role and Arabic by another loads both sets of letters", async () => {
  const font = { id: "Noto", info: { subsets: ["arabic", "latin"], fonts: { normal: { 400: {}, 500: {}, 700: {} } } } };
  const out = await buildFontLoads(
    [
      { key: "body", name: "Noto", weights: ["400"], subset: "latin" },
      { key: "script", name: "Noto", weights: ["700"], subset: "arabic" },
    ],
    { script: "latin", googleFont: () => font },
  );
  assert.equal(out.loads.length, 1);
  assert.match(out.loads[0], /subsets: \["latin", "arabic"\]/);
});

test("a family grouped from roles keeps the order the roles came in", () => {
  const groups = uniqueFamilies(roles("B", "A", "B"));
  assert.deepEqual(groups.map((g) => g.name), ["B", "A"]);
  assert.deepEqual(groups[0].roles.map((r) => r.key), ["heading", "body"]);
});

test("setup-project.mjs uses the shared builder, so the loop can't drift from the tested one", () => {
  const source = read("scripts/setup-project.mjs");
  assert.match(source, /await buildFontLoads\(roles, \{ local: LOCAL_FONTS, script: videoScript, scriptName, googleFont, fontFiles \}\)/);
  assert.doesNotMatch(source, /for \(const role of roles\)/);
});

test("setup-project.mjs reads design.md and brief.md for the narrator and writes story.json from it", () => {
  const source = read("scripts/setup-project.mjs");
  assert.match(source, /NO_NARRATOR = noNarrator\(textOf\("design\.md"\), textOf\("brief\.md"\)\)/);
  assert.match(source, /setupStory\(readJson\(from\), \{ script: SCRIPT, narrated: !NO_NARRATOR \}\)/);
  assert.match(source, /if \(NO_NARRATOR\) notes\.push\(NO_NARRATOR_NOTE\)/);
});

// --- 3. An empty captions list type-checks ---------------------------------------------------

test("voice.ts types captions itself, so \"captions\": [] (never[]) compiles", () => {
  const source = read("assets/template/src/story/voice.ts");
  assert.match(source, /export type VoiceCaption = \{[^}]*text: string;[^}]*startMs: number;/);
  assert.match(source, /captions: VoiceCaption\[\]/);
  assert.doesNotMatch(source, /export const STORY_VOICE = (voice|rawVoice);/);
});

const modules = process.env.LEFTOVERS_NODE_MODULES;
test("tsc --noEmit on a scratch copy of the template with empty captions", { skip: !modules || !existsSync(modules) ? "set LEFTOVERS_NODE_MODULES to a project's node_modules" : false }, (t) => {
  const dir = scratch(t);
  cpSync(join(SKILL, "assets", "template", "src"), join(dir, "src"), { recursive: true });
  const scene = (id, i) => ({ id, src: null, durationInFrames: 60, overlap: 0, voiceFrom: 0, voiceSeconds: 0, startSeconds: i * 2, captions: [] });
  writeFileSync(join(dir, "src", "story", "voice.json"), JSON.stringify({ fps: 30, transitionFrames: 15, totalFrames: 120, scenes: [scene("a", 0), scene("b", 1)] }));
  writeFileSync(join(dir, "src", "index.ts"), 'export {};\n');
  writeFileSync(
    join(dir, "tsconfig.json"),
    JSON.stringify({ compilerOptions: { target: "ES2018", module: "Preserve", moduleResolution: "Bundler", jsx: "react-jsx", strict: true, noEmit: true, lib: ["ES2022"], esModuleInterop: true, skipLibCheck: true, noUnusedLocals: true, resolveJsonModule: true } }),
  );
  symlinkSync(modules, join(dir, "node_modules"), "junction");
  const run = spawnSync(process.execPath, [join(modules, "typescript", "bin", "tsc"), "--noEmit", "-p", dir], { encoding: "utf8" });
  assert.equal(run.status, 0, run.stdout + run.stderr);
});

// --- 4. The docs: a ban is a default ---------------------------------------------------------

test("storyboard-and-gates.md says a brief that asks for a banned look wins, with its words as the reason", () => {
  const text = read("references/storyboard-and-gates.md");
  const section = text.slice(text.indexOf("## Banned by default"), text.indexOf("## STORYBOARD.md template"));
  assert.match(section, /A ban is a default/);
  assert.match(section, /brief that asks for the look in its own words wins/);
  assert.match(section, /brief's words as the reason/);
  assert.match(section, /`design\.md`/);
});

test("production.md and SKILL.md name the none voice", () => {
  assert.match(read("references/production.md"), /"voice": "none"/);
  assert.match(read("SKILL.md"), /"voice": "none"/);
});
