// Which browser Remotion renders with, for render.mjs and stills.mjs. Remotion
// downloads its own headless Chrome the first time. Where that download is
// blocked (the Claude app's cloud workspace, some office networks), a Chrome or
// Edge already on the machine does the job instead, so the render still runs.
// It also gives Remotion a temp folder of its own, so nothing stays behind.

import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const INSTALLED =
  process.platform === "win32"
    ? [
        "C:/Program Files/Google/Chrome/Application/chrome.exe",
        "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
        "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
        "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
      ]
    : process.platform === "darwin"
      ? ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium"]
      : ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser"];

// The browser to pass to Remotion, or null for Remotion's own.
export const pickBrowser = (explicit) => {
  if (explicit) return explicit;
  if (process.env.REMOTION_BROWSER_EXECUTABLE) return process.env.REMOTION_BROWSER_EXECUTABLE;
  const win = process.platform === "win32";
  // Downloads Remotion's browser if it isn't there yet; quick when it is.
  const ensure = spawnSync("npx", ["remotion", "browser", "ensure"], { encoding: "utf8", shell: win, timeout: 300000 });
  if (ensure.status === 0) return null;
  const found = INSTALLED.find((path) => existsSync(path));
  if (!found) {
    const why = `${ensure.stdout ?? ""}${ensure.stderr ?? ""}`.trim().slice(-800);
    throw new Error(`Remotion couldn't download its browser and no Chrome was found. Install Chrome, or pass --browser-executable <path>.\n${why}`);
  }
  console.log(`Remotion couldn't download its browser here, so rendering with ${found}.`);
  return found;
};

// Deletes a folder, trying until it is gone, for up to a minute: Windows can't delete one in use, and a browser's
// helpers use its folder a while longer than the browser (19 s on a busy laptop). rmSync can also return without an
// error while the folder is still there. It blocks while it waits, so an exit handler can use it.
export const deleteFolder = (dir) => {
  const until = Date.now() + 60000;
  for (;;) {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {}
    if (!existsSync(dir)) return;
    if (Date.now() > until) return console.error(`Could not delete ${dir}: something still uses it.`);
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
  }
};

// Remotion doesn't wait like that, so on Windows its browser's folder often stays. Give it a temp folder of its
// own, which goes when this script ends, however it ends.
export const ownTempFolder = () => {
  if (process.platform !== "win32") return;
  const dir = mkdtempSync(join(tmpdir(), "mshmsh-video-"));
  process.env.TEMP = process.env.TMP = dir;
  process.on("exit", () => deleteFolder(dir));
};
