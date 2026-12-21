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
