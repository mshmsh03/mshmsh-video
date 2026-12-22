// Tests for the choices that used to be the same on every video: the caption style, the music
// and the fonts are chosen in design.md with a reason; setup stops without them, writes them into
// theme.ts, and review-check names any template default the video still uses. Run from the root:
//   node --test .github/tests/*.test.mjs

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import * as setup from "../../skills/mshmsh-video/scripts/setup-lib.mjs";

const skill = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "skills", "mshmsh-video");
const scripts = join(skill, "scripts");
const template = join(skill, "assets", "template", "src");

const scratch = (t) => {
  const dir = mkdtempSync(join(tmpdir(), "mshmsh-video-defaults-"));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  return dir;
};
const put = (root, path, text) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};

const FONTS = "- Fonts: headline Bricolage Grotesque 800; body Instrument Sans 400\n";
const TRIBUTE = `# Design\n${FONTS}- Captions: phrase, because a tribute is read calmly, a line at a time\n- Music: none, because his own voice carries it\n`;
const DATA = `# Design\n${FONTS}- Captions: word-by-word, because the numbers land on the beat\n- Music: bed, because the cuts follow its beat\n`;

test("design.md's Captions and Music lines are read with their reasons, and their absence is named", () => {
  const tribute = setup.parseDesignText(TRIBUTE);
  assert.deepEqual(tribute.captions, { style: "phrase", reason: "a tribute is read calmly, a line at a time" });
  assert.deepEqual(tribute.music, { role: "none", reason: "his own voice carries it" });
  const data = setup.parseDesignText(DATA);
  assert.equal(data.captions.style, "karaoke");
  assert.equal(data.music.role, "bed");
  assert.equal(setup.parseDesignText(`# Design\n${FONTS}- Captions: off, because the screen says it all\n`).captions.style, "none");
  assert.deepEqual(setup.missingChoices(setup.parseDesignText(`# Design\n${FONTS}`)), ["captions", "music"]);
  assert.deepEqual(setup.missingChoices(setup.parseDesignText("# Design\n- Captions: phrase, because calm\n")), ["fonts", "music"]);
  assert.deepEqual(setup.missingChoices(tribute), []);
});

test("two briefs give two different theme.ts choices, each with its reason; no mono font named means no JetBrains Mono", () => {
  const tribute = setup.themeChoices(setup.parseDesignText(TRIBUTE));
  const data = setup.themeChoices(setup.parseDesignText(DATA));
  assert.match(tribute, /export const captionStyle[^\n]*= "phrase";/);
  assert.match(tribute, /export const musicRole[^\n]*= "none";/);
  assert.match(tribute, /a tribute is read calmly/);
  assert.match(data, /export const captionStyle[^\n]*= "karaoke";/);
  assert.match(data, /export const musicRole[^\n]*= "bed";/);
  assert.equal(setup.monoFor(setup.parseDesignText(TRIBUTE).fonts, null), "Instrument Sans");
  assert.equal(setup.monoFor({ heading: "Rubik" }, null), "Rubik");
  assert.equal(setup.monoFor({ heading: "Rubik", mono: "IBM Plex Mono" }, null), "IBM Plex Mono");
  assert.equal(setup.monoFor({}, { heading: "Rubik", mono: "Fira Code" }), "Fira Code");
});

const runSetup = (t, design, extra = []) => {
  const root = scratch(t);
  const project = join(root, "video");
  if (design) put(project, "design.md", design);
  // A tsconfig.json with no package.json makes setup fail at once on a folder clash once it is
  // past the stops, so the test stays offline.
  put(project, "tsconfig.json", "{}");
  const r = spawnSync(process.execPath, [join(scripts, "setup-project.mjs"), ...extra, project, "--no-install"], { encoding: "utf8", timeout: 60000 });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
};

test("setup stops when design.md has fonts but chooses no captions or music, and says what to add", (t) => {
  const stopped = runSetup(t, `# Design\n${FONTS}`);
  assert.equal(stopped.status, 2, stopped.out);
  assert.match(stopped.out, /design\.md doesn't choose the captions and the music/);
  assert.match(stopped.out, /- Captions:/);
  assert.match(stopped.out, /- Music:/);
  for (const design of [TRIBUTE, DATA]) assert.match(runSetup(t, design).out, /already has tsconfig\.json but no package\.json/);
  assert.match(runSetup(t, `# Design\n${FONTS}`, ["--template-look"]).out, /already has tsconfig\.json but no package\.json/);
});

test("the template follows the choices: captions word-by-word, a phrase at a time or none, and music or none", () => {
  const theme = readFileSync(join(template, "theme.ts"), "utf8");
  assert.match(theme, /export const captionStyle: "karaoke" \| "phrase" \| "none" = "karaoke";/);
  assert.match(theme, /export const musicRole: "bed" \| "none" = "bed";/);
  const narration = readFileSync(join(template, "story", "Narration.tsx"), "utf8");
  assert.match(narration, /captionStyle/);
  // Only karaoke lights the spoken word in the accent and dims the words to come.
  assert.match(narration, /captionStyle === "karaoke" && ms >= word\.startMs && ms < word\.endMs/);
  assert.match(narration, /captionStyle === "karaoke" && ms < word\.startMs \? upcomingOpacity : 1/);
  assert.match(narration, /captionStyle !== "none"/);
  assert.match(readFileSync(join(template, "story", "StoryVideo.tsx"), "utf8"), /musicRole === "none"/);
  // setup writes the choices and the mono font it works out into theme.ts.
  const setupSource = readFileSync(join(scripts, "setup-project.mjs"), "utf8");
  assert.match(setupSource, /themeChoices\(design\)/);
  assert.match(setupSource, /fonts\.mono = monoFor\(/);
});

// review-check in a project with the given design.md and theme.ts.
const review = (t, files) => {
  const dir = scratch(t);
  put(dir, "src/Root.tsx", "<Composition id=\"StoryVideo\" width={1080} height={1920} />\n");
  for (const [path, text] of Object.entries(files)) put(dir, path, text);
  const r = spawnSync(process.execPath, [join(scripts, "review-check.mjs")], { cwd: dir, encoding: "utf8", timeout: 60000 });
  return `${r.stdout}${r.stderr}`;
};
const OWN_THEME = 'import { loadFont as loadHeading } from "@remotion/google-fonts/BricolageGrotesque";\nexport const captionStyle: "karaoke" | "phrase" | "none" = "phrase";\nexport const musicRole: "bed" | "none" = "none";\n';

test("review-check names the template defaults a video still uses, and says nothing when design.md chose", (t) => {
  const defaults = review(t, { "design.md": "# Design\n- Goal: a calm tribute\n", "src/theme.ts": readFileSync(join(template, "theme.ts"), "utf8") });
  assert.match(defaults, /P2[^\n]*design\.md[^\n]*fonts[^\n]*Space Grotesk/);
  assert.match(defaults, /P2[^\n]*design\.md[^\n]*captions[^\n]*word by word/);
  assert.match(defaults, /P2[^\n]*design\.md[^\n]*music[^\n]*bed/);
  const chosen = review(t, { "design.md": TRIBUTE, "src/theme.ts": OWN_THEME });
  assert.doesNotMatch(chosen, /template's default/);
  const none = review(t, { "src/theme.ts": OWN_THEME });
  assert.match(none, /P2[^\n]*no design\.md/);
});

test("--update says the size and platform the project has, not the 9:16 reel a new one gets", (t) => {
  const update = (root, extra = []) => {
    const dir = scratch(t);
    // What setup would otherwise fetch or make: the packages, the fonts' reachability, the sounds, draft timings.
    put(dir, "package.json", '{ "name": "p", "version": "1.0.0", "private": true }\n');
    put(dir, "src/Root.tsx", root);
    put(dir, "src/theme.ts", OWN_THEME);
    put(dir, "src/story/voice.json", '{ "fps": 30, "transitionFrames": 0, "totalFrames": 30, "scenes": [] }\n');
    put(dir, "public/sfx/pop.wav", "");
    const r = spawnSync(process.execPath, [join(scripts, "setup-project.mjs"), dir, "--update", "--no-install", "--google-fonts", "--sfx", "", ...extra], { encoding: "utf8", timeout: 60000 });
    assert.equal(r.status, 0, `${r.stdout}${r.stderr}`);
    return r.stdout.split("\n").find((l) => l.startsWith("Format "));
  };
  const root = (w, h, platform) => `<Composition id="StoryVideo" width={${w}} height={${h}} defaultProps={{ platform: "${platform}" as const }} />\n`;
  assert.match(update(root(1920, 1080, "landscape")), /^Format 16:9 \(1920x1080\), platform landscape/);
  assert.match(update(root(1080, 1920, "whatsapp"), ["--format", "16:9"]), /^Format 9:16 \(1080x1920\), platform whatsapp/);
  // Nor does it know the script of a theme it left alone, unless it is told.
  assert.equal(update(root(1280, 800, "feed")), "Format 1280x800, platform feed");
  assert.match(update(root(1280, 800, "feed"), ["--script", "arabic"]), /^Format 1280x800, platform feed, script arabic/);
  // A size worked out in code can't be read from outside.
  assert.match(update('<Composition id="StoryVideo" width={W} height={H} />\n'), /^Format as in src\/Root\.tsx/);
});

test("every script setup copies into a project has the local files it imports copied too", () => {
  const source = readFileSync(join(scripts, "setup-project.mjs"), "utf8");
  const skipLine = source.match(/\/\/ The (?:one|two) that only runs? from the skill's own copy\.[^\n]*\n(?:\s*\/\/[^\n]*\n)*\s*if \((.*)\) continue;/)?.[1] ?? "";
  const skipped = new Set([...skipLine.matchAll(/name === "([^"]+)"/g)].map((m) => m[1]));
  assert.ok(skipped.has("setup-project.mjs"), "can't find the list of scripts setup leaves out");
  for (const name of readdirSync(scripts).filter((n) => n.endsWith(".mjs") && !skipped.has(n))) {
    for (const m of readFileSync(join(scripts, name), "utf8").matchAll(/from "\.\/([\w.-]+\.mjs)"/g)) {
      assert.ok(!skipped.has(m[1]), `${name} imports ./${m[1]}, which setup doesn't copy into the project`);
    }
  }
});
