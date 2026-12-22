// The measurable half of the review pass (review.md, "Measure, then look"),
// run as one command. Run from the Remotion project root:
//
//   node scripts/review-check.mjs [out/video-v2.mp4] [--platform reels]
//     [--post tiktok,reels,reels-ad,shorts,youtube,whatsapp]
//     [--story src/story/story.json] [--voice src/story/voice.json]
//
// A HyperFrames project (hyperframes.json and index.html in the folder, no src/story/story.json), or
// a video in a folder with no story at all, has no story or voice to check: no P0 for their absence,
// the size, length and frame checks are read from the video file itself (ffprobe), and the report
// says in one line which checks did not run. A Remotion project is read as before.
//
// Without a video it checks the script, the timings and the code; with one it
// also checks the rendered file: an empty first frame, black or frozen
// stretches, flashes, colour tags, silence, narration that isn't heard,
// loudness and true peak, and that the length and size match, and the limits of
// where it will be posted (--post; by default the layout's apps: reels = TikTok,
// Reels and Shorts, whatsapp = WhatsApp Status). It prints notes in the review format, P0 first
// (`t=4.2s · where · problem → change`), writes out/review-check.md, and exits
// with 1 when a P0 is open. A note is a question, not a rule: fix it, or keep
// it on purpose and say why in REVIEW.md.

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { matchWords, musicStartMissing, musicStartScene, parseDesignText, spokenWords } from "./setup-lib.mjs";

const argv = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  if (i < 0) return fallback;
  const value = argv[i + 1];
  argv.splice(i, 2);
  return value;
};
const storyPath = flag("story", "src/story/story.json");
const voicePath = flag("voice", "src/story/voice.json");
let platform = flag("platform", null);
const postFlag = flag("post", null);
const video = argv.find((a) => !a.startsWith("--"));

const notes = [];
const note = (level, where, problem, change, t) =>
  notes.push({ level, line: `${t === undefined ? "" : `t=${t.toFixed(1)}s · `}${where} · ${problem}${change ? ` → ${change}` : ""}` });
const readJson = (path) => {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
};

// --- The composition: size and platform, from Root.tsx -------------------
let width = 1080;
let height = 1920;
// No story to check: a HyperFrames project (hyperframes.json and index.html, no story.json), or a video
// in a folder with neither a Remotion project nor a story. The size then comes from the file.
const hyperframes = existsSync("hyperframes.json") && existsSync("index.html") && !existsSync(storyPath);
const noStory = hyperframes || (Boolean(video) && !existsSync("src/Root.tsx") && !existsSync(storyPath));
let sizeKnown = !noStory;
if (noStory && video && existsSync(video)) {
  const r = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", video], { encoding: "utf8" });
  const [w, h] = (r.stdout ?? "").trim().split(",").map(Number);
  if (w > 0 && h > 0) { width = w; height = h; sizeKnown = true; }
}
try {
  const root = readFileSync("src/Root.tsx", "utf8");
  width = Number(root.match(/width=\{(\d+)\}/)?.[1] ?? width);
  height = Number(root.match(/height=\{(\d+)\}/)?.[1] ?? height);
  platform ??= root.match(/platform:\s*"(\w+)"/)?.[1] ?? null;
} catch {}
const k = Math.min(width, height) / 1080;

// Where the video will be posted, and each app's limits (2026): YouTube Help answer/10059070
// (Shorts up to 3 minutes); Meta's Reels publishing API (up to 15 minutes, 300 MB, 23 to 60 fps,
// 25 Mbps) and its Reels ads guide (keep a repurposed Reel under 90 s); TikTok's API (up to 10
// minutes and 4 GB; the app posts 3 minutes for every account); WhatsApp Status, 60 s a status in
// reports (WhatsApp has no page on it). YouTube, a normal video: YouTube Help answer/71673 (15 minutes
// by default; a phone-verified account up to 12 hours or 256 GB, whichever is less).
// `cover`: the app shows a cover picture on the profile.
const DESTINATIONS = {
  tiktok: { name: "TikTok", seconds: 600, limit: "10 minutes", mb: 4096, cover: true, soft: [180, "every account can post 3 minutes; longer needs 10-minute uploads, which not every account has"] },
  reels: { name: "Instagram Reels", seconds: 900, limit: "15 minutes", mb: 300, fps: [23, 60], mbps: 25, cover: true },
  "reels-ad": { name: "a Reels ad", seconds: 90, limit: "90 s for a Reel used as an ad (Meta's Reels ads guide)", mb: 300, fps: [23, 60], mbps: 25, cover: true },
  shorts: { name: "YouTube Shorts", seconds: 180, limit: "3 minutes; a longer video posts as a normal video" },
  whatsapp: { name: "WhatsApp Status", seconds: 60, limit: "60 s a status (reported; WhatsApp has no page on it), so the rest is cut off" },
  youtube: { name: "YouTube", seconds: 43200, limit: "12 hours (or 256 GB, whichever is less)", mb: 256 * 1024, soft: [900, "a channel that isn't phone-verified can upload 15 minutes (YouTube Help, answer/71673)", "verify the channel by phone (YouTube Studio, Settings, Channel, Feature eligibility), or make a 15-minute cut"] },
};
const posts = postFlag !== null
  ? postFlag.split(",").map((p) => p.trim().toLowerCase()).filter(Boolean)
  : platform === "reels" ? ["tiktok", "reels", "shorts"] : platform === "whatsapp" ? ["whatsapp"] : [];
// The smallest text to read: 2.6% of the short side, and of the width on a landscape video,
// which is mostly watched small, in a portrait feed (layout.ts has the same rule).
const minText = Math.ceil(height / width < 0.75 ? 0.026 * width : 28 * k);
const vertical = height / width > 1.5;
// The top of the captions: the project's own layout.ts says it, and without one these are the template's numbers.
const layoutText = existsSync("src/layout.ts") ? readFileSync("src/layout.ts", "utf8") : "";
const [, reelsTop, tallTop] = layoutText.match(/captionTop = \(reels \? (\d+) : (\d+)\)/) ?? [null, 1176, 1470];
const wideTop = layoutText.match(/captionTop: (\d+) \* k/)?.[1] ?? 892;
const captionTop = vertical ? (platform === "reels" ? reelsTop : tallTop) * k : height / width < 0.75 ? wideTop * k : height - 290 * k;
const captionLines = layoutText.match(/captionLineHeight = \{ latin: ([\d.]+), arabic: ([\d.]+) \}/);

// --- Script and timings ---------------------------------------------------
const story = readJson(storyPath);
const voice = readJson(voicePath);
const RTL = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/u;
const BANNED = /\b(unlock|seamless(ly)?|supercharge[sd]?|game[- ]changer|revolutioni[sz]e[sd]?|effortless(ly)?|in seconds)\b/i;
const words = (text) => (text ?? "").trim().split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
// The longest a caption may hold before it looks like a pause matched to the wrong break: a second
// for a plain word, and up to half a second a word for one that stands for several (a number, letters
// said one by one, a web address): `said` is how many the voice's own line has for it. A little more
// when a comma or full stop follows.
const holdAllowance = (token, said) => {
  const spoken = Math.max(said, spokenWords(token));
  if (spoken === 1 && !/\p{Nd}/u.test(token)) return 1;
  return Math.max(1, 0.5 * spoken) + (/[,.:;!?،؛؟]$/.test(token.trim()) ? 0.3 : 0);
};
const hasRtl = story?.scenes?.some((s) => RTL.test(s.text ?? "")) ?? false;

for (const p of posts.filter((p) => !DESTINATIONS[p])) note("P1", "--post", `${p} is not a destination review-check knows (it knows ${Object.keys(DESTINATIONS).join(", ")})`, "use those names, or check that app's limits by hand");
if (!story && !noStory) note("P0", storyPath, "missing or not valid JSON", "write the script first");
if (story && !voice) note("P0", voicePath, "missing", "run node scripts/make-voice.mjs (--draft for timings without a voice)");

// Where the music starts: the scene named by music.start, or the first scene when none is.
const musicStart = story && voice ? musicStartScene(story.music?.start, voice.scenes.map((s) => s.id)) : null;

if (story && voice) {
  const fps = voice.fps;
  const ids = story.scenes.map((s) => s.id).join(",");
  if (ids !== voice.scenes.map((s) => s.id).join(",")) {
    note("P0", "voice.json", "its scenes don't match story.json (added, removed or reordered)", "run node scripts/make-voice.mjs");
  }
  for (const s of story.scenes) {
    const v = voice.scenes.find((x) => x.id === s.id);
    if (!v) continue;
    const shown = (v.captions ?? []).map((c) => c.text.trim()).join(" ");
    if (v.captions?.length && shown !== words(s.text).join(" ") && shown !== (s.text ?? "").trim().split(/\s+/).join(" ")) {
      note("P0", `scene ${s.id}`, "the captions don't match story.json's text: the voice is out of date", "run node scripts/make-voice.mjs");
    }
  }
  if (musicStart.missing) {
    note("P1", "story.json", musicStartMissing(musicStart.missing, musicStart.id), `set "music": { "start": "<scene id>" } to start it elsewhere, or leave "start" out to start on the first scene`);
  }
  if (voice.draft) {
    note(video ? "P0" : "P2", "voice.json", "draft timings with a silent voice", "pick the voice by ear, then run make-voice.mjs without --draft");
  }

  let longScenes = 0;
  let total = 0;
  for (const s of story.scenes) {
    const spoken = words(s.say ?? s.text);
    total += spoken.length;
    const v = voice.scenes.find((x) => x.id === s.id);
    const t = v ? v.startSeconds : undefined;
    if (spoken.length > 26) note("P1", `scene ${s.id}`, `${spoken.length} spoken words (about ${(spoken.length / 2.2).toFixed(0)} s)`, "split it, or cut to about 19", t);
    else if (spoken.length > 19) longScenes++;
    if (BANNED.test(s.text ?? "")) note("P1", `scene ${s.id}`, `"${(s.text.match(BANNED) ?? [""])[0]}" is a generated-video word`, "say the specific thing instead", t);
    if (/\b(Mr|Mrs|Dr|St)\./.test(s.say ?? s.text ?? "")) note("P2", `scene ${s.id}`, "an abbreviation the voice may misread", 'write it out in "say" ("Mister")', t);
    if (!s.say && /\d/.test(s.text ?? "") && !voice.draft && !/^(f5|mms):/.test(story.voice ?? "")) {
      note("P2", `scene ${s.id}`, "digits in a line with no \"say\"", "check how the voice reads them; spell them in \"say\"", t);
    }
    if (v) {
      const seconds = v.durationInFrames / fps;
      if (seconds > 12.5) note("P2", `scene ${s.id}`, `${seconds.toFixed(1)} s long`, "make sure something new arrives every 2 to 4 s", t);
      const [shown, said] = [s.text, s.say ?? s.text].map((line) => (line ?? "").trim().split(/\s+/));
      const match = s.say && v.captions?.length === shown.length ? matchWords(shown, said) : [];
      for (const [i, c] of (v.captions ?? []).entries()) {
        const span = (c.endMs - c.startMs) / 1000;
        const letters = c.text.replace(/[^\p{L}]/gu, "").length;
        if (span > holdAllowance(c.text.trim(), match[i] ? match[i][1] - match[i][0] + 1 : 1) && !voice.draft) {
          note(letters >= 12 ? "P2" : "P1", `scene ${s.id}, "${c.text.trim()}"`, `one word spans ${span.toFixed(2)} s: a pause was matched to the wrong break`, 'check make-voice\'s "breaks" line and rephrase', v.startSeconds + v.voiceFrom / fps + c.startMs / 1000);
        }
      }
    }
  }
  // Reading speed. Netflix's timed-text guides give adults 20 characters a second,
  // spaces and punctuation counted (Arabic 20 too, children 17), and reading falls
  // apart near 28. Captions follow the voice, so a scene over 20 needs a slower
  // voice or fewer words. Draft timings are guesses, so they aren't measured.
  if (!voice.draft) {
    for (const s of story.scenes) {
      const v = voice.scenes.find((x) => x.id === s.id);
      if (!v?.voiceSeconds) continue;
      const cps = (s.text ?? "").trim().replace(/\s+/g, " ").length / v.voiceSeconds;
      if (cps > 20) note("P1", `scene ${s.id}`, `captions run at ${cps.toFixed(0)} characters a second; viewers keep up with about 20 (17 for children)`, "slow the voice or cut words", v.startSeconds);
    }
  }
  if (longScenes > 2) note("P1", "script", `${longScenes} scenes over 19 spoken words (at most two should reach 26)`, "trim the longest");
  if (total > 400) note("P1", "script", `${total} spoken words in all`, "a whole video is about 400 at most; cut a scene");
  const first = story.scenes[0];
  if (/^\s*(introducing|meet)\b/i.test(first?.text ?? "")) note("P1", `scene ${first.id}`, 'the first line opens with "Introducing"/"Meet"', "open on the problem, the result or a moment");
  const last = voice.scenes.at(-1);
  const lastStory = story.scenes.at(-1);
  if (last && lastStory) {
    const after = (last.durationInFrames - last.voiceFrom) / fps - last.voiceSeconds;
    if (after < 2) note("P1", `scene ${last.id}`, `the ending holds ${after.toFixed(1)} s after the last word`, 'raise its "hold" so the last line or end card stays 2 s or more');
  }
  const firstVoice = voice.scenes[0];
  if (firstVoice && firstVoice.voiceFrom / fps > 3) note("P2", `scene ${firstVoice.id}`, `the voice starts at ${(firstVoice.voiceFrom / fps).toFixed(1)} s`, "make sure the picture hooks before it");
}

// --- The template's defaults ---------------------------------------------------
// Fonts, captions and music are chosen per video in design.md, with a reason. The template's
// own (Space Grotesk and JetBrains Mono, captions word by word in the accent, a music bed
// under everything) is the look of every generated video when nobody chose.
if (!noStory) {
  const theme = existsSync("src/theme.ts") ? readFileSync("src/theme.ts", "utf8") : "";
  if (!existsSync("design.md")) {
    note("P2", "design.md", "no design.md, so nobody chose the fonts, captions and music for this brief", "write it (storyboard-and-gates.md, \"design.md template\")");
  } else {
    const design = parseDesignText(readFileSync("design.md", "utf8"));
    const named = Object.values(design.fonts ?? {}).join(" ");
    const fonts = [["Space Grotesk", /SpaceGrotesk|Space Grotesk/], ["JetBrains Mono", /JetBrainsMono|JetBrains Mono/]].filter(([name, re]) => re.test(theme) && !named.includes(name)).map(([name]) => name);
    const style = theme.match(/captionStyle[^=]*=\s*"(\w+)"/)?.[1] ?? "karaoke";
    const role = theme.match(/musicRole[^=]*=\s*"(\w+)"/)?.[1] ?? "bed";
    const why = "choose it for this brief, with a reason (storyboard-and-gates.md, \"design.md template\"), then set it in theme.ts (headingFont, captionStyle, musicRole)";
    if (fonts.length) note("P2", "design.md", `doesn't choose the fonts: the template's default (${fonts.join(" and ")}) is in theme.ts`, why);
    if (!design.captions && style === "karaoke") note("P2", "design.md", "doesn't choose the captions: the template's default (word by word, the spoken word in the accent) is in use", why);
    if (!design.music && role === "bed") note("P2", "design.md", "doesn't choose the music: the template's default (a bed under the whole video) is in use", why);
  }
}

// --- Code -------------------------------------------------------------------
const files = [];
const walk = (dir) => {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (/\.(tsx?|jsx?)$/.test(name)) files.push(path);
  }
};
walk("src");
const publicFiles = new Set();
const walkPublic = (dir) => {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walkPublic(path);
    else publicFiles.add(relative("public", path).split("\\").join("/"));
  }
};
walkPublic("public");
const photoBases = new Set([...publicFiles].filter((f) => f.startsWith("photos/")).map((f) => f.slice(7).replace(/\.\w+$/, "").toLowerCase()));

// A page shown inside a device frame shrinks with it. screen-demo.md captures a laptop page
// 1440 px wide and a phone page 390 px wide; Devices.tsx pads the screen by 1.8% (Laptop) and
// 3.5% (Phone) of the frame's width on each side. A page's 16 px body text then shows at
// 16 x screen / page width, times any zoom written as a number (scale(3)). A zoom that moves
// can't be read from the code: the review sheet checks those.
const DEVICES = { Laptop: { page: 1440, screen: 1 - 2 * 0.018 }, Phone: { page: 390, screen: 1 - 2 * 0.035 } };
const deviceText = (file, text) => {
  for (const m of text.matchAll(/<(Laptop|Phone)\b/g)) {
    const lineStart = text.lastIndexOf("\n", m.index) + 1;
    if (/^\s*\/\//.test(text.slice(lineStart, m.index))) continue;
    const close = text.indexOf(`</${m[1]}>`, m.index);
    const selfClose = text.indexOf("/>", m.index);
    const end = close >= 0 ? close : selfClose >= 0 ? selfClose : text.length;
    const block = text.slice(m.index, end);
    const given = block.match(/\bwidth=\{([^}]*)\}/)?.[1];
    if (!given) continue;
    const sum = given.replace(/\blayout\.width\b/g, width).replace(/\blayout\.height\b/g, height)
      .replace(/\bwidth\b/g, width).replace(/\bheight\b/g, height).replace(/\bk\b/g, k);
    if (!/^[\d.\s*+\-/()]+$/.test(sum)) continue;
    let frame;
    try { frame = Function(`return (${sum});`)(); } catch { continue; }
    if (!(frame > 0)) continue;
    let zoom = 1, moving = false;
    for (const z of block.matchAll(/\bscale(?:\(\s*([^)]*)\)|\s*:\s*([^,}\n]*))/g)) {
      const value = (z[1] ?? z[2]).trim().replace(/^["'`]|["'`]$/g, "");
      if (/^\d+(\.\d+)?$/.test(value)) zoom *= Number(value);
      else moving = true;
    }
    if (moving) continue;
    const d = DEVICES[m[1]];
    const shown = (16 * frame * d.screen / d.page) * zoom;
    if (shown < minText) {
      const line = text.slice(0, m.index).split("\n").length;
      note("P1", `${file.split("\\").join("/")}:${line}`, `the page in this <${m[1]} width={${given}}> shows its 16 px text at about ${Math.round(shown)} px (text to read needs ${minText} px)`, "zoom in on the part to read (a scale on the Shot or the frame), or keep it a glimpse and let the narration carry it");
    }
  }
};

for (const file of files) {
  deviceText(file, readFileSync(file, "utf8"));
  const lines = readFileSync(file, "utf8").split("\n");
  lines.forEach((text, i) => {
    const where = `${file.split("\\").join("/")}:${i + 1}`;
    if (/^\s*\/\//.test(text)) return;
    // fontSize: 34, fontSize={34}, and a component's default: ({ fontSize = 34 }) or ({ fontSize: size = 34 }).
    for (const m of text.matchAll(/fontSize(?::\s*|=\{|(?::\s*[A-Za-z_$][\w$]*)?\s*=\s*)(\d+(?:\.\d+)?)\b(?!\s*[*.])/g)) {
      if (Number(m[1]) < minText) note("P1", where, `fontSize ${m[1]} is under ${minText} px, too small to read on a phone`, "cut words instead of shrinking the type");
    }
    if (/Math\.random\(|Date\.now\(|new Date\(/.test(text)) note("P0", where, "Math.random(), Date.now() or new Date() gives a different frame each render", "use random(seed) from remotion and frame-driven values");
    if (/\b(transition|animation)\s*:\s*["'`]/.test(text)) note("P1", where, "a CSS transition or animation doesn't render in Remotion", "drive it from useCurrentFrame()");
    for (const m of text.matchAll(/staticFile\(\s*["'`]([^"'`$]+)["'`]\s*\)/g)) {
      if (!publicFiles.has(m[1].replace(/^\/+/, ""))) note("P0", where, `public/${m[1]} doesn't exist: the render will fail`, "add the file, or use <Sfx>/findStatic so a missing file is skipped");
    }
    for (const m of text.matchAll(/(?:base|clip)=["']([\w.-]+)["']/g)) {
      if (!photoBases.has(m[1].toLowerCase())) note("P2", where, `public/photos/${m[1]}.* isn't there yet`, "it shows its fallback until the file is added");
    }
    if (hasRtl && /\.split\(\s*["']{2}\s*\)/.test(text)) note("P1", where, "text split into letters: per-letter animation breaks joined Arabic and Kurdish letters", "animate whole words or lines");
    if (hasRtl && /letterSpacing:\s*["'`](?!normal)/.test(text) && !/letterSpacingFor|isRtl|rtl/.test(text)) note("P2", where, "letter-spacing on text that may be Kurdish or Arabic", "use letterSpacingFor(text, ...) from story/text.ts");
    if (vertical && platform === "reels") {
      for (const m of text.matchAll(/\btop(?::\s*|=\{)(\d{4})\b/g)) {
        if (Number(m[1]) > 1330 * k) note("P2", where, `top ${m[1]} is under the app's caption and buttons on Reels, TikTok and Shorts`, "keep words above y 1330");
      }
      // A caption box is measured by its bottom: two lines at the layout's 64 px and line height 1.18.
      for (const m of text.matchAll(/\bcaptionTop(?::\s*|=\{)(\d{3,4})\b/g)) {
        const bottom = Number(m[1]) + 2 * 64 * k * 1.18;
        if (bottom > 1330 * k) note("P2", where, `a caption with its top at ${m[1]} ends near y ${Math.round(bottom)} on two lines, under the app's caption and buttons`, `start it at y ${Math.floor(1330 * k - 2 * 64 * k * 1.18)} or higher`);
      }
    }
  });
}
// Scenes still playing as placeholders: reported once, not frame by frame.
const unbuilt = new Set();
const registryPath = join(dirname(storyPath), "scenes.tsx");
if (story && existsSync(registryPath)) {
  const registry = readFileSync(registryPath, "utf8");
  const missing = story.scenes.filter((s) => !new RegExp(`(^|[\\s{,])["']?${s.id.replace(/[-]/g, "\\-")}["']?\\s*:`, "m").test(registry));
  for (const m of missing) unbuilt.add(m.id);
  if (missing.length) note(video ? "P0" : "P2", "scenes.tsx", `not built yet (playing as placeholders): ${missing.map((s) => s.id).join(", ")}`, "write their scenes");
}

// --- The rendered file --------------------------------------------------------
// Runs a tool and returns everything it printed (ffmpeg prints filter results
// on stderr, even when it succeeds), or null when it isn't installed.
const capture = (cmd, args) => {
  const r = spawnSync(cmd, args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (r.error?.code === "ENOENT") return null;
  return `${r.stdout ?? ""}${r.stderr ?? ""}`;
};
const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (r.error?.code === "ENOENT") return null;
  return r.stdout ?? "";
};
const ff = (args) => capture("ffmpeg", ["-hide_banner", "-nostats", ...args]) ?? "";

const measured = {};
if (video) {
  if (!existsSync(video)) {
    note("P0", video, "not found");
  } else {
    const probe = run("ffprobe", ["-v", "error", "-show_entries", "format=duration,size,bit_rate:stream=codec_type,width,height,pix_fmt,color_range,color_space,r_frame_rate,avg_frame_rate", "-of", "json", video]);
    if (probe === null) {
      note("P2", video, "ffprobe and ffmpeg aren't on PATH: the file checks were skipped", "install the full ffmpeg (toolbox.md, \"Verification tools\")");
    } else {
      const info = JSON.parse(probe);
      const duration = Number(info.format?.duration ?? 0);
      const v = info.streams?.find((s) => s.codec_type === "video");
      const hasAudio = info.streams?.some((s) => s.codec_type === "audio");
      measured.duration = duration;
      measured.size = v ? `${v.width}x${v.height}` : "?";
      if (!noStory && v && (v.width !== width || v.height !== height) && !/-draft/.test(video)) note("P2", video, `${v.width}x${v.height}, but Root.tsx says ${width}x${height}`, "a draft render (--scale) is fine; a final one should match");
      if (voice && Math.abs(duration - voice.totalFrames / voice.fps) > 0.25) {
        note("P1", video, `${duration.toFixed(2)} s, but voice.json says ${(voice.totalFrames / voice.fps).toFixed(2)} s`, "render again after make-voice");
      }

      // Where it will be posted: length, size, frame rate and bitrate, and the cover picture.
      const rate = (r) => { const [a, b] = String(r ?? "0/1").split("/").map(Number); return a > 0 && b > 0 ? a / b : 0; };
      const fpsNow = rate(v?.r_frame_rate), fpsAvg = rate(v?.avg_frame_rate);
      const mb = Number(info.format?.size ?? 0) / 1024 / 1024, mbps = Number(info.format?.bit_rate ?? 0) / 1e6;
      if (v && fpsNow && fpsAvg && Math.abs(fpsNow - fpsAvg) > 0.5) note("P1", video, `the frame rate varies (${fpsNow.toFixed(2)} and on average ${fpsAvg.toFixed(2)} fps): apps can drift the sound or refuse it`, "render it again at one frame rate");
      for (const key of posts) {
        const d = DESTINATIONS[key];
        if (!d) continue;
        if (duration > d.seconds + 0.5) note("P1", video, `${duration.toFixed(0)} s is too long for ${d.name}: it takes up to ${d.limit}`, `make a shorter cut (cut-from.mjs, "Coming back to a video")`);
        else if (d.soft && duration > d.soft[0] + 0.5) note("P2", video, `${duration.toFixed(0)} s on ${d.name}: ${d.soft[1]}`, d.soft[2] ?? "check the account, or make a 3-minute cut");
        if (d.mb && mb > d.mb) note("P1", video, `${mb.toFixed(0)} MB is over ${d.name}'s ${d.mb} MB`, "render it with a higher --crf, or shorter");
        if (d.fps && fpsNow && (fpsNow < d.fps[0] - 0.01 || fpsNow > d.fps[1] + 0.01)) note("P1", video, `${fpsNow.toFixed(0)} fps: ${d.name} takes ${d.fps[0]} to ${d.fps[1]} fps`, "render at 30 fps");
        if (d.mbps && mbps > d.mbps) note("P1", video, `${mbps.toFixed(1)} Mbps is over ${d.name}'s ${d.mbps} Mbps`, "render it with a higher --crf");
      }
      const coverFor = posts.filter((p) => DESTINATIONS[p]?.cover).map((p) => DESTINATIONS[p].name);
      const coverFile = video.replace(/(-master)?\.mp4$/i, "-cover.png");
      if (coverFor.length && !existsSync(coverFile)) note("P2", video, `${coverFor.join(" and ")} show a cover picture on the profile, and there is no ${coverFile}`, `${noStory ? `make one: ffmpeg -ss <seconds> -i ${video} -frames:v 1 ${coverFile}` : "a final render.mjs makes one (--cover <seconds> picks the frame)"}; keep its words in the middle, where the profile grid crops it`);

      // Colour tags. YouTube asks for BT.709. A file in full range, in BT.601 or
      // untagged has its colours shifted by players.
      if (v) {
        const space = v.color_space ?? "untagged", range = v.color_range ?? "unknown";
        if (/^yuvj/.test(v.pix_fmt ?? "") || range === "pc" || space !== "bt709") {
          note("P1", video, `colour is ${v.pix_fmt ?? "?"}, ${space}, ${range} range: players and YouTube expect BT.709 in the video range, so colours shift`, noStory ? "ask the render for BT.709, or, if the picture was drawn in BT.709 (a browser does), tag it: ffmpeg -i in.mp4 -c copy -bsf:v h264_metadata=colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1:video_full_range_flag=0 out.mp4" : "render with render.mjs, which asks Remotion for --color-space=bt709");
        }
      }

      // Flashes. WCAG 2.3.1 allows at most 3 in any second: a flash is a pair of
      // opposite changes of 10% or more in relative luminance, the darker side under
      // 0.8. This screens the whole frame, so a small flashing area counts like a
      // full one: a reason to look, not a certificate.
      if (v) {
        const [num, den] = String(v.r_frame_rate ?? "30/1").split("/").map(Number);
        const fps = num > 0 && den > 0 ? num / den : 30;
        const gray = spawnSync("ffmpeg", ["-v", "error", "-i", video, "-vf", "scale=32:32,format=gray", "-f", "rawvideo", "-"], { maxBuffer: 512 * 1024 * 1024 }).stdout;
        if (gray?.length >= 1024) {
          const linear = Array.from({ length: 256 }, (_, g) => (g / 255 <= 0.04045 ? g / 255 / 12.92 : ((g / 255 + 0.055) / 1.055) ** 2.4));
          const lum = [];
          for (let i = 0; i + 1024 <= gray.length; i += 1024) {
            let sum = 0;
            for (let j = i; j < i + 1024; j++) sum += linear[gray[j]];
            lum.push(sum / 1024);
          }
          // The frames where the brightness turns: 0.1 or more away from the last
          // extreme, against the way it was going.
          const turns = [];
          let extreme = lum[0], way = 0;
          for (let f = 1; f < lum.length; f++) {
            const y = lum[f], change = y - extreme;
            if (way !== 0 && Math.sign(change) === way) { extreme = y; continue; }
            if (Math.abs(change) >= 0.1 && Math.min(y, extreme) < 0.8) { turns.push(f); way = Math.sign(change); extreme = y; }
          }
          const second = Math.max(1, Math.round(fps));
          let worst = 0, at = 0;
          for (let a = 0, b = 0; b < turns.length; b++) {
            while (turns[b] - turns[a] >= second) a++;
            const flashes = Math.floor((b - a + 1) / 2);
            if (flashes > worst) { worst = flashes; at = turns[a] / fps; }
          }
          if (worst > 3) note("P1", "picture", `${worst} flashes in one second (WCAG 2.3.1 allows 3): fast flashing can cause seizures`, "slow the cuts or soften the jump in brightness, then look at it again", at);
        }
      }

      // Banding. Chrome dithers a gradient as it draws it, so the render looks smooth, but the
      // apps compress every upload again (about x264 crf 23) and flatten that dither: a dark
      // gradient then shows stripes. So nine frames are compressed like that and read along
      // seven lines across the picture. Stripes = at least 5 neighbouring bands, each 60 px or
      // wider at 1080 and one or two levels from the last, all going one way: a plain dark
      // radial gradient gives 8 bands of 96 px; a soft vignette or a shaded wall gives 3 or 4
      // narrower ones, which nobody sees as stripes (measured on seven earlier renders).
      if (v?.width && v?.height && duration > 0) {
        const W = v.width, H = v.height;
        const wide = Math.round(60 * (Math.min(W, H) / 1080));
        const stripes = (get, n) => {
          let best = { bands: 0, px: 0 }, seq = [], way = 0, start = 0;
          const close = (end) => {
            const value = get(start), length = end - start;
            if (length < wide) { seq = []; way = 0; return; }
            if (seq.length) {
              const d = value - seq[seq.length - 1][0];
              if (d === 0 || Math.abs(d) > 2 || (way && Math.sign(d) !== Math.sign(way))) { seq = []; way = 0; }
              else way = d;
            }
            seq.push([value, length]);
            if (seq.length >= 5 && seq.length > best.bands) best = { bands: seq.length, px: Math.min(...seq.map((r) => r[1])) };
          };
          for (let i = 1; i <= n; i++) if (i === n || get(i) !== get(start)) { close(i); start = i; }
          return best;
        };
        const squeezed = join(tmpdir(), `review-check-band-${process.pid}.mp4`);
        let worst = null;
        for (let i = 0; i < 9; i++) {
          const at = (duration * (i + 0.5)) / 9;
          ff(["-y", "-ss", at.toFixed(2), "-i", video, "-frames:v", "1", "-an", "-c:v", "libx264", "-crf", "23", "-pix_fmt", "yuv420p", squeezed]);
          const raw = spawnSync("ffmpeg", ["-v", "error", "-i", squeezed, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "gray", "-"], { maxBuffer: 1 << 27 }).stdout;
          if (!raw || raw.length < W * H) continue;
          for (const f of [0.3, 0.5, 0.7]) {
            const x = Math.floor(W * f);
            const s = stripes((y) => raw[y * W + x], H);
            if (s.bands && (!worst || s.bands > worst.bands)) worst = { ...s, at };
          }
          for (const f of [0.3, 0.4, 0.6, 0.8]) {
            const row = Math.floor(H * f) * W;
            const s = stripes((x) => raw[row + x], W);
            if (s.bands && (!worst || s.bands > worst.bands)) worst = { ...s, at };
          }
        }
        rmSync(squeezed, { force: true });
        if (worst) note("P1", "picture", `stripes once the apps compress it: ${worst.bands} bands of ${worst.px} px or more in a gradient`, "lay <Grain /> (story/Grain.tsx) over the gradient, or use a solid fill", worst.at);
      }

      // The first frame is the thumbnail. Is anything on it? A big number on a flat background covers
      // under 10% of the frame, so the share of pixels that differ clearly from the background (the
      // most common level) is what counts, not the spread between the 10th and 90th percentile.
      const raw0 = spawnSync("ffmpeg", ["-v", "error", "-i", video, "-frames:v", "1", "-vf", "scale=192:-2:flags=area", "-f", "rawvideo", "-pix_fmt", "gray", "-"], { maxBuffer: 1 << 26 }).stdout;
      if (raw0 && raw0.length > 0) {
        const hist = new Array(256).fill(0);
        let sum = 0;
        for (const y of raw0) { hist[y]++; sum += y; }
        let background = 0, best = -1;
        for (let level = 0; level < 256; level++) {
          let near = 0;
          for (let d = -6; d <= 6; d++) near += hist[level + d] ?? 0;
          if (near > best) { best = near; background = level; }
        }
        let ink = 0, strongest = 0;
        for (let level = 0; level < 256; level++) {
          const gap = Math.abs(level - background);
          if (gap >= 40) ink += hist[level];
          if (hist[level] && gap > strongest) strongest = gap;
        }
        const share = ink / raw0.length;
        measured.frame0 = { yavg: sum / raw0.length, share, strongest };
        if (share < 0.01 || strongest < 64) note("P0", "frame 0", "black or nearly empty; it is the thumbnail on social players", "open on a face, the result or one bold line", 0);
      }

      const black = ff(["-i", video, "-vf", "blackdetect=d=0.4:pix_th=0.03", "-an", "-f", "null", "-"]);
      for (const m of black.matchAll(/black_start:([\d.]+) black_end:([\d.]+) black_duration:([\d.]+)/g)) {
        const [start, , length] = [Number(m[1]), Number(m[2]), Number(m[3])];
        if (start > 0.05 && start < duration - 0.6) note("P1", "picture", `black for ${length.toFixed(1)} s`, "fill it, or make the dip deliberate and short", start);
      }

      // A picture that stands still. Captions change all the time, so a film that shows them is also measured
      // above them, on a 320 px wide copy: there a hold may last 4 s, time to read a card. A right-to-left caption
      // starts higher, by what its larger, taller lines add (Narration.tsx, arabicScale 1.12).
      const raised = hasRtl && captionLines ? 2 * (vertical ? 64 : 56) * (1.12 * captionLines[2] - captionLines[1]) : 0;
      const still = (filter) => [...ff(["-i", video, "-vf", filter, "-an", "-f", "null", "-"]).matchAll(/freeze_start: ([\d.]+)[\s\S]*?freeze_duration: ([\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
      const captioned = voice?.scenes.some((s) => s.captions?.length) && story?.captions !== false && !(existsSync("src/theme.ts") && /captionStyle[^=]*=\s*"none"/.test(readFileSync("src/theme.ts", "utf8")));
      const parked = captioned ? still(`crop=iw:ih*${((captionTop - (raised + 10) * k) / height).toFixed(4)}:0:0,scale=320:-2:flags=area,freezedetect=n=-60dB:d=4`) : [];
      for (const [start, length] of parked) {
        const scene = voice.scenes.filter((s) => s.startSeconds <= start + 0.05).at(-1);
        note("P1", `scene ${scene?.id}`, `the picture hardly changes for ${length.toFixed(1)} s, captions aside`, "bring the next thing in on a word, or keep the camera or the picture moving slowly", start);
      }
      for (const [start, length] of still("freezedetect=n=-60dB:d=3")) {
        if (parked.some(([from, held]) => start < from + held && from < start + length)) continue;
        note("P1", "picture", `nothing changes on screen for ${length.toFixed(1)} s`, "bring in the next element on a word, or cut the hold", start);
      }

      // Empty frames: at each scene's start and middle, how much of the band
      // above the captions holds anything but the background (the banned
      // "small things floating in a void"). Measured on a 160 px wide copy.
      if (voice) {
        const W = 160;
        const H = Math.round((W * height) / width / 2) * 2;
        const bandBottom = Math.floor((H * (captionTop - 10 * k)) / height);
        const coverageAt = (t) => {
          const r = spawnSync("ffmpeg", ["-v", "error", "-ss", t.toFixed(3), "-i", video, "-frames:v", "1", "-vf", `scale=${W}:${H}`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 16 * 1024 * 1024 });
          const px = r.stdout;
          if (!px || px.length < W * H * 3) return null;
          const bins = new Map();
          for (let i = 0; i < W * bandBottom * 3; i += 3) {
            const key = ((px[i] >> 4) << 8) | ((px[i + 1] >> 4) << 4) | (px[i + 2] >> 4);
            bins.set(key, (bins.get(key) ?? 0) + 1);
          }
          const top = [...bins.entries()].sort((a, b) => b[1] - a[1])[0][0];
          const bg = [((top >> 8) & 15) * 16 + 8, ((top >> 4) & 15) * 16 + 8, (top & 15) * 16 + 8];
          let x0 = W, y0 = H, x1 = -1, y1 = -1, count = 0;
          for (let y = 0; y < bandBottom; y++) {
            for (let x = 0; x < W; x++) {
              const i = (y * W + x) * 3;
              if (Math.abs(px[i] - bg[0]) + Math.abs(px[i + 1] - bg[1]) + Math.abs(px[i + 2] - bg[2]) > 60) {
                count++;
                x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
              }
            }
          }
          const area = W * bandBottom;
          return { filled: count / area, box: x1 < 0 ? 0 : ((x1 - x0 + 1) * (y1 - y0 + 1)) / area };
        };
        for (const s of voice.scenes) {
          if (unbuilt.has(s.id)) continue;
          const first = voice.scenes[0] === s;
          const overlap = first ? 0 : (s.overlap ?? voice.transitionFrames);
          for (const [label, t] of [["start", s.startSeconds + overlap / voice.fps + 0.3], ["middle", s.startSeconds + s.durationInFrames / voice.fps / 2]]) {
            if (t >= duration) continue;
            const c = coverageAt(t);
            if (!c) break;
            if (c.filled < 0.004) note("P1", `scene ${s.id}, ${label}`, "the picture above the captions is empty", "bring the scene's first element in earlier, or start it on screen", t);
            else if (c.box < 0.3) {
              // The last scene is usually the end card, which is compact by design.
              const last = voice.scenes.at(-1) === s;
              note(last ? "P2" : "P1", `scene ${s.id}, ${label}`, `everything sits in ${Math.round(c.box * 100)}% of the frame${last ? " (fine for an end card)" : ": small things floating in empty space"}`, last ? "" : "make the hero fill 40% or more: push in, crop, or give it a world", t);
            }
          }
        }
      }

      // Caption contrast: at a word near the middle of each narrated scene (that word lit, the ones before it
      // in the text colour, the ones after it dimmed), the band the caption sits in, at half size. When
      // one flat colour fills half of it, the colours of the words (those that make up 8% of their ink or
      // more) are measured against it; under 4.5:1 is a note. A band over footage isn't flat: no note.
      // When the words sit on a box (Narration's backing, a pill), only what is inside the box is measured,
      // against the box's colour: the picture beside and behind it isn't words.
      if (voice) {
        const size = (vertical ? 64 : 56) * k;
        const y0 = Math.max(0, Math.round(captionTop - 0.6 * size));
        const bandH = Math.min(height - y0, Math.round(3.2 * size)) & ~1;
        const W = Math.min(540, width);
        const H = Math.round((W * bandH) / width / 2) * 2;
        const line = (size * W) / width; // the caption's size, in this small copy
        const lin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
        const lumOf = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
        const ratioOf = (a, b) => (Math.max(lumOf(a), lumOf(b)) + 0.05) / (Math.min(lumOf(a), lumOf(b)) + 0.05);
        const everywhere = Array.from({ length: W * H }, (_, p) => p);
        for (const s of voice.scenes) {
          const words = s.captions ?? [];
          if (unbuilt.has(s.id) || words.length < 3) continue;
          // Halfway through the word: a page of captions fades in over 80 ms and leaves 80 ms before the next
          // one, so a word shorter than 240 ms can be over before there is a frame to read.
          const half = Math.floor(words.length / 2);
          const nearest = [...words].sort((a, b) => Math.abs(words.indexOf(a) - half) - Math.abs(words.indexOf(b) - half));
          const word = nearest.find((w) => w.endMs - w.startMs >= 240) ?? words[half];
          const t = s.startSeconds + s.voiceFrom / voice.fps + (word.startMs + word.endMs) / 2000;
          if (t >= duration) continue;
          const r = spawnSync("ffmpeg", ["-v", "error", "-ss", t.toFixed(3), "-i", video, "-frames:v", "1", "-vf", `crop=iw:${bandH}:0:${y0},scale=${W}:${H}`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 16 * 1024 * 1024 });
          const px = r.stdout;
          if (!px || px.length < W * H * 3) continue;
          const far = (p, c) => Math.abs(px[p * 3] - c[0]) + Math.abs(px[p * 3 + 1] - c[1]) + Math.abs(px[p * 3 + 2] - c[2]);
          const near = (p, c) => far(p, c) <= 30;
          // The colours of some pixels, the most common first: how many there are, and their mean.
          const coloursOf = (pixels, shift) => {
            const bins = new Map();
            for (const p of pixels) {
              const [r, g, b] = px.subarray(p * 3, p * 3 + 3);
              const key = ((r >> shift) << 16) | ((g >> shift) << 8) | (b >> shift);
              const bin = bins.get(key) ?? { n: 0, sum: [0, 0, 0] };
              bin.n++; bin.sum[0] += r; bin.sum[1] += g; bin.sum[2] += b;
              bins.set(key, bin);
            }
            return [...bins.values()].sort((a, b) => b.n - a.n).map(({ n, sum }) => ({ n, c: sum.map((v) => v / n) }));
          };
          const [flat] = coloursOf(everywhere, 3);
          if (flat.n < 0.5 * W * H) continue;
          // Pixels that touch each other and for which `is` says yes make a shape. It keeps the first and last x
          // of each row, so a box round two lines of different length keeps its step.
          const shapesOf = (is) => {
            const done = new Uint8Array(W * H);
            const shapes = [];
            for (const from of everywhere) {
              if (done[from] || !is(from)) continue;
              const all = [from], left = new Array(H).fill(W), right = new Array(H).fill(-1);
              done[from] = 1;
              for (let i = 0; i < all.length; i++) {
                const p = all[i], x = p % W, y = (p - x) / W;
                left[y] = Math.min(left[y], x);
                right[y] = Math.max(right[y], x);
                for (const q of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p - W, p + W]) {
                  if (q < 0 || q >= W * H || done[q] || !is(q)) continue;
                  done[q] = 1;
                  all.push(q);
                }
              }
              const rows = right.flatMap((v, y) => (v >= 0 ? [y] : []));
              shapes.push({ all, left, right, rows, x0: Math.min(...left), x1: Math.max(...right) });
            }
            return shapes;
          };
          // The words on a colour: shapes the size of letters (dots, a texture, a shadow and the edge of a picture
          // are other sizes). Their colours are read in the middle of the strokes: a pixel with a stronger one
          // beside it is a letter's soft edge.
          const wordsOn = (c, inside) => {
            const letters = shapesOf((p) => !near(p, c) && inside(p % W, Math.floor(p / W))).filter((s) => s.rows.length >= 0.2 * line && s.rows.length <= 1.6 * line && s.x1 - s.x0 <= 7 * line);
            const all = letters.flatMap((s) => s.all);
            const middle = all.filter((p) => ![p - 1, p + 1, p - W, p + W].some((q) => q >= 0 && q < W * H && far(q, c) > far(p, c) + 12));
            return { n: all.length, y: all.reduce((sum, p) => sum + Math.floor(p / W), 0) / all.length, inks: coloursOf(middle, 4).filter((ink) => ink.n >= 0.08 * middle.length) };
          };
          // A box is a shape of one colour, taller than a line of the caption (a letter isn't), wider than one (the
          // edge of a phone isn't) and filled with its colour but for the words on it. Its rim can have a shade of
          // its own.
          const inset = Math.max(2, Math.round(W * 0.006));
          const boxOf = ({ all, left, right, rows, x0, x1 }, c) => {
            if (rows.length < 1.1 * line || x1 - x0 < 1.5 * line) return null;
            if (rows.length === H && x0 === 0 && x1 === W - 1) return null; // the background itself
            const area = rows.reduce((sum, y) => sum + right[y] - left[y] + 1, 0);
            if (all.length < 0.35 * area) return null;
            const words = wordsOn(c, (x, y) => y >= rows[0] + inset && y <= rows.at(-1) - inset && x >= left[y] + inset && x <= right[y] - inset);
            return words.n < 0.03 * area ? null : { c, area, words, x0, x1, y0: rows[0], y1: rows.at(-1) };
          };
          // The common colours can each be a shade off a box's own, which is the most common one in its shape.
          const common = coloursOf(everywhere.filter((p) => !near(p, flat.c)), 4);
          const own = [flat, ...common.slice(0, 12)].flatMap(({ c }) => shapesOf((p) => near(p, c))).filter((s) => s.rows.length >= 0.6 * line).map((s) => coloursOf(s.all, 3)[0].c);
          const found = [...new Map(own.map((c) => [String(c.map(Math.round)), c])).values()].flatMap((c) => shapesOf((p) => near(p, c)).map((s) => boxOf(s, c))).filter(Boolean);
          // Where two boxes lie over each other (a caption's box on a light sign) the smaller one holds the
          // words; of two side by side, the one whose words are nearer the caption's first line is taken.
          const shared = (a, b) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) + 1) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) + 1);
          const boxes = [];
          for (const b of found.sort((a, b) => a.area - b.area)) if (!boxes.some((a) => shared(a, b) > 0.5 * a.area)) boxes.push(b);
          const off = (b) => Math.abs(b.words.y - 1.2 * line);
          // Without a box: the words on the flat colour, from the caption's first line down.
          const [{ c: against, words: read }] = [...boxes.sort((a, b) => off(a) - off(b)), { c: flat.c, words: wordsOn(flat.c, (x, y) => y >= 0.5 * line) }];
          const worst = Math.min(...read.inks.map((ink) => ratioOf(ink.c, against)));
          if (worst < 4.5) note("P1", `scene ${s.id}, caption`, `the caption reads at ${worst.toFixed(1)}:1 against what is behind it (4.5:1 is the least)`, "keep Narration's backing on (scrim), or darken or lighten what is behind the words", t);
        }
      }

      if (!hasAudio) {
        if (duration > 15) note("P0", "sound", "the video has no audio track", "add the music bed and the voice, unless silence was asked for");
      } else {
        const loud = ff(["-i", video, "-af", "ebur128=peak=true:framelog=quiet", "-vn", "-f", "null", "-"]);
        const summary = loud.slice(loud.lastIndexOf("Summary:"));
        const lufs = Number(summary.match(/I:\s+(-?[\d.]+) LUFS/)?.[1] ?? NaN);
        const peak = Number(summary.match(/Peak:\s+(-?[\d.]+|-inf) dBFS/)?.[1] ?? NaN);
        measured.lufs = lufs;
        measured.truePeak = peak;
        if (!Number.isNaN(lufs)) {
          if (lufs < -40 && duration > 15) note("P0", "sound", `${lufs} LUFS: the video is silent`, "check the music and voice files are wired in");
          else if (lufs < -16.5 || lufs > -12.5) note("P2", "sound", `${lufs} LUFS (social apps play about -14)`, `node scripts/master-audio.mjs ${video}`);
        }
        if (!Number.isNaN(peak) && peak > -1) note("P1", "sound", `true peak ${peak} dBTP clips on some phones`, `node scripts/master-audio.mjs ${video}`);
        // Narration that isn't heard. Each scene's voice plays from its
        // <Narration>, so a scene built without one renders the music alone,
        // and the loudness above still passes (found on a narrated video whose
        // custom scenes had no <Narration>). With the voice in, the narrated
        // stretches are the loud part: compare them with the gaps between lines.
        const spoken = voice && !voice.draft ? (voice.scenes ?? []).filter((s) => s.src && s.voiceSeconds > 0.6) : [];
        if (spoken.length) {
          const pcm = join(tmpdir(), `review-check-${process.pid}.raw`);
          ff(["-y", "-i", video, "-vn", "-ac", "1", "-ar", "8000", "-f", "s16le", pcm]);
          if (existsSync(pcm)) {
            const raw = readFileSync(pcm);
            rmSync(pcm, { force: true });
            const count = Math.floor(raw.length / 2);
            const level = (ranges) => {
              let sum = 0;
              let n = 0;
              for (const [a, z] of ranges) {
                for (let i = Math.max(0, Math.floor(a * 8000)); i < Math.min(count, Math.floor(z * 8000)); i++) {
                  const v = raw.readInt16LE(i * 2) / 32768;
                  sum += v * v;
                  n++;
                }
              }
              return n > 8000 ? 10 * Math.log10(sum / n + 1e-12) : null;
            };
            const lines = spoken.map((s) => {
              const from = (s.startSeconds ?? 0) + (s.voiceFrom ?? 0) / voice.fps;
              return [from + 0.2, from + s.voiceSeconds - 0.2];
            });
            const gaps = [];
            for (let i = 0; i < lines.length - 1; i++) {
              const a = lines[i][1] + 0.45;
              const z = lines[i + 1][0] - 0.45;
              if (z - a > 0.3) gaps.push([a, z]);
            }
            // The music dips under every line by story.json's music.duck (0.6, about 8 dB,
            // by default), so between the lines it plays louder than under them: the level
            // between the lines, less that dip, is the music under the voice, and what the
            // lines add on top of it is the voice. Only the stretch after the music starts
            // counts. Comparing the lines with the gaps alone called a voice 10 dB over the
            // music "not heard". On four earlier narrated videos rendered with their current
            // story.json, this reading came within 1.5 dB of the balance their voice files,
            // music file and story.json planned.
            const duck = Math.min(1, Math.max(0, Number(story.music?.duck ?? 0.6)));
            const musicFrom = (voice.scenes.find((s) => s.id === musicStart.id)?.startSeconds ?? 0) + 0.5;
            const afterMusic = (ranges) => ranges.map(([a, z]) => [Math.max(a, musicFrom), z]).filter(([a, z]) => z - a > 0.3);
            const heard = level(lines);
            const said = level(afterMusic(lines));
            const between = level(afterMusic(gaps));
            const under = between === null ? null : between + 20 * Math.log10(1 - duck);
            const missing = "every narrated scene must render <Narration id=\"…\" /> (production.md, \"Pitfalls\"); then render again";
            if (heard !== null && heard < -45) {
              note("P0", "sound", `the narration isn't heard: the lines measure ${heard.toFixed(1)} dBFS`, missing);
            } else if (said !== null && under !== null && said - under < 2) {
              note("P0", "sound", `the narration isn't heard: the lines measure ${said.toFixed(1)} dBFS, no louder than the music under them (${under.toFixed(1)} dBFS)`, missing);
            } else if (said !== null && under !== null) {
              const over = 10 * Math.log10(10 ** (said / 10) - 10 ** (under / 10)) - under;
              if (over < 10) note("P1", "sound", `the music is only ${over.toFixed(1)} dB under the voice (keep it 12 dB or more under)`, "lower the music's \"gain\" in story.json, or dip it further under the lines (\"duck\": 0.75 is about 12 dB)");
            }
          }
        }
        const quiet = ff(["-i", video, "-af", "silencedetect=n=-45dB:d=2.5", "-vn", "-f", "null", "-"]);
        for (const m of quiet.matchAll(/silence_start: ([\d.]+)[\s\S]*?silence_duration: ([\d.]+)/g)) {
          note("P2", "sound", `silent for ${Number(m[2]).toFixed(1)} s`, "fine if it's a planned silence; otherwise bring the bed back", Number(m[1]));
        }
      }
    }
  }
}

// --- Report -----------------------------------------------------------------
const order = { P0: 0, P1: 1, P2: 2 };
notes.sort((a, b) => order[a.level] - order[b.level]);
const counts = ["P0", "P1", "P2"].map((l) => `${notes.filter((n) => n.level === l).length} ${l}`).join(", ");
const header = `Review check${video ? ` of ${video}` : ""} (${sizeKnown ? `${width}x${height}` : "size unknown"}${platform ? `, ${platform}` : ""}${posts.length ? `, for ${posts.join(", ")}` : ""}): ${counts}`;
const facts = Object.keys(measured).length
  ? `Measured: ${[
      measured.duration !== undefined ? `${measured.duration.toFixed(2)} s` : null,
      measured.size,
      measured.lufs !== undefined && !Number.isNaN(measured.lufs) ? `${measured.lufs} LUFS` : null,
      measured.truePeak !== undefined && !Number.isNaN(measured.truePeak) ? `true peak ${measured.truePeak} dBTP` : null,
    ]
      .filter(Boolean)
      .join(", ")}`
  : null;
const skipped = noStory
  ? `Not run (${hyperframes ? "a HyperFrames project, so no" : "no"} ${storyPath}): the story, voice and caption checks; the size, length and frame checks are read from the video file.`
  : null;
const body = notes.length ? notes.map((n) => `- ${n.level} ${n.line}`).join("\n") : "- nothing measurable to fix; now look at the review sheets (review.md)";
const report = [header, facts, skipped, "", body, ""].filter((l) => l !== null).join("\n");
mkdirSync("out", { recursive: true });
writeFileSync("out/review-check.md", report);
console.log(report);
process.exitCode = notes.some((n) => n.level === "P0") ? 1 : 0;
