// Tests for voice-samples.mjs when one voice crashes the whole process (a
// segfault in a native engine, which no try/catch can catch). Run from the repo root:
//   node --test .github/tests/*.test.mjs
//
// The real script runs in a scratch project with stand-ins for the two engines
// that load native code: kokoro-js (speaks a tone) and sherpa-onnx-node (speaks a
// tone, except voice F1, which kills the process). The "models" are empty files
// in a scratch folder. No download, no key, no GPU; needs ffmpeg like the other
// tests that write audio, and skips without it.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { writeWav } from "../../skills/mshmsh-video/scripts/voice-engines.mjs";

const SCRIPTS = fileURLToPath(new URL("../../skills/mshmsh-video/scripts/", import.meta.url));
const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;

const put = (root, path, text) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};

// The tone both stand-ins speak (0.5 s at 24 kHz).
const TONE = "Float32Array.from({ length: 12000 }, (_, i) => Math.sin(i / 8) * 0.3)";

// A project folder: the skill's scripts, the two stand-in packages and the
// fake model files. `crash` is what sherpa's F1 voice does: "exit139" or "signal".
const project = (t, crash) => {
  const root = mkdtempSync(join(tmpdir(), "mshmsh-video-test-"));
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  mkdirSync(join(root, "scripts"));
  for (const name of readdirSync(SCRIPTS)) if (/\.(mjs|py|json)$/.test(name)) copyFileSync(join(SCRIPTS, name), join(root, "scripts", name));
  put(root, "package.json", '{"type":"module"}');
  put(
    root,
    "node_modules/kokoro-js/package.json",
    '{"name":"kokoro-js","type":"module","main":"index.js"}',
  );
  put(
    root,
    "node_modules/kokoro-js/index.js",
    `export class KokoroTTS {
  static async from_pretrained() { return new KokoroTTS(); }
  async generate() { return { audio: ${TONE}, sampling_rate: 24000 }; }
}`,
  );
  const die = { signal: 'process.kill(process.pid, "SIGSEGV"); setTimeout(() => {}, 5000)', access: "process.exit(0xC0000005)" }[crash] ?? "process.exit(139)";
  put(root, "node_modules/sherpa-onnx-node/package.json", '{"name":"sherpa-onnx-node","type":"module","main":"index.js"}');
  put(
    root,
    "node_modules/sherpa-onnx-node/index.js",
    `export default {
  GenerationConfig: class { constructor(o) { Object.assign(this, o); } },
  OfflineTts: class {
    generate({ sid, generationConfig }) {
      // Pocket (it sends a reference recording) always dies; Supertonic's F1 does.
      if (generationConfig?.referenceAudio || sid === 0) { process.stderr.write("The requested API version [28] is not available\\n"); ${die}; }
      return { samples: ${TONE}, sampleRate: 44100 };
    }
  },
};`,
  );
  const models = join(root, "models");
  const files = join(models, "sherpa-onnx-supertonic-3-tts-int8-2026-05-11");
  put(files, "vocoder.int8.onnx", "");
  put(join(models, "sherpa-onnx-pocket-tts-int8-2026-01-26"), "lm_main.int8.onnx", "");
  mkdirSync(join(models, "pocket-voices"));
  writeWav(join(models, "pocket-voices/alba.wav"), Float32Array.from({ length: 24000 }, (_, i) => Math.sin(i / 8) * 0.3), 24000);
  return { root, models };
};

const samples = (root, models, voices, extra = {}) => {
  mkdirSync(join(root, "tmp"), { recursive: true });
  return spawnSync(process.execPath, ["scripts/voice-samples.mjs", "A line to say.", "--voices", voices], {
    cwd: root,
    encoding: "utf8",
    timeout: 120000,
    env: { ...process.env, MSHMSH_VIDEO_MODELS: models, KOKORO_ENGINE: "", TMPDIR: join(root, "tmp"), TEMP: join(root, "tmp"), TMP: join(root, "tmp"), ...extra },
  });
};

const lines = (root) => readFileSync(join(root, "out/voice-samples/list.txt"), "utf8").trim().split("\n");

for (const crash of ["exit139", "signal", "access"]) {
  test(`a voice that dies (${crash}) is skipped; the others still make all.mp3 and list.txt`, { skip: !hasFfmpeg && "no ffmpeg here" }, (t) => {
    if (crash === "signal" && process.platform === "win32") return t.skip("a POSIX signal; Windows is covered by exit 139");
    if (crash === "access" && process.platform !== "win32") return t.skip("Windows' access violation code; elsewhere it is a signal");
    const { root, models } = project(t, crash);
    const run = samples(root, models, "af_heart,supertonic:F1,supertonic:F2,af_bella");
    assert.equal(run.status, 0, `exit ${run.status} ${run.signal ?? ""}\n${run.stdout}\n${run.stderr}`);
    const list = lines(root);
    assert.equal(list.filter((l) => /^\d+\. /.test(l)).length, 3, list.join("\n"));
    assert.match(list.join("\n"), /^1\. af_heart: /m);
    assert.match(list.join("\n"), /^2\. supertonic:F2: /m, "the voices are numbered without a gap");
    assert.match(list.join("\n"), /^3\. af_bella: /m);
    const skipped = list.filter((l) => /supertonic:F1/.test(l) && /skipped/i.test(l));
    assert.equal(skipped.length, 1, `one line says F1 was skipped:\n${list.join("\n")}`);
    assert.match(skipped[0], { signal: /crashed \(SIGSEGV\)/, access: /crashed \(0xC0000005\)/ }[crash] ?? /crashed \(exit 139\)/, "the line says how it died");
    assert.match(skipped[0], /API version \[28\]/, "and what the engine said last");
    assert.equal(skipped[0].split("\n").length, 1);
    assert.match(run.stdout, /skipped supertonic:F1/);
    assert.ok(existsSync(join(root, "out/voice-samples/all.mp3")) || existsSync(join(root, "out/voice-samples/all.wav")));
    assert.ok(existsSync(join(root, "out/voice-samples/02-supertonic_F2.wav")));
    assert.ok(existsSync(join(root, "out/voice-samples/01-af_heart.wav")), "Kokoro's sample is kept");
    assert.deepEqual(readdirSync(join(root, "tmp")), [], "no temporary folder is left behind");
  });
}

test("a Pocket voice that dies is skipped the same way", { skip: !hasFfmpeg && "no ffmpeg here" }, (t) => {
  const { root, models } = project(t, "exit139");
  const run = samples(root, models, "af_heart,pocket:alba,supertonic:F2");
  assert.equal(run.status, 0, `exit ${run.status}\n${run.stdout}\n${run.stderr}`);
  const list = lines(root).join("\n");
  assert.match(list, /^1\. af_heart: /m);
  assert.match(list, /^2\. supertonic:F2: /m);
  assert.match(list, /^skipped pocket:alba: crashed \(exit 139\)/m);
});

test("when no voice crashes, every voice is listed and none is skipped", { skip: !hasFfmpeg && "no ffmpeg here" }, (t) => {
  const { root, models } = project(t, "exit139");
  const run = samples(root, models, "af_heart,supertonic:F2,supertonic:M1");
  assert.equal(run.status, 0, `${run.stdout}\n${run.stderr}`);
  const list = lines(root);
  assert.equal(list.length, 3, list.join("\n"));
  assert.ok(!/skipped/i.test(list.join("\n")));
});

test("a voice that only throws is still skipped with its own message", { skip: !hasFfmpeg && "no ffmpeg here" }, (t) => {
  const { root, models } = project(t, "exit139");
  const run = samples(root, models, "af_heart,supertonic:X9,supertonic:F2");
  assert.equal(run.status, 0, `${run.stdout}\n${run.stderr}`);
  const skipped = lines(root).filter((l) => /skipped/i.test(l));
  assert.equal(skipped.length, 1);
  assert.match(skipped[0], /supertonic:X9.*Supertonic's voices are F1/);
  assert.ok(!/exited|crashed/.test(skipped[0]), "a plain error is its own message, not 'exited with code 1'");
});

test("when every voice dies, it stops with a message, as before", { skip: !hasFfmpeg && "no ffmpeg here" }, (t) => {
  const { root, models } = project(t, "exit139");
  const run = samples(root, models, "supertonic:F1");
  assert.notEqual(run.status, 0);
  assert.match(run.stderr, /No voice could be sampled/);
});
