// Tests for the smallest text a viewer has to read: 2.6% of the width on a landscape video (it is
// watched small, in a portrait feed), 2.6% of the short side otherwise, and a screen shown inside a
// <Laptop> or <Phone> frame, whose page text shrinks with the frame. Run from the repo root:
//   node --test .github/tests/*.test.mjs

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const skill = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "skills", "mshmsh-video");
const scripts = join(skill, "scripts");
const template = join(skill, "assets", "template", "src");

const scratch = (t) => {
  const dir = mkdtempSync(join(tmpdir(), "mshmsh-video-text-"));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  return dir;
};
const put = (root, path, text) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};
// A project of the given size with one scene file, and what review-check says about it.
const review = (t, width, height, scene) => {
  const dir = scratch(t);
  put(dir, "src/Root.tsx", `<Composition id="StoryVideo" width={${width}} height={${height}} />\n`);
  put(dir, "src/story/scenes/Demo.tsx", scene);
  const r = spawnSync(process.execPath, [join(scripts, "review-check.mjs")], { cwd: dir, encoding: "utf8", timeout: 120000 });
  return `${r.stdout}${r.stderr}`;
};
const label = (size) => `export const Demo = () => <div style={{ fontSize: ${size} }}>Open every day</div>;\n`;
const device = (open, close = open.match(/<(\w+)/)[1]) =>
  `export const Demo = () => (\n  ${open}\n    <Shot src="shots/menu.png" />\n  </${close}>\n);\n`;

test("on a landscape video the floor is 2.6% of the width: 34 px is too small at 1920 x 1080, fine at 1080 x 1920", (t) => {
  assert.match(review(t, 1920, 1080, label(34)), /fontSize 34 is under 50 px/);
  assert.doesNotMatch(review(t, 1080, 1920, label(34)), /fontSize 34/);
  assert.doesNotMatch(review(t, 1920, 1080, label(52)), /fontSize 52/);
  assert.match(review(t, 1080, 1920, label(26)), /fontSize 26 is under 28 px/);
  // A component's default size counts too, however the prop is named inside.
  assert.match(review(t, 1920, 1080, "export const Tag = ({ text, fontSize = 34 }) => <div style={{ fontSize }}>{text}</div>;\n"), /fontSize 34 is under 50 px/);
  assert.match(review(t, 1920, 1080, "export const Tag = ({ text, fontSize: size = 40 }) => <div style={{ fontSize: size }}>{text}</div>;\n"), /fontSize 40 is under 50 px/);
  assert.doesNotMatch(review(t, 1080, 1920, "export const Tag = ({ text, fontSize = 34 }) => <div style={{ fontSize }}>{text}</div>;\n"), /fontSize 34/);
});

// The template's layout, loaded as TypeScript with its imports from react and remotion stood in for.
const layoutFor = async (t) => {
  const dir = scratch(t);
  const source = readFileSync(join(template, "layout.ts"), "utf8")
    .replace(/^import .*from "react";$/m, "const createContext = () => null; const useContext = () => null;")
    .replace(/^import .*from "remotion";$/m, "const useVideoConfig = () => ({ width: 1080, height: 1920 });");
  writeFileSync(join(dir, "layout.ts"), source);
  return (await import(pathToFileURL(join(dir, "layout.ts")).href)).layoutFor;
};

test("the template's landscape layout uses the same floor, and none of its own text sizes is under it", async (t) => {
  const layoutForFn = await layoutFor(t);
  for (const [w, h, floor] of [[1920, 1080, 50], [1280, 720, 34], [1080, 1920, 28], [1080, 1080, 28], [1080, 1350, 28], [720, 1280, 19]]) {
    const l = layoutForFn(w, h, null);
    assert.equal(l.minText, floor, `${w}x${h}: minText`);
    for (const key of ["captionSize", "titleSize", "labelSize"]) assert.ok(l[key] >= l.minText, `${w}x${h}: ${key} ${l[key]} is under ${l.minText}`);
  }
});

test("a page shown inside a <Laptop> or a small <Phone> gets a note with the size its text ends up", (t) => {
  // A 1440 px wide page in a 900 px laptop: its 16 px text shows at about 9.6 px.
  assert.match(review(t, 1080, 1920, device("<Laptop width={900}>")), /Demo\.tsx:2[^\n]*Laptop[^\n]*about 10 px/);
  // A 390 px wide phone page in a 400 px phone: about 15 px.
  assert.match(review(t, 1080, 1920, device("<Phone width={400}>")), /Phone[^\n]*about 15 px/);
  // At 760 px it is about 29 px, readable.
  assert.doesNotMatch(review(t, 1080, 1920, device("<Phone width={760}>")), /Phone[^\n]*about/);
  // The width can be worked out from the layout: 0.7 of 1080 is 756.
  assert.doesNotMatch(review(t, 1080, 1920, device("<Phone width={layout.width * 0.7}>")), /Phone[^\n]*about/);
  assert.match(review(t, 1080, 1920, device("<Phone width={layout.width * 0.3}>")), /Phone[^\n]*about/);
  // On a landscape video the floor is 50 px: a 1200 px laptop shows its text at about 13 px.
  assert.match(review(t, 1920, 1080, device("<Laptop width={1200}>")), /about 13 px[^\n]*50 px/);
});

test("a device zoomed in on the part to read is measured at its zoom, or left to the review sheet when the zoom moves", (t) => {
  // Zoomed 3 times: the phone's 15 px text shows at about 46 px.
  assert.doesNotMatch(review(t, 1080, 1920, device("<Phone width={400} style={{ transform: \"scale(3)\" }}>", "Phone")), /Phone[^\n]*about/);
  // Zoomed 1.5 times, still too small: about 23 px.
  assert.match(review(t, 1080, 1920, device("<Phone width={400} style={{ transform: \"scale(1.5)\" }}>", "Phone")), /about 23 px/);
  // A zoom inside the frame counts too.
  assert.doesNotMatch(review(t, 1080, 1920, "export const Demo = () => (\n  <Laptop width={900}>\n    <Shot src=\"shots/menu.png\" style={{ transform: \"scale(4)\", transformOrigin: \"20% 10%\" }} />\n  </Laptop>\n);\n"), /Laptop[^\n]*about/);
  // A zoom that moves (interpolate) can't be read from the code.
  assert.doesNotMatch(review(t, 1080, 1920, "export const Demo = () => (\n  <Laptop width={900} style={{ transform: `scale(${zoom})` }}>\n    <Shot src=\"shots/menu.png\" />\n  </Laptop>\n);\n"), /Laptop[^\n]*about/);
});

test("the template's own components pass the landscape floor: no literal size under 50 px at 1920 x 1080", (t) => {
  const dir = scratch(t);
  cpSync(template, join(dir, "src"), { recursive: true });
  const root = join(dir, "src", "Root.tsx");
  writeFileSync(root, readFileSync(root, "utf8").replace(/width=\{\d+\}/g, "width={1920}").replace(/height=\{\d+\}/g, "height={1080}"));
  const r = spawnSync(process.execPath, [join(scripts, "review-check.mjs")], { cwd: dir, encoding: "utf8", timeout: 120000 });
  const small = `${r.stdout}${r.stderr}`.split("\n").filter((l) => /fontSize \d+ is under/.test(l));
  assert.deepEqual(small, []);
});
