// Renders single frames to PNG for a visual check. It bundles once, opens one
// browser and renders the frames three at a time through @remotion/renderer.
// A frame that fails is tried again, and only one that keeps failing goes to
// Remotion's own, slower command (`remotion still`). Rendering an
// image sequence with `remotion render --frames` fails with "EINVAL ... write"
// once the composition has inline audio, so don't use that for checks.
// Run from the Remotion project root:
//
//   node scripts/stills.mjs <CompositionId> <spec> [<spec> ...] [--voice src/story/voice.json]
//
// A spec is a frame number (412), a scene's start ("start:pos" = 0.3 s after
// its incoming transition), its middle ("mid:pos"), its end ("end:pos" = just
// before its transition), or a word in a scene's narration plus seconds
// ("pressure@websites+0.4" = 0.4 s after the narrator says "pressure").
// Frames land in out/stills/.
//
//   node scripts/stills.mjs <CompositionId> review [--full]
//
// renders the review set to out/stills/review/: every scene's start and
// middle (the first scene's start is frame 0, the cover frame the apps show;
// the others start 0.3 s after their transition), and every seam (2 frames
// before the transition, its middle, 2 frames after; a hard cut: the frames
// either side). With ffmpeg on PATH it also tiles
// them into scenes.png, seams.png and phone.png (the middles at 360 px wide,
// the size a phone shows them). Review frames render at half size, enough for
// the sheets; --full renders them at full size. --list prints the frames
// (label and frame number, one a line) and renders nothing.
//
// --browser-executable <path> (or REMOTION_BROWSER_EXECUTABLE) uses a Chrome
// already on the machine; so does a machine where Remotion can't download its
// own (find-browser.mjs).
//
// 3D scenes, maps and effects need WebGL. The setting comes from
// remotion.config.ts (Config.setChromiumOpenGlRenderer("angle")), or from
// --gl angle.

import { execFileSync, execSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { dirname, resolve } from "node:path";
import { ownTempFolder, pickBrowser } from "./find-browser.mjs";
import { glFromConfig, overlapFrames, reviewFrames } from "./setup-lib.mjs";

// npx is a .cmd on Windows, which Node only runs through a shell: pass one
// quoted command string there instead of an argument list.
const npx = (args, options) =>
  process.platform === "win32"
    ? execSync(`npx ${args.map((a) => (/[\s"]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a)).join(" ")}`, options)
    : execFileSync("npx", args, options);

const argv = process.argv.slice(2);
const takeFlag = (name) => {
  const i = argv.indexOf(`--${name}`);
  if (i < 0) return undefined;
  const value = argv[i + 1];
  argv.splice(i, 2);
  return value;
};
const voicePath = takeFlag("voice") ?? "src/story/voice.json";
const browserFlag = takeFlag("browser-executable");
const glFlag = takeFlag("gl");
const full = argv.includes("--full");
const listOnly = argv.includes("--list");
// --list renders nothing, so it looks for no browser.
const browserExecutable = listOnly ? undefined : pickBrowser(browserFlag);
const [composition, ...specs] = argv.filter((a) => a !== "--full" && a !== "--list");
if (!composition || specs.length === 0) {
  throw new Error("Usage: stills.mjs <CompositionId> <frame|start:scene|mid:scene|end:scene|word@scene+sec|review> ...");
}

let voice = null;
try {
  voice = JSON.parse(readFileSync(voicePath, "utf8"));
} catch {}
const scene = (id) => {
  const s = voice?.scenes.find((x) => x.id === id);
  if (!s) throw new Error(`No scene "${id}" in ${voicePath}`);
  return s;
};
const firstFrame = (s) => Math.round(s.startSeconds * voice.fps);
// Frames a scene shares with the one before it (0 for the first and for cuts).
const overlapOf = (s) => overlapFrames(voice, voice.scenes.indexOf(s));
const nextOf = (s) => voice.scenes[voice.scenes.indexOf(s) + 1];

const toFrame = (spec) => {
  if (/^\d+$/.test(spec)) return Number(spec);
  if (spec.startsWith("start:")) {
    const s = scene(spec.slice(6));
    return firstFrame(s) + overlapOf(s) + Math.round(0.3 * voice.fps);
  }
  if (spec.startsWith("mid:")) {
    const s = scene(spec.slice(4));
    return firstFrame(s) + Math.round(s.durationInFrames / 2);
  }
  if (spec.startsWith("end:")) {
    const s = scene(spec.slice(4));
    const next = nextOf(s);
    return firstFrame(s) + s.durationInFrames - (next ? overlapOf(next) : 0) - 3;
  }
  const m = spec.match(/^(.+)@([^+-]+)([+-][\d.]+)?$/);
  if (!m) throw new Error(`Can't read "${spec}"`);
  const s = scene(m[2]);
  const word = s.captions.find((c) => c.text.trim().toLowerCase().startsWith(m[1].toLowerCase()));
  if (!word) throw new Error(`"${m[1]}" is not in the narration of ${m[2]}`);
  const seconds = s.startSeconds + s.voiceFrom / voice.fps + word.startMs / 1000 + Number(m[3] ?? 0);
  return Math.round(seconds * voice.fps);
};

// The jobs: [label, frame, output file, scale].
const jobs = [];
const groups = { scenes: [], seams: [] };
const dir = "out/stills/review";
if (specs[0] !== "review") {
  for (const spec of specs) {
    const frame = toFrame(spec);
    jobs.push([spec, frame, `out/stills/${spec.replace(/[^a-z0-9]+/gi, "_")}-f${frame}.png`, 1]);
  }
} else {
  if (!voice) throw new Error(`review needs the scene timings in ${voicePath}`);
  if (!listOnly) rmSync(dir, { recursive: true, force: true });
  Object.assign(groups, reviewFrames(voice));
  for (const [name, list] of Object.entries(groups)) {
    list.forEach(([label, frame], n) => {
      jobs.push([label, frame, `${dir}/${name}/${String(n).padStart(3, "0")}.png`, full ? 1 : 0.5]);
    });
  }
}
if (listOnly) {
  for (const [label, frame] of jobs) console.log(`${label}  ${frame}`);
  process.exit(0);
}
for (const [, , file] of jobs) mkdirSync(dirname(file), { recursive: true });

ownTempFolder();
const bundleDir = "out/stills-bundle";
rmSync(bundleDir, { recursive: true, force: true });
npx(["remotion", "bundle", `--out-dir=${bundleDir}`], { stdio: ["ignore", "ignore", "inherit"] });

// Remotion's own command reads remotion.config.ts; the renderer below has to be told what it says.
const configFile = ["remotion.config.ts", "remotion.config.js"].find((file) => existsSync(file));
const asked = glFlag ? { gl: glFlag } : configFile ? glFromConfig(readFileSync(configFile, "utf8")) : {};
const chromiumOptions = asked.gl ? { gl: asked.gl } : {};

const started = Date.now();
const firstLine = (error) => String(error.message ?? error).split("\n")[0];
// Now and then a page misses one of its files ("Failed to fetch": 1 still in 205 of a 3D film). Opened again, it loads.
const twice = async (what, task) => {
  try {
    return await task();
  } catch (error) {
    console.log(`${what} failed (${firstLine(error)}); trying it again`);
    return task();
  }
};

// Renders the jobs in one browser and returns the ones it couldn't.
const renderAllInProcess = async () => {
  const { openBrowser, selectComposition, renderStill } = await import("@remotion/renderer");
  const serveUrl = resolve(bundleDir);
  const browser = await openBrowser("chrome", { browserExecutable, chromiumOptions, logLevel: "error" });
  try {
    const comp = await twice("Opening the video", () => selectComposition({ serveUrl, id: composition, puppeteerInstance: browser, browserExecutable, chromiumOptions, logLevel: "error" }));
    const queue = [...jobs];
    const failed = [];
    const tabs = Math.max(1, Math.min(3, Math.floor(cpus().length / 2)));
    let tried = 0;
    let drawn = 0;
    const worker = async () => {
      // Until one frame is drawn, one a tab (two at least): when those all fail it is the browser, and the rest
      // aren't tried in it.
      while (queue.length && (drawn || tried < Math.max(2, tabs))) {
        const job = queue.shift();
        const [label, frame, output, scale] = job;
        if (frame < 0 || frame >= comp.durationInFrames) {
          console.log(`skipped ${label}: frame ${frame} is outside 0-${comp.durationInFrames - 1}`);
          continue;
        }
        tried++;
        try {
          await twice(`Frame ${frame}`, () => renderStill({ composition: comp, serveUrl, output, frame, scale, puppeteerInstance: browser, browserExecutable, chromiumOptions, overwrite: true, logLevel: "error" }));
          drawn++;
          console.log(`${output}  ${label}  (frame ${frame})`);
        } catch (error) {
          console.log(`Frame ${frame} failed twice (${firstLine(error)})`);
          failed.push(job);
        }
      }
    };
    await Promise.all(Array.from({ length: tabs }, worker));
    return [...failed, ...queue];
  } finally {
    await browser.close({ silent: true });
  }
};

const renderWithCli = async (todo) => {
  for (const [label, frame, output, scale] of todo) {
    const args = ["remotion", "still", bundleDir, composition, output, `--frame=${frame}`, `--scale=${scale}`];
    if (browserExecutable) args.push(`--browser-executable=${browserExecutable}`);
    if (glFlag) args.push(`--gl=${glFlag}`);
    await twice(`Frame ${frame}`, () => npx(args, { stdio: ["ignore", "ignore", "inherit"] }));
    console.log(`${output}  ${label}  (frame ${frame})`);
  }
};

if (asked.inCode) {
  console.log(`${configFile} picks the graphics setting in code, which only Remotion's own command can read; rendering one frame at a time with it. --gl angle is faster.`);
  await renderWithCli(jobs);
} else {
  let left = jobs;
  try {
    left = await renderAllInProcess();
  } catch (error) {
    console.log(`In-process render failed (${firstLine(error)})`);
  }
  if (left.length) console.log(`Rendering ${left.length} of ${jobs.length} frames with Remotion's own command, one at a time.`);
  await renderWithCli(left);
}
console.log(`${jobs.length} frames in ${((Date.now() - started) / 1000).toFixed(1)} s`);

if (specs[0] === "review") {
  const legend = [];
  for (const [name, list] of Object.entries(groups)) {
    list.forEach(([label, frame], n) => legend.push(`${dir}/${name}/${String(n).padStart(3, "0")}.png  ${label}  (frame ${frame})`));
  }
  writeFileSync(`${dir}/legend.txt`, `${legend.join("\n")}\n`);

  // Contact sheets. Skipped with a hint when ffmpeg isn't installed.
  const tile = (input, count, cols, width, out, select) => {
    const rows = Math.ceil(count / cols);
    const filter = `${select ?? ""}scale=${width}:-2,tile=${cols}x${rows}:padding=8:margin=8:color=white`;
    execFileSync("ffmpeg", ["-v", "error", "-y", "-start_number", "0", "-i", input, "-vf", filter, "-frames:v", "1", out]);
    console.log(out);
  };
  try {
    const { scenes, seams } = groups;
    tile(`${dir}/scenes/%03d.png`, scenes.length, 4, 480, `${dir}/scenes.png`);
    if (seams.length) tile(`${dir}/seams/%03d.png`, seams.length, 3, 480, `${dir}/seams.png`);
    // Every second scene still is a middle; show those at phone width.
    tile(`${dir}/scenes/%03d.png`, scenes.length / 2, 4, 360, `${dir}/phone.png`, "select=mod(n\\,2),");
  } catch (error) {
    console.log(`No contact sheets (${error.code === "ENOENT" ? "ffmpeg is not on PATH" : error.message.split("\n")[0]}); read the PNGs one by one.`);
  }
}
