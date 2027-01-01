# CutLab

A CapCut-style video editor by Bangees — free/open-source browser tech only, no server, no watermark.
Live: https://iambangees.github.io/cutlab/

**Core loop:** import video/photo/audio → multi-track timeline (trim, split, duplicate, reorder, zoom, scrub — and minimise it with the button or `T` when you want a bigger stage; Compact/Standard/Roomy heights or drag its grip) → filters, speed, transitions, animated text, stickers, music with waveform + fades → export MP4 (where the browser supports it) or WebM via platform presets.

## Project safety & performance

The Tools tab opens with a safety card. **Preview quality** (Full /
Balanced / Smooth / Saver) lowers only the editing preview's render
size — the browser form of proxy preview — so 4K clips and long
timelines stay fluid on weak phones; exports and cover images always
render at full preset size, and CutLab suggests a quality from your
measured preview frame rate and device memory. A plain-language
**performance read-out** shows preview fps, device memory, cores,
browser storage and timeline size (unknown values are labelled
unknown, never guessed). **Project backup** downloads the whole edit
— timeline plus media — as one `.cutlab.json` file you can keep,
move to another device, or import back later (importing never
overwrites media already on the device). **Crash recovery** keeps a
second autosave copy and offers it back if CutLab ever closes
unexpectedly. Fast export now **streams to device storage (OPFS)**
where available, so long exports never hold the whole file in
memory. New users get a one-minute **guided tour** prompt; it can be
replayed any time from the safety card.

## Speed & time

The Clip tab now bends time. **Speed ramps** slow a clip right down on
the moment and speed it back up: eight curve presets (Hero slow-mo,
Speed up, Ease out, Fast in/out, Slow-mo intro, Beat pulse, Montage
dip) with the resulting duration shown before you tap, plus a
draggable graph and per-point sliders to shape your own. **Reverse**
plays a clip backwards, **Boomerang** plays it forward then back
again, and **Freeze frame** holds the frame at your playhead for as
long as you like. Constant speed runs 0.1x-4x with a fine slider.
Everything combines (a reversed hero slow-mo boomerang works), shows
as a badge on the timeline, and renders in preview, cover picker and
both export engines; fast export even reverses the clip sound.
Slow sections hold source frames longer rather than inventing new
ones, so deep slow-mo looks smoothest from 60fps+ footage.

## Colour grade

The Filters tab now grades like a real editor. Eight **looks**
(Blockbuster, Golden Hour, Tropical Punch, Faded Film, Silver Mono,
Pastel Dream, Night City, Desert Matte) preview on your own frame with
an amount slider, and you can **import .cube LUTs** — stored on the
device, applied to clips and overlays. A live **histogram** (RGB or
brightness, before/after, clipping markers) shows what the grade is
doing. **Auto-enhance** reads the frame and fixes exposure, contrast
and colour cast at Gentle/Balanced/Strong. **Match colour** copies
another clip's brightness and balance onto the selected one when two
takes were shot in different light. Manual control goes deep:
exposure, contrast, saturation, vibrance, temperature, tint, shadows,
highlights and fade, plus **HSL per colour family** (push the greens,
protect the skin). The whole grade bakes into one LUT applied through
WebGL, so preview, cover picker and both export engines match exactly;
apply it to every clip in one tap.

## Audio polish

The Audio tab now polishes sound. **Auto-duck** listens to your clips for
speech (or uses your caption lines) and dips the music under the voice —
Light/Balanced/Strong, with dip and come-back speeds and a lane showing
voice blocks against the music level. **Voice polish** gives each track
seven EQ presets (Voice clear, Warm, Bright, Phone fix, Deep, Clean room —
baked into fast export), a noise gate that cleans the gaps between words,
and loudness normalise to Social/Balanced/Gentle levels with peak
protection. Twelve **sound effects** (whoosh, pop, ding, riser, boom,
shutter…) are generated on-device: tap to hear, plus to drop one at the
playhead. No downloads, no copyright worries.

## Templates

The Media tab opens with **Templates**: Talking Head, Product Ad, Lyrics
Video, Photo Story, Meme / Skit and Business Promo, each with an aspect-true
preview diagram, four colour themes, and its pacing, transitions, styled
placeholder words (plus captions on Talking Head and a generated beat where
it fits) already placed. Every clip is a labelled placeholder slot — the
slot checklist tracks progress and **Replace** swaps your video/photo in
while keeping the slot's length, filter and transition (longer video is
trimmed to the slot; drag its edge to extend). **Save current** turns any of
your own edits into a reusable template: clips become empty slots, text and
pacing stay, music does not. Templates and projects stay on the device.

## Background removal + chroma key

Select a main clip or an overlay and open **Background removal**. **Person
cutout** finds the person and drops the room (MediaPipe selfie segmentation,
on-device; first use asks before downloading a few MB of runtime + a 244 KB
model, then it is cached — video never leaves the phone). **Chroma key** drops
one colour with no download: green/blue screen and white/black wall presets,
pick the exact colour from the preview, tolerance + edge softness + spill
cleanup sliders. Either cutout can float see-through over whatever is
underneath, or sit on a blurred version of the same shot, a flat studio
colour, or one of 6 designed gradient backdrops. Works in preview, cover
picker and both export engines (fast export segments every frame exactly).

## Keyframes

Select an overlay, text or sticker and open **Keyframes**: 12 one-tap animation
presets (Pop in, Zoom in, Slow zoom, Slide from left/right, Rise up, Drop in,
Spin in, Fade in + out, Pulse, Float, Pan across) write real keyframe diamonds
you can then tweak. Or build your own CapCut-style: move the playhead, add a
diamond for Position / Scale / Rotation / Opacity, move the playhead again and
change the value — dragging the overlay on the preview (and the position/size
sliders) auto-keys at the playhead. A diamond strip + curve graph show the
motion, each diamond has a value slider and a curve to the next diamond
(Linear / Smooth / Ease in / Ease out / Back / Bounce), with prev/next diamond
jumps. Diamonds show on the timeline clips, survive split / duplicate /
silence + transcript ripple cuts, and burn into both export engines. The
sample reaction cam now floats on keyframes.

## Motion tracking

Select a text, sticker or overlay and open **Motion tracking** to make it
follow something in the video. Three ways to pick the target: **Tap object**
(tap anything with texture on the preview — a logo, ball or product; no
download, the patch is followed frame by frame on the device), **Face**
(MediaPipe face finder, first use asks before downloading a few MB of runtime
+ a 230 KB model), or **Person** (MediaPipe pose tracker, 5.5 MB model;
follow the head, chest, a hand or the hips). Choose where the follower sits
(on it / above / below / left / right), smoothness, fine nudges, and whether
it grows and shrinks with distance. CutLab scans the clip with a progress bar
and a live marker, then writes the path as ordinary keyframe diamonds — so it
burns into preview, cover and both exports, every diamond stays tweakable,
and undo removes the whole track. If the target is lost for most of the scan,
CutLab says so plainly and changes nothing.

## Auto-reframe

Clip tab → **Auto-reframe**: one video, every format. Aspect cards (9:16 /
16:9 / 1:1 / 4:5) preview each variant and say plainly how much a fill-crop
throws away for that clip (a 16:9 clip into 9:16 keeps about 32%). Three ways
to fit — **Fill crop** (crop follows the subject), **Blur fill** (whole frame
over a blurred copy of itself), **Fit + bars** — and three ways to follow:
**Smart focus** (no download; follows the busiest, most-moving part of the
frame), **Face** (best for talking head) or **Person**, reusing the motion
tracking models behind the same download consent. Scan this clip or all clips,
with smoothness and headroom controls; the crop path is stored as source-frame
keys, so one scan serves every aspect and split/trim slice the keys with the
clip. Manual override: focus sliders, extra zoom, or tap the subject on the
preview (writes a crop key at the playhead). If the subject is lost for most
of the scan, CutLab says so and changes nothing.

## Overlay track / PiP

Media tab → **Add overlay video / photo**: a second layer floats over the main clip
on its own timeline track — reaction cam, duet, split screen, logo bug. 9 layout
presets with diagrams, drag on the preview (snaps to centre/corners) with a corner
resize handle, rounded/square/circle shapes, border width + colours, 7 blend modes,
6 entrance animations, shadow/flip/fit toggles, and volume (muted by default).
Split/Duplicate/Delete, silence/transcript ripple, cover picker and both export
engines all include overlays; the sample project ships a reaction-cam overlay.

## Transcript editing

Tools tab → **Transcript editing**: edit the video like a document. Every caption word
is tappable — tap to jump there, tap another word to select the run between, then cut:
those ranges leave the main track and captions, text and music ripple to match.
The **filler finder** highlights um/uh hesitations by default, with opt-in groups for
discourse fillers (like, you know, I mean) and Pidgin fillers (sha, abi, ehn) plus
repeated words — the risky groups start off because they can carry meaning. Phrase
search with select-all-matches, Gentle/Balanced/Tight cut tightness, a live
words/cuts/seconds-saved preview, and undo that restores video and words together.
Works on generated captions or imported SRT/VTT (approximate timings are labelled,
with Gentle tightness recommended there).

## Auto-captions

Tools tab → **Auto-captions**: Whisper (Tiny ~41 MB / Base ~77 MB, one-time download,
then offline) transcribes all clips, the selected clip, or the audio track entirely
on-device in a worker — audio never leaves the phone. Captions burn into the export
with karaoke word highlighting, all 13 text styles, 4 positions, size and
words-per-caption controls, an editable cue list on a dedicated timeline track, and
SRT/VTT export + import (import needs no download). English works best; Pidgin is
approximated and every word is fixable in the cue list.

## WebCodecs fast export

Export engine picker (Auto / Fast / Realtime): frame-stepped WebCodecs encode via
Mediabunny (MP4 H.264+AAC where supported, else WebM), offline audio mix, progress
with speed multiple, cancel, and automatic realtime fallback with an honest
faster/slower-than-realtime readout. Sound is never dropped to go fast.

## Export presets + cover picker

Export is now "where is it going?": TikTok / Reels / Shorts (1080×1920), YouTube
(1920×1080), WhatsApp (720×1280, small file for Status/data), Feed 4:5, Square and
Project format — each card shows the estimated file size before you render, with
Smaller/Balanced/Best quality and 24/30/60 fps options. If the preset's shape
differs from your project, CutLab warns about the centre-crop and offers one tap to
edit in that shape first. The cover picker gives 6 frame choices plus a scrub slider,
a platform safe-frame guide (where buttons/captions will cover your video), an
optional cover title, and a full-size JPG download. Exports show seconds left, can be
cancelled, and report actual vs estimated size. Choices are remembered.

## Beat markers + snap + auto-cut

Tools tab → **Beat markers**: on-device tempo detection (onset envelope + autocorrelation,
60–180 BPM) puts amber markers on the timeline (tall ticks = bar starts). Spacing presets
(every beat / 2 / bar), waveform with beat ticks, manual tempo + tap tempo + nudge fixes,
snap-to-beat for trimming, dragging and seeking, and **Auto-cut** that splits clips on the
beat (all/selected, min-piece guard, undo). Markers save with the project and follow the
music clip. Best on drum-heavy tracks; sparse music can fool it — the fixes are built in.

## Silence remover

Tools tab → **Silence remover**: analyse a selected video clip/audio or all clips (on-device RMS
detection over decoded audio, zero downloads), Gentle/Balanced/Tight presets plus threshold /
shortest-pause / speech-padding sliders with live recompute, waveform preview with pink cut
regions (tap to seek), time-saved stats and a clickable cut list. Apply splits the clip and
ripples text/music to match (toggleable); undo restores.

## Interface and style library

- **Custom SVG icon system** — hand-drawn inline set (24px grid, 1.8 stroke, rounded caps, `currentColor`) for every UI control. No emoji in the interface; emoji lives only in the sticker content picker.
- **Text style library** — 13 one-tap presets (Bold Caption, Neon Glow, Outline, Shadow Pop, Pill Label, Gradient, Retro, Minimal, Karaoke, News Lower-third, Handwritten, 3D Block, Serif Elegant) with live mini previews, gradient/glow/outline/pill canvas rendering, and 7 font stacks (Inter, Montserrat, Bebas Neue, Playfair Display, Space Grotesk, Caveat via Google Fonts + system fallback offline).
- **Drawn sticker library** — 14 vector shapes (star, heart, bolt, crown, burst, speech, arrow, flame, note, diamond, verified, sparkle, sun, smiley) with 8 colour variants, rendered via Path2D; emoji tab kept.
- **Transitions** — crossfade, zoom, slide, wipe, circle, blur, glitch (RGB-split style), flash. **Clip effects** — Ken Burns zoom, shake, pulse, drift pan; 0.5× slow-mo.
- **Filters** — 10 presets with live thumbnail previews on the selected clip + brightness/contrast/saturation/blur/vignette sliders.
- **Polish** — keyboard shortcuts (Space, S split, D duplicate, Delete, arrows seek, Ctrl+Z/Y), tooltips, focus rings, icon toasts, empty states, boot shimmer, reduced-motion support.

- Canvas compositor preview; sample project with generated gradient clips + WebAudio beat loop demos instantly.
- Projects + media autosave in IndexedDB; undo/redo; aspect ratios 9:16 / 16:9 / 1:1 / 4:5.
- Export mixes music + clip audio via WebAudio into the recording.

**Honest limits:** realtime export takes as long as the video (fast export where supported); format depends on browser; large 4K clips may struggle on low-RAM phones; single main video track (text/sticker + audio tracks separate); Google Fonts need network first load, system fallbacks after.

## Run locally

```bash
python3 -m http.server -d site 8080
# open http://localhost:8080
```

## Tests

```bash
node test-unit.js
node test-browser.js
```

## Attribution

Fast export uses [Mediabunny](https://mediabunny.dev/) (see
`site/LICENSE-mediabunny.txt`); person cutout uses MediaPipe selfie
segmentation and auto-captions use Whisper, both running on-device.
