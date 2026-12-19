// Word times aligned to the voice: make-voice sends every scene still timed
// from the pauses to scripts/align-words.py (Whisper through faster-whisper)
// and puts the times it gets back in the captions. A stand-in aligner here
// returns known times, so these tests need no model; align-words.py's own
// rules are checked through Python without faster-whisper.

import assert from "node:assert/strict";
import { execFile, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { voiceLang, writeWav } from "../../skills/mshmsh-video/scripts/voice-engines.mjs";

const SCRIPTS = fileURLToPath(new URL("../../skills/mshmsh-video/scripts/", import.meta.url));
const SR = 24000;
const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;
// A Python 3 that runs: python3 on Linux and macOS, py on Windows (where
// "python" may be the Microsoft Store's placeholder).
const PYTHON = [process.env.PYTHON, "python3", "python", "py"].find(
  (cmd) => cmd && spawnSync(cmd, ["-c", "import sys; print(sys.version_info[0])"], { encoding: "utf8" }).stdout?.trim() === "3",
);

const scratch = (t) => {
  const dir = mkdtempSync(join(tmpdir(), "mshmsh-video-align-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
};
const put = (root, path, text) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};
const tone = (seconds) => Float32Array.from({ length: Math.round(seconds * SR) }, (_, i) => 0.3 * Math.sin((2 * Math.PI * 180 * i) / SR));
const silence = (seconds) => new Float32Array(Math.round(seconds * SR));
const voiceFile = (dir, id) => {
  const parts = [tone(0.4), silence(0.3), tone(1.2)];
  const all = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    all.set(p, at);
    at += p.length;
  }
  mkdirSync(join(dir, "out", "voice-raw"), { recursive: true });
  writeWav(join(dir, "out", "voice-raw", `${id}.wav`), all, SR);
};

// The stand-in aligner: "ok" gives word k the time 0.05 + 0.3k, "short" one
// word too few, "missing" behaves like a Python without faster-whisper (exit 3). It keeps what it was
// asked in aligner-input.json.
const aligner = (dir, mode) => {
  const path = join(dir, "fake-align.py");
  writeFileSync(
    path,
    `import json, sys
job = json.loads(sys.stdin.buffer.read().decode("utf-8"))
open("aligner-input.json", "w", encoding="utf-8").write(json.dumps(job, ensure_ascii=False))
if ${JSON.stringify(mode)} == "missing":
    sys.stderr.write("faster-whisper is not installed\\n")
    sys.exit(3)
short = 1 if ${JSON.stringify(mode)} == "short" else 0
out = {j["id"]: {"words": [[0.05 + 0.3 * k, 0.3 + 0.3 * k] for k in range(len(j["text"].split()) - short)], "as": "fa"} for j in job["jobs"]}
sys.stdout.write(json.dumps(out))
`,
  );
  return path;
};

const STORY = { fps: 30, transitionFrames: 0, leadIn: 0, tail: 0.2, voice: "recorded", clean: false, lang: "ckb" };
const makeVoice = async (dir, alignerPath, args = []) => {
  try {
    const { stdout } = await promisify(execFile)(process.execPath, [join(SCRIPTS, "make-voice.mjs"), ...args], {
      cwd: dir,
      env: { ...process.env, PYTHON, MSHMSH_VIDEO_ALIGNER: alignerPath },
    });
    return { code: 0, stdout };
  } catch (error) {
    return { code: error.code, stdout: `${error.stdout ?? ""}${error.stderr ?? ""}` };
  }
};
const voiceJson = (dir) => JSON.parse(readFileSync(join(dir, "src", "story", "voice.json"), "utf8"));
const skip = !hasFfmpeg ? "needs ffmpeg" : !PYTHON ? "needs Python 3" : false;

test("make-voice puts the aligner's word times in the captions of a voice that gives none", { skip }, async (t) => {
  const dir = scratch(t);
  const scenes = [{ id: "one", text: "یەک، دوو سێ چوار" }, { id: "two", text: "Dr. Ahmed", say: "Doctor Ahmed" }];
  put(dir, "src/story/story.json", JSON.stringify({ ...STORY, scenes }));
  voiceFile(dir, "one");
  voiceFile(dir, "two");
  const r = await makeVoice(dir, aligner(dir, "ok"));
  assert.equal(r.code, 0, r.stdout);
  const [scene, two] = voiceJson(dir).scenes;
  assert.deepEqual(scene.captions.map((c) => c.startMs), [50, 350, 650, 950]);
  assert.deepEqual(scene.captions.map((c) => c.text), ["یەک،", " دوو", " سێ", " چوار"]);
  assert.equal(scene.timedBy, "aligned");
  assert.match(r.stdout, /one: 4 words aligned to the voice/);
  const asked = JSON.parse(readFileSync(join(dir, "aligner-input.json"), "utf8"));
  assert.equal(asked.model, "small");
  assert.equal(asked.jobs[0].lang, "ckb");
  assert.equal(asked.jobs[0].text, "یەک، دوو سێ چوار");
  assert.match(asked.jobs[0].audio.replace(/\\/g, "/"), /public\/voice\/one\.wav$/);
  // The aligner hears what was said; the captions show what is written.
  assert.equal(asked.jobs[1].text, "Doctor Ahmed");
  assert.deepEqual(two.captions.map((c) => c.text), ["Dr.", " Ahmed"]);
  assert.equal(two.timedBy, "aligned");
});

test("without faster-whisper the words stay timed from the pauses, and make-voice says how to align them", { skip }, async (t) => {
  const dir = scratch(t);
  put(dir, "src/story/story.json", JSON.stringify({ ...STORY, scenes: [{ id: "one", text: "یەک، دوو سێ چوار" }] }));
  voiceFile(dir, "one");
  const r = await makeVoice(dir, aligner(dir, "missing"));
  assert.equal(r.code, 0, r.stdout);
  const scene = voiceJson(dir).scenes[0];
  assert.equal(scene.timedBy, "pauses");
  assert.notDeepEqual(scene.captions.map((c) => c.startMs), [50, 350, 650, 950]);
  assert.match(r.stdout, /pip install faster-whisper/);
});

test("a scene whose say and text differ in word count keeps the pause timing", { skip }, async (t) => {
  const dir = scratch(t);
  put(dir, "src/story/story.json", JSON.stringify({ ...STORY, scenes: [{ id: "one", text: "یەک دوو", say: "یەک و دوو" }] }));
  voiceFile(dir, "one");
  const r = await makeVoice(dir, aligner(dir, "ok"));
  assert.equal(r.code, 0, r.stdout);
  const scene = voiceJson(dir).scenes[0];
  assert.equal(scene.timedBy, "pauses");
  assert.equal(scene.captions.length, 2);
  assert.equal(existsSync(join(dir, "aligner-input.json")), false);
});

test("an answer with the wrong number of words is not used", { skip }, async (t) => {
  const dir = scratch(t);
  put(dir, "src/story/story.json", JSON.stringify({ ...STORY, scenes: [{ id: "one", text: "یەک، دوو سێ چوار" }] }));
  voiceFile(dir, "one");
  const r = await makeVoice(dir, aligner(dir, "short"));
  assert.equal(r.code, 0, r.stdout);
  const scene = voiceJson(dir).scenes[0];
  assert.equal(scene.timedBy, "pauses");
  assert.equal(scene.captions.length, 4);
});

test("a draft never starts the aligner", { skip }, async (t) => {
  const dir = scratch(t);
  put(dir, "src/story/story.json", JSON.stringify({ ...STORY, scenes: [{ id: "one", text: "یەک، دوو سێ چوار" }] }));
  const r = await makeVoice(dir, aligner(dir, "ok"), ["--draft"]);
  assert.equal(r.code, 0, r.stdout);
  assert.equal(voiceJson(dir).scenes[0].timedBy, "draft");
  assert.equal(existsSync(join(dir, "aligner-input.json")), false);
});

test("without a lang in story.json, the language comes from the voice", { skip }, async (t) => {
  const dir = scratch(t);
  const { lang, ...noLang } = STORY;
  put(dir, "src/story/story.json", JSON.stringify({ ...noLang, voice: "f5:studio-male", scenes: [{ id: "one", text: "یەک، دوو سێ چوار" }] }));
  voiceFile(dir, "one");
  const r = await makeVoice(dir, aligner(dir, "ok"));
  assert.equal(r.code, 0, r.stdout);
  assert.equal(JSON.parse(readFileSync(join(dir, "aligner-input.json"), "utf8")).jobs[0].lang, "ckb");
  assert.equal(voiceLang("ar-IQ-RanaNeural"), "ar");
  assert.equal(voiceLang("tr-TR-EmelNeural"), "tr");
  assert.equal(voiceLang("af_heart"), "en");
  assert.equal(voiceLang("pocket:alba"), "en");
  assert.equal(voiceLang("mms:ckb"), "ckb");
  assert.equal(voiceLang("recorded"), null);
  assert.equal(voiceLang("gemini:Charon"), null);
  assert.equal(voiceLang("supertonic:F2"), null);
});

test('"align": false keeps the pause timing and never starts the aligner', { skip }, async (t) => {
  const dir = scratch(t);
  put(dir, "src/story/story.json", JSON.stringify({ ...STORY, align: false, scenes: [{ id: "one", text: "یەک، دوو سێ چوار" }] }));
  voiceFile(dir, "one");
  const r = await makeVoice(dir, aligner(dir, "ok"));
  assert.equal(r.code, 0, r.stdout);
  assert.equal(voiceJson(dir).scenes[0].timedBy, "pauses");
  assert.equal(existsSync(join(dir, "aligner-input.json")), false);
});

test("a scene reused from the last run is aligned without being spoken again, and only once", { skip }, async (t) => {
  const dir = scratch(t);
  // No lang, so the English line counts as English (a recording not transcribed).
  const { lang, ...noLang } = STORY;
  const scenes = [{ id: "one", text: "یەک، دوو سێ چوار" }, { id: "two", text: "one two three" }];
  put(dir, "src/story/story.json", JSON.stringify({ ...noLang, transcribe: false, scenes }));
  voiceFile(dir, "one");
  voiceFile(dir, "two");
  assert.equal((await makeVoice(dir, aligner(dir, "missing"))).code, 0);
  assert.equal(voiceJson(dir).scenes[0].timedBy, "pauses");
  // A voice.json written before scenes recorded how they were timed.
  const old = voiceJson(dir);
  for (const scene of old.scenes) delete scene.timedBy;
  put(dir, "src/story/voice.json", JSON.stringify(old));
  const r = await makeVoice(dir, aligner(dir, "ok"));
  assert.equal(r.code, 0, r.stdout);
  assert.match(r.stdout, /one: .*unchanged \(reused\)/);
  const [scene, two] = voiceJson(dir).scenes;
  assert.equal(scene.timedBy, "aligned");
  assert.deepEqual(scene.captions.map((c) => c.startMs), [50, 350, 650, 950]);
  // An English line in a recording that wasn't transcribed was timed from the pauses too.
  assert.equal(two.timedBy, "aligned");
  rmSync(join(dir, "aligner-input.json"));
  assert.equal((await makeVoice(dir, aligner(dir, "ok"))).code, 0);
  assert.equal(existsSync(join(dir, "aligner-input.json")), false);
  assert.equal(voiceJson(dir).scenes[0].timedBy, "aligned");
});

test("align-words.py aligns Sorani as Persian, and a word that starts in a pause starts where the sound comes back", { skip: PYTHON ? false : "needs Python 3" }, () => {
  const code = `
import importlib.util, json, sys
spec = importlib.util.spec_from_file_location("align_words", sys.argv[1])
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
known = {"en", "ar", "fa", "tr"}
print(json.dumps({
  "ckb": m.resolve_lang("ckb", "کورد", known),
  "ar": m.resolve_lang("ar", "مرحبا", known),
  "guess_kurdish": m.resolve_lang(None, "ڕێگای ئازادی", known),
  "guess_arabic": m.resolve_lang(None, "مرحبا بكم", known),
  "guess_persian": m.resolve_lang(None, "این یک کتاب است", known),
  "ku_arabic_script": m.resolve_lang("ku", "ڕێگای ئازادی", known),
  "guess_latin": m.resolve_lang(None, "hello there", known),
  "kurmanji": m.resolve_lang("ku", "Rojbas", known),
  "tr": m.resolve_lang("tr", "Merhaba", known),
  "fixed": m.fix_starts([[0.0, 0.5], [0.62, 0.66], [1.4, 1.8]], [[0.5, 0.7]]),
  "fixed_early": m.fix_starts([[0.485, 0.6]], [[0.5, 0.7]]),
}))
`;
  const r = spawnSync(PYTHON, ["-c", code, join(SCRIPTS, "align-words.py")], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const got = JSON.parse(r.stdout);
  assert.equal(got.ckb, "fa");
  assert.equal(got.ar, "ar");
  assert.equal(got.guess_kurdish, "fa");
  assert.equal(got.guess_arabic, "ar");
  assert.equal(got.guess_persian, "fa");
  assert.equal(got.ku_arabic_script, "fa");
  assert.equal(got.guess_latin, "en");
  assert.equal(got.kurmanji, null);
  assert.equal(got.tr, "tr");
  assert.deepEqual(got.fixed, [[0.0, 0.5], [0.7, 0.7], [1.4, 1.8]]);
  // A word Whisper starts just before the silence starts in it too.
  assert.deepEqual(got.fixed_early, [[0.7, 0.7]]);
});

test("align-words.py: a scene the aligner can't do is skipped with the reason, and the others still align", { skip: PYTHON ? false : "needs Python 3" }, () => {
  const code = `
import importlib.util, json, sys
spec = importlib.util.spec_from_file_location("align_words", sys.argv[1])
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
m.decode = lambda path: [0.0] * (16000 * (40 if path == "long.wav" else 2))
m.find_pauses = lambda samples: []
def align(model, samples, words, lang):
    if words[0] == "broken":
        raise ValueError("no such token")
    return [[0.1 * k, 0.1 * k + 0.05] for k in range(len(words))]
m.align = align
loaded = []
job = {"model": "base", "jobs": [
  {"id": "a", "audio": "a.wav", "text": "broken words", "lang": "en"},
  {"id": "b", "audio": "b.wav", "text": "fine words here", "lang": "en"},
  {"id": "c", "audio": "long.wav", "text": "too long", "lang": "en"},
  {"id": "d", "audio": "d.wav", "text": "Rojbas", "lang": "ku"},
]}
print(json.dumps({"out": m.run(job, lambda name: loaded.append(name) or "model", {"en", "fa"}), "loaded": loaded}))
`;
  const r = spawnSync(PYTHON, ["-c", code, join(SCRIPTS, "align-words.py")], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const { out, loaded } = JSON.parse(r.stdout);
  assert.match(out.a.skipped, /no such token/);
  assert.deepEqual(out.b.words, [[0, 0.05], [0.1, 0.15], [0.2, 0.25]]);
  assert.match(out.c.skipped, /30 s/);
  assert.match(out.d.skipped, /ku/);
  assert.deepEqual(loaded, ["base"]);
});

test("align-words.py without faster-whisper exits 3 with the line that installs it", { skip: PYTHON ? false : "needs Python 3" }, (t) => {
  if (spawnSync(PYTHON, ["-c", "import faster_whisper"]).status === 0) return t.skip("faster-whisper is installed here");
  const r = spawnSync(PYTHON, [join(SCRIPTS, "align-words.py")], { input: JSON.stringify({ jobs: [] }), encoding: "utf8" });
  assert.equal(r.status, 3);
  assert.match(r.stderr, /python -m pip install faster-whisper/);
});

test("the doctor says whether captions will follow the voice", { skip: PYTHON ? false : "needs Python 3" }, (t) => {
  const dir = scratch(t);
  const doctor = (story, env = {}) => {
    put(dir, "src/story/story.json", JSON.stringify({ scenes: [], ...story }));
    return spawnSync(process.execPath, [join(SCRIPTS, "doctor.mjs")], { cwd: dir, encoding: "utf8", env: { ...process.env, PYTHON, ...env } }).stdout;
  };
  if (spawnSync(PYTHON, ["-c", "import faster_whisper"]).status !== 0) {
    assert.match(doctor({ voice: "af_heart" }), /⚠ Word alignment\s.*pip install faster-whisper/);
  }
  put(dir, "fake/faster_whisper/__init__.py", "");
  assert.match(doctor({ voice: "af_heart" }, { PYTHONPATH: join(dir, "fake") }), /✔ Word alignment\s/);
  // Edge times its own words; "align": false turns alignment off.
  assert.doesNotMatch(doctor({ voice: "ar-IQ-RanaNeural" }), /Word alignment/);
  assert.doesNotMatch(doctor({ voice: "af_heart", align: false }), /Word alignment/);
});
