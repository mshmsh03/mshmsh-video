// Tests for the git repository create-video leaves behind. create-video has no
// option to skip `git init` (checked in its --help and its source, version
// 4.0.550), so setup-project.mjs removes the repository from the temporary
// scaffold, but only when it is exactly the one create-video made. Run from the
// repo root:
//   node --test .github/tests/*.test.mjs

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import * as setup from "../../skills/mshmsh-video/scripts/setup-lib.mjs";

const SETUP = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "skills", "mshmsh-video", "scripts");
const ENV = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com", GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null" };
const git = (cwd, ...args) => execFileSync("git", ["-c", "commit.gpgsign=false", ...args], { cwd, env: ENV, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

const scratch = (t) => {
  const dir = mkdtempSync(join(tmpdir(), "mshmsh-video-nogit-"));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  return dir;
};
const put = (root, path, text) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};
// What create-video leaves: the blank project, then init, add, commit, branch -M main.
const scaffold = (root, name = "video-scaffold", message = "Create new Remotion video") => {
  const dir = join(root, name);
  put(dir, "package.json", "{}");
  put(dir, "src/index.ts", "// entry");
  git(dir, "init");
  git(dir, "add", "--all");
  git(dir, "commit", "-m", message);
  git(dir, "branch", "-M", "main");
  return dir;
};
const ownRepo = (dir) => {
  put(dir, "brief.md", "the plan");
  git(dir, "init");
  git(dir, "add", "--all");
  git(dir, "commit", "-m", "my first commit");
  put(dir, "notes.md", "more");
  git(dir, "add", "--all");
  git(dir, "commit", "-m", "my second commit");
};

// --- The decision ---------------------------------------------------------------------

test("a fresh scaffold's one-commit repository is removed", (t) => {
  const root = scratch(t);
  const temp = scaffold(root);
  const result = setup.scaffoldGit(temp, false);
  assert.equal(result.action, "removed");
  assert.equal(existsSync(join(temp, ".git")), false);
  assert.equal(readFileSync(join(temp, "package.json"), "utf8"), "{}", "the project's own files stay");
  assert.equal(readFileSync(join(temp, "src/index.ts"), "utf8"), "// entry");
});

test("a repository with two commits is kept", (t) => {
  const root = scratch(t);
  const temp = scaffold(root);
  put(temp, "more.txt", "x");
  git(temp, "add", "--all");
  git(temp, "commit", "-m", "Create new Remotion video");
  const result = setup.scaffoldGit(temp, false);
  assert.equal(result.action, "kept");
  assert.equal(existsSync(join(temp, ".git")), true);
  assert.equal(git(temp, "rev-list", "--count", "HEAD"), "2");
});

test("a repository with another message is kept", (t) => {
  const root = scratch(t);
  const temp = scaffold(root, "video-scaffold", "My own first commit");
  const result = setup.scaffoldGit(temp, false);
  assert.equal(result.action, "kept");
  assert.equal(existsSync(join(temp, ".git")), true);
});

test("a one-commit repository with a remote or another branch is kept", (t) => {
  const root = scratch(t);
  const withRemote = scaffold(root, "a");
  git(withRemote, "remote", "add", "origin", "https://example.com/me/mine.git");
  assert.equal(setup.scaffoldGit(withRemote, false).action, "kept");
  const withBranch = scaffold(root, "b");
  git(withBranch, "checkout", "-b", "work");
  put(withBranch, "work.txt", "x");
  git(withBranch, "add", "--all");
  git(withBranch, "commit", "-m", "Create new Remotion video");
  git(withBranch, "checkout", "main");
  assert.equal(setup.scaffoldGit(withBranch, false).action, "kept", "a second commit on another branch counts");
  assert.equal(existsSync(join(withBranch, ".git")), true);
});

test("a one-commit repository with something stashed is kept", (t) => {
  const root = scratch(t);
  const temp = scaffold(root);
  put(temp, "src/index.ts", "// changed by the person");
  git(temp, "stash", "push");
  assert.equal(setup.scaffoldGit(temp, false).action, "kept");
  assert.equal(existsSync(join(temp, ".git")), true);
});

test("a .git file that points at a real repository is not removed", (t) => {
  const root = scratch(t);
  const real = scaffold(root, "real");
  const temp = join(root, "video-scaffold");
  put(temp, "package.json", "{}");
  put(temp, ".git", `gitdir: ${join(real, ".git")}`);
  assert.equal(setup.scaffoldGit(temp, false).action, "kept");
  assert.equal(existsSync(join(temp, ".git")), true);
  assert.equal(existsSync(join(real, ".git")), true);
});

test("a scaffold with no .git (create-video found a repository around it) is left alone", (t) => {
  const root = scratch(t);
  const temp = join(root, "video-scaffold");
  put(temp, "package.json", "{}");
  const result = setup.scaffoldGit(temp, false);
  assert.equal(result.action, "none");
  assert.equal(readFileSync(join(temp, "package.json"), "utf8"), "{}");
});

test("a .git that is not a folder is never removed", (t) => {
  const root = scratch(t);
  const temp = join(root, "video-scaffold");
  put(temp, ".git", "gitdir: ../elsewhere");
  assert.notEqual(setup.scaffoldGit(temp, false).action, "removed");
  assert.equal(existsSync(join(temp, ".git")), true);
});

// --- A project that was a repository before setup -------------------------------------

test("a project that was a repository keeps its .git whatever the scaffold holds", (t) => {
  for (const [name, message, extra] of [
    ["exact", "Create new Remotion video", false],
    ["twocommits", "Create new Remotion video", true],
    ["othermessage", "Something else", false],
  ]) {
    const root = scratch(t);
    const project = join(root, "video");
    ownRepo(project);
    const before = git(project, "log", "--format=%H");
    const temp = scaffold(root, "video-scaffold", message);
    if (extra) {
      put(temp, "extra.txt", "x");
      git(temp, "add", "--all");
      git(temp, "commit", "-m", "another");
    }

    const result = setup.scaffoldGit(temp, true);
    const stayed = setup.moveScaffoldIn(temp, project, result.action === "skipped" ? [".git"] : []);

    assert.equal(git(project, "log", "--format=%H"), before, `${name}: the person's history is the same`);
    assert.equal(git(project, "rev-list", "--all", "--count"), "2", `${name}: no commit of the scaffold got in`);
    assert.equal(git(project, "log", "-1", "--format=%s"), "my second commit", name);
    assert.equal(readFileSync(join(project, "package.json"), "utf8"), "{}", `${name}: the blank project moved in`);
    assert.deepEqual(stayed, [], name);
  }
});

test("a project that was a repository drops only create-video's own repository when it is exactly the scaffold's", (t) => {
  const root = scratch(t);
  const project = join(root, "video");
  ownRepo(project);
  const temp = scaffold(root);
  assert.equal(setup.scaffoldGit(temp, true).action, "removed");
  assert.equal(existsSync(join(temp, ".git")), false);
  assert.equal(git(project, "log", "-1", "--format=%s"), "my second commit");
});

test("a project that is not a repository and a scaffold that is not create-video's: the repository moves in as it was", (t) => {
  const root = scratch(t);
  const project = join(root, "video");
  put(project, "brief.md", "the plan");
  const temp = scaffold(root, "video-scaffold", "Not the scaffold's message");
  const result = setup.scaffoldGit(temp, false);
  setup.moveScaffoldIn(temp, project, result.action === "skipped" ? [".git"] : []);
  assert.equal(git(project, "log", "-1", "--format=%s"), "Not the scaffold's message");
});

test("the end to end move: no .git in a fresh project", (t) => {
  const root = scratch(t);
  const project = join(root, "video");
  put(project, "brief.md", "the plan");
  const temp = scaffold(root);
  const result = setup.scaffoldGit(temp, false);
  setup.moveScaffoldIn(temp, project, result.action === "skipped" ? [".git"] : []);
  assert.equal(existsSync(join(project, ".git")), false);
  assert.equal(readFileSync(join(project, "package.json"), "utf8"), "{}");
  assert.equal(readFileSync(join(project, "brief.md"), "utf8"), "the plan");
});

// --- What setup says ------------------------------------------------------------------

test("each outcome has one line, and 'none' and 'kept' name what happened", (t) => {
  const root = scratch(t);
  const removed = setup.scaffoldGit(scaffold(root, "a"), false);
  const removedOwn = setup.scaffoldGit(scaffold(root, "b"), true);
  assert.match(removed.note, /^[^\n]+$/);
  assert.match(removed.note, /\.git/);
  assert.match(removed.note, /not a git repository|no git repository/i);
  assert.match(removedOwn.note, /^[^\n]+$/);
  assert.match(removedOwn.note, /your own \.git|your \.git/i);
  assert.equal(setup.scaffoldGit(join(root, "nothing-here"), false).note, undefined);
  const kept = setup.scaffoldGit(scaffold(root, "c", "Mine"), false);
  assert.match(kept.note, /^[^\n]+$/);
  assert.match(kept.note, /kept/i);
});

// --- setup-project.mjs uses it, and says so --------------------------------------------

const source = readFileSync(join(SETUP, "setup-project.mjs"), "utf8");

test("setup-project asks about the project's own .git before it scaffolds, and decides before the move", () => {
  assert.match(source, /scaffoldGit/);
  const asked = source.search(/existsSync\(join\(DIR, "\.git"\)\)/);
  const scaffolded = source.indexOf('npx(["create-video@latest"');
  const decided = source.search(/scaffoldGit\(/);
  const moved = source.search(/moveScaffoldIn\(join/);
  assert.ok(asked > -1 && asked < scaffolded, "it looks for the person's .git before create-video runs");
  assert.ok(scaffolded < decided && decided < moved, "the decision sits between the scaffold and the move");
});

test("setup-project passes the skip list to the move and prints the note", () => {
  assert.match(source, /moveScaffoldIn\(join\(dirname\(DIR\), temp\), DIR, [^)]*\.git/);
  assert.match(source, /gitResult\.note/);
  assert.match(source, /scaffoldGit\(join\(dirname\(DIR\), temp\), projectHadGit\)/, "it hands over whether the project was a repository, not its opposite");
});

test("create-video has no skip-git option, so none is passed", () => {
  // `--help` of create-video 4.0.550 lists --yes, --tailwind, --no-tailwind, --tmp, --skills,
  // --help and the template flags; its init.js runs `git init` whenever the folder is not
  // inside a repository. If a flag is ever added, this test and the call both change.
  const call = source.match(/npx\(\["create-video@latest"[^\n]*/)?.[0] ?? "";
  assert.doesNotMatch(call, /--no-git|--skip-git/);
});

// --- The docs say what setup does -------------------------------------------------------

const docs = (path) => readFileSync(join(SETUP, "..", "references", path), "utf8");

test("production.md, setup-and-upkeep.md and toolbox.md say setup leaves no git repository of its own", () => {
  assert.match(docs("production.md"), /\.git/);
  assert.match(docs("remotion/setup-and-upkeep.md"), /\.git[^\n]*(removes|removed|drops|dropped)|(removes|removed|drops|dropped)[^\n]*\.git/);
  assert.match(docs("toolbox.md"), /\.git/);
});
