# Review

You wrote the timeline, so you know what happens. The viewer sees it once, at full speed, often on a phone. Review is how you see the video the way they will: as a harsh motion director, not a proud author. The stills and audio checks in production.md catch what is broken; this pass catches what is weak. Run it on every new video, and on any edit that changes timing or layout, before showing the preview or rendering.

Adapted from HeyGen's HyperFrames `review.md` and its `check` warnings (Apache-2.0, adopted 2026-11-17). HyperFrames measures these with `hyperframes check` and `snapshot --review`; in Remotion you measure them from `voice.json` and the stills below.

## 1. Measure, then look

1. **The numbers.** `node scripts/review-check.mjs` measures most of these from `story.json`, `voice.json` and the code, and `node scripts/review-check.mjs out/<file>.mp4` adds the rendered file (`render.mjs` runs it for you; on a HyperFrames render you run it, and it reads the size from the file and skips the story, voice and caption checks). It writes `out/review-check.md`. Go through what it can't measure by hand. A hit is a question, not a rule: fix it, or keep it on purpose and say why in `REVIEW.md`.

   | Check | Fails when | Measured by review-check |
   | --- | --- | --- |
   | Line unread | a line meant to be read is on screen for less than 0.5 s + 0.3 s a word (the last line: under 2 s) | the ending's hold; titles by hand |
   | Dead stretch | more than 3 s with nothing new on screen, or 4 s with nothing but the captions changing | on the render (frozen picture, measured with the captions and above them) |
   | Text too small | text meant to be read under 2.6% of the frame's short side (28 px at 1080 wide), or of the width on a landscape video (50 px at 1920) | every literal `fontSize` in the code and every size default of a component |
   | Stripes in a gradient | 5 or more bands side by side, each 60 px or wider at 1080, in nine frames compressed the way the apps compress an upload (x264 crf 23) | the rendered file |
   | Screen too small to read | a page in a `<Laptop>` or `<Phone>` whose 16 px text ends up under that floor, after a zoom written as a number | the frame's `width` and any `scale` around it |
   | Empty first frame | frame 0 is black, empty or only a logo; it is the thumbnail on social players | on the render: under 1% of the frame differs clearly from the background, or nothing there stands out strongly (one bold number or word on a flat background passes; a logo alone by eye) |
   | Floating in a void | at a scene's start or middle, the picture above the captions is empty, or everything in it sits in under 30% of the frame (the hero should fill 40%) | on the render, every scene's start and middle (the last scene is let off: an end card is compact) |
   | Silent film | a video over 15 s that tells something has no music or sound (unless the person asked for silence) | on the render (no audio, silence, loudness) |
   | Narrator not heard | in a narrated video, the lines aren't at least 3 dB louder than the gaps between them: a scene without `<Narration>` plays no voice, and the loudness still passes on the music alone | on the render (a P0) |
   | Off the safe area | words outside the platform's safe band (styles.md, "Vertical safe zones") | a `top` under y 1330 on Reels, or a `captionTop` whose second line ends under it; the rest on the phone sheet |
   | Captions too fast | a scene's captions run over 20 characters a second, spaces counted (Netflix's limit for adults; 17 for children) | from `story.json` and the voice's timings |
   | Flashing | more than 3 flashes in any second (WCAG 2.3.1): a white flash, slams and stamps repeated fast, quick cuts between bright and dark | on the render, over the whole frame: a reason to look, not a certificate |
   | Colour shift | the file isn't BT.709 in the video range, so players and YouTube shift its colours (a brand colour by about 10 levels) | on the render (the file's colour tags) |
   | Stale or draft voice | `voice.json` older than the words, or still draft timings | yes |
   | Script tells | scenes over 26 words, "Introducing" first, the banned words, words stretched over 1 s (a number is allowed the time it takes to say it: "310" is four words) | yes |
   | Render faults | `Math.random()`, CSS animations, `staticFile` paths that don't exist, scenes still placeholders | yes |

2. **The review sheets.** `node scripts/stills.mjs <CompositionId> review` renders every scene just after it starts (the first scene at frame 0, the cover frame the apps show) and at its middle, every seam (just before the transition, its middle, just after), and tiles them into `out/stills/review/scenes.png`, `seams.png` and `phone.png` (the middles at 360 px wide, the size a phone shows them). Open all three. `legend.txt` says which file is which moment. On HyperFrames the snapshots can't take variables, so to test the longest and the empty text, make a short draft render with `--variables-file` (`hf render --quality draft --variables-file <long.json> -o out/test-long.mp4`) and look at its frames.
3. **Motion between the frames.** For the hero move and the payoff, render 6 to 8 stills across the move (`node scripts/stills.mjs <id> 412 416 420 ...`), or a word spec on each side of it.
4. **The rendered file.** review-check reports integrated loudness, true peak, the silences, a narrator nobody hears and music less than 10 dB under the voice; `scripts/check-audio.mjs` gives speech against music at any moment; render.mjs masters every final render (`scripts/master-audio.mjs`). You can't hear it; say so.

Trust the numbers over your eye where they disagree: a clipped label or a 0.6 s line looks fine on a contact sheet.

## 2. What to look for

First describe each scene's middle frame in one sentence, as a stranger would, naming every object. An object you would have to explain ("those bars are mirrors") is a P0. Then read the frames in order: do they tell a story a stranger can follow, each one causing the next? Compare each with its row in `STORYBOARD.md`; what doesn't match is a note. Then name every default the frames show (storyboard-and-gates.md, "Banned by default", or one not on that list yet), add each to the Never line of `design.md`, and fix them before anything else.

Then go through the sheets once per question:

| Question | What it catches |
| --- | --- |
| Does it read as what it is? | a shape that reads as another object, a material that reads as plastic, a product screen that reads as a mockup, a face or mascot that reads wrong |
| Does the subject stand out? | subject and background too close in brightness, two focal points in one frame, the eye with nowhere to go |
| Framing and contact | crops, text at the edge or under the platform's buttons, collisions at a seam, things floating that should touch |
| Timing for a first-time viewer | a read shorter than its words, something that pops on with no move, a jump at a seam, everything moving at once on one curve |
| Tells | the items in story-and-comedy.md, "Tells of a generated video", and motion.md, "Moves that look generated" |
| The pictures alone | with the words covered, do the frames still tell the story? |
| The phone sheet | can every line meant to be read be read at 360 px wide? |

## 3. Notes and fixes

Write each problem as one line: `t=4.2s · where · problem → exact change · what stays`. Rank them:

- **P0** breaks the read or the brief: unreadable, wrong, broken, private data showing, a tell in the hero shot.
- **P1** weakens the video: a dead stretch, a soft payoff, a seam that jumps.
- **P2** polish.

Fix every P0 and the P1s worth their time: text first, then timing, then detail. Then render stills of only what you changed, once. Do a second pass only when a P0 is still open. Never score the video out of 10: a score finds nothing to fix. When a fix doesn't hold, render the frames on either side of the problem, list every difference, and change only the line that causes it. A video that feels busy: remove a third of the motion and keep the moves that lead the eye.

**A fresh pair of eyes:** when there is time, give a subagent only `STORYBOARD.md` and the three sheets and ask for P0 and P1 lines in the format above; keep the editing to yourself. Commit or copy the project before you fix, so a fix that makes things worse can be rolled back.

## 4. The delivery note

Write `REVIEW.md` in the project root and put its short form in the delivery message (SKILL.md, step 9):

- the creative calls you made, and the storylines you didn't build;
- what you measured and what you only looked at; what nobody checked (the sound was measured, not heard);
- the weakest shot, and what you would change with more time;
- warnings you kept on purpose, and why;
- where it will be posted and that its limits passed (length, size, frame rate), with the cover picture to upload for TikTok and Reels.

The next session reads it before changing anything.
