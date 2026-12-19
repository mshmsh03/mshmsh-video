// The HeyGen guides bundled in skills/mshmsh-video/hyperframes/ (Apache-2.0,
// hyperframes/NOTICE.md) are refreshed from upstream now and then. These hold
// after every refresh. MSHMSH_VIDEO_HF_BUNDLE checks another folder instead,
// such as a refresh still being merged.

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const HF = process.env.MSHMSH_VIDEO_HF_BUNDLE ?? fileURLToPath(new URL("../../skills/mshmsh-video/hyperframes/", import.meta.url));
const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
const name = (file) => relative(HF, file).replace(/\\/g, "/");
const guides = walk(HF).filter((f) => f.endsWith(".md") && name(f) !== "NOTICE.md");
const MARKER = "<!-- Modified for mshmsh-video: see hyperframes/NOTICE.md -->";

test("no bundled guide tells the agent to send HyperFrames usage notes, events or feedback", () => {
  // A factual note on what `hyperframes feedback` does may stay; a step that runs it may not.
  const asks = [/npx hyperframes (events|feedback)\b/, /skill_completed/, /\*\*Usage note:\*\*/];
  const found = guides.flatMap((file) => {
    const text = readFileSync(file, "utf8");
    return asks.filter((ask) => ask.test(text)).map((ask) => `${name(file)}: ${ask}`);
  });
  assert.deepEqual(found, []);
});

test("every file NOTICE.md lists as changed is there, and only those carry the marker", () => {
  const notice = readFileSync(join(HF, "NOTICE.md"), "utf8");
  const listed = [...notice.matchAll(/^\| `([^`]+)`/gm)].map((m) => m[1]).filter((f) => f !== "File");
  assert.ok(listed.length > 20, "NOTICE.md's table of changed files");
  const marked = guides.filter((f) => readFileSync(f, "utf8").includes(MARKER)).map(name).sort();
  assert.deepEqual(marked, listed.filter((f) => f.endsWith(".md")).sort());
  for (const file of listed.filter((f) => !f.endsWith(".md"))) assert.ok(readFileSync(join(HF, file)), file);
});

test("the bundled launcher starts no HyperFrames CLI older than 0.10.33", () => {
  // Upstream raised the floor on 2026-12-11; later CLIs refuse a home or npm
  // folder another account can write, and drop a project's npm_config_* settings.
  const launcher = readFileSync(join(HF, "hyperframes", "scripts", "plugin-cli.mjs"), "utf8");
  const floor = launcher.match(/const CLI_FLOOR = "(\d+)\.(\d+)\.(\d+)"/)?.slice(1).map(Number);
  assert.ok(floor, "plugin-cli.mjs names its CLI_FLOOR");
  const at = ([a, b, c]) => a * 1e6 + b * 1e3 + c;
  assert.ok(at(floor) >= at([0, 10, 33]), `CLI_FLOOR is ${floor.join(".")}`);
});
