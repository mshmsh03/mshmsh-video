// `hf check` and `hf snapshot` used to leave headless Chrome running for 5 minutes after they returned.
// The HyperFrames CLI does it on purpose: after `check` or `snapshot` it keeps a "warm check" server
// (dist/warmCheck.js, idle timeout 300000 ms) with a browser ready for the next run, unless the output is a
// terminal, CI is set, or HYPERFRAMES_NO_WARM_CHECK=1. A background session has no terminal, so each run left
// a server and a Chrome behind. The launcher (plugin-cli.mjs) is HeyGen's file and passes the environment
// through, so the fix is the variable on the launcher lines in references/hyperframes.md.
// The stand-in below is a made-up CLI with the same gate, so this runs with no network and no Chrome.
// Run from the repo root: node --test .github/tests/hfchrome.test.mjs

import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const skill = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "skills", "mshmsh-video");
const launcherPath = join(skill, "hyperframes", "hyperframes", "scripts", "plugin-cli.mjs");
const doc = readFileSync(join(skill, "references", "hyperframes.md"), "utf8").replace(/\r\n/g, "\n");

// The two launcher lines in "Running the CLI" (the ones that run node, not the lines that find the folder).
const bashLine = doc.split("\n").find((l) => /^\s*- Bash: `.*node ".*plugin-cli\.mjs/.test(l));
const psLine = doc.split("\n").find((l) => /^\s*- PowerShell: `.*node ".*plugin-cli\.mjs/.test(l));
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const waitFor = async (check, ms = 5000) => {
  for (let t = 0; t < ms; t += 50) {
    if (check()) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return check();
};
// The variables a documented line sets, read the way the shell would: only those before `node`.
const beforeNode = (line) => line.split(/\bnode "/)[0];
const bashEnv = () => Object.fromEntries([...beforeNode(bashLine).matchAll(/\b(HYPERFRAMES_[A-Z_]+)=(\S+)/g)].map((m) => [m[1], m[2]]));
const psEnv = () => Object.fromEntries([...beforeNode(psLine).matchAll(/\$env:(HYPERFRAMES_[A-Z_]+)='([^']*)'/g)].map((m) => [m[1], m[2]]));

test("the documented launcher lines are there", () => {
  assert.ok(bashLine, "Bash launcher line");
  assert.ok(psLine, "PowerShell launcher line");
});

test("the Bash launcher line turns the warm check off", () => {
  assert.equal(bashEnv().HYPERFRAMES_NO_WARM_CHECK, "1");
});

test("the PowerShell launcher line turns the warm check off", () => {
  assert.equal(psEnv().HYPERFRAMES_NO_WARM_CHECK, "1");
});

test("the lines still keep telemetry off and skip HeyGen's skills", () => {
  for (const env of [bashEnv(), psEnv()]) {
    assert.equal(env.HYPERFRAMES_NO_TELEMETRY, "1");
    assert.equal(env.HYPERFRAMES_SKIP_SKILLS, "1");
  }
});

test("the launcher hands the variable to the CLI, for a command and for a helper script", async () => {
  const { invocation } = await import(pathToFileURL(launcherPath).href);
  for (const env of [bashEnv(), psEnv()]) {
    for (const args of [["check"], ["snapshot"], ["--script", "x.mjs", "check"]]) {
      for (const platform of ["linux", "win32"]) {
        const got = invocation(args, {
          cwd: tmpdir(),
          version: undefined,
          env: { ...env, npm_config_cache: "dropped" },
          platform,
          npmCwd: tmpdir(),
          pathExists: () => true,
          node: join(tmpdir(), "node"),
        });
        assert.equal(got.env.HYPERFRAMES_NO_WARM_CHECK, "1", `${args[0]} on ${platform}`);
        assert.equal(got.env.npm_config_cache, undefined, "the launcher still drops npm settings");
      }
    }
  }
});

test("the doc says what lingers when the variable is missing, for how long, and how to stop only it", () => {
  assert.match(doc, /warmCheck\.js/);
  assert.match(doc, /5 minutes|300000/);
  assert.match(doc, /by (its )?process id|by pid/i);
  assert.match(doc, /HYPERFRAMES_NO_WARM_CHECK/);
  assert.match(doc, /Never stop a Chrome you did not start/);
  assert.match(doc, /taskkill \/T \/F \/PID/);
});

// --- A stand-in for the CLI, run through the real launcher ---------------------------------------------
// The launcher starts `npx` (on Windows: node npx-cli.js, found from npm_execpath). The stand-in sits in its place.
// Like the real CLI, it starts a detached child that outlives it unless the output is a terminal, CI is set, or
// HYPERFRAMES_NO_WARM_CHECK=1. It writes the child's process id to $STANDIN_PIDS.
const STANDIN = `
const { spawn } = require("node:child_process");
const { appendFileSync } = require("node:fs");
const env = process.env;
const warm = !process.stdout.isTTY && !process.stderr.isTTY && !env.CI && env.HYPERFRAMES_NO_WARM_CHECK !== "1";
if (warm) {
  const child = spawn(process.execPath, ["-e", "setTimeout(() => {}, 60000)"], { detached: true, stdio: "ignore", cwd: require("node:os").tmpdir() });
  child.unref();
  appendFileSync(env.STANDIN_PIDS, child.pid + "\\n");
}
`;

// Runs the launcher with the stand-in in place of npx, from a project folder, with `env` as the person's
// documented variables. Returns the child ids the stand-in started and one process the test started itself.
const runLauncher = async (t, env) => {
  const dir = mkdtempSync(join(tmpdir(), "mshmsh-video-hfchrome-"));
  const bystander = spawn(process.execPath, ["-e", "setTimeout(() => {}, 60000)"], { stdio: "ignore" });
  const pidsFile = join(dir, "pids.txt");
  const started = () => (existsSync(pidsFile) ? readFileSync(pidsFile, "utf8").split("\n").filter(Boolean).map(Number) : []);
  t.after(() => {
    for (const pid of [bystander.pid, ...started()]) {
      try {
        process.kill(pid);
      } catch {}
    }
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });
  const home = join(dir, "home");
  const project = join(dir, "project");
  const bin = join(dir, "bin");
  for (const d of [home, project, bin]) mkdirSync(d, { recursive: true });
  chmodSync(home, 0o700);
  writeFileSync(join(dir, "standin.cjs"), STANDIN);
  const base = { ...process.env, ...env, HOME: home, USERPROFILE: home, STANDIN_PIDS: pidsFile };
  for (const name of Object.keys(base)) if (/^(CI|npm_config_.*|HYPERFRAMES_.*)$/i.test(name) && !(name in env) && name !== "STANDIN_PIDS") delete base[name];
  if (process.platform === "win32") {
    // The launcher runs <npm_execpath's folder>/npx-cli.js with node.
    writeFileSync(join(bin, "npx-cli.js"), STANDIN);
    base.npm_execpath = join(bin, "npm-cli.js");
  } else {
    writeFileSync(join(bin, "npx"), `#!/bin/sh\nexec "${process.execPath}" "${join(dir, "standin.cjs")}" "$@"\n`);
    chmodSync(join(bin, "npx"), 0o755);
    base.PATH = `${bin}${delimiter}${process.env.PATH}`;
  }
  const r = spawnSync(process.execPath, [launcherPath, "check"], { cwd: project, env: base, stdio: ["ignore", "pipe", "pipe"], encoding: "utf8", timeout: 60000 });
  assert.equal(r.status, 0, `${r.stdout}${r.stderr}`);
  await new Promise((resolve) => setTimeout(resolve, 200));
  return { children: started(), bystander: bystander.pid };
};

test("stand-in: with the documented variables the launcher returns with nothing of its own left running", async (t) => {
  const { children, bystander } = await runLauncher(t, bashEnv());
  assert.deepEqual(children.filter(alive), [], "a child the CLI started is still running");
  assert.ok(alive(bystander), "a process the launcher did not start must be left alone");
});

test("stand-in: the same with the PowerShell line's variables", async (t) => {
  const { children, bystander } = await runLauncher(t, psEnv());
  assert.deepEqual(children.filter(alive), []);
  assert.ok(alive(bystander));
});

test("stand-in: the stand-in itself does leave a child when the variable is missing (so the test can tell)", async (t) => {
  const { children, bystander } = await runLauncher(t, {});
  assert.equal(children.length, 1, "the stand-in starts one child without the variable");
  assert.ok(await waitFor(() => alive(children[0])), "and it outlives the launcher");
  assert.ok(alive(bystander));
});
