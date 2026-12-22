// Tests for banding: review-check compresses frames of the render the way the apps do and notes
// visible stripes, and the template's <Grain> (story/grainLayer.ts) keeps a dark gradient free of them.
// Run from the repo root:
//   node --test .github/tests/*.test.mjs
// They need ffmpeg; the one that renders the grain also needs Chrome (else it is skipped).

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const skill = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "skills", "mshmsh-video");
const scripts = join(skill, "scripts");
const template = join(skill, "assets", "template", "src");
const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0 && spawnSync("ffprobe", ["-version"]).status === 0;
const skip = !hasFfmpeg && "no ffmpeg";

const project = (t, width, height) => {
  const dir = mkdtempSync(join(tmpdir(), "mshmsh-video-band-"));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  mkdirSync(join(dir, "src"), { recursive: true });
  mkdirSync(join(dir, "out"), { recursive: true });
  writeFileSync(join(dir, "src", "Root.tsx"), `<Composition id="StoryVideo" width={${width}} height={${height}} />\n`);
  return dir;
};
const ffmpeg = (args) => {
  const r = spawnSync("ffmpeg", ["-v", "error", "-y", ...args], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
};
const review = (dir, video) => {
  const r = spawnSync(process.execPath, [join(scripts, "review-check.mjs"), video, "--post", "shorts"], { cwd: dir, encoding: "utf8", timeout: 300000 });
  return `${r.stdout}${r.stderr}`;
};

// A dark radial gradient drawn in 8-bit steps, as a 1 s render at 540 x 960.
const gradient = "geq=lum='16+9*(1-hypot(X-W/2\\,Y-H*0.4)/hypot(W/2\\,H*0.6))':cb=128:cr=128";
const render = (dir, name, filter) => {
  ffmpeg(["-f", "lavfi", "-i", "color=c=black:s=540x960:r=30:d=1", "-vf", filter, "-c:v", "libx264", "-crf", "18", "-pix_fmt", "yuv420p", join(dir, "out", name)]);
  return join("out", name);
};

test("a dark gradient that turns into stripes once the apps compress it gets a note; with grain, or a solid fill, it doesn't", { skip }, (t) => {
  const dir = project(t, 540, 960);
  assert.match(review(dir, render(dir, "plain.mp4", gradient)), /P1[^\n]*stripes[^\n]*\d+ bands/);
  assert.doesNotMatch(review(dir, render(dir, "grain.mp4", `${gradient},noise=alls=10:allf=u`)), /stripes/);
  assert.doesNotMatch(review(dir, render(dir, "solid.mp4", "geq=lum=20:cb=128:cr=128")), /stripes/);
  // A gradient from left to right shows only along the rows.
  assert.match(review(dir, render(dir, "across.mp4", "geq=lum='16+9*X/W':cb=128:cr=128")), /stripes/);
});

test("a few faint bands, like a soft vignette, are not called stripes", { skip }, (t) => {
  const dir = project(t, 540, 960);
  // Three steps of one level across the frame: a vignette's edge, not a striped background.
  const faint = render(dir, "faint.mp4", "geq=lum='20+min(3\\,floor(X/60))':cb=128:cr=128");
  assert.doesNotMatch(review(dir, faint), /stripes/);
  // Wide steps of 10 levels are a design (bars, panels), not banding.
  assert.doesNotMatch(review(dir, render(dir, "steps.mp4", "geq=lum='30+10*floor(X/80)':cb=128:cr=128")), /stripes/);
  // Bands that go up and down again are not a gradient either.
  assert.doesNotMatch(review(dir, render(dir, "zigzag.mp4", "geq=lum='20+mod(floor(X/80)\\,2)':cb=128:cr=128")), /stripes/);
});

// --- The template's grain, rendered in Chrome ----------------------------------------------------
const CHROMES = process.platform === "win32"
  ? ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"]
  : process.platform === "darwin"
    ? ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"]
    : ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser"];
const chrome = process.env.REMOTION_BROWSER_EXECUTABLE ?? CHROMES.find((p) => existsSync(p));

// grainLayer.ts, loaded as TypeScript (Node 22.18 or later strips the types).
const grainModule = async (dir) => {
  writeFileSync(join(dir, "grainLayer.ts"), readFileSync(join(template, "story", "grainLayer.ts"), "utf8"));
  return import(pathToFileURL(join(dir, "grainLayer.ts")).href);
};
const css = (style) => Object.entries(style).map(([k, v]) => `${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}:${v}`).join(";");

test("<Grain> over the dark gradient keeps it free of stripes after the apps' compression, and barely brightens it", { skip: (skip || (!chrome && "no Chrome")) }, async (t) => {
  const dir = project(t, 1080, 1920);
  const { grainLayer } = await grainModule(dir);
  const layer = grainLayer(1080, 1920);
  const shoot = (name, layer) => {
    const page = join(dir, `${name}.html`);
    writeFileSync(page, `<!doctype html><body style="margin:0"><div style="position:relative;width:1080px;height:1920px;background:radial-gradient(circle at 50% 40%, #101820 0%, #0A0F14 75%)">${layer}</div></body>`);
    const png = join(dir, `${name}.png`);
    // Ubuntu runners refuse Chrome's sandbox; the page is the test's own.
    const sandbox = process.platform === "linux" ? ["--no-sandbox"] : [];
    spawnSync(chrome, [...sandbox, "--headless=new", "--disable-gpu", "--hide-scrollbars", `--user-data-dir=${join(dir, "profile")}`, "--window-size=1080,1920", `--screenshot=${png}`, pathToFileURL(page).href], { timeout: 120000 });
    assert.ok(existsSync(png), `Chrome made no screenshot of ${name}`);
    const video = join("out", `${name}.mp4`);
    ffmpeg(["-loop", "1", "-i", png, "-t", "1", "-r", "30", "-vf", "scale=out_color_matrix=bt709:out_range=tv", "-c:v", "libx264", "-crf", "18", "-pix_fmt", "yuv420p", join(dir, video)]);
    const raw = spawnSync("ffmpeg", ["-v", "error", "-i", join(dir, video), "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "gray", "-"], { maxBuffer: 1 << 26 }).stdout;
    return { video, mean: raw.reduce((a, b) => a + b, 0) / raw.length };
  };
  const plain = shoot("plain", "");
  const grained = shoot("grain", `<div style="position:absolute;inset:0;${css(layer.style)}">${layer.svg}</div>`);
  assert.match(review(dir, plain.video), /stripes/, "the plain gradient should band once compressed, or the test proves nothing");
  assert.doesNotMatch(review(dir, grained.video), /stripes/);
  // Some apps compress harder: one more pass at crf 26 first, every frame on its own (-g 1,
  // as harsh as a moving video gets), then the check's own.
  const harder = join("out", "grain-26.mp4");
  ffmpeg(["-i", join(dir, grained.video), "-c:v", "libx264", "-crf", "26", "-g", "1", "-pix_fmt", "yuv420p", join(dir, harder)]);
  assert.doesNotMatch(review(dir, harder), /stripes/);
  assert.ok(grained.mean - plain.mean < 3, `the grain brightened the background by ${(grained.mean - plain.mean).toFixed(1)} levels`);
});
