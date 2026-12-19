// Which Python the scripts run. On Windows `python` may be missing, or be the
// Microsoft Store's stand-in that only opens the Store, while Python from
// python.org answers to the `py` launcher. The scripts must find it there.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const SCRIPTS = join(dirname(fileURLToPath(import.meta.url)), "../../skills/mshmsh-video/scripts");
const load = () => import(pathToFileURL(join(SCRIPTS, "python.mjs")).href);
// A stand-in for "does this command run Python 3": only the named ones do.
const probeFor = (...working) => (cmd, args) => working.includes([cmd, ...args].join(" "));

test("on Windows without a working python, the scripts use the py launcher", async () => {
  const { findPython } = await load();
  assert.deepEqual(findPython({ platform: "win32", env: {}, probe: probeFor("py -3") }), { cmd: "py", args: ["-3"], name: "py -3" });
});

test("on Windows python comes first when it runs", async () => {
  const { findPython } = await load();
  assert.equal(findPython({ platform: "win32", env: {}, probe: probeFor("python", "py -3") }).name, "python");
});

test("elsewhere python3 comes first, then python", async () => {
  const { findPython } = await load();
  assert.equal(findPython({ platform: "linux", env: {}, probe: probeFor("python3", "python") }).name, "python3");
  assert.equal(findPython({ platform: "darwin", env: {}, probe: probeFor("python") }).name, "python");
});

test("PYTHON is used as it is, without trying anything", async () => {
  const { findPython } = await load();
  const probe = () => assert.fail("nothing should be tried when PYTHON is set");
  const venv = "C:\\work\\tts\\.venv\\Scripts\\python.exe";
  assert.deepEqual(findPython({ platform: "win32", env: { PYTHON: venv }, probe }), { cmd: venv, args: [], name: venv });
});

test("with no Python at all, the install hints still name the usual command", async () => {
  const { findPython } = await load();
  assert.equal(findPython({ platform: "win32", env: {}, probe: probeFor() }).name, "python");
  assert.equal(findPython({ platform: "linux", env: {}, probe: probeFor() }).name, "python3");
});

test("the Python found on this machine runs Python 3", async (t) => {
  const { findPython } = await load();
  const { PYTHON, ...env } = process.env;
  const found = findPython({ env });
  const three = ([cmd, ...args]) => spawnSync(cmd, [...args, "-c", "import sys; sys.exit(0 if sys.version_info[0] == 3 else 1)"]).status === 0;
  if (![["python3"], ["python"], ["py", "-3"]].some(three)) return t.skip("no Python 3 here");
  const r = spawnSync(found.cmd, [...found.args, "-c", "import sys; print(sys.version_info[0])"], { encoding: "utf8" });
  assert.equal(r.status, 0, `${found.name} doesn't run`);
  assert.equal(r.stdout.trim(), "3");
});

test("no script picks a Python by itself", () => {
  const own = readdirSync(SCRIPTS)
    .filter((f) => f.endsWith(".mjs") && f !== "python.mjs")
    .filter((f) => /process\.env\.PYTHON\b|(?:execFileSync|spawnSync|spawn|execSync|run)\(\s*["']python3?["']|["']python3?["']\s*:\s*["']python3?["']/.test(readFileSync(join(SCRIPTS, f), "utf8")));
  assert.deepEqual(own, []);
});

test("make-voice names the Python it found in its install line", () => {
  const code = readFileSync(join(SCRIPTS, "make-voice.mjs"), "utf8");
  assert.doesNotMatch(code, /To align them to the voice instead: python -m pip/);
});

test("Kokoro through Python without kokoro-onnx says what to install", async (t) => {
  const { findPython } = await load();
  const found = findPython();
  if (spawnSync(found.cmd, [...found.args, "-c", "import sys"]).status !== 0) return t.skip("no Python 3 here");
  if (spawnSync(found.cmd, [...found.args, "-c", "import kokoro_onnx"]).status === 0) return t.skip("kokoro-onnx is installed here");
  const { kokoroSpeaker } = await import(pathToFileURL(join(SCRIPTS, "voice-engines.mjs")).href);
  const before = process.env.KOKORO_ENGINE;
  process.env.KOKORO_ENGINE = "python";
  t.after(() => (before === undefined ? delete process.env.KOKORO_ENGINE : (process.env.KOKORO_ENGINE = before)));
  await assert.rejects(kokoroSpeaker().speak("Hello.", "af_heart"), /Kokoro through Python failed .*It needs: .* -m pip install kokoro-onnx soundfile/s);
});
