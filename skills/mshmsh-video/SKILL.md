---
name: mshmsh-video
description: Plan, script, build and deliver any video in code (Remotion, or HyperFrames when the person will edit it themselves afterwards), with an AI narrator, word-synced captions, the person's own footage, photos and screenshots, real royalty-free music and a frame-by-frame review before delivery. Covers personal stories, product promos, launches and adverts, explainers, tutorials, recaps, announcements, music videos, data stories and screen recordings of real apps, vertical (Reels, TikTok, Shorts, WhatsApp Status) or landscape. Use whenever someone wants a video, reel or advert made, improved, shortened or re-cut, or says mshmsh-video (or its old name, video-xoshaka), even if they don't mention Remotion, HyperFrames, narration, captions or music.
---

# mshmsh-video

End-to-end video production: interview, brief, material, storyline, design file, script, storyboard, voice, build, music and sound, review, deliver, with approval gates along the way. It started as video-xoshaka, the skill for one kind of video, a *xoshaka* (Kurdish: "the fun one") story that narrates like a mini-documentary and jokes like a meme page. That is still here as one style among several. The same pipeline now makes sincere tributes, product promos, explainers, tutorials, recaps, announcements, music videos and more.

What makes any of them look custom is real material: the person's own clip, their friend's photo, their actual websites and apps, their own words from their notes, their real logo. A stock-looking video is the failure mode. The second failure mode is the generated look, where every gap is filled with the same defaults (a dark void, a glow, everything fading and sliding up); the storylines, the numbers in `design.md` and the review pass exist to keep those out. Those craft rules come from HeyGen's HyperFrames skills (Apache-2.0), adapted to this pipeline.

**Everything is in here.** This skill needs no other video skill: Remotion's know-how is in `references/remotion/` (written for this skill), and HeyGen's HyperFrames guides and tools ship in `hyperframes/` (Apache-2.0, credited in `hyperframes/NOTICE.md`). Don't install or load a separate Remotion, HyperFrames, media-use or screen-recording skill next to it; `scripts/doctor.mjs` warns if one is there.

## What to read when

- `references/brief.md`: the interview. The question rounds, the free-text questions, language and right-to-left notes, the recap format and how to save `brief.md`. Read it at the start of every new video.
- `references/styles.md`: the styles (funny story, sincere tribute, promo and launch, explainer, tutorial, recap, announcement, music video, number story, pull request, talking head with cards, 3D, character short, a real place, captions-only), the shape, tone, length and music mood of each, and the formats and platform safe zones. Read it right after the brief.
- `references/story-and-comedy.md`: finding material and what to keep private, the one thing, the three storylines, the hook, writing `story.json`, words on screen and in the voice, the end card, the tells of a generated video, and the comedy playbook (for the funny style).
- `references/storyboard-and-gates.md`: the `design.md` template (numbers, not adjectives), the defaults banned by default, `STORYBOARD.md`, the approval gates, parallel scene workers, captions and freshness checks. Read it before writing the script.
- `references/motion.md`: eases and springs in Remotion, entrances, holds, the beat grid, transitions with a cause, and the moves that look generated. Read it before building scenes.
- `references/production.md`: project setup, components, formats, screenshots and website capture, verification and the pitfalls already hit. Read it before building.
- `references/music.md`: the free music library, HeyGen music setup (including the Windows/WSL sign-in), picking a track, ducking and silence, sound design and cutting to music.
- `references/review.md`: the review pass before the preview gate: the measurable checks, the review sheets, P0/P1/P2 notes and `REVIEW.md`.
- `references/remotion/INDEX.md`: Remotion itself, one file per topic (timing and transitions, effects and colour, Kurdish and Arabic text by hand, fonts, images and Lottie, sound, clips, captions, compositions and props forms, Studio editing, renders and transparent video, an editor timeline, maps and 3D flights, Elements, apps). Open the index, then only the file the task needs. Where it and this skill's pipeline differ, the pipeline wins.
- `references/hyperframes.md`: HyperFrames as a second engine (when to choose it and how this pipeline maps onto it), how to run its bundled CLI with telemetry off, its file tools that help a Remotion video too (beats, audio analysis, website capture, transcription, cut-outs, map flights), and which bundled guide to read: the engine, the CLI, about 450 ready-made blocks, media-use, rebuilding any video as an editable project, proven explainer styles, and turning a Remotion video into an editable one.
- `references/screen-demo.md`: recording a real site or app with Playwright (discover, rehearse, record) and placing the clip in a device frame.
- `references/toolbox.md`: every tool and CLI this workflow uses and when to reach for it: Remotion, HyperFrames, media-use, screen recordings, HeyGen, the narrator voices (Kokoro, Supertonic, Pocket TTS, Gemini, Edge, F5 Sorani, ElevenLabs) with what each may be used for, the free editing tools (noise removal, transcription, pause cutting, cut-outs), the free animation resources, ffmpeg, headless Chrome and the bundled scripts.
- `references/updates.md`: coming back to a video (a fix, a shorter cut, another format, another language, a new month's offer) and brand kits for repeat clients. Read it whenever the person returns to a project that already has a `brief.md`.

## The scripts do the busywork

Each of these replaces steps that used to be done by hand and went wrong in the same ways every time. Run them instead of retyping their steps:

| Script | What it does |
| --- | --- |
| `scripts/setup-project.mjs <dir> --format 9:16 --platform reels [--script sorani] [--brand brand.json] [--local-fonts]` | The whole project in one command, in the folder that already holds the plan (and the person's photos in `public/photos`): Remotion, packages, template, scripts, composition size and safe zones, `theme.ts` from `design.md`'s palette and fonts (or the brand kit; with no fonts named it stops before installing anything, and `--template-look` takes the template's own look on purpose), a font with the Sorani letters, the brand's logo, sound effects, `story.json` from `STORYBOARD.md`, draft timings. A `design.md` or `brief.md` that says there is no narrator gets `"voice": "none"` in `story.json`, not the template's narrator, and then no make-voice run and no voice files (make-timing only when `story.json` has the grid and beats). Each font family is loaded once in `theme.ts`, however many roles share it. `--local-fonts` saves the font files in the project so renders never need the internet. Run it with the skill's own copy. `--update` brings an older project's components up to date and never touches its per-video files. |
| `scripts/sync-story.mjs` | Writes `story.json`'s scenes from `STORYBOARD.md` (id, line, on-screen note), keeping each scene's `say`, `hold`, `enter`, `silence` and `beats` (and any key it doesn't write; an optional Beats column sets `beats` for a video with no narration). Run it after every storyboard change; `--seconds` fills the storyboard's Seconds column after the voice. |
| `scripts/pronounce.mjs` | How a Kokoro voice will say every name, number and odd word, as phonemes: you can't hear the voice, so this is how a misread name ("xoshaka" as zuh-SHAH-kuh) is caught. `pronounce.mjs "spelling" "other spelling"` compares fixes for `say`. |
| `scripts/doctor.mjs` | Checks the machine and the project before a build: ffmpeg, the voice engine, HeyGen, mixed Remotion versions, a stale `voice.json`, files the code points at that don't exist, phone clips that need converting. |
| `scripts/voice-samples.mjs "<line>" --voices kokoro,supertonic,pocket` | One numbered file of candidate narrators (each says "Voice 1", "Voice 2"...) at the same loudness, plus `list.txt` with what each may be used for. Groups: `kokoro`, `supertonic`, `pocket`, `gemini`, `edge-ar`; a voice that can't run (no key, no network), or that crashes, is skipped and named at the end of `list.txt` with the reason. |
| `scripts/free-music.mjs [mood]`, `preview <moods>`, `get <id>` | The free music library: 44 public-domain tracks by mood (upbeat, chill, sincere, epic, funny, mystery, tech, news, graduation, desert...), a numbered preview file, and the chosen track saved as `public/bgm/track.mp3` with its gain and offset. |
| `scripts/free-sfx.mjs [tags]`, `preview`, `get <id> [--as name] [--out <folder>]` | 25 recorded interface sounds by Kenney (CC0): clicks, ticks, pops, dings, errors, a clink, a glitch, saved to `public/sfx/` (`--out assets/sfx` for a HyperFrames project). |
| `scripts/make-sfx.mjs [names]` | Sound effects made in code (whoosh, click, ding, pop, riser, boom...), no download; setup uses them where remotion.media is blocked. |
| `scripts/free-emoji.mjs [words]`, `get <names>` | Google's 411 animated emoji (CC BY 4.0, credit Google) as transparent videos for `<Emoji>`; the search knows feelings ("laugh", "love", "wow", "graduation"). |
| `scripts/clean-voice.mjs <file or folder>` | Takes background noise out of a recording or a clip's sound (DPDFNet, offline, 48 kHz); a video keeps its picture. make-voice runs it on every `"recorded"` scene. |
| `scripts/transcribe.mjs <file> [--lang en]` | Captions with a time for every word from the person's own clip or recording, offline (Parakeet for English, Whisper for Arabic and other languages; neither knows Kurdish). |
| `scripts/cut-silence.mjs <clip> [--captions file] [--render]` | Cuts the pauses out of talking footage into `<clip>.cuts.json` for `<CutClip>`, moving its captions onto the cut; `--render` writes the cut MP4 too. |
| `scripts/cutout.mjs <photo or folder> [--crop]` | The subject of a photo on a transparent background (rembg with IS-Net, free for client work), for text behind a person or a product sticker. |
| `scripts/make-voice.mjs --draft` | Timings without a voice (estimated, silent), so the preview runs while the person picks a voice. Without `--draft` it speaks only the scenes whose words changed. The voice name picks the engine: Kokoro (`af_heart`), `supertonic:F2`, `pocket:alba` or `pocket:me.wav`, `gemini:Charon`, Edge (`ar-IQ-RanaNeural`), `f5:` for Sorani, and `"recorded"` for audio made elsewhere (the person's own recording, an ElevenLabs download), one file per scene in `out/voice-raw/`. `"voice": "none"` is a video with no narrator: only `--draft` runs (`make-timing.mjs` times such a video). |
| `scripts/gemini-take.mjs [name]`, then `scripts/split-take.mjs <take>` | The whole video's voice as one take, cut per scene. gemini-take speaks a Gemini voice in one request: the free tier allows about ten speech requests a day for each model, and make-voice spends one a scene. A take made elsewhere (an ElevenLabs download, a recording read straight through) goes in `out/voice-takes/` as it is, MP3 included. split-take cuts it at its pauses into `out/voice-raw/<id>.wav` with a table of each scene's pace to check, taking the scenes from the list gemini-take saves beside a take, else from `story.json`; make-voice reads those files with `"voice": "recorded"`. `--only <id>` speaks one changed line again. |
| `scripts/stills.mjs <id> review` | The review sheets, rendered in one browser (about 4 times faster than one browser per frame); a frame that fails to load is tried again. |
| `scripts/review-check.mjs [video]` | The measurable review checks in one pass: pacing, banned words, words stretched over a second (a number is allowed its spoken length), small type (2.6% of the width on a landscape video), a screen too small to read inside a device frame, flicker sources, missing files, unbuilt scenes, and on the render an empty first frame (one big number on a flat background is not empty), scenes that are empty or leave small things floating in empty space, black or frozen stretches, a picture that stands still while only the captions change, a gradient that turns into stripes once the apps compress it, silence, a narrator nobody hears, loudness and true peak, and the limits of where it will be posted (`--post tiktok,reels,reels-ad,shorts,youtube,whatsapp`; by default the layout's apps): length, file size, frame rate, and a cover picture where the app shows one. On a HyperFrames render (`hyperframes.json` and `index.html`, no `story.json`) it reads the size from the file and skips the story, voice and caption checks. |
| `scripts/render.mjs [--draft]` | Renders to the next free `out/<name>-vN.mp4` (never over a file a player holds open), masters a final render's sound into `-master.mp4` (the file to deliver), then runs review-check on it. `--draft` is half size and about 3 times faster, and isn't mastered. A final render also writes `-cover.png`, the cover TikTok and Reels show (frame 0, or `--cover <seconds>`); `--post` goes on to review-check. |
| `scripts/cut-from.mjs <first scene> src/<cut> [--to <id>]` | The same video starting later ("start at 0:20", "without the intro") or ending sooner, without speaking it again: a copy of the story folder with its own `story.json` and `voice.json` counted from 0; it prints the `Root.tsx` lines and the checks. A time that lands mid-sentence moves to the nearest scene start. `"captions": false` in a cut's `story.json` makes it a version without subtitles. |
| `scripts/master-audio.mjs <video>` | Brings the mix to about -14 LUFS with the true peak under -1 dBTP, without re-encoding the picture. render.mjs runs it on every final render; on a HyperFrames render you run it yourself (hyperframes.md). |

If a script named here isn't in the skill folder, that copy of the skill is older than this file: do the step by hand from production.md.

## Workflow

### 1. Interview the person, then save the brief

The person's answers decide what you build, so ask before doing anything else. Follow `references/brief.md`:

1. **Round 1, the basics** (AskUserQuestion, up to 4 questions): style, where it will be posted (which sets the format, and the limits review-check measures: an ad and an organic post differ), length, voice.
2. **Round 2, look and feel:** tone, what is on screen (photos and clips, screenshots in mockups, bold text and graphics, maps or diagrams), colours and brand, music.
3. **Round 3, material and safety:** real names or not, screenshots with names or not, captions, the ending.
4. **Free-text round, in chat:** the point in one sentence, the real moments and facts to include, the sincere line or the exact call to action, what to avoid or never show, who is who, references they like, where the files are, and (when it might matter) whether they want to edit the video themselves afterwards.
5. **Language:** if the video isn't only English, ask which language and check the voice and the text rendering support it (brief.md, "Language and right-to-left text").
6. **Recap and confirm:** restate the brief as a short list in their words, ask "Anything to change?", then save it as `brief.md` in the project root.

- Skip anything the person already said, recommend a default for each question, adapt the options to the style, and ask only what you need.
- If they say "just make it", ask round 1 only, list your assumptions in the recap, and still leave the voice, who may be named or shown, and what is private for them to decide.
- Create `public/photos/` and tell them the file names: `me` plus one per person in the story. Video clips and GIFs work too.

**A brand kit answers half the interview.** For a business or a repeat client, look for its `brand.json` first (updates.md, "Brand kits"): its colours, fonts, logo, handle, call to action, voice and music mood are already decided, so confirm them in the recap instead of asking again. After the first video for a new brand, offer once to save one.

`brief.md` is the contract. Every later step follows it. When the person changes their mind, update `brief.md` first, then the work. In the delivery message, say how the result matches the brief and name anything that doesn't.

If they gave a story ("X told me to buy it, I did it with my friend Y") or a message ("launch our new menu"), that is the spine. Everything else comes from their material.

**The engine.** Build in Remotion unless one of these is true:
- the person asks for HyperFrames
- someone who doesn't code will keep editing the video afterwards (its Studio and desktop app are built for that; for a person who can run a Node project, Remotion's Studio form also works: production.md, "Text someone else will edit later")
- the video is mostly a captured website or a ready-made HyperFrames block (hyperframes.md)

Record it as `Engine:` in the recap. The rest of this workflow is the same in both. For a business with more than three people, Remotion needs a paid company licence (remotion.dev/license); HyperFrames is Apache-2.0. Say so in the recap when it applies.

### 2. Gather material

- **Their notes** (vault, journal, project folders, git history): send a research subagent for a dated timeline, the people and turning points, and a list of private things to keep out (story-and-comedy.md). Don't put anything private in the video.
- **Their media:** look at each clip and photo yourself. Check several frames per clip for licence plates, badges and screens, and decide the crop (`focusY`). Ask who is who if a clip shows more than one person. Convert phone clips to H.264 first (production.md, "Pitfalls"). A talking clip gets the free editing tools (toolbox.md, "Editing tools"): `clean-voice.mjs` for a noisy room, `transcribe.mjs` for its captions, `cut-silence.mjs` for the dead pauses; a photo whose subject should stand apart gets `cutout.mjs`.
- **Their work:** screenshots of live sites (headless Chrome, desktop and phone, or `hf capture` for a whole site with its colours, fonts and logos, into a scratch folder) and existing app screenshots in their repos, or a screen recording of a real click-through (screen-demo.md).
- **Brand assets:** their real logo, never redrawn (`hf media-use resolve --type logo` finds official marks, hyperframes.md), their colours and fonts.
- **Facts for a promo or tutorial:** every number, price, feature and step comes from the person or from something you checked. Don't invent claims, and don't derive new ones ("40 min to 2 min" is not "20× faster").

### 3. Storyline, design file, script and storyboard

1. **The one thing** (story-and-comedy.md): what it is in one line, the one thing the viewer remembers, and for a promo or tutorial one viewer doing one real task as the spine.
2. **Three storylines, when the story is open** (most promos, explainers, recaps, announcements and music videos over about 15 s; skip it when the person gave the story, a script or a reference to follow). Three different videos in words, each with its own world, device and form, the first two seconds exactly, its beats, look and sound in a line each, your pick first. Save them as `STORYLINES.md`. **Gate:** wait for the pick. In "just make it" mode, build your pick and name the other two in one line each.
3. **`design.md`** from the brief, the picked storyline and the person's real brand assets (template in storyboard-and-gates.md): every adjective turned into a number (hex, px, %, a named font and weight, eases by job, durations in frames), the captions and the music chosen for this brief with a reason (word-by-word, phrase or none; a bed or none), and a Never line with the banned defaults that apply. Setup stops when the fonts, captions or music aren't chosen.
4. **`story.json`** following story-and-comedy.md and the shape for the chosen style in styles.md: about 19 spoken words a scene, each visual revealed when the voice names it.
5. **`STORYBOARD.md`:** one row per scene with the line, what is on screen, the sound, and the word each visual lands on. Open with a hook in the first two or three seconds; frame 0 is the thumbnail, never black or a logo alone. `sync-story.mjs` turns its rows into `story.json` (each row's line becomes the captions, its "on screen" the placeholder's `board`); set each scene's transition (`enter`: `fade`, `slide`, `wipe` or `cut`) and `hold` there.

**Gate:** show the person the lines and the storyboard table and wait for a yes before building. Changing words is cheap now and expensive later. Ask the person for the true stories behind any jokes and for the sincere line in their own words, rather than inventing them. Note where it will be posted: Reels, TikTok and Shorts need captions placed higher (styles.md, "Safe zones"); `--platform reels` does that for every component.

### 4. Voice

Skip this step for a no-narration video: then large titles carry the words and the music sets the scene lengths (production.md, "No narration: the music is the clock"), so pick the track before building. Otherwise don't wait on it: build against `make-voice.mjs --draft` timings while the person listens.

**Let the person pick by ear:**
- Generate samples with `scripts/voice-samples.mjs "<a line from the script>" --voices kokoro,supertonic,pocket` for English. For Arabic use `supertonic,edge-ar`; for Sorani Kurdish, `gemini` plus the F5 demo files. Add `gemini` to any of them when the person has a free Gemini key (toolbox.md, "Voice").
- It writes one file, `out/voice-samples/all.mp3`, in which each voice says its number, and `list.txt` with what each voice may be used for. For client or paid work, offer only the voices whose line allows it. A voice that couldn't run has a line starting `skipped` at the end of `list.txt`: leave it out and say so.
- Send the file and let the person pick by ear, by number.
- Keep `speed` at 1.0 unless they ask for faster: a sped-up voice sounds rushed.
- To narrate in the person's own voice without recording every line, record 10 to 20 s of them talking and use `pocket:<that file>` (English only; copy only their own voice, or one they have permission to use).

**Speak the script:**
- Before speaking a Kokoro voice, run `scripts/pronounce.mjs`: every name, brand and odd word is shown as the voice will say it, and a wrong one gets a spelling in `say` that `pronounce.mjs "a" "b"` confirms.
- Then run `scripts/make-voice.mjs`. It prints each scene's length and a "breaks" alignment line (or "words timed by Edge" for an Edge voice).
- Install faster-whisper for every narrated video (`python -m pip install faster-whisper`, or `py -m pip install faster-whisper` on a Windows PC where only `py` runs Python; Whisper small, about 480 MB once). make-voice then aligns the words of every voice that gives no word times to the voice itself ("N words aligned to the voice"), Sorani as Persian: half the words land within 40 ms of when they are said, against 60 to 160 ms when timed from the pauses. A number on screen ("57.6") takes the time of the words `say` spells it with. Without it, or for a scene over 30 s, the pauses still time the words (toolbox.md, `align-words.py`).
- Print the word timings and check that no word spans over a second (production.md, "Pitfalls").

**The exceptions:**
- **A `gemini:` voice on the free tier** allows about ten speech requests a day, and make-voice spends one a scene. Past a few scenes, speak the whole script in one request with `scripts/gemini-take.mjs`, cut it per scene with `scripts/split-take.mjs`, and set `"voice": "recorded"` and `"clean": false` (toolbox.md, "Gemini").
- **The person's own recording** (or audio from ElevenLabs or HeyGen): set `"voice": "recorded"` and put one file per scene in `out/voice-raw/<id>.wav` (a phone recording is fine), or the whole script as one take in `out/voice-takes/` for `scripts/split-take.mjs` to cut (on a voice website: each scene's `say`, else its `text`, as its own paragraph ending in a pause; toolbox.md, the ElevenLabs row). make-voice takes the background noise out first, trims and levels it, and times English lines word by word from a transcript (other languages are aligned to the script, as above). It is also the free route for client work in Sorani, which has no free AI voice that allows it.
- Other voice sources are in toolbox.md.

### 5. Open the preview early

- Right after the script gate, run `setup-project.mjs` in the project folder (it reads `design.md` and `STORYBOARD.md` and ends with draft timings; with no narrator it runs no make-voice, and runs make-timing only when `story.json` already has `bpm` or `every` and `beats`), start Remotion Studio (`npx remotion studio`; for HyperFrames, `hf preview`) and open the preview.
- Every scene not built yet plays as a placeholder with its `board` line and the real captions, so the person watches the whole video as an animatic and can judge its length and pace before a single scene exists, then sees each one arrive.
- When the person can't open the Studio (on a phone, in a remote session), send a `render.mjs --draft` file instead.
- Render a full MP4 when they ask for the file or when delivering a video to post; while they are still iterating, the preview is the deliverable.

### 6. Build

**Where things go:**
- Write each scene into `src/story/scenes.tsx`, one entry per scene id, usually a `BeatScene` with visuals.
- The timeline (`StoryVideo.tsx`) builds itself from `story.json`: order, transitions (`enter`), the music bed, its ducking under the voice and its silences, and a rotating whoosh on slides and wipes, so you don't edit it.
- Positions come from `useLayout()`, which knows the format and the platform's safe zones. Set the composition size from the chosen format.
- Build from `STORYBOARD.md` and `design.md`, not from memory.

**The shared pieces** (production.md, "Components cheat sheet"):
- `Title`: several entrances, safe for Kurdish
- `EndCard`: the real logo carried in, then the call to action
- `PhotoFill`: a slow push, or the reaction slam and shake
- `PhotoCard`
- `Laptop`/`Phone` with `Shot` and `ShotVideo`
- `Cursor`: a big cursor whose click causes the next thing
- `Stamp`, `Counter`, `Terminal`
- `Emoji`: an animated emoji that pops in like a sticker (`free-emoji.mjs get <name>` first)
- `CutClip`: a talking clip with its pauses cut, from `cut-silence.mjs`
- `Sfx`: skips a missing file instead of failing the render
- the moves in `motion.ts`

**Timing and motion:**
- Time every visual to a word with `wordAt(...)`.
- Fade between scenes that share a look, slide at chapter changes, and carry the eye into any new world with an object on screen.
- Move things the way motion.md says: eases by job, one hero move per shot, titles dead still once they land, varied entrances, 3 to 5 kinds of transition each with a cause.

**While you work:**
- Up to about six short scenes, build them yourself; beyond that, give each subagent two or three scenes and start them all at once (storyboard-and-gates.md), then assemble and check the seams yourself.
- For Remotion itself (an API, an effect, a map, a render flag), open `references/remotion/INDEX.md` and the one file it points to.
- If the person edited code outside the chat, don't overwrite it; assume it was intentional or ask.
- For a HyperFrames build, follow hyperframes.md, "Building a video in HyperFrames" (it starts with the bundled `hyperframes/hyperframes/GUIDE.md`); the voice, captions and music carry across from this pipeline.

### 7. Music and sound

Use real music (music.md), at the mood the style calls for (styles.md), searched by feel and tempo.

- **The quickest is the free library:** `scripts/free-music.mjs preview <moods>` makes one numbered file of the matching public-domain tracks (44 of them) for the person to pick from, and `get <id>` saves it and prints the settings. It works everywhere, client work included.
- **Recorded clicks, pops, dings and errors** come from `scripts/free-sfx.mjs` the same way.
- **For more choice,** use the bundled media-use with the HeyGen CLI: get the person signed in, search a few moods, download a main track plus two alternatives, measure it, set `MUSIC_GAIN`, start it at its strongest section (`hf audio --only sections`), and plan around the track's natural ending.
- **Sound effects only on visible actions,** each with its cause on screen, its peak one frame after the picture, two or three takes of a repeated sound (music.md, "Sound design").

### 8. Review, then get approval to render

- **Review pass** (review.md): run `node scripts/review-check.mjs` (and again on the render) for the measurable faults, render the review sheets (`node scripts/stills.mjs <id> review`), describe each scene's middle frame as a stranger would, name every banned default on screen, and fix every P0 and the P1s worth their time. Write `REVIEW.md`.
- **Look at stills** of every key visual and every scene end (`scripts/stills.mjs`).
- **Check facts** on promos and tutorials: every number, name and step against its source.
- **Preview gate:** show the Studio preview or the review sheets and ask what to change. Render the final MP4 only after the person approves the preview, or when they explicitly ask for the file.
- **Render** with `node scripts/render.mjs` (a new versioned file, mastered and checked on the way out).
- **Measure the audio.** review-check reports LUFS, true peak and how far the music sits under the voice (under 10 dB is a P1; aim for 12 or more); `scripts/check-audio.mjs` gives speech against music at any moment. Deliver the `-master` file render.mjs names.
- **Check frames** from the final MP4 for anything time-sensitive.
- **Open the video** for them.

### 9. Deliver

Report back, from the short form of `REVIEW.md`:
- the file path, length and size, and the cover picture for apps that show one
- what changed, if this is an update
- the creative calls you made, and the storylines you didn't build
- what you measured, what you only looked at, and that you couldn't hear the audio
- the weakest shot, and what you'd change with more time
- the open questions: who's who, music mood, whether to cut length

### Coming back to a video

When the person returns to a project (a wrong price, a 15-second cut, a landscape version, the Kurdish version, next month's offer), read `brief.md`, `design.md`, `STORYBOARD.md` and `REVIEW.md` before changing anything, then follow updates.md: change the earliest file the request touches, keep every approved render, give a new cut its own composition, re-speak only the lines that changed, and run the review on what changed. The interview shrinks to what is new.

## Principles

- **Real over generic.** Their clip, their friend, their actual screens and logo.
- **Story before motion.** One thing to remember, one spine, and three real choices of storyline when the story is open. Good motion around no story is still a weak video.
- **Numbers, not adjectives.** "Premium" and "modern" are where the generated look lives. Write the hex, the px, the ease and the frames, and ban the defaults by name.
- **Tone fits the purpose.** Funny is one option. A farewell, a product launch and a tutorial each need their own tone; don't force jokes where they don't belong.
- **Hook early, one idea per scene.** The point is visible in the first two or three seconds, frame 0 works as a thumbnail, and every scene earns its place.
- **Visuals land on words.** A visual arriving on its word beats any number of extra effects. When asked for "better" or "funnier", sharpen timing and wording before adding volume.
- **Everything has a cause.** Every transition, every sound effect and every move is caused by something on screen. A landed title stays still.
- **Plain words for the audience.** Say it the way the people watching would say it. An everyday comparison beats correct jargon, and the technical terms can sit small on screen. Asked to beat a version they liked, keep what they liked and change what they asked for.
- **One key beat.** The sincere line, the call to action or the takeaway, stated plainly and left room to land.
- **Privacy is a feature.** Their notes contain things other people shouldn't see. The person trusts you to leave those out without being asked.
- **Don't guess about people.** Let them pick the narrator voice by ear, never from their name. Confirm who is who in group clips. Don't invent quotes, feelings or claims the material doesn't support.
- **Honest delivery.** Say what you verified and what you couldn't (audio by ear). If the length grew past what they asked for, say so and name the easiest cut.
