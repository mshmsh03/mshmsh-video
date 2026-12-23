# Changelog

## 2026-12-23, nothing left in the temp folder

On one Windows laptop this skill's renders, stills and tests had left 25.6 GB there.

- **`render.mjs` and `stills.mjs` left the browser's folder behind.** Remotion deletes it as soon as the browser has closed, but on Windows the browser's helpers use it a while longer (under a second as a rule, 19 s on a busy laptop), a folder in use can't be deleted, and Remotion doesn't wait. 3 of 3 renders and 1 of 8 sets of stills left one. Both scripts now give Remotion a temp folder of its own and delete it when they end, trying until it is gone, for up to a minute (`ownTempFolder` in `find-browser.mjs`). A project made before this gets the new scripts with `setup-project.mjs --update`.
- **The caption tests left about 320 MB at every run,** 23 GB in all: their bundle, and a webpack cache no run could use, because its name comes from the run's own folder. The cache is off (bundling takes the same 17 to 20 s without it), and the bundle goes in the run's folder, which is deleted at the end.
- New test `temp-folder.test.mjs`, on Windows only, with a stand-in for Remotion. Both of its checks fail on the old scripts.

## 2026-12-22, numbers timed to the voice, a failed still tried again, and pictures that stand still behind their captions

The same 3D film, made a second time, found four things.

- **A line with a number in it was left on guessed timing.** make-voice aligned a scene to the voice only when `say` and `text` had the same number of words, and "57.6" is one word on screen and four in the voice. Now each word on screen takes the time of the words said for it (`matchWords` in `setup-lib.mjs`): numbers, years, prices, `PHP`, «٢٢ی», a web address, ﷺ; a dash or an emoji nobody says takes none. All six number lines of that film had been timed from the pauses. Of its words that follow a pause, 9 in 10 used to start within 380 ms of the sound, and now within 30 ms. In a Kurdish film the number line was up to 0.44 s late. An Edge voice's numbers take Edge's own times the same way. The next make-voice run aligns such a scene from its WAV, without speaking it again.
- The 61 lines of that kind in the finished videos here (English and Kurdish) were paired and read one by one: 59 were right the first time, and the other two after a fix.
- **The word before a pause ran on into the silence**, by up to 0.45 s. `align-words.py` now ends it where the sound stops, as it already started the next one where the sound comes back.
- **`stills.mjs` started the whole set again when one still failed.** Now and then a page misses one of its files ("Failed to fetch"), and then every frame was rendered again with a browser of its own: 5 minutes for a review set that takes 37 s. A frame that fails is now tried again in the same browser, and only one that fails twice goes to Remotion's own command. When the first frames all fail it is the browser, and the rest aren't tried in it. In 199 stills of that film two failed to load a font; both were drawn the second time, and the set took 85 s.
- **`review-check.mjs` missed a picture that stands still while the captions change.** It measured the whole frame, and captions change all the time. It now also measures the picture above them (Kurdish and Arabic captions start higher, so it ends higher there), and more than 4 s with hardly a change is a P1 with the scene's name. On 16 finished videos that gave 16 new notes, in six of them. The least clear one was looked at: its card does stand still. One older note became one of these.
- **"One word spans N s" noted words that really take that long.** Timed to the voice, "GPT-6.3" lasts 1.7 s. The check now counts letters said one by one and a web address's dots and slashes, takes a number's words from the voice's own line (1993 is three in English and seven in Kurdish), and allows half a second a word, as measured.
- **`setup-project.mjs --update` said "Format 9:16 (1080x1920), platform reels" for every project.** It now says what the project's own `Root.tsx` has.
- production.md, toolbox.md, review.md, story-and-comedy.md and SKILL.md say so.
- Tests: 39 new ones in five files (`align-words`, `stills-gl`, `review-check`, `false-alarms`, `brief-defaults`), with stand-ins for the renderer, the aligner and Edge, and small films made by ffmpeg; 38 tests, new or changed, fail on the old code. One old test asked for the fault itself (a line with a number keeps the pause timing) and was turned round. Wrong versions planted by hand: the first round caught 45 of 58. Four rules of the word matching changed nothing on the 79 real lines with a `say` of their own, so they were taken out; the other gaps got a test. In the end 55 of 56 are caught; the last is a cost that works the same at any high value. Two of the new tests hold a talk of 400 and of 1200 words in one scene: this change's own first version kept the review check waiting 56 s on such a scene, and now it takes 0.3 s.
- The tests' clean-up tries again when Windows still holds a folder: on a busy PC one run in four of the doctor's test failed for that alone.

## 2026-12-22, stills of 3D scenes with the right graphics, and captions read by their letters

A real video (a 106 s landscape 3D film) found two things in the review step.

- **`stills.mjs` didn't turn on the graphics setting 3D scenes need.** Remotion's own command reads `remotion.config.ts`; `@remotion/renderer`, which stills.mjs calls to keep one browser open, doesn't, so `Config.setChromiumOpenGlRenderer("angle")` never reached the browser. On this PC the stills still came out, wrong and slowly: a dark bar in a corner that isn't in the film, all 57 review frames different from the ones made with the setting on (31 of them clearly), and 121 s for the set. Now stills.mjs reads the setting from `remotion.config.ts` (or `.js`) and passes it to the browser, the composition and every still, and `--gl angle` sets it by hand. The two frames compared are identical to Remotion's own, and the set takes 32 s. A setting picked in code can't be read from outside, so such a project is rendered by Remotion's own command, one frame at a time, and the run says so. A project that sets nothing is rendered as before.
- **`review-check.mjs` noted four readable captions at 1.2:1 to 2.1:1.** On the frames they are white on a dark box, 12:1. The box of a short caption was too small to be taken for one, so the road, a light platform or a panel of nearly the box's colour was measured instead. The check now looks for the box at any size, and for shapes the size of letters inside it; a texture, a shadow, the edge of a phone, a sign beside the caption and a line of print above it aren't words.
- **Two more causes of the same false note**, found by running the old and the new check on 15 finished videos. It read the caption while a page was fading in: it now reads halfway through a word that lasts 0.24 s or more. And it looked where today's template puts captions: it now takes the place from the project's own `layout.ts`, because an older template had another number.
- On those 15 videos the old check gave 21 caption notes and the new one gives 7, all in one video, for words that are really too dim (grey on near black, 2.5:1). Every other line of the 15 reports is the same.
- INDEX.md, maps.md, 3d.md and toolbox.md say when stills.mjs is enough for WebGL (3D and effects) and when it isn't (live maps, which need one tab at a time).
- Tests: `.github/tests/stills-gl.test.mjs`, 8 tests with a stand-in renderer, 7 of them failed before the change; `.github/tests/capedge.test.mjs` has 10 new ones, 8 of them failed before. 39 wrong versions planted by hand, all caught in the end. The first round caught 17 of 28: some of the rest were rules that changed nothing on the 15 videos, so they were taken out, and the others got a test.

## 2026-12-21, scene seconds without the overlap, and review sheets that start at frame 0

A test build (a 15 s Sorani text-only Reel, five 3 s scenes with 0.5 s transitions) found two things in the helpers.

- **`sync-story.mjs --seconds` wrote 3.5 for a 3 s scene.** voice.json stores a scene's whole length, and the last 15 frames of it are the transition the next scene shares. The Seconds column now holds the time the scene is on screen as the viewer counts it: its length less the next scene's overlap (the last scene keeps all of its frames). Five 3 s scenes read 3.0 each and the column adds up to 15.0, the video's length. A scene with no `overlap` field takes the file's `transitionFrames`, and a file with no transitions is written as before (one decimal, the whole length). Each number is still rounded to 0.1 s.
- **`stills.mjs <id> review` started at frame 9, never frame 0.** A scene's start still is taken 0.3 s (9 frames) after its incoming transition so the scene has settled, and the first scene has no transition in. Its start is now frame 0 itself, the cover frame the apps show. Every other frame is where it was: later scene starts keep their 0.3 s, and so do the middles and seams. A single `start:<scene>` spec is unchanged too.
- The review frame list is now `reviewFrames(voice)` in `setup-lib.mjs` (the seconds rule is `onScreenFrames` beside it), and `stills.mjs review --list` prints the frames without bundling or rendering.
- storyboard-and-gates.md, review.md, production.md and toolbox.md say so.
- Tests: `.github/tests/sheets.test.mjs`, 14 tests (a made-up s2 voice.json, a hard cut, a missing `overlap` field, a file with no transitions, a one-scene video; no rendering). 11 of the first 12 failed before the change and 1 guards the no-transition output; the last two (`overlapFrames`, `stills.mjs review --list` run for real in a scratch folder) were added after the first wrong versions showed gaps. 21 wrong versions planted by hand: 21 caught (the first 17 caught 15; the misses were an untested first-scene branch and a stills.mjs that overrode the list).

## 2026-12-21, setup for a video with no narrator: no voice step, the music's timing instead

A test build (a 15 s Sorani text-only Reel, no narrator) showed that setup wrote `"voice": "none"` and then still ran `make-voice.mjs --draft`: it left silent `public/voice/*.wav` files, and its "Next:" line said "pick the voice by ear".

- **`setup-project.mjs` for a story with no narrator** (`"voice": "none"`, from `noNarrator`) does not run `make-voice.mjs` and writes no voice files. It runs `make-timing.mjs` only when `story.json` already has `bpm` (or `every`) and a whole number of `beats` on every scene, the two things make-timing needs. Otherwise it writes nothing and adds a note saying what to do. The "Next:" line names the music and `make-timing.mjs`, with no voice in it.
- **A narrated video behaves exactly as before:** `make-voice.mjs --draft` and the same two "Next:" lines.
- The decision is `setupTiming()` in `setup-lib.mjs`, so the tests run it without the network. If make-timing stops on a no-narrator story, setup now says so in a note instead of stopping.
- `doctor.mjs`: a no-narrator project with no `voice.json` is sent to `make-timing.mjs`, not `make-voice.mjs --draft`.
- production.md ("Project setup", "No narration"), toolbox.md, SKILL.md and the header of `setup-project.mjs` say so.
- Tests: `.github/tests/nvsetup.test.mjs`, 11 tests (the plan for no-narrator and narrated stories, a grid with a scene missing beats, the Next lines word for word, a text check that setup-project uses the function after the storyboard sync, the docs, doctor). All 10 tests the file had at the time failed before the change. 15 wrong versions were planted by hand: 13 caught at first; the 2 misses were loose text checks (the narrated flag inverted in setup-project, the Next line altered after the plan) and are now caught, so 15 of 15.

## 2026-12-21, `hf check` and `hf snapshot` leave no headless Chrome running

A test build found a headless Chrome still running about 5 minutes after `hf check` and `hf snapshot` returned; the builder stopped it by process id. On a 16 GB laptop several of these add up, and a background session cannot tell its own Chrome from the person's.

- **Cause (found on this PC, CLI 0.10.49).** It is the HyperFrames CLI, on purpose, not a process orphaned by the launcher. When its output is not a terminal (always so in a background session) and `CI` is not set, `check` and `snapshot` start `warmCheck.js 300000 <command>`, a "warm check" server with a `chrome-headless-shell` under it, to make the next run faster, and it idles for 300000 ms (5 minutes). Run on a tiny `hf init` project, each of the two left one server and its Chrome. The CLI's own switch for it is `HYPERFRAMES_NO_WARM_CHECK=1`.
- **Fix.** Both launcher lines in `references/hyperframes.md` ("Running the CLI") now set `HYPERFRAMES_NO_WARM_CHECK=1`, with a short note: what lingers without it, for how long, and how to stop only those processes (the `node.exe` whose command line holds `warmCheck.js`, with its start time matching your run, ended with its children by process id; never a Chrome you did not start). The launcher itself (`plugin-cli.mjs`) is HeyGen's file and already passes the environment through, so it is untouched.
- **Checked on this PC** with the variable set, following every process the launcher started: `hf check` left none; `hf snapshot` left no server and no Chrome once it returned (its own Chrome shutdown finishes within about a second).
- Tests: `.github/tests/hfchrome.test.mjs`, 9 tests. 6 of 9 failed before the change (the 3 that passed: the lines exist, they keep telemetry off, and the control below). It reads the two documented lines, feeds their variables to the real launcher's `invocation()` for `check`, `snapshot` and `--script` on Linux and Windows, and runs the real launcher with a stand-in `npx` that, like the CLI, starts a detached child that outlives it unless the variable is set: with the documented variables nothing of its own is left running and a process the test started is untouched; without them the stand-in does leave one (the control that shows the test can tell). No network, no Chrome. 15 wrong versions planted by hand (wrong values, typos, the variable after `node`, doc sentences removed, the launcher dropping it): 14 caught; the 15th removed one of two mentions of `warmCheck.js` from the doc and changes nothing that matters.

## 2026-12-21, the HyperFrames guide matches what a real build needs

A test build (a 20 s café menu the client edits himself from `menu.json`, in HyperFrames) scored 9 of 9 and found five places where `references/hyperframes.md` did not match the real CLI or this PC. Each was checked on the HyperFrames CLI, version 0.10.58, in a scratch project before it was written.

- **A video the client edits from one file** is now a section of its own. `render --variables-file` (and `--variables`) fills only the root composition: in a two-file test, the root showed the file's value and a scene in `compositions/` showed its own default. So such a video keeps every scene in `index.html`, and `hf lint` then warns `nested_structure_needs_subcomposition` once per scene. That is a warning, the render runs, and `--strict-all` must not be used. The guide says so, and that scenes in sub-compositions stay the way for a video nobody edits from one file.
- **Review frames for a one-file video.** `hf snapshot --at <seconds>` takes exact times. The brief for this change said `--review` needs sub-compositions; checked, it does not: it finds scenes from top-level timed clips, so it works when each scene is one clip with an `id` and the scenes don't overlap. With overlapping layers it gives frames at every layer's start, and with fewer than two scene starts it spreads five frames evenly and says so. The guide says which to use when.
- **Scenes timed to the music on the HyperFrames path.** `make-timing.mjs` is not Remotion only: with `--story` and `--out` it runs in any folder (checked). The guide gives a small `story.json` (128 BPM, four scenes of 8 beats, `"transitionFrames": 0` for hard cuts), the command, the result (starts at 0, 3.7667, 7.5 and 11.2667 s, 450 frames) and the same maths by hand for a builder without the script. toolbox.md and production.md point to it. No new file.
- **The launcher line works for a plugin install.** The PowerShell line hard-coded `~/.claude/skills`; on this PC the skill is under `~/.claude/plugins/cache/<marketplace>/mshmsh-video/<version id>/skills/mshmsh-video`, where old versions stay beside the new one. The guide says to use the folder `SKILL.md` was read from, and gives a Bash and a PowerShell line that find the newest folder holding the launcher, in either place (both run here), then the launcher written with `$SKILL`.
- **The tested-on line** no longer says a full build was never tested: it was done twice on 2026-12-21, a 20 s video at 1920x1080 in about 45 to 50 s with 2 workers. The CLI version in the guide is 0.10.58 (was 0.10.49). It also says the test build's `check` and `snapshot` left headless Chrome running for about 5 minutes.
- Tests: `.github/tests/hfguide.test.mjs`, 11 tests; all 11 failed on the old guide. They check the guide's text and also run things: the guide's example story through `make-timing.mjs` (its numbers in the text must match the output), the guide's Bash find line against made-up global and plugin installs (the newest version wins, nothing installed gives nothing), and its PowerShell find line in PowerShell (Windows only). 18 wrong versions were planted by hand: 15 caught at first; the 3 misses were weak checks (the oldest version winning in PowerShell, a wrong CLI version beside a right one, "don't pass `--strict-all`" turned into "pass it"), so the test was tightened and all 18 are caught.

## 2026-12-21, the HyperFrames path: review-check reads a HyperFrames render, the sound gets mastered, free-sfx takes `--out`

A test build (a 20 s café menu a non-coder edits himself, made the HyperFrames way) found four places where the skill sends non-coders to HyperFrames and then assumes Remotion.

- **review-check on a HyperFrames render.** A folder with `hyperframes.json` and `index.html` and no `src/story/story.json` is a HyperFrames project; so is a bare folder with a video and neither a Remotion project nor a story. There the check gives no P0 for a missing story or voice, reads the size from the video file (ffprobe) instead of `Root.tsx` (the test build was read as 1080x1920 and got a P2 for being 1920x1080), skips the design.md, story, voice and caption checks, and says so in one line: `Not run (...): the story, voice and caption checks; ...`. Everything that needs no story still runs: an empty frame 0, black and frozen stretches, flashes, stripes, colour tags, loudness, silence, a long video with no sound. The colour-tag and cover notes no longer send a HyperFrames builder to `render.mjs`. A Remotion project, with or without a story, is read exactly as before.
- **`--post youtube`** is now known: 12 hours or 256 GB, whichever is less, and a P2 over 15 minutes (a channel that isn't phone-verified), from YouTube Help answer/71673. Before, it was a P1 "not a destination review-check knows".
- **Mastering on the HyperFrames path.** hyperframes.md ("Building a video in HyperFrames") says to run `node scripts/master-audio.mjs` on the render before delivery, then review-check on the master; the bundled CLI guide's render step says so too. For a project the person re-renders (a `make-video.bat`), it gives a short `master.mjs`: two passes of ffmpeg's `loudnorm` at -14 LUFS and -1 dBTP, the same target as `master-audio.mjs`, needing no script from the skill, with the bat line to add and a line for the person's how-to. Run on a quiet test file: -14.0 LUFS, true peak -9.5 dBTP.
- **`free-sfx.mjs get <id> --out <folder>`** saves there instead of `public/sfx/` (the default is unchanged, and the `<Sfx>` hint is printed only for the default). A wrong sound name now stops before any folder is made.
- **Review sheets.** review.md says that HyperFrames snapshots can't take variables, so the longest and the empty text are tested with a short draft render and `--variables-file`.
- SKILL.md, toolbox.md, review.md and production.md say so.
- Tests: `.github/tests/hfpath.test.mjs`, 30 tests (review-check on made-up HyperFrames and Remotion folders with ffmpeg videos, `free-sfx.mjs` with the sound planted in the models cache so nothing is downloaded, a text check on the docs, the doc's `master.mjs` run for real; h1's real master is read on this PC only and skipped elsewhere). 23 of the first 29 failed before the change and 6 guard what already worked (the 30th, which runs the doc's `master.mjs`, was added after). 17 wrong versions were planted by hand: 16 caught; the 17th (a wrong measured loudness in the doc's second pass) gives the same -14.0 LUFS on a steady test tone, so no test can tell it apart.

## 2026-12-21, setup leaves no git repository in a new project

`setup-project.mjs` scaffolds with `create-video` next door and moves the result in. create-video runs `git init` and one commit ("Create new Remotion video") in it, and that `.git` ended up in the person's project with no flag and no warning. In the test rounds it stopped every background build: a session can't edit a folder that is its own repository without a worktree prompt nobody can answer. It is also unexpected for a person who never asked for git.

- **create-video has no option to skip it** (checked in its `--help` and its source, version 4.0.550; it runs `git init` whenever the folder is not inside a repository). So setup removes the `.git` from the temporary scaffold before the move, only when it is exactly create-video's: one commit on all branches, that message, no remote. Anything else is kept.
- **A folder that already was a repository keeps its own `.git`.** Before, the scaffold's `.git` was merged into it. Now it is dropped (when it is create-video's own) or left behind (when it is not), and setup says which in one line, for example `Removed the .git create-video made in the blank project (one commit, "Create new Remotion video"): the project is not a git repository.`
- **A project inside a folder that is already a repository** needed no change: create-video makes no repository there.
- The decision is `scaffoldGit()` in `setup-lib.mjs`; `moveScaffoldIn()` takes a list of names to leave behind. production.md, setup-and-upkeep.md and toolbox.md say so.
- Tests: `.github/tests/nogit.test.mjs`, 17 tests (real git in scratch folders, no network). 16 of 17 failed before the change; the 17th checks that no skip flag is passed, since there is none. Run for real with the network in a scratch folder: a new project came out with no `.git`, and a folder that was already a repository kept its one commit and got the blank project around it. 18 wrong versions planted by hand: 15 caught, 3 were not wrong in effect (a count check and a stash check that the "all branches" log check already covers, and a one-commit rule written two ways); a stash test, a `.git`-file test and a tighter source check were added for the others.

## 2026-12-21, a video with no narration: one timing file, beats kept, a grid for calm music

The test build of a 15 s text-only Reel (no voice, calm piano) found three things the builder fixed by hand.

- **One place for the timing: `src/story/voice.json`.** `make-timing.mjs` wrote `timing.json`, but the template (`story/voice.ts`), `stills.mjs` and the `review-check.mjs` that `render.mjs` runs all read `voice.json`, so the builder copied the numbers across. Now make-timing writes `voice.json` by default. It already wrote make-voice's shape, so this is one changed default and nothing to wire, against changing three readers. `--out` still writes where it is told. It will not overwrite a `voice.json` that holds a real voice (any scene with a voice length, not a draft): it stops and says to use `--out` or delete the file.
- **sync-story keeps `beats`.** It rebuilt each scene from a fixed list of keys, so `beats` (and any key you added) was lost on every sync. Now a scene keeps every key it had except the id and the line, and an optional `Beats` column in the storyboard sets `beats` (a whole number; a blank cell keeps the old one; anything else stops with the scene's id). With an "On screen" column an empty cell still clears the note, as before; without one the old note stays.
- **A grid when `hf beats` finds none.** `make-timing.mjs --every <seconds>` (or `"every"` in story.json when there is no `bpm`) takes a phrase length: a phrase is 4 beats, so `--every 4` is 60 BPM, the same frames. `--every` wins over a `bpm` in the story. Frames are still computed from each beat's index. production.md says what to do with calm music: listen once, count the seconds from one phrase to the next. No audio analysis was added: `hf beats` stays the tool for rhythmic music, and a phrase length is read by ear in a minute.
- production.md, toolbox.md, storyboard-and-gates.md and SKILL.md say so.
- Tests: `.github/tests/novoice.test.mjs`, 14 tests, run on scratch projects with the real scripts (nothing rendered): make-timing's output is what the template imports and what review-check reads with no `--voice`, as render runs it (it reports the 1.0 s ending from make-timing's numbers); sync-story keeps `beats` and other keys, reads a Beats column; 4.0 s gives the same frames as 60 BPM, and 3.5 s rounds from the index. 13 of 14 failed on the old code (the other guards `--out`); 14 wrong versions of the new code were planted by hand, all 14 caught. There were no make-timing tests before.

## 2026-12-21, setup leaves no narrator in a no-voice video, loads each font once, and the empty captions list type-checks

A test build (a 15 s Sorani text-only Reel, no voice) found four things setup or the skill's docs left behind.

- **No narrator in `story.json`.** When `design.md` or `brief.md` says there is no narrator (a `Narration:` or `Voice:` line that says none, the brief's "Voice and language: No narration", or design.md saying "there is no voice"), setup writes `"voice": "none"` in place of the template's `af_heart`, and prints one note saying so. A brief that only lists "No narration" among its options, or says "no voice cloning", is still narrated. The value `"none"` is its own engine (`voice-engines.mjs`): `make-voice.mjs` refuses it without `--draft` and says to run `make-timing.mjs`; `--draft` still writes the silent timings setup needs; `doctor.mjs` no longer calls it a Kokoro voice. `music.start` is untouched (changed earlier today).
- **Each font family is loaded once in `theme.ts`.** Heading, body, mono and script often name one font; it was loaded once per role (five times in the test build). The loop is now `buildFontLoads` in `setup-lib.mjs`: one import and one load per family, with the weights and letter sets of every role that shares it, and with `--local-fonts` one download per family. The font stack lists a family once.
- **`"captions": []` type-checks.** TypeScript reads an empty list in `voice.json` as `never[]`, so `c.text` failed in `voice.ts` and `Narration.tsx`. `voice.ts` now writes the caption type out (`VoiceCaption`). `tsc --noEmit` on a scratch copy of the template: 3 errors before, 0 after, also with real captions.
- **A ban is a default (storyboard-and-gates.md, "Banned by default").** A brief that asks for a banned look in its own words ("old paper and ink" asks for cream paper and a serif) wins; `design.md` says so with the brief's words as the reason, and the rest of that bullet stays banned.
- SKILL.md and production.md ("No narration") say so.
- Tests: `.github/tests/leftovers.test.mjs`, 23 tests (the tsc one runs when `LEFTOVERS_NODE_MODULES` points to a project's `node_modules`). 20 of the first 21 failed before the change.

## 2026-12-21, no two template files whose names differ only in letter case

`assets/template/src/story/` held both `grain.ts` and `Grain.tsx`. Windows and macOS treat those names as one file, and `./grain` can mean either, so type-checking failed on this PC and both builders in the 2026-12-20 test round renamed one by hand.

- **`grain.ts` is now `grainLayer.ts`** (it exports `grainLayer`; `git mv`, no new file). `Grain.tsx` imports it from `./grainLayer`. production.md, toolbox.md and the banding test name the new file. The 2026-12-20 entry below still says `grain.ts`: that was its name then.
- Tests: `.github/tests/grainname.test.mjs`, 6 tests. Over all of `skills/`: no two files in one folder with the same name once lowercased, with or without the extension (`gemini-auth.mjs` next to `gemini-auth.py` is fine: same case, so nothing is ambiguous); in the template's `.ts` and `.tsx` files, no relative import that reaches a file only by a different letter case (a file that is not there at all, like the narration step's `voice.json`, is left alone). Two of the three checks on the real tree failed before the change; the third (imports) guards what already worked, and three more tests run the checks on small made-up folders. 12 wrong versions of the checks and the tree were tried by hand: all 12 caught.

## 2026-12-21, review-check: a caption on a pill over a photo's border is not a false alarm

On a real video (t3, a story with photos shown as prints with a white border) review-check gave two P1 notes, "the caption reads at 2.0:1" at 1.2 s and "4.3:1" at 11.1 s. By eye the cream words on their opaque red pill read plainly. The band the check measures also holds the print's border and picture beside and behind the pill, and those pixels were counted as caption ink and measured against the pill colour.

- **The words are measured inside the pill only.** The check now looks for a backing box: a colour that fills at least half of a compact rectangle (6% of the band or more) with other colours, the words, on it. When it finds one, the ink is taken only from inside that box's rows and columns (inset a little), and measured against the box's colour. Before, the biggest other colour in the band was taken as the box, and here that was the mustard frame around the photo.
- **Kept as before:** a caption with no backing over a flat colour, a caption whose words are too close to the pill's colour, and a pill whose colour is also the frame around the photo (no compact box to find, so the old reading stands) are all still noted or passed as they were.
- storyboard-and-gates.md says so.
- Tests: `.github/tests/capedge.test.mjs`, 7 tests (frames made with ffmpeg; t3's and d3's real videos, skipped with a message when those files are missing). 3 failed before the change (the pill over the photo, the pill over a flat frame, and t3's real video, which gave both notes); the other 4 guard what already worked. t3 had a third note after the first version of the change, at 22.8 s, where the frame around the photo is the same red as the pill; that is why the old reading is kept when no compact box is found. d3 stays at 0 notes.

## 2026-12-21, one voice that crashes no longer loses every sample

`voice-samples.mjs "<line>" --voices kokoro,supertonic` on a Windows PC made the five Kokoro samples, then Supertonic printed "The requested API version [28] is not available, only API versions [1, 21] are supported in this build. Current ORT Version is: 1.21.0" and the whole program died with a segfault (exit 139). `all.mp3` and `list.txt` were never written and the Kokoro samples were lost.

- **Cause, checked:** Kokoro loads its own onnxruntime (1.21) into the process first; sherpa-onnx-node, which needs a newer one, then gets the copy already loaded. Supertonic alone on the same PC works (exit 0, 44.1 kHz). Kokoro then Supertonic in one process crashes the same way.
- **Pocket, Supertonic and Gemini voices are now spoken in a child process of the same script** (`--speak-one`: the job on stdin, the audio back as a WAV). Each voice gets its own process, so a crash costs that voice only, and Kokoro and sherpa-onnx never share one. Run on this PC: `--voices af_heart,supertonic:F1,supertonic:M1` makes all three and exits 0. Cost: each Supertonic or Pocket voice loads its model again.
- **A voice that dies is skipped with the reason in one line**, printed and added at the end of `list.txt`: `skipped supertonic:F1: crashed (exit 139): The requested API version [28] is not available`. It reads `crashed (SIGSEGV)` for a signal and `crashed (0xC0000005)` for a Windows access violation. A voice that only throws an error is skipped as before and now appears in `list.txt` too. If every voice fails it still stops with "No voice could be sampled". The numbering has no gap.
- **Not changed:** `make-voice.mjs` has no such problem: with a `supertonic:` story voice it never loads Kokoro (checked: two scenes, exit 0). `doctor.mjs` gets no warning, since Supertonic works alone. A Kokoro crash would still stop `voice-samples.mjs`, because Kokoro stays in the main process.
- SKILL.md and toolbox.md say so.
- Tests: `.github/tests/voicecrash.test.mjs`, 7 tests: the real script in a scratch project with stand-ins for kokoro-js and sherpa-onnx-node and no models (they need ffmpeg and skip without it). 5 of 7 failed before the change (exit 139, nothing written); one skips on Windows (the signal test, which runs on Linux) and one guards what already worked. 11 of 12 wrong versions planted on purpose were caught here; the 12th (naming a signal) can only be caught on Linux, in CI. Not tested: the Gemini route (same code as Pocket and Supertonic, but it needs a key).

## 2026-12-21, a music start that names no scene is no longer silent

The template's `story.json` says `"music": { "start": "beginning" }`, and `beginning` is a sample scene. A new storyboard replaces the sample scenes, so the id named nothing, and the music quietly started at frame 0 in the render and in review-check. A builder had to find that by listening.

- **Same fallback everywhere, on purpose:** a `music.start` that no scene has starts the music on the first scene (frame 0). `StoryVideo.tsx` takes it from `musicStartId` (story/text.ts), `sync-story.mjs` and `review-check.mjs` from `musicStartScene` (scripts/setup-lib.mjs). A test checks that the two give the same scene for real, missing, empty and mistyped ids.
- **One line, from the scripts a builder runs after writing the storyboard:** `sync-story.mjs` prints `music.start "beginning" names no scene, so the music starts on the first scene, "<id>"` and how to change it; it leaves `story.json` as it is. `review-check.mjs` notes the same as a P1. `setup-project.mjs` runs sync-story, so a new project shows it at once.
- **The template keeps `"start": "beginning"`.** Leaving `start` out would start the bed on frame 0, over the intro clip's own music in `FreezeScene`, and today's sample video would sound different. A real scene id and an omitted `start` behave as before and print nothing.
- music.md says where the music starts and how to change it. toolbox.md said `setup-lib.mjs` isn't copied into a project; it is (review-check reads it), and sync-story now does too.
- Tests: `.github/tests/musicstart.test.mjs`, 9 tests. 5 fail on the old code (a missing start in sync-story, with and without --quiet, in review-check, the render and the scripts agreeing, the wiring); the other 4 guard a real or omitted start.

## 2026-12-20, captions you can read over any picture, and right to left that stays right

Words still to come sat at 50% with no outline or backing, the optional scrim was 38% black, one line height served every script, and nothing kept a Latin name or digits from flipping a Sorani line. Measured over a mid-grey frame (#9a9a9a) a word still to come read at 1.65:1 and, over white, the word being said at 3.1:1. Item 3 of the 2026 video research.

- **An opaque backing behind every caption, on by default** (`scrim`; `scrim={false}` turns it off). `captionBacking` (story/captionLook.ts) picks its colour from the theme: the background where that gives 4.5:1 for the text, the accent and a dimmed word, else black or white. On the template's near-black it can't be seen. Opaque on purpose: two lines' boxes overlap, and a see-through one shows a dark band.
- **Words still to come at 60%** (`upcomingOpacity`, was 50%): 6.5:1 on the template's background.
- **Arabic script:** pages are set 12% larger (`arabicScale`) and shortened to match, at the line height of 1.6 already there; a right-to-left caption still ends where an English one does. Measured on stills: 18 px between the lines in English, 22 in Sorani.
- **Right to left for the whole scene** (`sceneRtl`): a page that names a tool in Latin letters more often than it uses Arabic ones ("ئایا Visual Studio Code ئاسانە؟") counted as left to right, and its closing "؟" landed at the right end. The container has `dir="rtl"`, and Latin words and digits sit in `<bdi dir="ltr">` (`bidiRuns`: "2026؟" is the digits, then the mark).
- **review-check notes a caption under 4.5:1** (P1): at the middle word of each scene it measures the caption's band, when one flat colour fills half of it, and the colours of the ink against it. A band over footage is left alone.
- production.md, storyboard-and-gates.md, text-rtl.md and layout.ts say so.
- Tests: `.github/tests/captions.test.mjs`, 18 tests. Of the first 13, 10 failed before the change (the other three guard what already worked: the line height of 1.6, where an Arabic page ends, the caption styles); the three review-check tests were written with the check. The tests that measure render real stills of the template with Remotion in a scratch copy outside the repo (the first run installs Remotion there, a few minutes; they skip without Chrome or ffmpeg, and need Google Fonts). Over white, black and #9a9a9a the word being said, the words before it and the words to come all read at 5.9:1 or more; "Visual Studio Code" read backwards in the first version (each word in its own isolate), which the tests found. 17 of 17 wrong versions planted on purpose were caught. One older test changed with the code: the right-to-left move-up now includes the larger size. Not measured: a caption over real footage, and the ratios for a brand palette beyond the three in the helper's test.

## 2026-12-20, two false alarms in review-check: a big number on frame 0, and numbers held over a second

The test round (four builds, 2026-12-20) found two notes that fired on work that was right. Both new builds opened on one big number, as the skill advises, and got a P0 "frame 0 black or nearly empty"; three of four builds got a P1 "one word spans 1 s" on a number.

- **Frame 0 is measured by what is on it, not by the spread of brightness.** One big number covers under 10% of the frame, so the 10th and 90th percentiles saw only background. review-check now takes the most common level as the background and counts the share of pixels that differ clearly from it (40 levels); it is a P0 when that share is under 1% or nothing stands out by 64 levels. A black frame, a flat colour, a 1 px speck, a small caption alone (0.5%) or a dim shape still get it; one bold number or word (3 to 6%), also on pure black, a picture and dark ink on a light frame do not. The two round frames (t1's "80", d2's "310") pass.
- **A number is allowed the time it takes to say it.** "310" is "three hundred and ten", a year is read in pairs ("nineteen sixty-eight"), and Arabic-Indic and Persian digits count too: 0.4 s a spoken word, at least a second, and 0.3 s more after a comma or full stop. A plain word held over a second is still flagged, and so is a number held much longer than it is spoken (a "310" held 2.4 s). None of the numbers the round flagged is flagged any more. A web address like "cafes.example/stats" is still a P2 (it is spoken as "cafes dot example slash stats").
- review.md, production.md and SKILL.md say so.
- Tests: `.github/tests/false-alarms.test.mjs`, 9 tests (frames made with ffmpeg; the round's four builds' voice files and t1's and d2's real frame 0, skipped with a message when those files are missing); 6 failed before the change. 16 wrong versions planted on purpose were each caught, one of them (counting faint pixels as ink) only after a test was added for it.

## 2026-12-20, captions, music and fonts chosen per brief

Every video got the same three things when nobody chose: captions word by word in the accent, a music bed under everything, and JetBrains Mono (on the skill's own list of where generated design lands) as soon as design.md named no mono font. Item 10 of the 2026 video research; the stop for missing fonts was already there.

- **design.md chooses the captions and the music, with a reason:** `- Captions: word-by-word | phrase | none, because ...` and `- Music: bed | none, because ...`. storyboard-and-gates.md has a table of which suits which brief.
- **setup-project.mjs stops** when design.md doesn't choose them (as it does for fonts; `--template-look` keeps the template's own), and writes the choices, with their reasons, into `theme.ts` as `captionStyle` and `musicRole`. The template follows them: `phrase` shows a phrase at a time in the text colour, `none` turns captions off; `musicRole` `none` plays no music even with a file in public/music.
- **The mono font** is the one design.md or the brand kit names, else the body or headline font; only the template's own look keeps JetBrains Mono.
- **review-check names the template defaults still in use** (P2): Space Grotesk or JetBrains Mono in theme.ts that design.md doesn't name, word-by-word captions or a music bed design.md didn't choose, or no design.md at all.
- **Fixed on the way:** setup didn't copy `setup-lib.mjs` into projects; review-check now reads design.md with it, so it is copied.
- Tests: `.github/tests/brief-defaults.test.mjs`, 6 tests; all failed before the change. 14 wrong versions planted on purpose were each caught. Two older tests changed with the behaviour: a design.md with fonts alone now stops for captions and music, and the caption-dimming line reads differently. The research's own test (two briefs, compared by people) was not run: the template's theme for a tribute and a data story now differs in two of the three choices, each with its reason.

## 2026-12-20, gradients that turn into stripes on the apps, and a grain that stops it

A dark gradient looks smooth in the render, because Chrome dithers it, and turns into stripes about 100 px wide once TikTok, Instagram or YouTube compress the upload again. The skill advised a radial gradient, which bands the same way. Item 9 of the 2026 video research.

- **review-check measures it:** nine frames of the render, each compressed the way the apps do (x264 crf 23) and read along seven lines; 5 or more neighbouring bands, each 60 px or wider at 1080 and a level or two apart going one way, are a P1 ("stripes once the apps compress it"). A soft vignette or a shaded wall makes 3 or 4 narrower bands and is left alone: no note on seven earlier renders.
- **`<Grain />` (story/Grain.tsx, numbers in grain.ts):** coarse grey noise in soft-light at 40%, laid right over the gradient. Measured on two dark radial gradients shot in Chrome, rendered at crf 18 and compressed again: without it, 8 bands of about 100 px; with it, none at crf 23 or 26, and 3 bands at crf 28 on the darkest. The noise sits a little below mid-grey, so the background moves about 1 level. Fine grain, or 25 to 35%, banded again; as a CSS background image Chrome draws the same grain far fainter, so it is an inline SVG.
- storyboard-and-gates.md, production.md, review.md, toolbox.md and SKILL.md say so.
- Tests: `.github/tests/banding.test.mjs`, 3 tests (the grain one renders in Chrome when there is one); the stripes and the grain tests failed before the change. 10 of 11 wrong versions planted on purpose were caught; a 25% grain is not, as it passes at crf 23 and 26 in a still test and bands only in the sweep.

## 2026-12-20, a text floor for landscape videos, and screens too small inside device frames

The smallest text was 2.6% of the short side, so a 1920 x 1080 video kept 28 px: about 1 mm on a phone in a portrait feed, where most landscape videos are watched. A page shown inside a `<Laptop>` shrank to about 10 px with no note. Item 8 of the 2026 video research.

- **The floor on a landscape video is 2.6% of the width** (50 px at 1920, 34 at 1280), in `layout.ts` (`minText`) and in review-check. Vertical, square and 4:5 keep 2.6% of the short side.
- **review-check works out the size of a page inside a `<Laptop>` or `<Phone>`** (a 1440 px laptop page, a 390 px phone page, as screen-demo.md captures them): its 16 px text at the frame's `width`, times a zoom written as a number. Under the floor is a P1 with the size it ends up at. A zoom that moves is left to the review sheet.
- **review-check reads a component's default size** (`({ fontSize = 34 })`), not only `fontSize: 34`.
- **The template's own text follows the floor:** Counter's label, Terminal's text and title bar, PhotoFill's missing-photo line and the draft badge no longer sit under 50 px on a landscape video, and the landscape `labelSize` is at least the floor.
- motion.md, review.md, storyboard-and-gates.md, screen-demo.md and the HyperFrames spec say so.
- Tests: `.github/tests/text-floor.test.mjs`, 5 tests; all failed before the change. 13 wrong versions planted on purpose were each caught. On the owner's projects: the three landscape videos get notes for text at 28 to 48 px; one vertical video gets four for laptops and phones shown at 820 and 220 px; the others get none.

## 2026-12-20, each destination's limits, and a cover picture

A video was checked against no app's limits: a 70 s video for WhatsApp Status, a 95 s Reel run as an ad or a 4-minute Short passed review and was then cut or refused by the app. Item 7 of the 2026 video research.

- **`review-check.mjs --post tiktok,reels,reels-ad,shorts,whatsapp`** says where the video will be posted; without it, the layout's apps (reels: TikTok, Reels and Shorts; whatsapp: WhatsApp Status). On the render it checks each one's length (Shorts 3 minutes, a Reels ad 90 s, WhatsApp Status 60 s as reported, Reels 15 minutes and TikTok 10 through their APIs, with a note past TikTok's 3 minutes for every account), file size (Reels 300 MB, TikTok 4 GB), frame rate (Reels 23 to 60 fps) and bitrate (Reels 25 Mbps), and any frame rate that varies. Sources are in the script.
- **`render.mjs`** writes `out/<name>-vN-cover.png` from a final render (frame 0, or `--cover <seconds>`), and passes `--post` on; review-check asks for the cover where the app shows one (TikTok, Reels).
- SKILL.md: round 1 asks where it will be posted for the limits too (an ad and an organic post differ); the delivery names the cover. review.md: the delivery note says the limits passed.
- Tests: `.github/tests/export.test.mjs`, 8 tests; the first 7 failed before the change. 9 wrong versions planted on purpose were each caught.

## 2026-12-19, Python found on a Windows PC that has only `py`

On Windows the scripts ran `python`. Python from python.org or winget often answers only to the `py` launcher, and `python` is then the Microsoft Store's stand-in, which only opens the Store. So on such a PC, with faster-whisper installed, the doctor said it was missing and captions stayed timed from the pauses; Edge voices, Kokoro through Python and cut-outs failed the same way, until `PYTHON` was set by hand.

- **`scripts/python.mjs`** picks the Python every script runs: `PYTHON` when set, else on Windows `python` and then `py -3`, elsewhere `python3` and then `python`. `cutout.mjs`, `doctor.mjs`, `make-voice.mjs`, `voice-engines.mjs` and `voice-samples.mjs` use it, and their install hints name the command that works (`py -3 -m pip install …`).
- **Fixed on the way:** Kokoro through Python kept a flag named `python`, which would have hidden the new helper and crashed that route with "python is not a function".
- Checked on a Windows laptop with only `py` and `PYTHON` unset: the doctor said "⚠ Word alignment … python -m pip install faster-whisper" before, and "✔ Word alignment" after.
- Tests: `.github/tests/python.test.mjs`, 9 tests; all failed before the change. 9 wrong versions planted on purpose were each caught.

## 2026-12-19, every final render mastered, and music that crowds the voice caught

Mastering was a step to remember, so finished renders often went out near -18 LUFS, quiet next to everything else in a feed. And the check for a narrator nobody hears mistook loud music for a missing narrator.

- **render.mjs masters every final render** with `master-audio.mjs` (about -14 LUFS, true peak under -1 dBTP), reviews `out/<name>-vN-master.mp4` and names it as the file to deliver. A draft isn't mastered, and `--no-master` keeps the render as it is. If mastering fails (no sound track, an ffmpeg without loudnorm), it says so and reviews the render as it is.
- **The voice over the music, measured.** review-check called a video's narration "not heard" (P0) when its lines were less than 3 dB louder than the gaps between them. With the template's 8 dB duck, that took in every voice less than about 10.7 dB over the music, and its fix sent people looking for a missing `<Narration>`. It now reads the music between the lines, less story.json's `duck`, as the music under the voice, and counts only the stretch after the music starts. The P0 stays for lines that add nothing over the music. Music less than 10 dB under the voice is a P1 that says to lower `gain` or deepen `duck`; the template aims for 12 dB (WCAG's technique G56 asks 20 for its AAA level).
- Checked on earlier narrated videos made with the skill: on four rendered with their current `story.json`, the reading came within 1.5 dB of the balance their voice files, music file and settings planned. Two early renders, whose music was later turned down, read 8.2 and 8.1 dB, where the old check called both narrators not heard. No finished video got a note. Mixing 50 real voice files with music at known levels showed why the gaps are needed: a reading from the quiet moments inside the lines alone was off by up to 20 dB.
- **Not added:** a check that no effect is more than 6 dB over the speech. A voice's own loudest tenth of a second is 7 to 9 dB over its average, so it would flag speech itself, and no effect in those videos was louder than the voice.
- Tests: `.github/tests/sound.test.mjs`, 8 tests on mixes made in the test and a stand-in renderer (`MSHMSH_VIDEO_RENDERER`); 6 failed before the change, 2 guard what already worked. 14 wrong versions planted on purpose (the duck ignored, the stretch before the music counted, the old lines-against-gaps test, a draft mastered, a failed master taken as done, and others) were each caught.

## 2026-12-19, the bundled HyperFrames guides brought up to date

The HeyGen guides in `hyperframes/` were a copy from 2026-11-27, while the launcher always runs the newest HyperFrames from npm, so the two drifted: 72 upstream commits had touched them since.

- **Refreshed to upstream `ce49e72`** (2026-12-19): 67 files changed and one added (`media-use/scripts/lib/walk-budget.mjs`), merged three ways so every change listed in `hyperframes/NOTICE.md` stays. Upstream's own changes include security fixes in the scripts that run on the person's PC: the launcher starts no CLI older than 0.10.33 (was 0.9.80), refuses a home or npm folder another account can write, and drops a project's `npm_config_*` settings; a project received from someone else can no longer put its API key ahead of the person's own.
- **Kept out:** each guide's new "usage note" step (telemetry), the after-render `feedback` report, `skill_completed`, and the new community skills (`agent-wrapped`), which install as separate skills. `media-use`'s `bgm.md` and `tts.md` are upstream's again: they no longer name `SKILL.md`.
- Checked: the refreshed launcher starts CLI 0.10.49 on Windows; upstream's launcher tests pass here (26, the 27 Unix-only ones skipped).
- Tests: `.github/tests/hyperframes-bundle.test.mjs`, 3 checks that hold after every refresh: no guide asks to send usage notes, events or feedback; the files `NOTICE.md` lists are exactly the ones marked changed; the launcher's floor is 0.10.33 or newer. The floor check failed on the old copy; the other two failed on upstream's files taken as they are.

## 2026-12-19, captions that follow the voice word by word, in every language

Kokoro, Pocket, Supertonic, Gemini, the Sorani voices and every recording outside English give no word times, so make-voice spread each line's words over the gaps between pauses. Measured on five narrations with known word starts (Edge's own word boundaries in English, Arabic, Persian and Turkish, and a Sorani voice's letter lengths), that guess, at its very best, put half the words 64 to 160 ms off and the worst 5% 178 to 344 ms off. A caption that lights a word a sixth of a second early or late reads as out of sync.

- **`scripts/align-words.py`** aligns the script's own words to the voice with Whisper's attention (faster-whisper, MIT): nothing is misheard, and the language needs no recognizer of its own. Whisper has no Kurdish, so Sorani aligns as Persian, which shares its letters. With Whisper small, half the words land within 25 to 40 ms and 95% within 90 to 124 ms, in all five languages, Sorani at 40 and 124. The same narrations through make-voice end to end gave the same numbers.
- **make-voice** sends every scene still timed from the pauses to it in one run (the model loads once), a reused scene too, and keeps the pause timing when faster-whisper is missing (it prints the install line), for a scene over 30 s, or where `say` and `text` differ in word count. `voice.json` now says how each scene was timed (`timedBy`). The language comes from `"lang"`, else the voice name (Edge's prefix, Kokoro and Pocket English, f5: and mms: Sorani), else the script the line is written in. `"align": false` turns it off; `"alignModel": "base"` (145 MB against 480) is as good except in Sorani.
- **doctor.mjs** says whether captions will be aligned.
- Found on the way: faster-whisper 1.2.1's own audio decoder breaks on PyAV 19 (an option it no longer takes), so align-words.py decodes with PyAV directly. Plain recognition was no substitute: it lost a third of the Persian words.
- Tests: `.github/tests/align-words.test.mjs`, 12 tests with a stand-in aligner (no model in CI) that failed before the change; 30 wrong versions planted on purpose were each caught. The real alignment maths is checked by a local measurement, where three planted mistakes showed (medians from about 35 ms up to 200 ms and 5 s).

## 2026-12-19, measured checks: reading speed, flashes, colour, the safe zone, Kurdish line height and fonts chosen

A research round on design for video (sources in each guide) found four things the skill could not see, each measured on the owner's own renders or the template's numbers.

- **Colour.** All three finished renders on disk were full range (`yuvj420p`), BT.601 and untagged, so players and YouTube shift their colours: a brand orange moved about 10 levels. `render.mjs` now asks Remotion for `--color-space=bt709` and `--pixel-format=yuv420p` (a flag passed after `--` wins, and a codec other than H.264 or H.265 keeps its own pixel format), and `--print-command` shows the command without rendering. `review-check.mjs` reads the file's colour tags and says when they are wrong.
- **Flashes.** `review-check.mjs` counts flashes over the whole frame: more than 3 in any second (WCAG 2.3.1) gets a note. It is a screen, not a certificate.
- **Reading speed.** A scene whose captions run over 20 characters a second (Netflix's limit for adults; 17 for children) gets a note: slow the voice or cut words.
- **The safe zone.** On Reels the template's captions started at y 1300, so two lines ended at y 1451, inside the area the apps cover; the check looked only at the top. Captions now start at y 1176 (two lines end at 1327), the chapter label sits at y 288 (YouTube keeps the top 288 px), a `captionTop` is measured by its bottom, and `styles.md` gives each platform's published numbers with its source, ads included.
- **Room between Kurdish and Arabic lines.** Measured in Chrome with the template's Sorani font (IBM Plex Sans Arabic 700 at 64 px): a Sorani line's ink is 90 px tall against 59 for English, and at the template's line height of 1.18 two Sorani lines' letters overlapped by 25 px; at 1.6 they clear. Captions and titles in Arabic script now take 1.6, and a right-to-left caption moves up by what its taller lines add, so two lines still end above y 1330 on Reels.
- **Captions you can read ahead.** The words of a caption page not yet spoken were at 30% opacity: 2.5:1 on the template's own background, below even the 3:1 for large text, and most viewers watch muted. They are now at 50% (4.8:1), and the spoken words still stand apart from them at 3.4:1. A test computes the ratio from `theme.ts`; it failed first.
- **No template look by accident.** The template's fonts, Space Grotesk and JetBrains Mono, are on the skill's own list of where generated videos land, yet setup wrote them into every project whose `design.md` named no fonts, with only a note. Setup now stops before it installs anything, and says what to write; `--template-look` keeps the template's look on purpose, for the funny story it was made for. Two tests in `setup-lib.test.mjs` failed first; a third checks that fonts in `design.md` or the brand kit, or `--template-look`, get past the stop. All three run offline.
- Tests: `.github/tests/review-check.test.mjs`, 8 tests that failed before the change; 21 wrong versions planted on purpose (6 of them in setup, 3 in the captions' dimming) were each caught. CI installs ffmpeg so the checks on a rendered file run there too.

## 2026-12-13, a take from any voice website, and what a Sorani promo taught

- **split-take cuts a take from anywhere.** It needed the list of scenes that `gemini-take.mjs` saves and read WAV only, so a take downloaded from ElevenLabs had to be converted and listed by hand. With no list beside the take, it now splits it into the scenes with words in `story.json`, in order, each weighed by its `say` (else its `text`), and it reads an MP3, M4A or any file ffmpeg reads without leaving a converted copy next to it. On a real 61 s ElevenLabs MP3 (11 Sorani scenes) it made the same cuts as the hand-made list, to the hundredth of a second. Four new tests in `.github/tests/one-take.test.mjs`.
- **ElevenLabs for Sorani.** Eleven v3 and v4 speak Central Kurdish (`ckb`). `toolbox.md`, `brief.md` and the README add it for personal videos on the free plan (10,000 credits a month, non-commercial, credit required; checked 2026-12-13): one take with `[long pause]` between scenes, split per scene. `music.md`: ElevenLabs Music on the website's free plan works for personal videos with an "Eleven Music" credit; only the API needs a paid key.
- **Writing in another language.** Lines are written the way people say them, not translated from an English draft, and at the script gate the person reads them aloud with each line's meaning in English underneath. A Latin brand inside a Sorani or Arabic line keeps its spelling in `text` and is written in the line's own letters in `say`.
- **A storyline that stars the person**, when they post the video on their own account about something they use.
- **Three fixes from the review** in `production.md`: the `Cursor` example no longer crosses the Reels captions (it enters from the side, at its target's height); a scene that enters on a `cut` has its main object on its first frame; a short last word left alone under a Kurdish title is fixed by breaking the line by hand.

## 2026-12-08, notes written for everyone

- `references/remotion/maps-3d.md` and `maps.md` no longer give map advice written for the author in Erbil. They now say what works without paid accounts for anyone. `hyperframes.md` drops a note about telemetry on the author's PC.
- The "Related skills reviewed" notes (other video skills looked at, and notes about the author's PC) moved out of `references/toolbox.md` into `docs/related-skills-reviewed.md`. Claude read them every time it opened the toolbox, and they were only history.

## 2026-12-08, the skill moved into skills/mshmsh-video/

- The Claude app looks for a plugin's skills in `skills/<name>/`. Before, it installed the plugin but found no skill in it, so it couldn't be used there. Nothing in the skill changed.

## 2026-12-06, later-starting cuts, captions off, and a check for a silent narrator

- **A check for a narrator nobody hears.** A narrated video whose scenes were written from scratch without `<Narration>` rendered with the music alone, and every check passed: the loudness was fine without the voice. `review-check.mjs` now compares the narrated stretches of the render with the gaps between lines and fails (P0) when the lines aren't at least 3 dB louder. Tested on that render (lines -23.2 dBFS, gaps -19.1: a P0) and on the fixed one (no note). `production.md`, "Pitfalls", has the cause.
- **The same video, starting later.** `scripts/cut-from.mjs <first scene> src/<cut> [--to <last scene>]` makes a second cut from one scene to the end (or to another scene) without speaking it again: a copy of the story folder the first time, then the cut's own `story.json` and `voice.json` with every time counted again from 0, the music starting on its first scene, and the `Root.tsx` lines and checks printed. `updates.md` covers "start at 0:20" when 0:20 is mid-sentence (start at that scene or the next, and say so) and frame 0 as the new thumbnail. It gave the same files as a cut made by hand on a real video.
- **Captions off for a whole cut.** `"captions": false` in a cut's `story.json` hides every caption in it, for a version without subtitles; the voice still plays.
- Tests for cut-from (`.github/tests/cut-from.test.mjs`).

## 2026-12-02, a Claude plugin that updates itself

- The repo is also a Claude plugin (`.claude-plugin/plugin.json`), listed in the marketplace `mshmsh03/mshmsh-skills`. Added there in the Claude app with Sync automatically on, the skill updates itself on every change to main, with no zip to upload; in Claude Code it updates with the marketplace's auto-update. The plugin file sets no version on purpose: each commit is then a new version, so every change reaches people. The zip and `npx skills add` still work.

## 2026-12-02, long paragraphs as bullets and a shorter description

- **Steps 4 to 7 of SKILL.md are bullets now.** The voice step was one paragraph of 2,416 characters; the longest line is now 722. The engine choice and the interview's "just make it" rules are bullets too. No fact, command or number changed: a script compared every `code` span and every number before and after.
- **A shorter description:** 749 characters, down from 1,012 of the 1,024 allowed. It keeps the kinds of video, the formats and the old name, adds "reel" and "advert", and leaves the working details (storylines, the design file) to SKILL.md.

## 2026-11-28, three fixes from the first video made with the all-in-one skill

- **Setup keeps a `public/` folder that is already there.** The interview has the person's photos put in `public/photos` before the project exists, and `setup-project.mjs` then refused the folder ("already has public but no package.json"). The blank project now moves in around it, and a file of the person's is never replaced.
- **A whole script in one Gemini request.** Gemini's free tier allowed ten speech requests a day for each model (2026-11-19), and make-voice spends one a scene. New: `scripts/gemini-take.mjs` speaks every scene in a single request (it checks what could fail before spending it, and never writes over a take), and `scripts/split-take.mjs` cuts the take at its pauses into `out/voice-raw/<id>.wav` for `"voice": "recorded"`. A one-scene take (`--only <id>`, for a line that changed) is saved as that scene's file; the splitter two videos had borrowed crashed on those. Both run on Node alone, no Python.
- **A body or heading font with Arabic letters loads them.** `design.md`'s "body IBM Plex Sans Arabic" was loaded with its Latin letters only, so Kurdish in `bodyFont` quietly came from the script font. In a Kurdish video this goes for the fonts checked to have every Sorani letter; for any other, setup keeps Kurdish in the script font and says so in a note. A project set up before today keeps its `theme.ts`: add `"arabic"` to that font's `subsets` by hand.
- Setup with `--script sorani` no longer stops when Python has left a `__pycache__` folder beside the Sorani voice tools (found while checking the fixes above).
- Gemini's voices are no longer "tested against a mock only": two Sorani videos used them against Google itself (`references/toolbox.md`, "Voice").
- The repo now has tests (`.github/tests/`, run on every push): setup's offline steps, and the one-take route against a stand-in for Google's API, with no key and no internet.

## 2026-11-27, Claude app zip under 200 files

- The Claude app refused the new zip ("Zip contains too many files (maximum 200)"): the full skill has about 490. `mshmsh-video.zip` is now a lighter app copy (about 190 files, built by `.github/app-zip.sh`): it keeps every reference and every HyperFrames guide that plans a video, and leaves out `evals/`, the HyperFrames scripts, sounds, fonts and test files, and the `reverse-any-video` and `remotion-to-hyperframes` guides, which only run with the CLI on a PC. Claude Code still installs the full skill.
- Every push now checks that the app copy stays under 200 files.

## 2026-11-27, one skill for everything

mshmsh-video no longer needs any other video skill. Remove the separate ones if you have them (`npx skills remove <name> -g`); `node scripts/doctor.mjs` lists any still installed.

- **Remotion, built in.** `references/remotion/` (23 topic files and an index) covers Remotion itself: timing and transitions, effects, light leaks and colour, Kurdish and Arabic text animated by hand, fonts, images, GIFs and Lottie, sound, clips and cut-outs, captions, compositions and props forms, Studio editing, renders and transparent video, OpenTimelineIO exports for Resolve and Premiere, 2D maps and 3D flights, Elements and apps. Written for this skill in its own words (Remotion's skills have no licence to copy), from Remotion 4.0.547. Where Remotion's general advice and this pipeline differ, the index says which wins and why.
- **HyperFrames, built in.** Seven of HeyGen's skills ship in `hyperframes/` (Apache-2.0, credited, changes listed in `hyperframes/NOTICE.md`): the engine, its CLI, the registry of about 450 ready-made blocks, media-use, reverse-any-video (rebuild any video as an editable project), style-sampling (five proven explainer styles) and remotion-to-hyperframes. The CLI runs through the bundled launcher; tested on Windows 11 (HyperFrames 0.9.102).
- **Telemetry stays off.** The bundled guides no longer send usage events or feedback reports, and the documented commands keep `HYPERFRAMES_NO_TELEMETRY=1` set.
- **Screen recordings.** `references/screen-demo.md`, adapted from the `ui-demo` skill (MIT), records a real site or app with Playwright and places it in a device frame.
- `doctor.mjs` checks the bundled tools and warns about separately installed video skills. The repo check now covers `references/remotion/` and `hyperframes/`.

## 2026-11-20, safer render script

- On Windows, `scripts/render.mjs` no longer builds a cmd.exe command line. It runs npm's npx script with Node, so a file name or path can't be read as a shell command.
- `--name` and the composition id must be plain file names, so a render can't land outside `out/`.

## 2026-11-20, safer HeyGen install

- `references/music.md` now downloads the HeyGen CLI's install script, shows it, then runs it. Before, it piped the script straight into bash, which skipped the "read it first" step its own text asks for.
- The README shows the check status.

## 2026-11-20, works on its own

- The skill no longer points to another skill for anything. The checked list of Google fonts that have every Kurdish (Sorani) letter is now written out in `references/production.md`.

## 2026-11-19, renamed to mshmsh-video

The skill is now called **mshmsh-video** (it was video-xoshaka), and the repo is mshmsh03/mshmsh-video. GitHub sends the old repo links to the new one.

- Install with `npx skills add mshmsh03/mshmsh-video`, or upload `mshmsh-video.zip` in the Claude app. Then remove the old copy: `npx skills remove video-xoshaka -g` in Claude Code, or delete the video-xoshaka skill in the Claude app.
- The shared model cache is now `~/.cache/mshmsh-video/models` and the settings are `MSHMSH_VIDEO_MODELS` and `MSHMSH_VIDEO_ASSETS`. A cache and settings under the old name are still used, so nothing downloads twice.
- `setup-project.mjs --update` backs up into `.mshmsh-video-backup/`.
- The funny style is still called the xoshaka story.

## 2026-11-19, free tools for editing, animation and sound

The best free resources found for animation, voiceovers, editing and music (skills.sh and the web, checked 2026-11-19), all free for client work, added to the skill:

- **Your own recordings sound clean.** `clean-voice.mjs` takes background noise out of a recording or a clip's sound with DPDFNet (Apache-2.0, 10 MB, offline, 48 kHz). make-voice runs it on every `"recorded"` scene (`"clean": false` skips it). On a noisy test, DNSMOS went from 2.98 to 3.44 (the clean original: 3.48). This matters most for Sorani, where your own voice is the free route for client work.
- **Captions from your own clips.** `transcribe.mjs` turns speech into Remotion caption JSON with word times, offline: Parakeet (CC BY 4.0) for English, Whisper (MIT) for Arabic and other languages; neither knows Kurdish. make-voice uses it to time a recorded English take word by word against the script.
- **Pauses cut out of talking footage.** `cut-silence.mjs` writes the parts to keep, and the new `<CutClip>` plays them straight from the original; it also moves a transcript onto the cut.
- **Photo cut-outs.** `cutout.mjs` puts a photo's subject on a transparent background (rembg with IS-Net, Apache-2.0). It never uses rembg's default model, which is non-commercial.
- **Animated emoji.** `free-emoji.mjs` finds and downloads Google's 411 animated emoji (CC BY 4.0, credit Google), and the new `<Emoji>` pops one in like a sticker.
- **More music:** the free library grows from 16 to 44 public-domain tracks (graduation, lo-fi, corporate and tech, cinematic, mystery, news, sport, desert and world).
- **Recorded sound effects:** `free-sfx.mjs` has 25 interface sounds by Kenney (CC0). Where remotion.media is blocked, setup now uses them for the click, ding and XP error instead of making those in code.
- setup installs `sherpa-onnx-node` in every project (it runs the cleaner and the transcriber too) and `@remotion/animated-emoji`; `doctor.mjs` checks a recorded voice's files.
- Docs: toolbox.md has new "Editing tools" and "Animation resources" sections (Remotion's effect packages, free Lottie and icon sources) and the fourth skills pass; music.md covers ACE-Step 1.5 (MIT) for making an original track on your own PC. README lists the skills that work well with this one.
- The free-assets workflow now also tests the sound effects, an emoji download, the noise removal and the transcription on GitHub's machines, and attaches `sfx-preview.mp3` to the release.

## 2026-11-19, the free package

Everything free the skill uses now comes with it, and only what's free to use, client work included (some files ask for a credit; Supertonic has rules on use):

- **A free-assets release** in this repo holds every free model, voice and music track (`scripts/free-assets.json` lists them with licences and credits). The scripts download from it first, because GitHub stays reachable where other sites are blocked, and fall back to each file's original source. The free-assets workflow builds it from the original sources, tests every free voice from the copies, and attaches the samples (`samples-english.mp3`, `music-preview.mp3`).
- **A free music library** (`scripts/free-music.mjs`): 16 public-domain tracks from FreePD.com by mood, a numbered preview file to pick by ear, and `get` saves the track and prints its gain and offset. No credit needed.
- **Sound effects made in code** (`scripts/make-sfx.mjs`): setup uses them where remotion.media is blocked, under the same file names.
- Pocket TTS no longer offers the two demo clips that come inside its package (`bria`, `loona`): their licence isn't stated, so the copy on the release leaves them out.
- Sorani: no fully free voice exists yet (Vekol and the F5 voices are non-commercial), so Sorani still needs Gemini, the person's own recording, or F5 for personal videos.
- Fixed: make-voice crashed when a line had a number of 1000 or more (a year like 2026) while timing the words.

## 2026-11-19, ready for friends

So that anyone can install it from this repo and it works in the Claude app as well as in Claude Code:

- **Works in the Claude app's cloud workspace.** That workspace blocks some downloads, and three of them used to stop a video there. Now each falls back by itself: Kokoro voices run through Python with the model from GitHub (`kokoro-voice.py`) when kokoro-js can't download from Hugging Face; `stills.mjs` and `render.mjs` use an installed Chrome when Remotion can't download its browser (`find-browser.mjs`); `setup-project.mjs` saves the fonts into the project when Google Fonts can't be reached. All three were tested in that workspace.
- **A download link for the Claude app.** Every change to `main` rebuilds `video-xoshaka.zip` on the release called "latest" (`.github/workflows/release.yml`).
- **A check on every push and pull request** (`.github/workflows/check.yml`): every script parses, every JSON file is valid, and every script and reference file the docs name exists (`.github/check-skill.mjs`).
- README: installing in Claude Code or the Claude app, what works where, updating, and maintaining. To update in Claude Code, run the install command again: `npx skills update` alone skips skills installed for the whole computer (they need `-g`).
- The promo made with the skill was redone with Kokoro `af_heart` at speed 1.0 and a public-domain music track.

## 2026-11-18, more free voices

The test promo's voice (Kokoro `bm_george` at speed 1.1) didn't sound good, so the free voice options were researched again and the best ones that run on a laptop were added:

- New engines in `make-voice.mjs`, through the new `voice-engines.mjs`: **Supertonic 3** (`supertonic:F1`-`M5`, offline, very fast, 31 languages including Arabic, client work allowed under OpenRAIL-M), **Pocket TTS** (`pocket:<preset>` or `pocket:<recording>` to copy the person's own voice, offline, English, CC BY 4.0) and **Gemini TTS** (`gemini:<Voice>`, online, free tier with a key, over 100 languages including Arabic and Central Kurdish, delivery set by `"voiceStyle"`). Supertonic and Pocket run through `sherpa-onnx-node`; their models download once into a shared cache. Gemini was written from Google's docs and tested against a mock, since the build sandbox can't reach Google.
- `voice-samples.mjs` makes one numbered file (each voice says its number, all at the same loudness) and `list.txt` with what each voice may be used for. Groups: `kokoro`, `supertonic`, `pocket`, `pocket-demo`, `gemini`, `edge-ar`. A voice that can't run is skipped instead of stopping the rest. The default Kokoro set is the best-graded voices; `bm_george` (graded C) is out.
- `doctor.mjs` checks the new engines (package, model, key, a copied voice's file, Kurdish text sent to Supertonic) and prints the chosen voice's licence line.
- The interview asks whether the video is for a client, which rules out the non-commercial voices, and offers the person's own voice copied from one recording. SKILL.md no longer suggests `bm_george` at speed 1.1: samples at speed 1.0, picked by ear.
- toolbox.md: which voices to sample for English, Arabic and Sorani, a licence column, setup steps, ElevenLabs' free plan (non-commercial), Edge's December 2025 change, and the options checked but not wired in (Chatterbox, Habibi, Vekol, KittenTTS).
- `master-audio.mjs`: when reaching -14 LUFS would push the true peak over -1 dBTP, it now uses plain gain and a peak limiter instead of loudnorm's dynamic mode, which had squashed the voice. The limiter runs at 4x the sample rate (a bright music bed had come out at +0.7 dBTP; now -1.8), and if the encoded result is still over the target, the ceiling comes down and it encodes again.

## 2026-11-18, after an end-to-end test

A real 33 s promo (16:9, Kokoro bm_george, captions, music bed, two review passes) was made with the skill, and every rough spot was fixed:

- `setup-project.mjs` works in the folder that already holds `brief.md`, `design.md` and `STORYBOARD.md` (it refused any non-empty folder, though the skill writes those first).
- `setup-project.mjs` writes `theme.ts` from `design.md`'s palette and fonts. It used to write the template's look into every project, and that look is on the skill's own banned list. `--local-fonts` downloads the font files from Google's repository on GitHub, so renders work offline.
- New `sync-story.mjs`: `STORYBOARD.md` becomes `story.json` (no more copying lines by hand); `--seconds` writes the real scene lengths back. Setup uses it, so the storyboard plays as an animatic right away.
- New `pronounce.mjs`: shows how the Kokoro voice will say each name. It caught "xoshaka" read as zuh-SHAH-kuh.
- `make-voice.mjs`: `"voice": "recorded"` for the person's own recording or a downloaded voice (offered in the interview, but there was no way to use it). Fixed: a `.wav` source overwrote itself while decoding.
- `review-check.mjs`: flags scenes that are empty or leave small things floating in empty space, at each scene's start and middle (caught every too-small scene in the test).
- Template: caption words never break at a hyphen; `EndCard` gets `ctaMono` for install commands and handles, and a bigger name when there's no logo; terminal lines can start already typed.
- `npm i kokoro-js` on Linux/WSL: skips onnxruntime's CUDA download, which fails.

## 2026-11-18

**New scripts**
- `setup-project.mjs`: the whole project in one command (Remotion, packages, template, scripts, size and safe zones, a font with the Sorani letters, a brand kit's colours, fonts and logo, sound effects, draft timings). `--update` upgrades an older project's components with a backup and never touches its per-video files.
- `doctor.mjs`: checks the machine and the project before a build (ffmpeg filters, voice engine, HeyGen, mixed Remotion versions, stale `voice.json`, missing files, HEVC/HDR phone clips).
- `review-check.mjs`: the measurable review checks in one pass, on the script, the code and the rendered file (empty first frame, black and frozen stretches, silence, loudness, true peak).
- `render.mjs`: versioned renders that never overwrite a file, `--draft` at half size, review-check on the result.
- `master-audio.mjs`: two-pass loudness to -14 LUFS, true peak under -1 dBTP, picture copied.

**Faster and safer**
- `make-voice.mjs --draft`: timings with no voice, so the preview runs while the voice is picked. Unchanged scenes are reused instead of spoken again; `--fresh` re-speaks all. Hard cuts (`"enter": "cut"`) get no overlap.
- `stills.mjs` renders every frame in one browser, three at a time (about 4 times faster), and handles hard cuts.

**Template**
- The timeline builds itself from `story.json`: order, transitions (`enter`), music bed, ducking, silences (`silence`), whooshes. Scenes go in `scenes.tsx`; a scene not built yet plays as a placeholder with its `board` line and real captions, so the video previews as an animatic from the script gate.
- `layout.ts`: positions and safe zones for 9:16, 16:9, 1:1 and 4:5, per platform (Reels, WhatsApp, landscape, feed).
- New components: `Title` (several entrances, safe for Kurdish), `EndCard`, `PhotoFill` (slow push or the reaction slam), `Cursor`, `Stamp`, `ShotVideo`, `Sfx` (skips a missing sound instead of failing the render), more moves in `motion.ts`.
- Kurdish and Arabic: chapter labels, stamps and titles drop letter-spacing and uppercase on right-to-left text (they broke the joined letters).

**References**
- New `updates.md`: coming back to a video (fixes, shorter cuts, other formats, other languages, monthly offers) and brand kits for repeat clients.
- Removed links to `assets/examples/`, which was never published; the gag table points at shipped components.
- New pitfalls: renders need Google Fonts online; a scene without `Narration` is silent.

**Tests**
- `evals/`: four test cases (a Sorani tribute, a "just make it" promo, a 15-second re-cut, a reused brand kit) in the layout `claude plugin eval` reads.
