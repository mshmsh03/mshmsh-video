// The steps of setup-project.mjs that need no network and no project, kept
// apart so .github/tests/ can run them. Not copied into a video project.

import { existsSync, readdirSync, renameSync, statSync } from "node:fs";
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

// Moves the blank project from its temporary folder into the project folder,
// around whatever is already there. A folder on both sides is merged; a file
// on both sides stays the person's. Returns the files that stayed theirs.
export const moveScaffoldIn = (from, to) => {
  const stayed = [];
  for (const name of readdirSync(from)) {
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
