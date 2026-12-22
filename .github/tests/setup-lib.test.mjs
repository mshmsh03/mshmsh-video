// Tests for the offline steps of setup-project.mjs. Run from the repo root:
//   node --test .github/tests/*.test.mjs

import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import * as setup from "../../skills/mshmsh-video/scripts/setup-lib.mjs";

const { SORANI_FONTS, lacksSorani, moveScaffoldIn, scaffoldClash, subsetsFor } = setup;

const scratch = (t) => {
  const dir = mkdtempSync(join(tmpdir(), "mshmsh-video-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  return dir;
};
const put = (root, path, text) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};
const read = (root, path) => readFileSync(join(root, path), "utf8");

// --- A folder that already has public/ -----------------------------------------------

test("a plan folder with the person's photos in public/ is not a clash", () => {
  // SKILL.md, step 1: "Create public/photos/ and tell them the file names".
  assert.deepEqual(scaffoldClash(["brief.md", "design.md", "STORYBOARD.md", "public"]), []);
});

test("another project's files are still a clash", () => {
  assert.deepEqual(scaffoldClash(["brief.md", "src", "public", "tsconfig.json"]), ["src", "tsconfig.json"]);
});

test("the blank project moves in around the person's files and replaces none of them", (t) => {
  const root = scratch(t);
  const project = join(root, "video");
  const blank = join(root, "video-scaffold");
  put(project, "brief.md", "the plan");
  put(project, "public/photos/me.jpg", "the person's photo");
  put(blank, "package.json", "{}");
  put(blank, "src/index.ts", "// entry");
  put(blank, "public/photos/me.jpg", "a sample from the blank project");
  put(blank, "public/photos/sample.png", "sample");
  put(blank, "public/favicon.ico", "icon");

  const stayed = moveScaffoldIn(blank, project);

  assert.equal(read(project, "public/photos/me.jpg"), "the person's photo");
  assert.equal(read(project, "brief.md"), "the plan");
  assert.equal(read(project, "package.json"), "{}");
  assert.equal(read(project, "src/index.ts"), "// entry");
  assert.equal(read(project, "public/photos/sample.png"), "sample");
  assert.equal(read(project, "public/favicon.ico"), "icon");
  assert.deepEqual(stayed, ["public/photos/me.jpg"]);
});

test("a folder with nothing in the way gets the whole blank project", (t) => {
  const root = scratch(t);
  const project = join(root, "video");
  const blank = join(root, "video-scaffold");
  put(project, "design.md", "the look");
  put(blank, "package.json", "{}");
  put(blank, "public/.gitkeep", "");

  assert.deepEqual(moveScaffoldIn(blank, project), []);
  assert.ok(existsSync(join(project, "public", ".gitkeep")));
  assert.equal(read(project, "design.md"), "the look");
});

// --- Which letters each font loads ----------------------------------------------------

// The subsets @remotion/google-fonts 4.0 reports for these fonts.
const FONT = {
  plexArabic: { id: "IBMPlexSansArabic", info: { subsets: ["arabic", "cyrillic-ext", "latin", "latin-ext"] } },
  naskh: { id: "NotoNaskhArabic", info: { subsets: ["arabic", "latin", "latin-ext", "math", "symbols"] } },
  marcellus: { id: "Marcellus", info: { subsets: ["latin", "latin-ext"] } },
  cairo: { id: "Cairo", info: { subsets: ["arabic", "latin", "latin-ext"] } },
};
const body = { key: "body", subset: "latin" };
const heading = { key: "heading", subset: "latin" };
const script = { key: "script", subset: "arabic" };

test("a Latin font loads Latin only, whatever the video's script", () => {
  assert.deepEqual(subsetsFor(heading, FONT.marcellus, "latin"), ["latin"]);
  assert.deepEqual(subsetsFor(heading, FONT.marcellus, "sorani"), ["latin"]);
});

test("a body font with Arabic letters loads them in a Kurdish video", () => {
  // design.md: "body IBM Plex Sans Arabic 500; script support: Kurdish Sorani (Noto Naskh Arabic)".
  // Loaded with Latin only, every Kurdish word in bodyFont fell back to Noto Naskh Arabic.
  assert.deepEqual(subsetsFor(body, FONT.plexArabic, "sorani"), ["latin", "arabic"]);
  assert.deepEqual(subsetsFor(heading, FONT.plexArabic, "arabic"), ["latin", "arabic"]);
});

test("the same font stays Latin only in a video with no Arabic script", () => {
  assert.deepEqual(subsetsFor(body, FONT.plexArabic, "latin"), ["latin"]);
});

test("a font without every Sorani letter keeps Kurdish in the script font", () => {
  // Cairo has no ڕ ڵ ێ: loading its Arabic letters would mix two fonts inside a word.
  assert.deepEqual(subsetsFor(body, FONT.cairo, "sorani"), ["latin"]);
  assert.equal(lacksSorani(FONT.cairo), true);
  // In an Arabic video Cairo has every letter it needs.
  assert.deepEqual(subsetsFor(body, FONT.cairo, "arabic"), ["latin", "arabic"]);
});

test("fonts that are fine for Kurdish are not flagged", () => {
  assert.equal(lacksSorani(FONT.plexArabic), false);
  assert.equal(lacksSorani(FONT.naskh), false);
  assert.equal(lacksSorani(FONT.marcellus), false);
});

test("the script font loads its Arabic letters, as before", () => {
  assert.deepEqual(subsetsFor(script, FONT.naskh, "sorani"), ["arabic"]);
  assert.deepEqual(subsetsFor(script, FONT.marcellus, "sorani"), []);
});

test("the checked Sorani fonts are the ones production.md lists", () => {
  const doc = readFileSync(new URL("../../skills/mshmsh-video/references/production.md", import.meta.url), "utf8").replace(/\s+/g, " ");
  const listed = doc.match(/these Google fonts have every Sorani letter: (.*?)\. Cairo/)?.[1];
  assert.ok(listed, "production.md no longer has the sentence that lists the fonts");
  const names = listed.replace(/\([^)]*\)/g, "").replace(/ and /g, ", ").split(",").map((name) => name.trim()).filter(Boolean);
  assert.deepEqual([...SORANI_FONTS].sort(), names.sort());
});

// --- The look is chosen before anything is installed ----------------------------------

test("design.md's Fonts line gives the heading font, and no Fonts line gives none", () => {
  assert.equal(typeof setup.parseDesignText, "function", "setup-lib.mjs has no parseDesignText");
  const chosen = setup.parseDesignText("# Design\n- Palette: background #12332F, text #F4EFE6, accent #E8643C\n- Fonts: headline Bricolage Grotesque 800 96 px; body Instrument Sans 400; script support: Kurdish Sorani (Vazirmatn)\n");
  assert.equal(chosen.fonts.heading, "Bricolage Grotesque");
  assert.equal(chosen.fonts.body, "Instrument Sans");
  assert.equal(chosen.fonts.script, "Vazirmatn");
  assert.equal(chosen.named.accent, "#E8643C");
  assert.equal(chosen.kurdish, true);
  assert.equal(setup.parseDesignText("# Design\n- Goal: a calm tribute\n").fonts.heading, undefined);
});

test("setup stops before installing anything when design.md names no fonts, and says what to do", async (t) => {
  const root = scratch(t);
  const project = join(root, "video");
  put(project, "design.md", "# Design\n- Goal: a calm tribute\n- Palette: background #101010, text #FAFAFA\n");
  // Without the stop, setup would scaffold a whole project from the internet. A tsconfig.json
  // with no package.json makes it fail at once on a folder clash instead, so the test stays offline.
  put(project, "tsconfig.json", "{}");
  const { spawnSync } = await import("node:child_process");
  const { fileURLToPath } = await import("node:url");
  const script = fileURLToPath(new URL("../../skills/mshmsh-video/scripts/setup-project.mjs", import.meta.url));
  assert.ok(existsSync(script), script);
  const r = spawnSync(process.execPath, [script, project, "--no-install"], { encoding: "utf8", timeout: 60000 });
  assert.equal(r.status, 2, `setup carried on (exit ${r.status}): ${(r.stderr + r.stdout).slice(0, 300)}`);
  assert.doesNotMatch(r.stderr + r.stdout, /already has/, "it went on to the scaffold step");
  assert.match(r.stderr + r.stdout, /design\.md names no fonts/);
  assert.match(r.stderr + r.stdout, /--template-look/);
  assert.equal(existsSync(join(project, "package.json")), false, "it scaffolded a project before stopping");
});

test("fonts in design.md or the brand kit, or --template-look, get past the stop", async (t) => {
  const { spawnSync } = await import("node:child_process");
  const { fileURLToPath } = await import("node:url");
  const script = fileURLToPath(new URL("../../skills/mshmsh-video/scripts/setup-project.mjs", import.meta.url));
  // Each folder also has a tsconfig.json, so once past the stop setup fails on the folder clash, offline.
  const past = (files, args, label) => {
    const root = scratch(t);
    const project = join(root, "video");
    put(project, "tsconfig.json", "{}");
    for (const [path, text] of Object.entries(files)) put(root, path, text);
    const r = spawnSync(process.execPath, [script, ...args(project, root), "--no-install"], { encoding: "utf8", timeout: 60000 });
    const out = r.stderr + r.stdout;
    assert.doesNotMatch(out, /names no fonts/, `${label}: stopped for fonts`);
    assert.match(out, /already has tsconfig\.json but no package\.json/, `${label}: ${out.slice(0, 300)}`);
  };
  past({ "video/design.md": "# Design\n- Fonts: headline Bricolage Grotesque 800; body Instrument Sans 400\n- Captions: phrase, because calm\n- Music: bed, because it carries the cuts\n" }, (p) => [p], "design.md fonts");
  past({ "brand.json": JSON.stringify({ fonts: { heading: "Rubik" } }) }, (p, root) => [p, "--brand", join(root, "brand.json")], "brand kit fonts");
  past({}, (p) => ["--template-look", p], "--template-look");
});
