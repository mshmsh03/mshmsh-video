// render.mjs and stills.mjs leave nothing in the temp folder. Remotion makes a folder there for its browser and
// deletes it once the browser has closed. On Windows the browser's helpers use it a while longer (19 s on a busy
// laptop), a folder in use can't be deleted, and Remotion gives up at once: 339 of them, 2.5 GB, piled up on one laptop in
// three days. Nothing is rendered here: a stand-in for Remotion makes such a folder, and a program works in it for
// 12 seconds after the stand-in has ended.
// Run from the repo root: node --test .github/tests/temp-folder.test.mjs

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const scripts = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "skills", "mshmsh-video", "scripts");
const skip = process.platform !== "win32" && "only Windows can't delete a folder in use";

const CLOSE = `import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const closeBrowser = () => {
  const cwd = mkdtempSync(join(tmpdir(), "puppeteer_dev_chrome_profile-"));
  spawn(process.execPath, ["-e", "setTimeout(() => {}, 12000)"], { cwd, detached: true, stdio: "ignore", windowsHide: true }).unref();
};
`;
const FILES = {
  "package.json": '{ "name": "p", "version": "1.0.0", "private": true }\n',
  // Stands in for `remotion render`.
  "render.mjs": `${CLOSE}writeFileSync(process.argv[4], "a film");\ncloseBrowser();\n`,
  // Stand in for `remotion bundle` and for the renderer stills.mjs calls.
  "node_modules/.bin/remotion": "#!/usr/bin/env node\n",
  "node_modules/.bin/remotion.cmd": "@exit /b 0\r\n",
  "node_modules/@remotion/renderer/package.json": '{ "name": "@remotion/renderer", "version": "0.0.0", "type": "module", "exports": "./index.js" }\n',
  "node_modules/@remotion/renderer/index.js": `${CLOSE}export const openBrowser = async () => ({ close: async () => closeBrowser() });
export const selectComposition = async () => ({ durationInFrames: 90, fps: 30, width: 10, height: 10 });
export const renderStill = async ({ output }) => writeFileSync(output, "a still");
`,
};

// Runs a script in a project the way setup leaves one, with a temp folder of its own; returns what stays in that.
const leftBy = (t, script, ...args) => {
  const dir = mkdtempSync(join(tmpdir(), "mshmsh-video-temp-"));
  t.after(() => rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  cpSync(scripts, join(dir, "scripts"), { recursive: true });
  for (const [path, text] of Object.entries(FILES)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  const temp = join(dir, "temp");
  mkdirSync(temp);
  const r = spawnSync(process.execPath, [join("scripts", script), "StoryVideo", ...args, "--browser-executable", "a-chrome"], {
    cwd: dir, encoding: "utf8", timeout: 120000, env: { ...process.env, TEMP: temp, TMP: temp, MSHMSH_VIDEO_RENDERER: join(dir, "render.mjs") },
  });
  assert.equal(r.status, 0, `${r.stdout}${r.stderr}`);
  return readdirSync(temp);
};

test("render.mjs leaves nothing in the temp folder", { skip }, (t) => {
  assert.deepEqual(leftBy(t, "render.mjs", "--draft", "--no-check"), []);
});

test("stills.mjs leaves nothing in the temp folder", { skip }, (t) => {
  assert.deepEqual(leftBy(t, "stills.mjs", "12", "40"), []);
});
