// The steps of setup-project.mjs that need no network and no project, kept
// apart so .github/tests/ can run them. Not copied into a video project.

import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, renameSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";

// design.md's "Palette:" and "Fonts:" lines (storyboard-and-gates.md, template).
export const parseDesignText = (text) => {
  const line = (label) => text.match(new RegExp(`^\\s*-\\s*${label}\\s*:(.*)$`, "im"))?.[1] ?? "";
  const named = {};
  for (const m of line("Palette").matchAll(/([A-Za-z][\w-]*)\s+(#[0-9a-fA-F]{6}|#[0-9a-fA-F]{3})\b/g)) {
    const key = m[1].toLowerCase();
    // "text #F4EFE6 on green and #1B1A17 on paper": "and" names nothing.
    if (["and", "or", "on", "with", "plus", "then", "for", "the", "a", "an", "to", "of"].includes(key)) continue;
    if (!(key in named)) named[key] = m[2].toUpperCase();
  }
  const fontsLine = line("Fonts");
  const NAME = "([A-Z][A-Za-z0-9]*(?: [A-Z][A-Za-z0-9]*)*)";
  const after = (words) => fontsLine.match(new RegExp(`(?:${words})s?\\s+${NAME}`))?.[1];
  const scriptPart = fontsLine.match(/script[^;]*/i)?.[0] ?? "";
  const fonts = {
    heading: after("[Hh]eadline|[Hh]eading|[Tt]itle|[Dd]isplay"),
    body: after("[Bb]ody|[Tt]ext"),
    mono: fontsLine.match(new RegExp(`${NAME.slice(0, -1)} (?:Mono|Code))\\b`))?.[1],
    script:
      scriptPart.match(/\(([A-Z][\w ]+)\)/)?.[1] ??
      (/sorani|kurdish/i.test(scriptPart) ? "IBM Plex Sans Arabic" : /arabic/i.test(scriptPart) ? "Noto Kufi Arabic" : undefined),
  };
  for (const k of Object.keys(fonts)) if (!fonts[k]) delete fonts[k];
  // "- Captions: phrase, because ..." and "- Music: none, because ...": the choice, then why.
  const choice = (label, options) => {
    const text = line(label).trim();
    if (!text) return undefined;
    const [, head, why] = text.match(/^(.*?)(?:,?\s*\bbecause\b\s*|\s+[-–—:;]\s+|$)(.*)$/i) ?? [];
    const pick = Object.entries(options).find(([, re]) => re.test(head ?? text))?.[0];
    return pick ? { pick, reason: (why ?? "").trim().replace(/\.$/, "") } : undefined;
  };
  const captions = choice("Captions", { none: /\b(none|off|no captions|without)\b/i, karaoke: /\b(karaoke|word[- ]by[- ]word|highlight)/i, phrase: /\b(phrase|line|plain|sentence)/i });
  const music = choice("Music", { none: /\b(none|no music|silence|without)\b/i, bed: /\b(bed|under|track|beat)/i });
  return {
    named,
    fonts,
    kurdish: /sorani|kurdish/i.test(scriptPart),
    ...(captions ? { captions: { style: captions.pick, reason: captions.reason } } : {}),
    ...(music ? { music: { role: music.pick, reason: music.reason } } : {}),
  };
};

// The choices a video must make for itself in design.md, instead of getting the template's:
// fonts, captions and music (storyboard-and-gates.md, "design.md template").
export const missingChoices = (design) =>
  [!design?.fonts?.heading && "fonts", !design?.captions && "captions", !design?.music && "music"].filter(Boolean);

// The lines theme.ts gets for the caption style and the music, with the reason design.md gave.
export const themeChoices = (design) => {
  const style = design?.captions?.style ?? "karaoke";
  const role = design?.music?.role ?? "bed";
  const why = (choice) => (choice?.reason ? `: ${choice.reason}` : choice ? "" : " (the template's default)");
  return [
    `// Captions${why(design?.captions)}. karaoke: the spoken word lights up in the accent; phrase: a`,
    "// phrase at a time in the text colour; none: no captions.",
    `export const captionStyle: "karaoke" | "phrase" | "none" = "${style}";`,
    `// Music${why(design?.music)}. bed: under the whole video, dipping under the voice; none: no music.`,
    `export const musicRole: "bed" | "none" = "${role}";`,
  ].join("\n");
};

// The mono font: the one design.md or the brand kit names, else the body or headline font.
// JetBrains Mono, the template's, is where generated design lands; and the chapter labels
// use the mono font too, so small monospace caps labels stay a choice.
export const monoFor = (designFonts, brandFonts) => {
  const f = { ...(brandFonts ?? {}), ...(designFonts ?? {}) };
  return f.mono ?? f.body ?? f.heading;
};

// What create-video writes into a new project. A folder that has one of these
// but no package.json holds something else, so setup refuses it. public/ is
// not on the list: SKILL.md has the person's photos put in public/photos
// during the interview, before the project exists.
export const SCAFFOLD = new Set(["package.json", "package-lock.json", "node_modules", "src", "tsconfig.json", "remotion.config.ts", ".gitignore", ".prettierrc", "eslint.config.mjs", "README.md"]);

// The names already in the folder that stop the blank project from moving in.
export const scaffoldClash = (names) => names.filter((name) => SCAFFOLD.has(name));

// create-video runs `git init` and one commit in every folder that is not inside a repository, and has
// no option to skip it (its --help and source, 4.0.550). That repository must not become the project's:
// a build session cannot edit a folder that is its own repository, and the person never asked for git.
export const SCAFFOLD_COMMIT = "Create new Remotion video";

// True only for the repository create-video makes: a .git folder with one commit on all branches, the
// scaffold's message, no remote (--all counts a stash too). Anything else is somebody's repository.
export const isScaffoldRepo = (dir) => {
  try {
    if (!statSync(join(dir, ".git")).isDirectory()) return false;
    const git = (...args) => execFileSync("git", args, { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    return git("rev-list", "--all", "--count") === "1" && git("log", "--all", "--format=%s") === SCAFFOLD_COMMIT && git("remote") === "";
  } catch {
    return false;
  }
};

// What to do with the .git in the temporary scaffold, before the move. `projectHadGit` is whether the
// project folder was already a repository before setup. Returns { action, note }:
//   none     no .git there (create-video found a repository around the scaffold and made none)
//   removed  it was exactly create-video's own: deleted
//   skipped  not create-video's, and the project is a repository: it must not be merged into the
//            person's .git, so the move leaves it out (moveScaffoldIn's `skip`)
//   kept     not create-video's, the project is not a repository: moves in as it is
export const scaffoldGit = (temp, projectHadGit) => {
  if (!existsSync(join(temp, ".git"))) return { action: "none" };
  if (isScaffoldRepo(temp)) {
    rmSync(join(temp, ".git"), { recursive: true, force: true });
    return {
      action: "removed",
      note: projectHadGit
        ? `Removed the .git create-video made in the blank project (your own .git is untouched).`
        : `Removed the .git create-video made in the blank project (one commit, "${SCAFFOLD_COMMIT}"): the project is not a git repository.`,
    };
  }
  if (projectHadGit) return { action: "skipped", note: "Your own .git is untouched: the blank project's .git was not copied in." };
  return { action: "kept", note: `Kept the .git that came with the blank project: it is not create-video's single "${SCAFFOLD_COMMIT}" commit.` };
};

// Moves the blank project from its temporary folder into the project folder,
// around whatever is already there. A folder on both sides is merged; a file
// on both sides stays the person's. Returns the files that stayed theirs.
// `skip` names top-level entries of the blank project to leave behind.
export const moveScaffoldIn = (from, to, skip = []) => {
  const stayed = [];
  for (const name of readdirSync(from)) {
    if (skip.includes(name)) continue;
    const source = join(from, name);
    const target = join(to, name);
    if (!existsSync(target)) renameSync(source, target);
    else if (statSync(source).isDirectory() && statSync(target).isDirectory()) stayed.push(...moveScaffoldIn(source, target).map((path) => `${name}/${path}`));
    else stayed.push(name);
  }
  return stayed;
};

// Google fonts checked to have every Sorani letter (production.md, "Arabic and
// Kurdish captions"; a test keeps the two lists the same).
export const SORANI_FONTS = [
  "Noto Kufi Arabic",
  "Noto Sans Arabic",
  "Noto Naskh Arabic",
  "IBM Plex Sans Arabic",
  "Vazirmatn",
  "Mada",
  "Beiruti",
  "Fustat",
  "Estedad",
  "Zain",
  "Kufam",
  "Reem Kufi",
  "Amiri",
  "Scheherazade New",
  "Lateef",
  "Harmattan",
  "Parastoo",
  "Playpen Sans Arabic",
  "Aref Ruqaa",
  "Jomhuria",
  "Katibeh",
];
const SORANI_IDS = new Set(SORANI_FONTS.map((name) => name.replace(/[^A-Za-z0-9]/g, "")));

// True for a font with Arabic letters that isn't on the checked Sorani list:
// some Kurdish letters would come from another font in the middle of a word.
// `font` is { id, info } as setup-project's googleFont() returns it.
export const lacksSorani = (font) => Boolean(font.info?.subsets?.includes("arabic")) && !SORANI_IDS.has(font.id);

// The subsets of a Google font that a theme role loads. `script` is the
// video's: "latin", "arabic" or "sorani". The heading, body and mono roles
// load Latin; when the font named for one of them has Arabic letters too
// (design.md: "body IBM Plex Sans Arabic") and the video is in Arabic script,
// it loads those as well, or its Kurdish and Arabic words would quietly come
// from the script font instead. A font without every Sorani letter stays
// Latin in a Kurdish video, so a word is never set in two fonts.
export const subsetsFor = (role, font, script = "latin") => {
  const has = (subset) => Boolean(font.info?.subsets?.includes(subset));
  const subsets = has(role.subset) ? [role.subset] : [];
  if (role.subset === "latin" && script !== "latin" && has("arabic") && !(script === "sorani" && lacksSorani(font))) subsets.push("arabic");
  return subsets;
};

// The scene the music bed starts on: story.json's music.start when a scene has that id, otherwise the
// first scene (frame 0), on purpose. The template's sample says "beginning", and a new storyboard
// replaces the sample scenes, so the id can name nothing: `missing` then holds it, for sync-story.mjs
// and review-check.mjs to say so. story/text.ts has the same rule (musicStartId) for the render; the
// repo's tests check that the two agree.
export const musicStartScene = (start, ids) => {
  const found = Boolean(start) && ids.includes(start);
  return { id: found ? start : ids[0], missing: start && !found ? start : undefined };
};

// The one line both scripts print for a start that names no scene.
export const musicStartMissing = (start, id) =>
  `music.start "${start}" names no scene, so the music starts on the first scene, "${id}"`;

// The graphics setting in a project's remotion.config.ts, for stills.mjs: { gl: "angle" }, {} when the file
// sets none, and { inCode: true } when it picks one in code, which only Remotion's own command can work out.
export const glFromConfig = (text) => {
  const code = text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  const calls = [...code.matchAll(/\bsetChromiumOpenGlRenderer\s*\(\s*([^)]*?)\s*,?\s*\)/g)].map((m) => m[1]);
  if (!calls.length) return {};
  const names = new Set(calls.map((c) => c.match(/^(["'`])([\w-]+)\1(?:\s+as\s+const)?$/)?.[2]));
  const [gl] = names;
  return names.size === 1 && gl ? { gl } : { inCode: true };
};

// How voice.json stores a scene: `startSeconds` is where it begins, `durationInFrames` is its whole length,
// and its last `overlap` frames are shared with the next scene's transition (make-voice.mjs, make-timing.mjs).
// So the next scene starts durationInFrames - (the next scene's overlap) frames after this one, and that is
// the time this scene is on screen as the viewer counts it. The first scene shares nothing with a scene
// before it; a scene with no `overlap` field takes the file's transitionFrames; no transitionFrames is none.
export const overlapFrames = (voice, i) => (i === 0 ? 0 : (voice.scenes[i].overlap ?? voice.transitionFrames ?? 0));

// Frames scene i is on screen: its length less the frames the next scene takes over. These add up to the
// video's totalFrames.
export const onScreenFrames = (voice, i) =>
  voice.scenes[i].durationInFrames - (voice.scenes[i + 1] ? overlapFrames(voice, i + 1) : 0);

// The frames stills.mjs renders for `review`: [label, frame] pairs, `scenes` (every scene's start and
// middle) and `seams` (2 frames before a transition, its middle, 2 frames after; a hard cut: the frame
// before, the cut, 2 after). A later scene's start is 0.3 s after its incoming transition, once it has
// settled. The first scene has no transition in, so its start is frame 0 itself: the cover frame the apps
// show, which is the one review-check reads on the render.
export const reviewFrames = (voice) => {
  const scenes = [];
  const seams = [];
  voice.scenes.forEach((s, i) => {
    const first = Math.round(s.startSeconds * voice.fps);
    const t = overlapFrames(voice, i);
    scenes.push([`start:${s.id}`, i === 0 ? 0 : first + t + Math.round(0.3 * voice.fps)]);
    scenes.push([`mid:${s.id}`, first + Math.round(s.durationInFrames / 2)]);
    if (i === 0) return;
    const seam = `${voice.scenes[i - 1].id}>${s.id}`;
    if (t === 0) {
      seams.push([`${seam} before cut`, first - 1], [`${seam} after cut`, first], [`${seam} after cut +2`, first + 2]);
    } else {
      seams.push([`${seam} before`, first - 2], [`${seam} middle`, first + Math.floor(t / 2)], [`${seam} after`, first + t + 2]);
    }
  });
  return { scenes, seams };
};

// Whether the video has no narrator. design.md's "Narration:" or "Voice:" line (or the brief's
// "Voice and language:" line, brief.md in the references) says so with "none" or "no narration";
// failing that, design.md says "no narration", "no voice" or "there is no voice" in its own words.
// The first of the texts with such a line decides; a narrated brief that only lists "No narration"
// among its options has no such line, so it stays narrated.
export const noNarrator = (...texts) => {
  for (const text of texts) {
    const line = text?.match(/^\s*-?\s*(?:Narration|Narrator|Voice(?: and language)?)\s*:(.*)$/im)?.[1];
    if (line !== undefined) return /^\s*(none|no|off|without|silent)\b/i.test(line);
  }
  return /\b(?:there is no|has no|no|without)\s+(?:narrat(?:ion|or)|voice(?:[- ]?over)?)\b(?!\s+clon)/i.test(texts[0] ?? "");
};

// story.json as setup writes it: the template's, with right-to-left for a script that needs it and,
// for a video with no narrator, "voice": "none" in place of the template's narrator (af_heart).
export const setupStory = (story, { script = "latin", narrated = true } = {}) => ({
  ...story,
  ...(script !== "latin" ? { direction: "rtl" } : {}),
  ...(narrated ? {} : { voice: "none" }),
});

export const NO_NARRATOR_NOTE =
  'The brief or design.md says there is no narrator, so story.json has "voice": "none" instead of the template\'s af_heart. Scene lengths come from the music: node scripts/make-timing.mjs (production.md, "No narration").';

// What setup does about timings once story.json is in place, and what it says to do next.
// A narrated video gets draft timings (make-voice --draft, silent), so the Studio opens before a
// voice is picked. A video with no narrator has no voice to draft: its scene lengths come from the
// music, so setup runs make-timing only when story.json already has a grid ("bpm" or "every") and a
// whole number of "beats" on every scene (what make-timing needs), and otherwise runs nothing and
// leaves the note. `steps` are the scripts to run, each as [script, ...args], from the project folder.
export const setupTiming = (story, { narrated = true, fromBoard = false } = {}) => {
  if (narrated) {
    return {
      steps: [["scripts/make-voice.mjs", "--draft"]],
      next: fromBoard
        ? "\nNext: npx remotion studio (the storyboard plays as an animatic), pick the voice by ear, then fill in src/story/scenes.tsx scene by scene."
        : "\nNext: write src/story/story.json (or STORYBOARD.md, then node scripts/sync-story.mjs), node scripts/make-voice.mjs --draft, npx remotion studio, then fill in src/story/scenes.tsx.",
    };
  }
  const list = story?.scenes;
  const gridKnown = story?.bpm > 0 || story?.every > 0;
  const beatsKnown = Array.isArray(list) && list.length > 0 && list.every((scene) => Number.isInteger(scene.beats) && scene.beats >= 1);
  if (gridKnown && beatsKnown) {
    return {
      steps: [["scripts/make-timing.mjs"]],
      next: "\nNext: pick the music (public/bgm) and run node scripts/make-timing.mjs again when its tempo is known, npx remotion studio, then fill in src/story/scenes.tsx.",
    };
  }
  return {
    steps: [],
    note: 'No timings written: with no narrator the music sets the scene lengths. Pick the music, get its tempo (hf beats), put "bpm" (or "every", the seconds one phrase lasts) in story.json and a whole number of "beats" on every scene, then run node scripts/make-timing.mjs (production.md, "No narration").',
    next: `\nNext: pick the music (public/bgm) and get its tempo, ${fromBoard ? 'put "bpm" and each scene\'s "beats" in story.json' : "write src/story/story.json with \"bpm\" and each scene's \"beats\" (or STORYBOARD.md, then node scripts/sync-story.mjs)"}, node scripts/make-timing.mjs, npx remotion studio, then fill in src/story/scenes.tsx.`,
  };
};

// The weights of a Google font to load: the wanted ones it has, else its first two.
export const pickWeights = (info, wanted) => {
  const available = Object.keys(info?.fonts?.normal ?? {});
  const picked = wanted.filter((w) => available.includes(w));
  return picked.length ? picked : available.slice(0, 2);
};

// The theme's font roles grouped by family: heading, body, mono and script often name one font,
// and that font is loaded once, with every weight its roles want.
export const uniqueFamilies = (roles) => {
  const groups = [];
  for (const role of roles) {
    const group = groups.find((g) => g.name === role.name);
    if (!group) groups.push({ name: role.name, roles: [role], weights: [...role.weights], fallback: role.fallback });
    else {
      group.roles.push(role);
      for (const w of role.weights) if (!group.weights.includes(w)) group.weights.push(w);
      group.fallback ??= role.fallback;
    }
  }
  for (const group of groups) group.weights.sort((a, b) => Number(a) - Number(b));
  return groups;
};

// The lines of theme.ts that load the fonts: one import and one load per family, however many
// roles share it. `family[role]` is how the theme names the font for that role. The lookups come in
// as arguments (they need the network and the project's packages): googleFont(name) gives
// { id, info } or null; fontFiles(name) (only with `local`) gives the saved files or null.
export const buildFontLoads = async (roles, { local = false, script = "latin", scriptName, googleFont, fontFiles }) => {
  const imports = new Set();
  const loads = [];
  const family = {};
  const ownArabic = [];
  const notes = [];
  for (const group of uniqueFamilies(roles)) {
    const first = group.roles[0];
    let done = false;
    if (local) {
      const files = await fontFiles(group.name);
      if (files) {
        imports.add('import { loadFont } from "@remotion/fonts";');
        imports.add('import { staticFile } from "remotion";');
        for (const f of files) loads.push(`loadFont({ family: "${group.name}", url: staticFile("${f.file}"), weight: "${f.weight}" });`);
        for (const role of group.roles) family[role.key] = `'${group.name}'`;
        done = true;
      } else notes.push(`Couldn't download "${group.name}" from Google's font repository: loading it from Google Fonts instead.`);
    }
    if (done) continue;
    let g = googleFont(group.name);
    if (!g && group.fallback) {
      notes.push(`Font "${group.name}" isn't on Google Fonts: using ${group.fallback}. Load its files with @remotion/fonts in theme.ts.`);
      g = googleFont(group.fallback);
    }
    if (!g) {
      notes.push(`Font "${group.name}" isn't on Google Fonts${group.roles.some((r) => r.key === "script") ? ": add one with ڕ ڵ ە ۆ ێ for Kurdish (production.md)" : ""}.`);
      continue;
    }
    const cap = first.key[0].toUpperCase() + first.key.slice(1);
    imports.add(`import { loadFont as load${cap} } from "@remotion/google-fonts/${g.id}";`);
    const subsets = [];
    for (const role of group.roles) {
      const own = subsetsFor(role, g, script);
      for (const s of own) if (!subsets.includes(s)) subsets.push(s);
      if (role.key === "script") continue;
      if (own.includes("arabic")) ownArabic.push(role.key);
      if (script === "sorani" && lacksSorani(g)) {
        notes.push(`"${group.name}" isn't on the checked list of fonts with every Sorani letter (production.md), so Kurdish words in ${role.key}Font come from ${scriptName}. For Kurdish in its own font, name one from that list in design.md.`);
      }
    }
    const subsetArg = subsets.length ? `, subsets: [${subsets.map((s) => `"${s}"`).join(", ")}]` : "";
    loads.push(`const { fontFamily: ${first.key}Family } = load${cap}("normal", { weights: [${pickWeights(g.info, group.weights).map((w) => `"${w}"`).join(", ")}]${subsetArg} });`);
    for (const role of group.roles) family[role.key] = `\${${first.key}Family}`;
  }
  return { imports, loads, family, ownArabic, notes };
};
