// Tests for file names: Windows and macOS treat names that differ only in letter case as one
// file, so skills/ must not hold two files in one folder whose names match when lowercased
// (grain.ts next to Grain.tsx: "./grain" resolves either way), and every relative import in the
// template's .ts and .tsx files must name a file with exactly the letter case it has on disk.
// Run from the repo root:
//   node --test .github/tests/*.test.mjs

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const skills = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "skills");
const template = join(skills, "mshmsh-video", "assets", "template");

const SKIP = new Set(["node_modules", ".git", "__pycache__"]);
const walk = (dir, out = []) => {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
};
const stemOf = (name) => (name.lastIndexOf(".") > 0 ? name.slice(0, name.lastIndexOf(".")) : name);

// Pairs of files in one folder that a case-blind file system, or an import without its
// extension, cannot tell apart. Same stem and same case (gemini-auth.mjs, gemini-auth.py) is fine.
export const caseClashes = (root) => {
  const groups = new Map();
  for (const file of walk(root)) {
    const dir = dirname(file);
    const name = file.slice(dir.length + 1);
    for (const key of [name.toLowerCase(), `stem:${stemOf(name).toLowerCase()}`]) {
      const id = `${dir}|${key}`;
      if (!groups.has(id)) groups.set(id, new Set());
      groups.get(id).add(key.startsWith("stem:") ? stemOf(name) : name);
    }
  }
  return [...groups].filter(([, names]) => names.size > 1).map(([id, names]) => `${id.split("|")[0]}: ${[...names].join(" vs ")}`);
};

const EXT = ["", ".ts", ".tsx", ".js", ".jsx", ".mjs", ".json"];
// "exact": a file with exactly this name; "other": only a file whose name differs in letter case.
const look = (path) => {
  try {
    const name = path.slice(dirname(path).length + 1);
    const names = readdirSync(dirname(path));
    if (names.includes(name)) return "exact";
    return names.some((n) => n.toLowerCase() === name.toLowerCase()) ? "other" : "none";
  } catch {
    return "none";
  }
};
// Relative imports (import, export from, import(), require) that reach a file only by a
// different letter case. An import of a file that is not there at all is left alone: the
// template's voice.json is written by the narration step.
export const badImports = (root) => {
  const bad = [];
  const pattern = /(?:from\s+|import\s*\(\s*|import\s+|require\s*\(\s*)["'](\.{1,2}\/[^"']*)["']/g;
  for (const file of walk(root).filter((f) => /\.tsx?$/.test(f))) {
    const text = readFileSync(file, "utf8");
    for (const [, spec] of text.matchAll(pattern)) {
      const target = resolve(dirname(file), spec);
      const seen = [...EXT.map((e) => look(target + e)), ...["index.ts", "index.tsx", "index.js"].map((i) => look(join(target, i)))];
      if (!seen.includes("exact") && seen.includes("other")) bad.push(`${file.slice(root.length + 1)}: ${spec}`);
    }
  }
  return bad;
};

test("no two files in one folder of skills/ differ only in letter case", () => {
  assert.deepEqual(caseClashes(skills), []);
});

test("every relative import in the template names a file with exactly that letter case", () => {
  assert.deepEqual(badImports(template), []);
});

test("the grain helper is not named grain in any case", () => {
  const names = readdirSync(join(template, "src", "story"));
  assert.ok(names.includes("Grain.tsx"), "the component is still there");
  assert.deepEqual(names.filter((n) => /^grain\.(ts|tsx|js)$/i.test(n) && n !== "Grain.tsx"), []);
});

// The checks themselves, on small made-up folders.
const scratch = (t, files) => {
  const dir = mkdtempSync(join(tmpdir(), "mshmsh-video-case-"));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  for (const [name, body] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), body);
  }
  return dir;
};

test("the clash check flags grain.ts next to Grain.tsx and leaves other pairs alone", (t) => {
  assert.equal(caseClashes(scratch(t, { "a/grain.ts": "", "a/Grain.tsx": "" })).length, 1);
  assert.equal(caseClashes(scratch(t, { "a/Note.md": "", "a/notes.md": "" })).length, 0);
  assert.equal(caseClashes(scratch(t, { "a/grain.ts": "", "b/Grain.tsx": "" })).length, 0);
  assert.equal(caseClashes(scratch(t, { "a/gemini-auth.mjs": "", "a/gemini-auth.py": "" })).length, 0);
  assert.equal(caseClashes(scratch(t, { "a/grainLayer.ts": "", "a/Grain.tsx": "" })).length, 0);
});

test("folders of other people's packages are not read", (t) => {
  const dir = scratch(t, { "node_modules/x/grain.ts": "", "node_modules/x/Grain.tsx": 'import g from "./nope";', "src/a.tsx": "" });
  assert.deepEqual(caseClashes(dir), []);
  assert.deepEqual(badImports(dir), []);
});

test("the import check flags a wrong letter case, and passes right ones and files not there yet", (t) => {
  const files = { "src/Grain.tsx": "", "src/lib/index.ts": "", "src/data.json": "{}", "src/grainLayer.ts": "" };
  const ok = scratch(t, { ...files, "src/a.tsx": 'import { x } from "./grainLayer";\nimport g from "./Grain";\nexport * from "./lib";\nimport d from "./data.json";\nconst m = import("./Grain");' });
  assert.deepEqual(badImports(ok), []);
  const wrongCase = scratch(t, { ...files, "src/a.tsx": 'import g from "./grain";' });
  assert.equal(badImports(wrongCase).length, 1);
  const dynamic = scratch(t, { ...files, "src/a.tsx": 'const m = import("./grain");' });
  assert.equal(badImports(dynamic).length, 1);
  const reexport = scratch(t, { ...files, "src/a.tsx": 'export { y } from "./grain";' });
  assert.equal(badImports(reexport).length, 1);
  const wrongCase2 = scratch(t, { ...files, "src/a.tsx": 'import g from "./grainlayer";' });
  assert.equal(badImports(wrongCase2).length, 1);
  const missing = scratch(t, { ...files, "src/a.tsx": 'import g from "./nothing";\nexport { y } from "../nope";' });
  assert.equal(badImports(missing).length, 0);
});
