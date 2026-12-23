// Renders to a new versioned file every time (out/<name>-v1.mp4, -v2 ...), so
// a file open in a player is never overwritten (on Windows that fails with
// EPERM), then runs review-check.mjs on the result. Run from the project root:
//
//   node scripts/render.mjs [CompositionId] [--draft] [--name reel] [--no-check]
//     [--no-master] [--cover <seconds>] [--post reels,tiktok] [--print-command]
//     [-- <extra remotion render flags>]
//
// --draft renders at half size and lower quality, about 3 times faster: enough
// to watch on a phone and send for comments while the person is still
// steering. Final renders are full size. --browser-executable <path> (or
// REMOTION_BROWSER_EXECUTABLE) uses a Chrome already on the machine; so does a
// machine where Remotion can't download its own (find-browser.mjs).
// The file is BT.709 in the video range and tagged so, which is what YouTube and
// phone players expect; --print-command shows the render command and stops.
// A final render's sound is then mastered (master-audio.mjs: about -14 LUFS,
// true peak under -1 dBTP), and out/<name>-vN-master.mp4 is the file to deliver
// and the one review-check reads. A draft isn't mastered; --no-master keeps the
// render as it is, for a mix that is mastered elsewhere.
// A final render also gets out/<name>-vN-cover.png, the cover picture TikTok and
// Reels show on a profile: frame 0, or the frame at --cover <seconds>. --post
// says where it will be posted, for review-check's limits (review-check.mjs).

import { execFileSync, execSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ownTempFolder, pickBrowser } from "./find-browser.mjs";

// On Windows npx is a .cmd file, and Node only runs those through cmd.exe,
// where no quoting is safe for every argument. So run npm's own npx script
// with Node instead: the arguments go to it as a list and never touch a shell.
const npxCli = join(dirname(process.execPath), "node_modules", "npm", "bin", "npx-cli.js");
const npx = (args, options) => {
  if (process.platform !== "win32") return execFileSync("npx", args, options);
  if (existsSync(npxCli)) return execFileSync(process.execPath, [npxCli, ...args], options);
  // No npx script next to Node (an unusual install): cmd.exe it is, so refuse
  // any argument cmd.exe would read as syntax instead of text.
  const unsafe = args.find((a) => /[&|<>^%!"\r\n]/.test(a));
  if (unsafe) throw new Error(`Won't pass ${JSON.stringify(unsafe)} through cmd.exe. Remove & | < > ^ % ! and quotes from it.`);
  return execSync(`npx ${args.map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(" ")}`, options);
};

const all = process.argv.slice(2);
const dash = all.indexOf("--");
const extra = dash >= 0 ? all.slice(dash + 1) : [];
const argv = dash >= 0 ? all.slice(0, dash) : all;
const takeFlag = (name) => {
  const i = argv.indexOf(`--${name}`);
  if (i < 0) return undefined;
  const value = argv[i + 1];
  argv.splice(i, 2);
  return value;
};
const name = takeFlag("name");
const coverAt = Number(takeFlag("cover") ?? 0);
const post = takeFlag("post");
if (!(coverAt >= 0)) throw new Error("--cover takes the time of the cover frame in seconds, like --cover 2.5");
const browserExecutable = pickBrowser(takeFlag("browser-executable"));
const draft = argv.includes("--draft");
const check = !argv.includes("--no-check");
const printOnly = argv.includes("--print-command");
const composition = argv.find((a) => !a.startsWith("--")) ?? "StoryVideo";
// The name becomes a file in out/, so it must be a plain file name: no folders,
// nothing that climbs out of out/.
const plainName = /^[\p{L}\p{N}][\p{L}\p{N} _.-]*$/u;
for (const [flag, value] of [["--name", name], ["the composition id", composition]]) {
  if (value !== undefined && !plainName.test(value)) {
    throw new Error(`${flag} must be a plain file name (letters, numbers, spaces, - _ .), not ${JSON.stringify(value)}`);
  }
}
const base = `${name ?? composition}${draft ? "-draft" : ""}`;
const baseRe = base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const taken = (existsSync("out") ? readdirSync("out") : [])
  .map((f) => f.match(new RegExp(`^${baseRe}-v(\\d+)\\.mp4$`))?.[1])
  .filter(Boolean)
  .map(Number);
const output = `out/${base}-v${Math.max(0, ...taken) + 1}.mp4`;

const args = ["remotion", "render", composition, output];
if (draft) args.push("--scale=0.5", "--crf=28");
if (browserExecutable) args.push(`--browser-executable=${browserExecutable}`);
// Remotion 4 leaves the colour untagged, or tags it full range and BT.601, and
// players then shift it: a brand orange moved about 10 levels in a test. BT.709
// becomes Remotion's default only in 5.0. A flag the person passes after -- wins,
// and a codec other than H.264 or H.265 keeps its own pixel format.
const given = (flag) => extra.some((a) => a === flag || a.startsWith(`${flag}=`));
const codec = extra.find((a) => a.startsWith("--codec="))?.slice(8) ?? "h264";
if (!given("--color-space")) args.push("--color-space=bt709");
if (!given("--pixel-format") && /^h26[45]$/.test(codec)) args.push("--pixel-format=yuv420p");
args.push(...extra);
if (printOnly) {
  console.log(["npx", ...args].join(" "));
  process.exit(0);
}
mkdirSync("out", { recursive: true });
ownTempFolder();
const started = Date.now();
// The tests swap in a stand-in renderer through MSHMSH_VIDEO_RENDERER.
const renderer = process.env.MSHMSH_VIDEO_RENDERER;
if (renderer) execFileSync(process.execPath, [renderer, ...args.slice(1)], { stdio: "inherit" });
else npx(args, { stdio: "inherit" });
if (!existsSync(output)) {
  // Windows: the rename at the end can fail while a player holds a file open.
  const pending = readdirSync("out").find((f) => f.startsWith(`${base}-v`) && f.includes("remotion-in-progress"));
  throw new Error(`No ${output}.${pending ? ` The render is in out/${pending}; rename it.` : ""}`);
}

const probe = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", output], { encoding: "utf8" });
const seconds = Number(probe.stdout);
const mb = statSync(output).size / 1024 / 1024;
console.log(`\n${output}  ${Number.isFinite(seconds) && seconds > 0 ? `${seconds.toFixed(2)} s, ` : ""}${mb.toFixed(1)} MB, rendered in ${((Date.now() - started) / 1000).toFixed(0)} s${draft ? " (draft: half size)" : ""}`);

const here = dirname(fileURLToPath(import.meta.url));
let deliver = output;
if (!draft && !argv.includes("--no-master")) {
  console.log("");
  const mastered = output.replace(/\.mp4$/, "-master.mp4");
  const master = spawnSync(process.execPath, [join(here, "master-audio.mjs"), output], { stdio: "inherit" });
  if (master.status === 0 && existsSync(mastered)) deliver = mastered;
  else console.log(`\nThe sound was not mastered (see above), so ${output} is the file to check. Once that is fixed: node scripts/master-audio.mjs ${output}`);
}
if (!draft) {
  // The cover picture, from the file to deliver, at full size.
  const cover = output.replace(/\.mp4$/, "-cover.png");
  const shot = spawnSync("ffmpeg", ["-v", "error", "-y", "-ss", String(coverAt), "-i", deliver, "-frames:v", "1", cover], { encoding: "utf8" });
  if (shot.status === 0 && existsSync(cover)) console.log(`\nThe cover picture: ${cover} (the frame at ${coverAt} s; --cover <seconds> picks another)`);
  else console.log(`\nNo cover picture was made (ffmpeg: ${(shot.stderr || shot.error?.message || "").trim().slice(0, 200)})`);
}
if (check) {
  console.log("");
  spawnSync(process.execPath, [join(here, "review-check.mjs"), deliver, ...(post ? ["--post", post] : [])], { stdio: "inherit" });
}
console.log(`\nThe file to deliver: ${deliver}`);
