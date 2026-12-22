// Tests for the HyperFrames path: review-check.mjs on a video whose project is HyperFrames (or has no
// story at all), `--post youtube`, `free-sfx.mjs get --out <folder>`, and the docs that walk the
// HyperFrames path naming master-audio.mjs, the client's own mastering line and the draft render
// that tests long and empty text. Before this, review-check gave a HyperFrames render a false P0
// (no story.json), read 1080x1920 from a Root.tsx that isn't there, and did not know YouTube.
// Run from the repo root: node --test .github/tests/hfpath.test.mjs
// The tests on a rendered file need ffmpeg and ffprobe (CI installs them). The one on h1's real
// master reads a file on this PC only and is skipped with a message when it is missing.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const skill = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "skills", "mshmsh-video");
const scripts = join(skill, "scripts");
const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0 && spawnSync("ffprobe", ["-version"]).status === 0;
const skip = !hasFfmpeg && "no ffmpeg";

const scratch = (t) => {
  const dir = mkdtempSync(join(tmpdir(), "mshmsh-video-hfpath-"));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  return dir;
};
const put = (root, path, text) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};
const doc = (path) => readFileSync(join(skill, path), "utf8").replace(/\r\n/g, "\n");

// A HyperFrames project as `hf init` leaves it: hyperframes.json and index.html, no src/.
const hfProject = (t) => {
  const dir = scratch(t);
  put(dir, "hyperframes.json", JSON.stringify({ paths: { blocks: "compositions", assets: "assets" } }));
  put(dir, "index.html", '<div id="root" data-composition-id="main" data-width="1920" data-height="1080" data-duration="2"></div>\n');
  return dir;
};
// A short video made with ffmpeg: `source` is a lavfi input, `size` its size (small and slow, so a
// review-check run is quick; the tests that are about the size ask for 1920x1080).
const makeVideo = (dir, name, source, { seconds = 1.5, size = "640x360", rate = 10 } = {}) => {
  mkdirSync(join(dir, "out"), { recursive: true });
  const path = join(dir, "out", name);
  const made = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `${source}${source.includes("=") ? ":" : "="}s=${size}:r=${rate}:d=${seconds}`, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv", path], { encoding: "utf8" });
  assert.equal(made.status, 0, made.stderr);
  return path;
};
const black = (dir, name = "black.mp4", options) => makeVideo(dir, name, "color=c=black", options);
const picture = (dir, name = "picture.mp4", options) => makeVideo(dir, name, "testsrc2", options);
const review = (dir, ...args) => {
  const r = spawnSync(process.execPath, [join(scripts, "review-check.mjs"), ...args], { cwd: dir, encoding: "utf8", timeout: 180000 });
  return { out: `${r.stdout}${r.stderr}`, status: r.status };
};
// A P0 about the story or the voice file (the sound P0 says "the voice" in another sense).
const STORY_P0 = /P0[^\n]*(story\.json|voice\.json|write the script first|make-voice)/i;
const p0 = (out) => out.split("\n").filter((l) => /^- P0 /.test(l));

// --- review-check on a HyperFrames project ---------------------------------------------------------
test("a HyperFrames project's render gets no P0 about a story or a voice", { skip }, (t) => {
  const dir = hfProject(t);
  const { out } = review(dir, black(dir));
  assert.doesNotMatch(out, STORY_P0, out);
  assert.doesNotMatch(out, /missing or not valid JSON/, out);
});

test("the size comes from the video file, not from a Root.tsx that isn't there", { skip }, (t) => {
  const dir = hfProject(t);
  const { out } = review(dir, picture(dir, "wide.mp4", { size: "1920x1080" }));
  assert.match(out, /^Review check of [^\n]*\(1920x1080/m, out);
  assert.match(out, /Measured: [^\n]*1920x1080/, out);
  assert.doesNotMatch(out, /Root\.tsx/, out);
  assert.doesNotMatch(out, /1080x1920/, out);
});

test("a vertical HyperFrames render reads its own size too", { skip }, (t) => {
  const dir = hfProject(t);
  const { out } = review(dir, picture(dir, "tall.mp4", { size: "720x1280" }));
  assert.match(out, /^Review check of [^\n]*\(720x1280/m, out);
  assert.doesNotMatch(out, /Root\.tsx/, out);
});

test("the report says in one line that the story and caption checks did not run", { skip }, (t) => {
  const dir = hfProject(t);
  const { out } = review(dir, picture(dir));
  const lines = out.split("\n").filter((l) => /story/i.test(l) && /caption/i.test(l) && /not run|didn't run|skipped/i.test(l));
  assert.equal(lines.length, 1, out);
  assert.match(lines[0], /HyperFrames/, out);
});

test("the frame checks that need no story still run: a black frame 0 is still a P0", { skip }, (t) => {
  const dir = hfProject(t);
  const { out, status } = review(dir, black(dir));
  assert.match(out, /P0 [^\n]*frame 0[^\n]*black or nearly empty/, out);
  assert.equal(status, 1, out);
});

test("a good HyperFrames render has no P0 and exits 0", { skip }, (t) => {
  const dir = hfProject(t);
  const { out, status } = review(dir, picture(dir));
  assert.deepEqual(p0(out), [], out);
  assert.equal(status, 0, out);
  assert.doesNotMatch(out, /design\.md|theme\.ts/, "the template's font, caption and music defaults are a Remotion check: " + out);
});

test("the sound checks that need no story still run: a long video with no audio is a P0", { skip }, (t) => {
  const dir = hfProject(t);
  const { out } = review(dir, picture(dir, "long.mp4", { seconds: 16, size: "320x180", rate: 5 }));
  assert.match(out, /P0 [^\n]*the video has no audio track/, out);
  assert.doesNotMatch(out, STORY_P0, out);
});

test("a video in a folder that has no project at all gets no P0 about a story either", { skip }, (t) => {
  const dir = scratch(t);
  const { out } = review(dir, picture(dir));
  assert.doesNotMatch(out, STORY_P0, out);
  assert.match(out, /^Review check of [^\n]*\(640x360/m, out);
});

test("a colour tag note on a HyperFrames render does not tell the builder to use render.mjs", { skip }, (t) => {
  const dir = hfProject(t);
  const path = join(dir, "out", "untagged.mp4");
  mkdirSync(join(dir, "out"), { recursive: true });
  const made = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=640x360:r=30:d=2", "-c:v", "libx264", "-pix_fmt", "yuv420p", path], { encoding: "utf8" });
  assert.equal(made.status, 0, made.stderr);
  const { out } = review(dir, path);
  assert.match(out, /P1 [^\n]*colour is/, out);
  assert.doesNotMatch(out, /render\.mjs|Remotion/, out);
});

// --- A Remotion project is read as before ---------------------------------------------------------------
test("a Remotion project with no story.json still gets the P0 and reads its size from Root.tsx", { skip }, (t) => {
  const dir = scratch(t);
  put(dir, "src/Root.tsx", '<Composition id="StoryVideo" width={1080} height={1920} />\n');
  const { out, status } = review(dir, picture(dir, "v.mp4", { size: "540x960" }));
  assert.match(out, /P0 src\/story\/story\.json · missing or not valid JSON/, out);
  assert.match(out, /540x960, but Root\.tsx says 1080x1920/, out);
  assert.doesNotMatch(out, /HyperFrames/, out);
  assert.equal(status, 1, out);
});

test("a project with hyperframes.json and a story.json is still read as a Remotion one", { skip }, (t) => {
  const dir = hfProject(t);
  put(dir, "src/Root.tsx", '<Composition id="StoryVideo" width={1080} height={1920} />\n');
  put(dir, "src/story/story.json", JSON.stringify({ scenes: [{ id: "a", text: "Hello there." }] }));
  const { out } = review(dir, picture(dir, "v.mp4", { size: "540x960" }));
  assert.match(out, /P0 src\/story\/voice\.json · missing/, out);
  assert.match(out, /Root\.tsx says 1080x1920/, out);
});

test("with no video, a Remotion project without a story still gets the P0 (a bare folder is not a HyperFrames project)", (t) => {
  const dir = scratch(t);
  put(dir, "src/Root.tsx", '<Composition id="StoryVideo" width={1080} height={1920} />\n');
  const { out } = review(dir);
  assert.match(out, /P0 src\/story\/story\.json · missing or not valid JSON/, out);
});

// --- Where it will be posted: YouTube -----------------------------------------------------------------------------
test("--post youtube is a destination review-check knows", { skip }, (t) => {
  const dir = hfProject(t);
  const { out } = review(dir, picture(dir), "--post", "youtube");
  assert.doesNotMatch(out, /not a destination review-check knows/, out);
  assert.match(out, /for youtube/, out);
});

test("--post youtube keeps the other names working and still rejects a name it doesn't know", { skip }, (t) => {
  const dir = hfProject(t);
  const { out } = review(dir, picture(dir), "--post", "youtube,shorts,vimeo");
  assert.match(out, /vimeo is not a destination review-check knows \(it knows [^)]*youtube[^)]*\)/, out);
  assert.doesNotMatch(out, /(youtube|shorts) is not a destination/, out);
});

test("a video over 15 minutes gets a P2 for YouTube (the limit of an account that isn't phone-verified)", { skip }, (t) => {
  const dir = hfProject(t);
  const { out } = review(dir, picture(dir, "long.mp4", { seconds: 960, size: "64x64", rate: 1 }), "--post", "youtube");
  assert.match(out, /P2 [^\n]*960 s on YouTube: [^\n]*15 minutes/, out);
  assert.doesNotMatch(out, /P1 [^\n]*too long for YouTube/, out);
});

test("a video under 15 minutes gets no length note for YouTube", { skip }, (t) => {
  const dir = hfProject(t);
  const { out } = review(dir, picture(dir, "ok.mp4", { seconds: 840, size: "64x64", rate: 1 }), "--post", "youtube");
  assert.doesNotMatch(out, /on YouTube|for YouTube/, out);
});

test("review-check names where YouTube's limits come from", () => {
  const text = readFileSync(join(scripts, "review-check.mjs"), "utf8");
  assert.match(text, /youtube:\s*\{[^\n]*12 hours[^\n]*256 GB/, "the youtube entry holds 12 hours and 256 GB");
  assert.match(text, /answer\/71673/, "the source is named (YouTube Help answer/71673)");
  assert.match(text, /youtube:\s*\{[^\n]*mb: 256 \* 1024/, "256 GB is 262144 MB");
  assert.match(text, /youtube:\s*\{[^\n]*soft: \[900,/, "15 minutes is 900 s");
});

// --- Optional, this PC only: the real master of the café menu test build ------------------------------------------------
const H1 = "C:/Users/mshmsh/Desktop/claude projects/My brain/Claude outputs/Design skills handoff files/.runs-video-2026-12-21/h1/work/out/qalat-winter-menu-v1-master.mp4";
test("h1's real master (a HyperFrames render, YouTube) gives no P0", { skip: !hasFfmpeg ? "no ffmpeg" : !existsSync(H1) && "h1's master isn't on this PC" }, (t) => {
  const dir = hfProject(t);
  const { out, status } = review(dir, H1, "--post", "youtube");
  assert.deepEqual(p0(out), [], out);
  assert.equal(status, 0, out);
  assert.match(out, /1920x1080/, out);
});

// --- free-sfx.mjs get --out ------------------------------------------------------------------------------------------------
// The sound is planted in the models cache, so nothing is downloaded: the script finds it there.
const sfxRun = (t, args) => {
  const dir = scratch(t);
  const cache = join(dir, "cache");
  mkdirSync(join(cache, "sfx"), { recursive: true });
  const made = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=880:duration=0.3", "-ar", "48000", "-ac", "1", join(cache, "sfx", "sfx-click.wav")], { encoding: "utf8" });
  assert.equal(made.status, 0, made.stderr);
  const project = join(dir, "project");
  mkdirSync(project);
  const r = spawnSync(process.execPath, [join(scripts, "free-sfx.mjs"), "get", ...args], { cwd: project, encoding: "utf8", env: { ...process.env, MSHMSH_VIDEO_MODELS: cache } });
  return { dir, project, out: `${r.stdout}${r.stderr}`, status: r.status };
};

test("free-sfx get saves into the default public/sfx when --out is not given", { skip }, (t) => {
  const r = sfxRun(t, ["click"]);
  assert.equal(r.status, 0, r.out);
  assert.ok(existsSync(join(r.project, "public", "sfx", "click.wav")), r.out);
});

test("free-sfx get --out <folder> saves there and leaves public/sfx alone", { skip }, (t) => {
  const target = "assets/sfx";
  const r = sfxRun(t, ["click", "--out", target]);
  assert.equal(r.status, 0, r.out);
  assert.ok(existsSync(join(r.project, target, "click.wav")), r.out);
  assert.ok(!existsSync(join(r.project, "public")), "public/ must not be made");
  assert.match(r.out, /assets\/sfx\/click\.wav|assets[\\/]sfx[\\/]click\.wav/, r.out);
});

test("free-sfx get --out works before the sound's name, and with --as", { skip }, (t) => {
  const r = sfxRun(t, ["--out", "media", "click", "--as", "ding"]);
  assert.equal(r.status, 0, r.out);
  assert.ok(existsSync(join(r.project, "media", "ding.wav")), r.out);
  assert.ok(!existsSync(join(r.project, "public")), "public/ must not be made");
});

test("free-sfx get --out with no sound's name or a wrong one stops with a message and makes nothing in public/", { skip }, (t) => {
  const r = sfxRun(t, ["nosuchsound", "--out", "media"]);
  assert.notEqual(r.status, 0);
  assert.match(r.out, /No sound "nosuchsound"/, r.out);
  assert.ok(!existsSync(join(r.project, "public")), "public/ must not be made");
});

test("with --out, the line it prints doesn't tell a HyperFrames builder to use Remotion's <Sfx>", { skip }, (t) => {
  const r = sfxRun(t, ["click", "--out", "assets/sfx"]);
  assert.doesNotMatch(r.out, /<Sfx/, r.out);
});

// --- The docs ----------------------------------------------------------------------------------------------------------------------------------
const buildingSection = () => {
  const text = doc("references/hyperframes.md");
  const from = text.indexOf("## Building a video in HyperFrames");
  const to = text.indexOf("\n## ", from + 10);
  assert.ok(from >= 0 && to > from, "the section 'Building a video in HyperFrames' is there");
  return text.slice(from, to);
};

test("the HyperFrames path says to run master-audio.mjs on the render before delivery", () => {
  const section = buildingSection();
  assert.match(section, /node scripts\/master-audio\.mjs out\/[^\n`]*\.mp4/, "the command, on the render");
  assert.match(section, /before (it is |it's )?deliver|before delivery/i);
  assert.match(doc("hyperframes/hyperframes-cli/GUIDE.md"), /master-audio\.mjs/, "the bundled CLI guide's render step names it");
});

test("a project the client re-renders gets a mastering step in the client's own render file, and the how-to says so", () => {
  const section = buildingSection();
  assert.match(section, /loudnorm/, "an ffmpeg loudnorm line");
  assert.match(section, /two[- ]pass/i);
  assert.match(section, /client's own render file|make-video|\.bat/i, "the client's own render file");
  assert.match(section, /how-to/i, "the how-to for the client");
  assert.match(section, /works without (this skill's )?scripts|without the skill's scripts|without this skill's scripts/i);
});

test("the target in the docs matches master-audio.mjs's defaults", () => {
  const master = readFileSync(join(scripts, "master-audio.mjs"), "utf8");
  const lufs = Number(master.match(/flag\("lufs", (-?[\d.]+)\)/)?.[1]);
  const tp = Number(master.match(/flag\("tp", (-?[\d.]+)\)/)?.[1]);
  assert.ok(Number.isFinite(lufs) && Number.isFinite(tp), `read ${lufs} and ${tp} from master-audio.mjs`);
  const section = buildingSection();
  const line = section.match(/I=(-?[\d.]+):TP=(-?[\d.]+)/);
  assert.ok(line, "the loudnorm target in the docs has I= and TP=");
  assert.equal(Number(line[1]), lufs);
  assert.equal(Number(line[2]), tp);
});

test("the review doc says on HyperFrames to test long and empty text with a draft render and --variables-file", () => {
  const text = doc("references/review.md");
  const sheets = text.slice(text.indexOf("**The review sheets.**"), text.indexOf("**Motion between the frames.**"));
  assert.ok(sheets.length > 50, "found the paragraph on the review sheets");
  assert.match(sheets, /HyperFrames/);
  assert.match(sheets, /--variables-file/);
  assert.match(sheets, /draft/i);
  assert.match(sheets, /long/i);
  assert.match(sheets, /empty/i);
});

test("the docs that name free-sfx.mjs say it takes --out", () => {
  for (const path of ["SKILL.md", "references/toolbox.md"]) {
    const line = doc(path).split("\n").find((l) => l.includes("scripts/free-sfx.mjs") && l.includes("get <id>"));
    assert.ok(line, `${path} has a free-sfx get line`);
    assert.match(line, /--out/, `${path}: ${line.slice(0, 120)}`);
  }
});

test("the docs that name review-check say it reads a HyperFrames render and know YouTube", () => {
  assert.match(doc("references/review.md"), /HyperFrames[^\n]*review-check|review-check[^\n]*HyperFrames/);
  assert.match(doc("SKILL.md"), /youtube/i);
  const head = readFileSync(join(scripts, "review-check.mjs"), "utf8").slice(0, 1600);
  assert.match(head, /youtube/, "the usage comment lists youtube");
  assert.match(head, /HyperFrames/, "the usage comment says how a HyperFrames project is told");
});

test("the master.mjs in the docs works: a quiet render comes out near -14 LUFS with the true peak under -1 dBTP", { skip }, (t) => {
  const block = buildingSection().match(/```js\n([\s\S]*?)```/)?.[1];
  assert.ok(block && /loudnorm/.test(block), "the docs hold a js block with the loudnorm passes");
  const dir = scratch(t);
  put(dir, "master.mjs", block.replace(/^ {3}/gm, ""));
  const input = join(dir, "quiet.mp4");
  const made = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=gray:s=320x180:r=10:d=6", "-f", "lavfi", "-i", "sine=frequency=300:duration=6", "-af", "volume=-24dB", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", input], { encoding: "utf8" });
  assert.equal(made.status, 0, made.stderr);
  const run = spawnSync(process.execPath, ["master.mjs", input], { cwd: dir, encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  const output = join(dir, "quiet-master.mp4");
  assert.ok(existsSync(output), run.stdout);
  const log = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", output, "-af", "ebur128=peak=true:framelog=quiet", "-vn", "-f", "null", "-"], { encoding: "utf8" }).stderr;
  const summary = log.slice(log.lastIndexOf("Summary:"));
  const lufs = Number(summary.match(/I:\s+(-?[\d.]+) LUFS/)?.[1]);
  const peak = Number(summary.match(/Peak:\s+(-?[\d.]+) dBFS/)?.[1]);
  assert.ok(Math.abs(lufs + 14) <= 1, `${lufs} LUFS`);
  assert.ok(peak <= -1, `true peak ${peak} dBTP`);
});
