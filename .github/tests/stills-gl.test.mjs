// Tests for the graphics setting of stills.mjs. A project with a 3D scene, a map or an effect turns WebGL on in
// remotion.config.ts (Config.setChromiumOpenGlRenderer("angle")). Remotion's own command reads that file, but the
// renderer stills.mjs calls from Node doesn't, so the stills were drawn without it: one frame of a 3D film came
// out with a dark bar in its corner that isn't in the film. The setting is now read from the file, or from --gl.
// Nothing is rendered: a stand-in renderer and a stand-in `remotion` command write down what they are asked for.
// Run from the repo root: node --test .github/tests/stills-gl.test.mjs

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const skill = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "skills", "mshmsh-video");
const scripts = join(skill, "scripts");
const { glFromConfig } = await import(pathToFileURL(join(scripts, "setup-lib.mjs")).href);

const put = (dir, path, text) => {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), text);
};
const lines = (file) => (existsSync(file) ? readFileSync(file, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);

const RENDERER = `import { appendFileSync } from "node:fs";
const log = (what, o) => appendFileSync("renderer.jsonl", JSON.stringify({ what, gl: o?.chromiumOptions?.gl ?? null }) + "\\n");
export const openBrowser = async (name, o) => { log("openBrowser", o); return { close: async () => {} }; };
export const selectComposition = async (o) => { log("selectComposition", o); return { durationInFrames: 900, fps: 30, width: 10, height: 10 }; };
export const renderStill = async (o) => { log("renderStill", o); if (process.env.STILLS_TEST_FAILS) throw new Error("Error creating WebGL context."); };
`;
const COMMAND = `#!/usr/bin/env node
require("node:fs").appendFileSync("command.jsonl", JSON.stringify(process.argv.slice(2)) + "\\n");
`;
const config = (line) => `import { Config } from "@remotion/cli/config";\n\nConfig.setVideoImageFormat("jpeg");\n${line}\n`;

// Runs stills.mjs in a project the way setup leaves one (scripts/ inside it), and returns what was asked for.
const stills = (t, { files = {}, args = ["12", "40"], env = {} }) =>
  new Promise((resolve) => {
    const dir = mkdtempSync(join(tmpdir(), "mshmsh-video-gl-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    mkdirSync(join(dir, "scripts"));
    for (const f of ["stills.mjs", "setup-lib.mjs", "find-browser.mjs"]) copyFileSync(join(scripts, f), join(dir, "scripts", f));
    put(dir, "package.json", '{ "name": "p", "version": "1.0.0", "private": true }\n');
    put(dir, "node_modules/@remotion/renderer/package.json", '{ "name": "@remotion/renderer", "version": "0.0.0", "type": "module", "exports": "./index.js" }\n');
    put(dir, "node_modules/@remotion/renderer/index.js", RENDERER);
    put(dir, "node_modules/.bin/remotion", COMMAND);
    chmodSync(join(dir, "node_modules/.bin/remotion"), 0o755);
    put(dir, "node_modules/.bin/remotion.cmd", '@node "%~dp0\\remotion" %*\r\n');
    for (const [path, text] of Object.entries(files)) put(dir, path, text);
    const child = spawn(process.execPath, ["scripts/stills.mjs", "StoryVideo", ...args, "--browser-executable", "a-chrome"], { cwd: dir, env: { ...process.env, ...env } });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("close", (status) => resolve({ status, out, renderer: lines(join(dir, "renderer.jsonl")), command: lines(join(dir, "command.jsonl")) }));
  });
const steps = ["openBrowser", "selectComposition", "renderStill"];
const glOf = (run, what) => [...new Set(run.renderer.filter((r) => r.what === what).map((r) => r.gl))];

test("the graphics setting reaches the browser, the composition and every still", { concurrency: true }, async (t) => {
  await Promise.all([
    t.test("from remotion.config.ts", async (t) => {
      const run = await stills(t, { files: { "remotion.config.ts": config('Config.setChromiumOpenGlRenderer("angle");') } });
      assert.equal(run.status, 0, run.out);
      for (const what of steps) assert.deepEqual(glOf(run, what), ["angle"], `${what}: ${JSON.stringify(run.renderer)}`);
      assert.equal(run.renderer.filter((r) => r.what === "renderStill").length, 2, "both frames are rendered in the one browser");
      assert.deepEqual(run.command.map((c) => c[0]), ["bundle"], "Remotion's command only bundles");
    }),
    t.test("from remotion.config.js too", async (t) => {
      const run = await stills(t, { files: { "remotion.config.js": config("Config.setChromiumOpenGlRenderer('egl');") } });
      for (const what of steps) assert.deepEqual(glOf(run, what), ["egl"], run.out);
    }),
    t.test("--gl wins over the file", async (t) => {
      const run = await stills(t, { files: { "remotion.config.ts": config('Config.setChromiumOpenGlRenderer("angle");') }, args: ["12", "--gl", "swangle"] });
      for (const what of steps) assert.deepEqual(glOf(run, what), ["swangle"], run.out);
      assert.equal(run.renderer.filter((r) => r.what === "renderStill").length, 1, "--gl and its value aren't read as frames");
    }),
    t.test("a project that sets none is rendered as before", async (t) => {
      const [none, other] = await Promise.all([stills(t, {}), stills(t, { files: { "remotion.config.ts": config('// Config.setChromiumOpenGlRenderer("angle");') } })]);
      for (const run of [none, other]) {
        assert.equal(run.status, 0, run.out);
        for (const what of steps) assert.deepEqual(glOf(run, what), [null], run.out);
      }
    }),
    t.test("a setting picked in code is left to Remotion's own command, which reads the file, and the run says so", async (t) => {
      const run = await stills(t, { files: { "remotion.config.ts": config('Config.setChromiumOpenGlRenderer(process.platform === "linux" ? "egl" : "angle");') } });
      assert.equal(run.status, 0, run.out);
      assert.deepEqual(run.renderer, [], "the renderer that can't read the file isn't used");
      assert.deepEqual(run.command.map((c) => c[0]), ["bundle", "still", "still"]);
      assert.match(run.out, /remotion\.config\.ts[^\n]*--gl/, run.out);
    }),
    t.test("when the one browser fails, the frame-by-frame way gets --gl too", async (t) => {
      const run = await stills(t, { args: ["12", "--gl", "angle"], env: { STILLS_TEST_FAILS: "1" } });
      const still = run.command.find((c) => c[0] === "still");
      assert.ok(still?.includes("--gl=angle"), `${JSON.stringify(run.command)}\n${run.out}`);
      const plain = await stills(t, { args: ["12"], env: { STILLS_TEST_FAILS: "1" } });
      assert.ok(!plain.command.flat().some((a) => a.startsWith("--gl")), JSON.stringify(plain.command));
    }),
  ]);
});

test("glFromConfig reads the setting, and knows when it can't", () => {
  const read = (line) => glFromConfig(config(line));
  assert.deepEqual(read('Config.setChromiumOpenGlRenderer("angle");'), { gl: "angle" });
  assert.deepEqual(read("Config.setChromiumOpenGlRenderer( 'angle-egl' , );"), { gl: "angle-egl" });
  assert.deepEqual(read('Config\n  .setChromiumOpenGlRenderer("angle" as const);'), { gl: "angle" });
  assert.deepEqual(read(""), {});
  assert.deepEqual(read('// Config.setChromiumOpenGlRenderer("angle");'), {});
  assert.deepEqual(read('/*\nConfig.setChromiumOpenGlRenderer("angle");\n*/'), {});
  assert.deepEqual(read('// see https://www.remotion.dev/docs/gl\nConfig.setChromiumOpenGlRenderer("angle"); // for the cars'), { gl: "angle" });
  assert.deepEqual(read("Config.setChromiumOpenGlRenderer(pick());"), { inCode: true });
  assert.deepEqual(read('if (linux) Config.setChromiumOpenGlRenderer("egl");\nelse Config.setChromiumOpenGlRenderer("angle");'), { inCode: true });
});
