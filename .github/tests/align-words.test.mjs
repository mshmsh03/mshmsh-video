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
import * as setup from "../../skills/mshmsh-video/scripts/setup-lib.mjs";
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
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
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
const makeVoice = async (dir, alignerPath, args = [], env = {}) => {
  try {
    const { stdout } = await promisify(execFile)(process.execPath, [join(SCRIPTS, "make-voice.mjs"), ...args], {
      cwd: dir,
      env: { ...process.env, PYTHON, MSHMSH_VIDEO_ALIGNER: alignerPath, ...env },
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

// A film whose number lines were all left on the pause timing, up to a second off: "57.6" is one word on screen and
// four in the voice, and a scene whose `say` and `text` differed in word count was never aligned.
test("a number on screen takes the time of the words the voice says for it", { skip }, async (t) => {
  const dir = scratch(t);
  const scenes = [
    { id: "one", text: "Opus 5.6? 65.", say: "Opus five point six? Sixty five." },
    { id: "two", text: "یەک دوو", say: "یەک و دوو" },
  ];
  put(dir, "src/story/story.json", JSON.stringify({ ...STORY, scenes }));
  voiceFile(dir, "one");
  voiceFile(dir, "two");
  const r = await makeVoice(dir, aligner(dir, "ok"));
  assert.equal(r.code, 0, r.stdout);
  const [one, two] = voiceJson(dir).scenes;
  assert.deepEqual(one.captions.map((c) => c.text), ["Opus", " 5.6?", " 65."]);
  assert.deepEqual(one.captions.map((c) => [c.startMs, c.endMs]), [[50, 300], [350, 1200], [1250, 1800]]);
  assert.equal(one.timedBy, "aligned");
  assert.match(r.stdout, /one: 3 words aligned to the voice/);
  // The aligner hears the line as it was spoken.
  assert.equal(JSON.parse(readFileSync(join(dir, "aligner-input.json"), "utf8")).jobs[0].text, scenes[0].say);
  // A word that is said and not shown belongs to no caption.
  assert.deepEqual(two.captions.map((c) => [c.startMs, c.endMs]), [[50, 300], [650, 900]]);
});

// What is on screen, what the voice says, and the words said for each word on screen ("-": none).
const LINES = [
  ["testers got 53.2. So today,", "testers got fifty three point two. So today,", "testers|got|fifty three point two.|So|today,"],
  ["So I'm the car and 57.6", "So I'm the car, and fifty seven point six", "So|I'm|the|car,|and|fifty seven point six"],
  ["And Opus 5.6? 65.", "And Opus five point six? Sixty five.", "And|Opus|five point six?|Sixty five."],
  ["GPT-6.3 Astra, 61. Fable 5.2, 62.", "GPT six point three Astra, sixty one. Fable five point two, sixty two.", "GPT six point three|Astra,|sixty one.|Fable|five point two,|sixty two."],
  ["flat out: $12.22. Me, now: $1.62.", "flat out: twelve dollars twenty two. Me, now: one dollar sixty two.", "flat|out:|twelve dollars twenty two.|Me,|now:|one dollar sixty two."],
  ["on 22 Dec 2026", "on twenty two December twenty twenty six", "on|twenty two|December|twenty twenty six"],
  ["PHP 8.1 و کۆنتر", "پی ئێچ پی هەشت خاڵ یەک و کۆنتر", "پی ئێچ پی|هەشت خاڵ یەک|و|کۆنتر"],
  ["بۆ ٢٢ی ئۆکتۆبەر،", "بۆ بیست و دووی ئۆکتۆبەر،", "بۆ|بیست و دووی|ئۆکتۆبەر،"],
  ["ساڵی 1993 دەستی پێ کرد.", "ساڵی هەزار و نۆسەد و نەوەد و سێ دەستی پێ کرد.", "ساڵی|هەزار و نۆسەد و نەوەد و سێ|دەستی|پێ|کرد."],
  ["The chef? DHH, the Rails guy", "The chef? D H H, the Rails guy", "The|chef?|D H H,|the|Rails|guy"],
  ["Fresh bread 🍞 – every day", "Fresh bread, every day", "Fresh|bread,|-|-|every|day"],
  ["🍞 Bread at 7", "Bread at seven o'clock", "-|Bread|at|seven o'clock"],
  ["Wi Fi for all", "WiFi for all", "WiFi|WiFi|for|all"],
  // A comma only the voice has is there for its rhythm: the word it follows is still part of it.
  ["Open cafes.example/stats and see", "Open cafes dot example slash stats, and see", "Open|cafes dot example slash stats,|and|see"],
  ["Doors at 7 and music", "Doors at seven o'clock, and music", "Doors|at|seven o'clock,|and|music"],
  ["پێغەمبەر ﷺ فەرموویەتی", "پێغەمبەر صلى الله عليه وسلم، فەرموویەتی", "پێغەمبەر|صلى الله عليه وسلم،|فەرموویەتی"],
  // Two numbers side by side: a clause ends between them.
  ["In 2021 150 cafés opened", "In twenty twenty one, one fifty cafés opened", "In|twenty twenty one,|one fifty|cafés|opened"],
  // Said in other words, or not said at all.
  ["Open www.example.com/menu today", "Open our website today", "Open|our website|today"],
  ["Fresh bread (organic) daily", "Fresh bread daily", "Fresh|bread|-|daily"],
  // As many words in both.
  ["Dr. Lee", "Doctor Lee", "Doctor|Lee"],
  ["10 000 people", "ten thousand people", "ten|thousand|people"],
];
for (const [text, say, want] of LINES) {
  test(`the words said for "${text}"`, () => {
    const said = say.split(" ");
    const got = setup.matchWords(text.split(" "), said).map((m) => (m ? said.slice(m[0], m[1] + 1).join(" ") : "-"));
    assert.equal(got.join("|"), want);
  });
}

// In a process of its own, which can be stopped: joining the words to the end of the line each time, 250 took 44 s and
// 400 several minutes. It takes 2 s now; the minute is for a slow PC.
test("a talk of 400 words in one scene doesn't hang the matching", () => {
  const talk = `
    import { matchWords } from "./setup-lib.mjs";
    const shown = Array.from({ length: 400 }, (_, i) => (i % 100 === 99 ? "57.6" : "word" + (i % 23)));
    const said = shown.flatMap((word) => (word === "57.6" ? ["fifty", "seven", "point", "six"] : [word]));
    const match = matchWords(shown, said);
    console.log(JSON.stringify([match[99], match[399]]));
  `;
  const run = spawnSync(process.execPath, ["--input-type=module", "-e", talk], { cwd: SCRIPTS, encoding: "utf8", timeout: 60000 });
  assert.equal(run.stdout.trim(), "[[99,102],[408,411]]", run.stderr || "stopped after a minute");
});

test("a word nobody says shows as the one before it ends, and two words said as one share its time", () => {
  const times = setup.shownTimes(["Fresh", "bread", "–", "daily"], ["Fresh", "bread,", "daily"], [[0, 0.4], [0.5, 0.9], [1.2, 1.6]]);
  assert.deepEqual(times, [[0, 0.4], [0.5, 0.9], [0.9, 0.9], [1.2, 1.6]]);
  const shared = setup.shownTimes(["Wi", "Fi", "for", "all"], ["WiFi", "for", "all"], [[0, 0.6], [0.7, 0.8], [0.9, 1.2]]);
  assert.deepEqual(shared, [[0, 0.3], [0.3, 0.6], [0.7, 0.8], [0.9, 1.2]]);
});

// Edge says when each word is spoken, so a number needs no aligner there. A stand-in for the edge-tts package: a word
// every 0.3 s over a steady tone, after 0.2 s of silence, which make-voice trims off.
const EDGE_TTS = String.raw`import io, math, re, struct, wave
class Communicate:
    def __init__(self, text, voice, rate="+0%", boundary=None):
        self.words = re.findall(r"[\w'-]+", text)
    async def stream(self):
        out = io.BytesIO()
        with wave.open(out, "wb") as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(24000)
            w.writeframes(bytes(2 * 4800) + b"".join(struct.pack("<h", int(9000 * math.sin(i * 0.05))) for i in range(int(24000 * (0.3 * len(self.words) + 0.1)))))
        yield {"type": "audio", "data": out.getvalue()}
        for k, word in enumerate(self.words):
            yield {"type": "WordBoundary", "offset": int((0.25 + 0.3 * k) * 1e7), "duration": int(0.25 * 1e7), "text": word}
`;
test("a number in an Edge voice takes Edge's own times", { skip }, async (t) => {
  const dir = scratch(t);
  const { lang, clean, ...story } = STORY;
  put(dir, "src/story/story.json", JSON.stringify({ ...story, voice: "en-US-AriaNeural", scenes: [{ id: "one", text: "Opus 5.6 is good.", say: "Opus five point six is good." }] }));
  put(dir, "fake/edge_tts/__init__.py", EDGE_TTS);
  const r = await makeVoice(dir, aligner(dir, "missing"), [], { PYTHONPATH: join(dir, "fake") });
  assert.equal(r.code, 0, r.stdout);
  const scene = voiceJson(dir).scenes[0];
  assert.equal(scene.timedBy, "edge", r.stdout);
  assert.match(r.stdout, /6\/6 words timed by Edge/);
  const [first] = scene.captions;
  const after = (c) => [c.startMs - first.startMs, c.endMs - first.startMs];
  assert.deepEqual(scene.captions.map(after), [[0, 250], [300, 1150], [1200, 1450], [1500, 1750]]);
});

test("an answer with the wrong number of words is not used", { skip }, async (t) => {
  const dir = scratch(t);
  // The second line's answer (5 times) has more than its 3 words on screen, and one fewer than were said.
  const scenes = [{ id: "one", text: "یەک، دوو سێ چوار" }, { id: "two", text: "Opus 5.6? 65.", say: "Opus five point six? Sixty five." }];
  put(dir, "src/story/story.json", JSON.stringify({ ...STORY, scenes }));
  voiceFile(dir, "one");
  voiceFile(dir, "two");
  const r = await makeVoice(dir, aligner(dir, "short"));
  assert.equal(r.code, 0, r.stdout);
  for (const [scene, words] of voiceJson(dir).scenes.map((s, i) => [s, [4, 3][i]])) {
    assert.equal(scene.timedBy, "pauses");
    assert.equal(scene.captions.length, words);
  }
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

test("align-words.py aligns Sorani as Persian, and a pause belongs to no word", { skip: PYTHON ? false : "needs Python 3" }, () => {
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
  "fixed": m.fix_edges([[0.0, 0.5], [0.62, 0.66], [1.4, 1.8]], [[0.5, 0.7]]),
  "fixed_early": m.fix_edges([[0.485, 0.6]], [[0.5, 0.7]]),
  "fixed_end": m.fix_edges([[0.0, 0.62], [0.62, 1.1]], [[0.5, 0.7]]),
  "fixed_late_end": m.fix_edges([[0.0, 0.71], [0.71, 1.1]], [[0.5, 0.7]]),
  "pause_inside": m.fix_edges([[0.0, 1.2]], [[0.5, 0.7]]),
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
  // The word before the pause ends where the sound stops, and one with a pause inside it keeps its end.
  assert.deepEqual(got.fixed_end, [[0.0, 0.5], [0.7, 1.1]]);
  assert.deepEqual(got.fixed_late_end, [[0.0, 0.5], [0.71, 1.1]]);
  assert.deepEqual(got.pause_inside, [[0.0, 1.2]]);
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
