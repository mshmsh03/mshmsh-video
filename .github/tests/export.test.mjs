// Tests for each destination's limits: review-check.mjs warns when a render is too long, too big or
// at a frame rate the app refuses for where it will be posted, and asks for a cover picture where
// the app shows one; render.mjs writes that cover. Run from the repo root:
//   node --test .github/tests/*.test.mjs
// They need ffmpeg and ffprobe; without them they are skipped (CI installs them).

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const scripts = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "skills", "mshmsh-video", "scripts");
const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0 && spawnSync("ffprobe", ["-version"]).status === 0;
const skip = !hasFfmpeg && "no ffmpeg";

// A project whose Root.tsx says the layout ("reels", "whatsapp", ...), with a silent test render.
const project = (t, platform) => {
  const dir = mkdtempSync(join(tmpdir(), "mshmsh-video-export-"));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  mkdirSync(join(dir, "src"), { recursive: true });
  mkdirSync(join(dir, "out"), { recursive: true });
  writeFileSync(join(dir, "src", "Root.tsx"), `<Composition id="StoryVideo" width={1080} height={1920} defaultProps={{ platform: "${platform}" as const }} />\n`);
  return dir;
};
const clip = (dir, name, seconds, fps = 30) => {
  const file = join("out", name);
  const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `testsrc2=s=108x192:r=${fps}:d=${seconds}`, "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", join(dir, file)], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return file;
};
const review = (dir, ...args) => {
  const r = spawnSync(process.execPath, [join(scripts, "review-check.mjs"), ...args], { cwd: dir, encoding: "utf8", timeout: 300000 });
  return `${r.stdout}${r.stderr}`;
};

test("a 70 s video for WhatsApp Status gets a note that Status shows 60 s; for Shorts it doesn't", { skip }, (t) => {
  const dir = project(t, "whatsapp");
  const video = clip(dir, "long.mp4", 70);
  assert.match(review(dir, video), /WhatsApp Status[^\n]*60 s/);
  const shorts = review(dir, video, "--post", "shorts");
  assert.doesNotMatch(shorts, /WhatsApp Status/);
  assert.doesNotMatch(shorts, /Shorts[^\n]*3 minutes/);
});

test("over 3 minutes is too long for Shorts, and the reels layout is checked for TikTok, Reels and Shorts by default", { skip }, (t) => {
  const dir = project(t, "reels");
  const video = clip(dir, "long.mp4", 185);
  assert.match(review(dir, video), /Shorts[^\n]*3 minutes/);
  assert.match(review(dir, video, "--post", "shorts"), /Shorts[^\n]*3 minutes/);
  assert.doesNotMatch(review(dir, video, "--post", "tiktok"), /Shorts[^\n]*3 minutes/);
});

test("a Reels ad over 90 s gets a note; the same video as an organic Reel doesn't", { skip }, (t) => {
  const dir = project(t, "reels");
  const video = clip(dir, "ad.mp4", 95);
  assert.match(review(dir, video, "--post", "reels-ad"), /90 s/);
  assert.doesNotMatch(review(dir, video, "--post", "reels"), /90 s/);
});

test("a frame rate Instagram refuses (under 23) gets a note; 30 fps doesn't", { skip }, (t) => {
  const dir = project(t, "reels");
  assert.match(review(dir, clip(dir, "slow.mp4", 2, 20), "--post", "reels"), /20 fps[^\n]*23 to 60/);
  assert.doesNotMatch(review(dir, clip(dir, "good.mp4", 2, 30), "--post", "reels"), /23 to 60/);
});

test("a video for Reels or TikTok asks for its cover picture until out/<name>-cover.png is there", { skip }, (t) => {
  const dir = project(t, "reels");
  const video = clip(dir, "StoryVideo-v1-master.mp4", 2);
  assert.match(review(dir, video, "--post", "reels"), /cover/);
  writeFileSync(join(dir, "out", "StoryVideo-v1-cover.png"), "");
  assert.doesNotMatch(review(dir, video, "--post", "reels"), /cover/);
  assert.doesNotMatch(review(dir, clip(dir, "plain.mp4", 2), "--post", "shorts"), /cover/);
});

test("an unknown destination is named, with the ones review-check knows", { skip }, (t) => {
  const dir = project(t, "reels");
  assert.match(review(dir, clip(dir, "a.mp4", 1), "--post", "instagram-story"), /instagram-story[^\n]*tiktok, reels, reels-ad, shorts, whatsapp/);
});

// A stand-in for `npx remotion render`: it writes the file render.mjs asks for (2 s, no sound).
const fakeRenderer = (dir) => {
  const path = join(dir, "fake-render.mjs");
  writeFileSync(path, [
    "import { spawnSync } from \"node:child_process\";",
    "const output = process.argv[4];",
    "const r = spawnSync(\"ffmpeg\", [\"-v\", \"error\", \"-y\", \"-f\", \"lavfi\", \"-i\", \"testsrc2=s=108x192:r=30:d=2\", \"-c:v\", \"libx264\", \"-preset\", \"ultrafast\", \"-pix_fmt\", \"yuv420p\", output], { stdio: \"inherit\" });",
    "process.exit(r.status ?? 1);",
  ].join("\n"));
  return path;
};
const render = (dir, ...args) => {
  const r = spawnSync(process.execPath, [join(scripts, "render.mjs"), ...(args.includes("--check") ? args.filter((a) => a !== "--check") : ["--no-check", ...args])], {
    cwd: dir, encoding: "utf8", timeout: 180000, env: { ...process.env, MSHMSH_VIDEO_RENDERER: fakeRenderer(dir) },
  });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
};

test("render.mjs writes out/<name>-vN-cover.png from a final render (frame 0, or --cover <seconds>), not from a draft", { skip }, (t) => {
  const dir = project(t, "reels");
  const final = render(dir);
  assert.equal(final.status, 0, final.out);
  assert.ok(existsSync(join(dir, "out", "StoryVideo-v1-cover.png")), final.out);
  assert.match(final.out, /cover/);
  const later = render(dir, "--cover", "1.5");
  assert.equal(later.status, 0, later.out);
  assert.ok(existsSync(join(dir, "out", "StoryVideo-v2-cover.png")), later.out);
  assert.ok(!readFileSync(join(dir, "out", "StoryVideo-v1-cover.png")).equals(readFileSync(join(dir, "out", "StoryVideo-v2-cover.png"))), "--cover 1.5 gave the same picture as frame 0");
  const draft = render(dir, "--draft");
  assert.equal(draft.status, 0, draft.out);
  assert.ok(!existsSync(join(dir, "out", "StoryVideo-draft-v1-cover.png")), "a draft got a cover");
});

test("render.mjs passes --post on to review-check", { skip }, (t) => {
  const dir = project(t, "reels");
  const { status, out } = render(dir, "--check", "--post", "whatsapp");
  assert.equal(status, 0, out);
  assert.match(out, /Review check of [^\n]*for whatsapp\)/, out);
});
