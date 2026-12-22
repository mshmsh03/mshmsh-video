// Tests for the sound of a render: the voice over the music under it (review-check.mjs), and the
// mastering every final render gets (render.mjs). Run from the repo root:
//   node --test .github/tests/*.test.mjs
// They make their sound and pictures with ffmpeg; without it they are skipped (CI installs it).

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const scripts = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "skills", "mshmsh-video", "scripts");
const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0 && spawnSync("ffprobe", ["-version"]).status === 0;
const skip = !hasFfmpeg && "no ffmpeg";

const scratch = (t) => {
  const dir = mkdtempSync(join(tmpdir(), "mshmsh-video-sound-"));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  return dir;
};
const put = (root, path, text) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};
const review = (dir, video) => {
  const r = spawnSync(process.execPath, [join(scripts, "review-check.mjs"), video], { cwd: dir, encoding: "utf8", timeout: 120000 });
  return `${r.stdout}${r.stderr}`;
};

const RATE = 16000;
const rms = (xs) => Math.sqrt(xs.reduce((sum, v) => sum + v * v, 0) / xs.length);
const gainOf = (db) => 10 ** (db / 20);

const writeWav = (path, samples) => {
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((x, i) => data.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(x * 32767))), i * 2));
  const head = Buffer.alloc(44);
  head.write("RIFF", 0);
  head.writeUInt32LE(36 + data.length, 4);
  head.write("WAVEfmt ", 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(RATE, 24);
  head.writeUInt32LE(RATE * 2, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write("data", 36);
  head.writeUInt32LE(data.length, 40);
  writeFileSync(path, Buffer.concat([head, data]));
};

// A narrated video mixed the way the template mixes one: each scene's line runs from 0.2 s for
// 3 s, and the music bed plays from its start scene, dipped under every line by the mix's duck.
// `ratio` is how many dB the voice sits over the dipped bed. story.json's duck can differ from
// the mix's, to see which one the review reads.
const narrated = (t, { ratio, mixDuck = 0.6, storyDuck = mixDuck, startScene, scenes = 3, speaking = true, music = true }) => {
  const dir = scratch(t);
  const fps = 30;
  const sceneSeconds = 5;
  const ids = Array.from({ length: scenes }, (_, i) => `s${i + 1}`);
  const total = scenes * sceneSeconds;
  const n = total * RATE;
  const musicFrom = startScene ? ids.indexOf(startScene) * sceneSeconds : 0;
  const lines = ids.map((_, i) => [i * sceneSeconds + 0.2, i * sceneSeconds + 3.2]);
  const inLine = (s) => lines.some(([a, z]) => s >= a && s < z);
  const voice = new Float64Array(n);
  const bed = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const s = i / RATE;
    // Two tones that rise and fall about five times a second, like syllables.
    if (inLine(s)) voice[i] = (0.6 * Math.sin(2 * Math.PI * 220 * s) + 0.4 * Math.sin(2 * Math.PI * 660 * s)) * (0.3 + 0.7 * Math.abs(Math.sin(2 * Math.PI * 2.5 * s)));
    if (s >= musicFrom) bed[i] = 0.5 * Math.sin(2 * Math.PI * 110 * s) + 0.35 * Math.sin(2 * Math.PI * 165 * s) + 0.25 * Math.sin(2 * Math.PI * 275 * s);
  }
  const voiceGain = gainOf(-20) / rms(Array.from(voice).filter((_, i) => inLine(i / RATE)));
  const bedGain = gainOf(-20 - ratio) / rms(Array.from(bed).filter((_, i) => i / RATE >= musicFrom)) / (1 - mixDuck);
  const mix = Array.from({ length: n }, (_, i) => {
    const s = i / RATE;
    return (speaking ? voice[i] * voiceGain : 0) + (music ? bed[i] * bedGain * (inLine(s) ? 1 - mixDuck : 1) : 0);
  });
  writeWav(join(dir, "mix.wav"), mix);
  mkdirSync(join(dir, "out"));
  const made = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `color=c=black:s=108x192:r=${fps}:d=${total}`, "-i", join(dir, "mix.wav"),
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-shortest", join(dir, "out", "video.mp4")], { encoding: "utf8" });
  assert.equal(made.status, 0, made.stderr);
  put(dir, "src/Root.tsx", "<Composition id=\"StoryVideo\" width={108} height={192} />\n");
  put(dir, "src/story/story.json", JSON.stringify({
    voice: "edge:en-US-AriaNeural",
    music: { duck: storyDuck, ...(startScene ? { start: startScene } : {}) },
    scenes: ids.map((id) => ({ id, text: "Bread and tea." })),
  }));
  put(dir, "src/story/voice.json", JSON.stringify({
    fps, transitionFrames: 0, totalFrames: total * fps,
    scenes: ids.map((id, i) => ({
      id, src: `voice/${id}.wav`, startSeconds: i * sceneSeconds, durationInFrames: sceneSeconds * fps, voiceFrom: 6, voiceSeconds: 3,
      captions: [{ text: "Bread", startMs: 0, endMs: 1000 }, { text: " and tea.", startMs: 1000, endMs: 3000 }],
    })),
  }));
  return { dir, video: "out/video.mp4" };
};

// --- The voice over the music ------------------------------------------------------------------
// The dB the note reports, or NaN when there is no note.
const musicUnder = (out) => Number(out.match(/the music is only (-?[\d.]+) dB under the voice/)?.[1]);

test("music only 8 dB under the voice gets a note that measures it, not one about a missing narrator", { skip }, (t) => {
  const { dir, video } = narrated(t, { ratio: 8 });
  const out = review(dir, video);
  const under = musicUnder(out);
  assert.ok(under > 7 && under < 9, `read ${under} dB for 8:\n${out}`);
  assert.doesNotMatch(out, /narration isn't heard/, out);
});

test("a voice 12 dB over the music, the template's own balance, gets no note about it", { skip }, (t) => {
  const { dir, video } = narrated(t, { ratio: 12 });
  const out = review(dir, video);
  assert.doesNotMatch(out, /dB under the voice|narration isn't heard/, out);
});

test("how far the music dips under the voice is read from story.json's music.duck", { skip }, (t) => {
  // A deep duck (0.9, about 20 dB): the music is loud between the lines and far under the voice.
  const { dir, video } = narrated(t, { ratio: 22, mixDuck: 0.9 });
  const out = review(dir, video);
  assert.doesNotMatch(out, /dB under the voice|narration isn't heard/, out);
});

test("only the lines after the music starts are measured", { skip }, (t) => {
  const { dir, video } = narrated(t, { ratio: 6, scenes: 4, startScene: "s3" });
  const out = review(dir, video);
  const under = musicUnder(out);
  assert.ok(under > 5 && under < 7, `read ${under} dB for 6:\n${out}`);
});

test("a narration missing from the render is still a P0, with music under it or without", { skip }, (t) => {
  const withMusic = narrated(t, { ratio: 12, speaking: false });
  assert.match(review(withMusic.dir, withMusic.video), /P0[^\n]*narration isn't heard/);
  const silent = narrated(t, { ratio: 12, speaking: false, music: false });
  assert.match(review(silent.dir, silent.video), /P0[^\n]*narration isn't heard/);
});

// --- render.mjs masters every final render -----------------------------------------------------
// A stand-in for `npx remotion render`: it writes the file render.mjs asks for, 3 s of picture
// with a quiet tone (about -22 LUFS, like an unmastered render), or with no sound at all.
const fakeRenderer = (dir, sound = true) => {
  const path = join(dir, "fake-render.mjs");
  writeFileSync(path, [
    "import { spawnSync } from \"node:child_process\";",
    "const output = process.argv[4]; // render <composition> <output> ...flags",
    `const tone = ${sound} ? ["-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000:duration=3", "-c:a", "aac", "-shortest"] : [];`,
    "const r = spawnSync(\"ffmpeg\", [\"-v\", \"error\", \"-y\", \"-f\", \"lavfi\", \"-i\", \"color=c=black:s=108x192:r=30:d=3\", ...tone, \"-c:v\", \"libx264\", \"-pix_fmt\", \"yuv420p\", output], { stdio: \"inherit\" });",
    "process.exit(r.status ?? 1);",
  ].join("\n"));
  return path;
};
const render = (dir, renderer, ...args) => {
  const r = spawnSync(process.execPath, [join(scripts, "render.mjs"), ...args], {
    cwd: dir, encoding: "utf8", timeout: 180000, env: { ...process.env, MSHMSH_VIDEO_RENDERER: renderer },
  });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
};

test("render.mjs masters a final render to about -14 LUFS and reviews the mastered file", { skip }, (t) => {
  const dir = scratch(t);
  const { status, out } = render(dir, fakeRenderer(dir));
  assert.equal(status, 0, out);
  assert.ok(existsSync(join(dir, "out", "StoryVideo-v1-master.mp4")), out);
  assert.match(out, /Review check of out[\\/]StoryVideo-v1-master\.mp4/, out);
  const lufs = Number(out.match(/Measured:[^\n]*?(-?[\d.]+) LUFS/)?.[1]);
  assert.ok(lufs > -15 && lufs < -13, `mastered at ${lufs} LUFS:\n${out}`);
});

test("a draft, and a render with --no-master, are not mastered", { skip }, (t) => {
  const dir = scratch(t);
  const fake = fakeRenderer(dir);
  const draft = render(dir, fake, "--draft");
  assert.equal(draft.status, 0, draft.out);
  assert.ok(existsSync(join(dir, "out", "StoryVideo-draft-v1.mp4")), draft.out);
  assert.ok(!existsSync(join(dir, "out", "StoryVideo-draft-v1-master.mp4")), "a draft was mastered");
  const plain = render(dir, fake, "--no-master");
  assert.equal(plain.status, 0, plain.out);
  assert.ok(existsSync(join(dir, "out", "StoryVideo-v1.mp4")), plain.out);
  assert.ok(!existsSync(join(dir, "out", "StoryVideo-v1-master.mp4")), "a render with --no-master was mastered");
  assert.match(plain.out, /Review check of out[\\/]StoryVideo-v1\.mp4/, plain.out);
});

test("when the sound can't be mastered, render.mjs says so and reviews the render as it is", { skip }, (t) => {
  const dir = scratch(t);
  const { status, out } = render(dir, fakeRenderer(dir, false));
  assert.equal(status, 0, out);
  assert.ok(!existsSync(join(dir, "out", "StoryVideo-v1-master.mp4")), out);
  assert.match(out, /not mastered/, out);
  assert.match(out, /Review check of out[\\/]StoryVideo-v1\.mp4/, out);
});
