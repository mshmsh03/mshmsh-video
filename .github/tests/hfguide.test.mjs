// Tests for references/hyperframes.md, the guide for building in HyperFrames. A test build (a 20 s
// café menu the client re-renders from menu.json) found five places where the guide did not match
// what a real build needs. Each point was checked against the HyperFrames CLI (0.10.58) in a scratch
// project on 2026-12-21 before the guide was written:
//   1. `render --variables-file` fills only the root composition; a scene in compositions/ read its
//      own default. So a video the client edits from one file keeps its scenes in index.html, and
//      `hf lint` warns `nested_structure_needs_subcomposition` for them (a warning: the render runs).
//   2. `snapshot --at` takes exact seconds. `snapshot --review` finds scenes from top-level timed
//      clips, so it works when each scene is one clip, and spreads five frames evenly when there are
//      fewer than two scene starts.
//   3. `make-timing.mjs --story <file> --out <file>` runs in any folder (no Remotion needed): it
//      gives each scene's start second on the beat grid.
//   4. The launcher line must work for a plugin install, not only `~/.claude/skills`.
//   5. The "tested on" line must say the full build and render was done.
// Run from the repo root: node --test .github/tests/hfguide.test.mjs
// The test that runs the doc's find-the-folder line needs bash and is skipped without it.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, utimesSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const skill = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "skills", "mshmsh-video");
const doc = readFileSync(join(skill, "references", "hyperframes.md"), "utf8").replace(/\r\n/g, "\n");
const flat = doc.replace(/\s+/g, " ");

// The part of the guide about a video the person re-renders from one file.
const sectionHeading = "## A video the person re-renders from one variables file";
const section = (() => {
  const from = doc.indexOf(sectionHeading);
  if (from < 0) return "";
  const rest = doc.slice(from + sectionHeading.length);
  const next = rest.search(/\n## /);
  return (next < 0 ? rest : rest.slice(0, next)).replace(/\s+/g, " ");
})();
const fenced = (lang) => [...doc.matchAll(new RegExp("```" + lang + "\\n([\\s\\S]*?)```", "g"))].map((m) => m[1]);

const scratch = (t) => {
  const dir = mkdtempSync(join(tmpdir(), "mshmsh-video-hfguide-"));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  return dir;
};
const hasBash = spawnSync("bash", ["-c", "echo ok"]).status === 0;
const hasPowershell = process.platform === "win32" && spawnSync("powershell", ["-NoProfile", "-Command", "echo ok"]).status === 0;

test("the guide has a section for a video the client re-renders from one file", () => {
  assert.ok(section.length > 200, "no section called: " + sectionHeading);
  assert.match(doc.split("\n").slice(0, 12).join("\n"), /A video the person re-renders from one variables file/, "the contents list should name it");
});

test("it says variables reach only the root composition (checked on the CLI)", () => {
  assert.match(section, /`--variables-file`[^.]{0,120}only the root composition/i);
  assert.match(section, /`--variables`/);
  assert.match(section, /0\.10\.58/, "the CLI version the check was made on");
});

test("it says to keep every scene in index.html and names the lint warning to expect", () => {
  assert.match(section, /every scene[^.]{0,80}`index\.html`/i);
  assert.match(section, /`nested_structure_needs_subcomposition`/);
  assert.match(section, /warning[^.]{0,80}(render|runs)/i, "the warning does not stop the render");
  assert.match(section, /Don't pass `--strict-all`/, "do not fail the render on warnings");
});

test("it still says scenes go in sub-compositions when nobody edits from one file", () => {
  assert.match(flat, /sub-composition per scene/i);
  assert.match(flat, /one file|variables file/i);
});

test("it names snapshot --at for the review frames of a one-file video", () => {
  assert.match(section, /snapshot --at /);
  assert.match(section, /snapshot --review/);
  assert.match(section, /(fewer than two|each scene[^.]{0,40}one clip|top-level)/i, "says when --review works and when it does not");
});

test("it times scenes to the music on the HyperFrames path with make-timing.mjs", () => {
  assert.match(section, /make-timing\.mjs"? --story /);
  assert.match(section, /--out /);
  assert.match(section, /`"transitionFrames": 0`/);
  assert.match(section, /`startSeconds`/);
  assert.match(section, /hf beats/);
});

test("the story in the guide runs through make-timing.mjs and gives start seconds on the beat", (t) => {
  const blocks = fenced("json").filter((b) => b.includes('"beats"'));
  assert.ok(blocks.length >= 1, "no json story block in the guide");
  const story = JSON.parse(blocks[0]);
  const dir = scratch(t);
  writeFileSync(join(dir, "story.json"), blocks[0]);
  const run = spawnSync(process.execPath, [join(skill, "scripts", "make-timing.mjs"), "--story", "story.json", "--out", "timing.json"], { cwd: dir, encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  const timing = JSON.parse(readFileSync(join(dir, "timing.json"), "utf8"));
  const fps = story.fps ?? 30;
  let beat = 0;
  for (const [i, scene] of story.scenes.entries()) {
    const start = Math.round((beat * fps * 60) / story.bpm);
    const next = Math.round(((beat + scene.beats) * fps * 60) / story.bpm);
    assert.equal(timing.scenes[i].startSeconds, Number((start / fps).toFixed(4)), `scene ${scene.id} start`);
    assert.equal(timing.scenes[i].durationInFrames, next - start, `scene ${scene.id} length (no transition overlap)`);
    beat += scene.beats;
  }
  // The numbers the guide writes next to the example are the ones the script gives.
  const prose = section.match(/starts at ([\d.]+), ([\d.]+), ([\d.]+) and ([\d.]+) s[\s\S]*?total of (\d+) frames \(([\d.]+) s\)/);
  assert.ok(prose, "the guide gives the example's start seconds and total frames");
  assert.deepEqual(prose.slice(1, 5).map(Number), timing.scenes.map((s) => s.startSeconds));
  assert.equal(Number(prose[5]), timing.totalFrames);
  assert.equal(Number(prose[6]), timing.totalFrames / fps);
});

test("the launcher line no longer assumes ~/.claude/skills is the only place", () => {
  const lines = doc.split("\n").filter((l) => l.includes("PowerShell:") && l.includes("plugin-cli.mjs"));
  const powershell = lines.find((l) => l.includes("HYPERFRAMES_NO_TELEMETRY")) ?? "";
  assert.ok(powershell, "no PowerShell launcher line");
  assert.doesNotMatch(powershell, /\.claude\\skills\\mshmsh-video/, "the PowerShell line hard-codes the global folder");
  assert.match(powershell, /node "\$SKILL\\hyperframes/, "the line should use the folder it found");
  const finder = lines.find((l) => l !== powershell) ?? "";
  assert.match(finder, /\.claude\\skills\\mshmsh-video/, "the find line looks in the global folder");
  assert.match(finder, /\.claude\\plugins\\cache\\\*\\mshmsh-video/, "the find line looks in the plugin cache");
  assert.match(flat, /plugins[\\/]+cache/, "says where a plugin install puts the skill");
  assert.match(flat, /SKILL\.md/, "says to find the folder from where SKILL.md was read");
});

test("the doc's find-the-folder line finds a global install and a plugin install", { skip: !hasBash && "no bash" }, (t) => {
  const line = (doc.match(/`(SKILL=\$\([^`]*\))`/) ?? [])[1];
  assert.ok(line, "no `SKILL=$(...)` line in the guide");
  const find = (home) => spawnSync("bash", ["-c", `${line}\necho "$SKILL"`], { env: { ...process.env, HOME: home }, encoding: "utf8" }).stdout.trim().replace(/\\/g, "/");
  const launcher = "hyperframes/hyperframes/scripts/plugin-cli.mjs";
  const put = (home, rel) => {
    mkdirSync(dirname(join(home, rel, launcher)), { recursive: true });
    writeFileSync(join(home, rel, launcher), "//");
  };
  const globalHome = scratch(t);
  put(globalHome, ".claude/skills/mshmsh-video");
  assert.match(find(globalHome), /\.claude\/skills\/mshmsh-video$/);
  const pluginHome = scratch(t);
  put(pluginHome, ".claude/plugins/cache/mshmsh-skills/mshmsh-video/abc123/skills/mshmsh-video");
  const found = find(pluginHome);
  assert.match(found, /plugins\/cache\/mshmsh-skills\/mshmsh-video\/abc123\/skills\/mshmsh-video$/);
  // Checked inside bash: on Windows its paths (/c/Users/...) are not node's.
  const there = spawnSync("bash", ["-c", `${line}\n[ -f "$SKILL/${launcher}" ] && echo yes`], { env: { ...process.env, HOME: pluginHome }, encoding: "utf8" }).stdout.trim();
  assert.equal(there, "yes", "the launcher is under the folder it found");
  // Old versions stay in the cache: the newest launcher wins.
  const oldDir = join(pluginHome, ".claude/plugins/cache/mshmsh-skills/mshmsh-video/old000/skills/mshmsh-video");
  put(pluginHome, ".claude/plugins/cache/mshmsh-skills/mshmsh-video/old000/skills/mshmsh-video");
  const past = new Date(Date.now() - 3 * 86400000);
  utimesSync(join(oldDir, launcher), past, past);
  assert.match(find(pluginHome), /\/abc123\/skills\/mshmsh-video$/, "the newest version is picked");
  assert.equal(find(scratch(t)), "", "nothing installed: empty, not a wrong folder");
});

test("the tested-on line says a full build and render was done on 2026-12-21", () => {
  assert.doesNotMatch(flat, /has not been tested on this PC yet/i);
  assert.doesNotMatch(flat, /full HyperFrames build and render has not been tested/i);
  const line = doc.split("\n").find((l) => /^Tested on Windows 11/.test(l)) ?? "";
  assert.ok(line, "no 'Tested on Windows 11' line");
  assert.match(line, /2026-12-21/);
  assert.match(line, /1920/);
  assert.match(line, /CLI at 0\.10\.58/);
  assert.match(line, /2 workers/);
  assert.match(line, /45 to 50 s/);
});

test("the doc's PowerShell find line finds the skill folder (Windows only)", { skip: !hasPowershell && "no PowerShell" }, (t) => {
  const line = (doc.match(/`(\$SKILL = \(Get-ChildItem[^`]*)`/) ?? [])[1];
  assert.ok(line, "no `$SKILL = (Get-ChildItem ...)` line in the guide");
  const launcher = "hyperframes/hyperframes/scripts/plugin-cli.mjs";
  const home = scratch(t);
  const rel = ".claude/plugins/cache/mshmsh-skills/mshmsh-video/abc123/skills/mshmsh-video";
  mkdirSync(dirname(join(home, rel, launcher)), { recursive: true });
  writeFileSync(join(home, rel, launcher), "//");
  // An older version in the cache must not win.
  const oldRel = ".claude/plugins/cache/mshmsh-skills/mshmsh-video/old000/skills/mshmsh-video";
  mkdirSync(dirname(join(home, oldRel, launcher)), { recursive: true });
  writeFileSync(join(home, oldRel, launcher), "//");
  const past = new Date(Date.now() - 3 * 86400000);
  utimesSync(join(home, oldRel, launcher), past, past);
  const run = spawnSync("powershell", ["-NoProfile", "-Command", `${line}; Write-Output $SKILL`], { env: { ...process.env, USERPROFILE: home }, encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.stdout.trim().replace(/\\/g, "/"), join(home, rel).replace(/\\/g, "/"));
});
