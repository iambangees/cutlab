# CutLab Roadmap — from good to hardcore

Owner directive (2026-12-16): improve CutLab every day until it feels built by hardcore devs;
make editing *easy*. Learn from the leaders, use what's on the web, stay honest about browser limits.

Current state (v2): canvas compositor, multi-track timeline (1 video + text/sticker + audio),
trim/split/duplicate/reorder, 10 filters, 9 transitions, clip effects, 13 text presets, drawn
stickers, waveform music + fades, aspects, IndexedDB projects, undo/redo, realtime export
(MediaRecorder MP4/WebM), 63 custom SVG icons, zero emoji UI.

---

## 1. What makes editing hard for beginners (evidence)

1. **Blank timeline paralysis.** Pro tools (Premiere/DaVinci) expose hundreds of features;
   beginners need ~15% of them. The interface intimidates before the first cut.
2. **Finding the moment.** Scrubbing waveforms frame-by-frame to find "um", a pause, or the
   good take is the slowest part of talking-head editing. Descript's whole pitch is deleting
   this hunt: edit the transcript, the video follows.
3. **Captions are mandatory but tedious.** Most social video is watched muted; manual
   captioning is hours. Every leader (CapCut, VEED, Kapwing, Clipchamp) leads with auto-captions.
4. **Rhythm.** Cutting on the beat / pacing shots is craft beginners can't see. CapCut Auto Cut
   + beat markers turn rhythm into snapping points.
5. **Design taste gap.** Fonts, colours, lower-thirds, intros: beginners produce "busy, says
   nothing" videos. Templates (CapCut/Canva) lend taste: prebuilt pacing, text, transitions.
6. **Audio is invisible.** Levels, noise, music ducking, silence — beginners can't see sound.
   Waveforms, auto-ducking, noise cleanup (Clipchamp/Descript Studio Sound) make it visible/automatic.
7. **Reframing.** One video, four aspect ratios; manual re-crop per platform is repetitive.
   Canva resize / CapCut auto-reframe / Kapwing repurposing solve it.
8. **Export fear.** Codecs, bitrates, "why is it blurry / huge / wrong format" — leaders hide
   this behind presets (TikTok/Reels/YouTube) and watermark-free 1080p (Clipchamp's wedge).
9. **Performance pain.** 4K on a weak phone, realtime export, tab must stay open. Proxies
   (CapCut/Premiere) and faster-than-realtime encode are the fixes.
10. **Compositing concepts.** Masks, chroma, keyframes, blend modes are powerful but abstract.
    Leaders wrap them as one-tap: background removal, motion tracking, animation presets.

## 2. How the leaders solve each (steal the pattern, not the code)

| Leader | Signature ease move | CutLab translation |
|---|---|---|
| **CapCut** | Auto captions, Auto Cut to beat, templates, background removal, keyframes+graphs, beat markers, speed ramp | Captions (Whisper), beat snap, template projects, MediaPipe cutout, keyframe editor |
| **Descript** | Text-based editing, filler/silence removal, Edit for Clarity, Studio Sound | Transcript panel (delete words = cut), silence/filler remover, noise gate/EQ presets |
| **VEED / Kapwing** | Subtitles first, translation, resize/repurpose, brand kit | Caption styles + SRT export, one-tap aspect variants, brand colours/logo saved |
| **Clipchamp** | Free 1080p no watermark, silence removal + captions free, stock | Our wedge already: free, no watermark, no account — say it louder; export presets |
| **Canva** | Template scenes, drag-drop design language, magic resize | Scene-based template starter projects, design-first panels |
| **Runway** | AI rotoscope/inpaint/motion brush (server GPU) | Only the browser-feasible subset: person cutout (MediaPipe), NOT generative inpaint |
| **Premiere/DaVinci** | Proxies, scopes, colour wheels, multicam, nested sequences | Proxy preview mode, histogram, colour wheels-lite; skip multicam |
| **OpenShot/Shotcut** | Unlimited tracks, keyframes on everything, LUTs, proxies (GPL desktop) | Overlay track, keyframes, LUT (.cube) import — concepts, own code |
| **LosslessCut** | Stream-copy trim, silence/scene detection, instant | Scene/silence detection markers; lossless trim only via Mediabunny transmux |

## 3. Resources / libraries (licence · size · browser feasibility)

| Resource | Licence | Size | Verdict |
|---|---|---|---|
| **WebCodecs** (built-in) | — | 0 | ✅ Faster-than-realtime HW encode (Chrome/Edge 94+, Safari 16.4+ video, Firefox 130+ desktop; FF Android lacks it). Needs muxer + feature-detect + MediaRecorder fallback. |
| **Mediabunny** | MPL-2.0 | ~17KB gz write MP4, ~70KB all | ✅ The muxer/demuxer. Tree-shakable, zero deps. Also enables frame-accurate decode + thumbnails + transmux. |
| **ffmpeg.wasm** | MIT wrapper, core GPL (x264) | ~30MB core | ⚠️ Fallback only. CPU-only, 2GB ceiling, MT needs COOP/COEP (GitHub Pages can't set headers → single-thread). Avoid as primary. |
| **Transformers.js + Whisper** | Apache-2.0 / MIT | tiny q8 ~39–43MB, base ~77MB, small ~249MB | ✅ Auto-captions in worker; `_timestamped` models for word timing. Cache after first download; warn on data cost (Nigerian users!). PocketMind already proved this stack on owner's phone. |
| **MediaPipe Tasks Vision** | Apache-2.0 | runtime ~3–5MB, selfie model ~244KB | ✅ Person cutout/background blur/replace. Multiclass 16MB optional. CPU delegate lesson from SeeForMe: verify, don't trust GPU silently. |
| **wavesurfer.js** | BSD-3 | ~50KB | ◐ Regions/timeline plugins nice; we already draw waveforms — adopt only if regions save time. |
| **Konva / Fabric.js** | MIT | 55KB / 92KB gz | ◐ On-canvas object editing (drag/resize/rotate handles). Our canvas is custom; Konva could power overlay manipulation layer. Evaluate Day 8. |
| **Remotion** | Source-available (free ≤3-person orgs) | large | ❌ Not open source, React/server render model. Learn from its data model only. |
| **Beat detection** | own code | ~0 | ✅ Spectral-flux onsets + autocorrelation tempo in a worker; runs ≫realtime on Float32Array. No dependency needed. |
| **Silence detection** | own code | ~0 | ✅ RMS threshold over decoded audio; trivial and high-impact (Descript/Clipchamp pattern). |
| **OPFS** (built-in) | — | 0 | ✅ Stream export to disk for long videos instead of RAM blob. |
| **Google Fonts** | OFL | per-font | ✅ Already in; add caption-favourite fonts (Archivo Black, Anton). |

Browser limits to state honestly: no generative inpaint/upscale/voice-clone; Whisper small is
slow on 4GB phones; WebCodecs codec support varies per device (always `isConfigSupported`);
4K compositing will crawl on low-end Android; iOS Safari audio-encode gaps; storage quotas.

## 4. Daily sprint plan (14 days, each shippable in one session)

Ordered by user-impact ÷ effort. Every sprint: feature + tests + screenshot + live verify.

- **Day 1 — Silence remover + filler-lite.** Detect silences (RMS), one-tap "Remove silences"
  with threshold/gap sliders, preview cuts on timeline, apply as splits. *Descript/Clipchamp's
  biggest beginner win, zero downloads.*
  ✅ **Done 2026-12-16.** Tools tab: selected clip/audio or all clips, Gentle/Balanced/Tight
  presets + threshold/min-pause/padding sliders (live recompute), waveform with pink cut
  regions (tap to seek), stats + clickable cut list, ripple text/music to match, undo restores.
  Filler-word removal needs a transcript — lands with Day 6 as planned.
- **Day 2 — Beat markers + snap-to-beat.** Spectral-flux onset/tempo analysis of music track,
  markers on timeline, clip edges snap to beats, "Auto-cut to beat" splits main clip on beats.
  ✅ **Done 2026-12-16.** Tools tab: energy-flux onset envelope + autocorrelation tempo
  (60–180 BPM, anti-octave prior) + phase search + per-beat refinement, all on-device.
  Amber timeline markers (tall = bar), every-beat/2/bar spacing, waveform with beat ticks,
  manual tempo slider + tap tempo + ±250ms nudge + reset-to-detected, snap for clip-edge
  trim / text & music dragging / ruler seeking, auto-cut (all/selected clip, min-piece
  0.25/0.5/1s, keep-transitions option, cut-count preview, undo). Markers persist in the
  project and follow the music clip. Verified: sample 112 BPM loop detected at 112,
  97/97 unit + 50/50 browser.
- **Day 3 — Export presets + quality honesty.** TikTok/Reels/Shorts/YouTube/WhatsApp presets
  (aspect+res+bitrate), estimated file size, cover-frame picker (export JPG thumbnail).
  ✅ **Done 2026-12-17.** Export modal: 8 preset cards (TikTok/Reels/Shorts 1080×1920,
  YouTube 1920×1080, WhatsApp 720×1280 small-file, Feed 4:5, Square, Project format) each
  with live estimated MB; Smaller/Balanced/Best quality + 24/30/60 fps; summary stats
  (dims, estimate, format, target Mbps) with honest notes (realtime render, VBR variance,
  WhatsApp >16MB warning, 60fps source warning); centre-crop warning + one-tap
  "Edit in <aspect>" when preset and project aspects differ; cover picker (6 frame
  thumbnails + scrub slider, platform safe-frame guide overlay, optional title with
  top/centre/bottom placement, full-size JPG download); export progress with seconds
  left + cancel; actual-vs-estimated size on completion; preset-named files; choices
  remembered. Verified: 115/115 unit + 68/68 browser (incl. real WhatsApp-preset export,
  cancel, cover JPG at 1080×1920, no-emoji modal scan, 360px no overflow).
- **Day 4 — WebCodecs fast export (Mediabunny).** Frame-stepped render → VideoEncoder →
  MP4 mux, progress + cancel, MediaRecorder fallback, A/B speed readout. *Kills realtime wait.*
  ✅ **Done 2026-12-18.** Export engine picker (Auto/Fast/Realtime, remembered) with a live
  capability probe at the chosen preset size; codec ladder MP4 (H.264+AAC) → WebM (VP8/VP9+Opus,
  VP8 first — software VP9 can be slower than realtime), never dropping sound to go fast.
  Frame-stepped compositor with exact source-frame seeks (incl. transition partner), keyframes
  at every cut, offline audio mix (music offset/fades/volume + clip audio trim/speed/volume,
  undecodable sources counted and reported), progress with speed multiple + ETA, cancel,
  automatic realtime fallback with a plain note, and an honest A/B readout (rendered in Xs,
  Nx faster/slower than realtime, advice when fast loses). Mediabunny 1.66.8 vendored
  (MPL-2.0, licence shipped), lazy-loaded on first fast export (~200 KB gz, then SW-cached),
  not precached. Bonus fixes found by tests: identity canvas filter skipped (8.2s→0.2s raster
  on 60 frames in sandbox), cover-capture queue drained/blocked during export (was resizing
  the canvas mid-export), stale cover-strip task double-thumbnail, toBlob stall fallback.
  Verified: 127/127 unit + 75/75 browser (real fast export WebM VP8+Opus in headless Chromium —
  no AAC there; MP4 path needs owner's phone proof, where hardware H.264+AAC is expected).
  Sandbox software encode measured slower than realtime on a 2s clip (0.45x); the UI says so
  plainly rather than promising speed it did not deliver.
- **Day 5 — Auto-captions v1.** Whisper tiny/base in worker (explicit download consent + size),
  word timestamps → caption track with our 13 text presets, karaoke highlight, SRT/VTT export.
  ✅ **Done 2026-12-19.** Tools tab (top card): scope All clips / Selected / Audio track,
  Tiny (~41 MB) or Base (~77 MB) English Whisper via Transformers.js in a module worker —
  explicit size + one-time-download consent, progress bar, cached-model detection, audio
  never leaves the device, SW now preserves the transformers cache. Timeline audio is
  assembled at 16 kHz speed-aware + peak-normalised; word timestamps requested first with
  honest segment fallback (words spread by length, labelled Approx vs Word timing).
  Captions render in the compositor (burned into export) with all 13 text styles,
  4 positions, size + words-per-caption sliders (live regroup), karaoke highlight,
  background pill toggle, dedicated Captions timeline track (tap cue to seek/edit),
  editable cue list, ±0.1s shift, delete/clear (undoable), SRT/VTT export AND import
  (no-download path). Sample project ships demo captions. Verified: 148/148 unit +
  92/92 browser (transcript apply, edit, regroup, import, SRT/VTT content, no-emoji
  caption-card scan, 360px no overflow, real export with captions burned in).
  Model download itself not run in sandbox (no CDN) — owner's first Generate on a
  talking clip is the live proof; English best, Pidgin approximated.
- **Day 6 — Transcript editing.** Caption words as editable transcript; delete words = cut
  clip ranges; filler-word finder (um/uh/erm + Pidgin fillers) one-tap remove.
  ✅ **Done 2026-12-20.** Tools tab (new Transcript editing card under Auto-captions):
  every caption word tappable (tap = seek + start selection, tap again = select the run,
  Shift-tap extends, Ctrl-tap toggles single words), active word follows playback,
  filler finder with risk-grouped toggles — hesitations (um/uh/erm…) on by default,
  discourse (like/you know/I mean/sort of…) and Pidgin (sha/abi/ehn/ahn/eh/ah) opt-in
  because they can carry meaning, plus repeated-word flagging — one-tap Select fillers,
  phrase search with select-all-matches, Gentle/Balanced/Tight cut tightness
  (keep-pad +60/+20/−30ms), live preview (words, cuts, seconds saved, new duration,
  honest note when selection sits outside the clips or timings are approximate),
  cut ripples captions (cut words leave the text), text, music and beat markers,
  sliver keeps dropped instead of becoming micro-clips, whole-video guard, undo
  restores video + words. Works on Whisper captions or imported SRT/VTT.
  Verified: 176/176 unit + 110/110 browser (filler highlight incl. Pidgin toggle,
  select-fillers cut removed exactly 0.72s and split clips, captions followed,
  undo restored, search/select-matches, tap-tap range, tightness, no-emoji
  transcript-card scan, 360px no overflow, real export still green).
- **Day 7 — Overlay track (PiP).** Second video/image track, drag/resize on preview, rounded
  corners, border, blend modes. *Unlocks reaction/duet/green-screen layouts.*
  ✅ **Done 2026-12-21.** Media tab: add overlay video/photo (real source ratio read before
  it lands, sound muted by default so no double-audio surprise) onto its own timeline track
  (drag to move, edge handles trim start/length, Split/Duplicate/Delete work on it).
  9 layout presets with diagrams (reaction corners, circle cam, top cam, split left/right,
  bottom banner, full screen, logo bug), drag on the preview with centre/corner snapping +
  pink corner resize handle (selection outline is preview-only, never burned into export),
  shapes (rounded/square/circle), size/position/corner-radius/rotation/opacity sliders,
  border width + 7 swatches + custom colour, 7 blend modes (screen/multiply explained),
  6 entrance animations, shadow/flip/fit-whole-frame toggles, start/length/volume controls.
  Sample project ships a reaction-cam overlay. Playback, realtime + fast export (exact-frame
  seek + offline audio mix at overlay volume), cover picker, and silence/transcript ripple
  all include overlays. Verified: 192/192 unit + 121/121 browser (layout/blend apply, overlay
  paints over main clip pixel-checked, preview drag moves it, real video import muted with
  true ratio, split/delete, no-emoji overlay-props scan, 360px no overflow, real export
  with overlay present still green).
- **Day 8 — Keyframes.** Position/scale/rotation/opacity keyframes for overlays+text with
  easing curves + graph-lite; animation presets (pop-in, slide, zoom) as keyframe bundles.
  ✅ **Done 2026-12-22.** Keyframes panel in overlay + text/sticker props: 12 animation
  presets with motion diagrams (pop/zoom/slow-zoom/slide L+R/rise/drop/spin/fade/pulse/
  float/pan) that write real diamonds, Position/Scale/Rotation/Opacity groups, diamond
  strip (tap to seek) + sampled curve graph with playhead line, add-diamond at playhead,
  per-diamond value sliders + 6 easing curves (linear/smooth/in/out/back/bounce) shaping
  the segment to the next diamond, prev/next jumps, delete/clear (undoable). Auto-key:
  dragging/resizing the overlay on the preview and position/size/rotation/opacity sliders
  write diamonds at the playhead when that property is keyframed; sliders show the
  playhead value. Diamonds render on timeline clips; split slices them with sampled
  boundary values, duplicate deep-copies, silence/transcript ripple remaps them, head-trim
  keeps them aligned to content; both export engines + cover include them. Sample
  reaction cam floats. Verified: 223/223 unit + 138/138 browser (preset diamonds, add/
  ease/delete diamond, auto-key drag with base untouched, text slide preset, opacity
  keyframe pixel-proven in compositor, no-emoji panel scan, 360px no overflow, real
  export with keyframes still green).
- **Day 9 — Background removal + chroma.** MediaPipe selfie cutout (blur/replace/transparent),
  chroma key with colour picker + spill control for green-screen clips.
  ✅ **Done 2026-12-23.** Background removal panel on main clips AND overlays:
  Person cutout (MediaPipe selfie segmentation, explicit download consent —
  a few MB runtime + 244 KB model, cached, frames never leave the device;
  GPU delegate with CPU fallback, edge tightness/feather sliders, invert)
  and Chroma key with zero download (green/blue/white/black presets,
  pick-from-preview eyedropper, tolerance/edge-softness/spill-cleanup
  sliders, Cb/Cr keying so shaded screens still key). Replacement:
  see-through (cutout floats, rectangle/border dropped on overlays),
  blurred same-shot, flat colour, or 6 designed gradient backdrops.
  Keying capped at 720px wide for phone realtime; preview, cover and both
  export engines include it (fast export segments every frame exactly).
  Verified: 243/243 unit + 150/150 browser (synthetic green-screen image
  imported as overlay: subject kept/green gone pixel-checked, gradient
  backdrop pixel-checked, person-mask compositing pixel-checked with a
  synthetic mask, consent gate with no auto-download, no-emoji panel scan,
  360px no overflow, real export still green). MediaPipe model download
  itself not run in sandbox (no CDN) — owner's first Download tap on a
  selfie clip is the live proof, same as Whisper Day 5.
- **Day 10 — Templates.** 6 starter projects (Talking Head, Product Ad, Lyrics, Photo Story,
  Meme, Business Promo) with placeholder slots — tap, swap media, export. *Canva/CapCut taste-lending.*
  ✅ **Done 2026-12-24.** Media tab: 6 template cards with aspect-true preview diagrams
  (slot bars = pacing), 4 colour themes (Signature/Ocean/Sunset/Mint) that recolour
  placeholders + accent text, meta line (aspect · seconds · slots · beat). Using one
  builds a real project — pacing, transitions, effects, styled placeholder words,
  stickers, Talking Head captions, generated beat where it fits — with every clip a
  labelled placeholder slot (preview + timeline show the slot name, dashed outline).
  Slot checklist with progress bar: Replace swaps your video/photo in keeping the
  slot's length/filter/transition (longer video trimmed to slot, edge-drag extends;
  shorter shortens; photos hold), re-swap anytime, Clip tab banner does the same.
  Save-current-as-template turns any edit into a reusable recipe (clips become empty
  slots, text/captions/pacing kept, music dropped) stored on-device, use/delete list.
  Previous project stays under Projects; undo restores. Verified: 256/256 unit +
  164/164 browser (picker/themes, product-ad load + beat, real slot file swap with
  pacing kept, progress, save + reuse own template, talking-head captions, no-emoji
  templates scan, 360px no overflow, real export still green).
- **Day 11 — Audio polish.** Auto-duck music under voice, loudness normalise, noise gate,
  voice EQ presets, sound-effect mini-library (generated whoosh/pop/click via WebAudio).
  ✅ **Done 2026-12-25.** Audio tab: auto-duck analyses clip voice (RMS speech ranges,
  caption-line fallback labelled as such), Light/Balanced/Strong dip + dip/come-back
  speed sliders, duck-lane canvas (pink voice blocks, amber music level), SFX never
  ducked, sample project demos it under its caption lines. Voice polish per track:
  7 EQ presets (Original/Voice clear/Warm/Bright/Phone fix/Deep/Clean room — biquad
  chain baked into fast export, preview/realtime play original tone, labelled),
  noise gate with analysed 50ms envelope + threshold slider (soft knee, heard in
  preview and both exports), loudness normalise to Social −14/Balanced −16/Gentle
  −19 dB gated-RMS with peak protection and before/after label. 12 generated sound
  effects (whoosh/swipe/pop/click/ding/success/riser/boom/shutter/sparkle/error/
  drum) synthesised on-device — tap to hear, plus to drop at the playhead as a
  normal audio clip. Duck/normalise/gate ride one sampled gain curve in the fast
  mix and element volume in preview/realtime. Verified: 273/273 unit + 176/176
  browser (duck map from captions, strong preset, EQ/gate/normalise on target,
  SFX added at playhead + real WAV render, no-emoji audio scan, 360px no overflow,
  real export still green).
- **Day 12 — Colour.** LUT (.cube) import + 8 built-in looks, HSL sliders, histogram,
  auto-enhance (histogram stretch), match-colour between clips (mean/std transfer).
  ✅ **Done 2026-12-26.** Filters tab colour grade: 8 looks (Blockbuster/Golden Hour/
  Tropical Punch/Faded Film/Silver Mono/Pastel Dream/Night City/Desert Matte) previewed
  on the clip's own frame + amount slider, .cube 3D LUT import (parse/validate, capped
  33^3, stored on-device in IndexedDB, apply/delete list, missing-LUT warning), live
  RGB/brightness histogram with before/after + clipping markers + stats, auto-enhance
  (histogram stretch + exposure + gray-world cast fix, Gentle/Balanced/Strong, labelled
  what it did), match-colour to any other clip (Reinhard mean/std, amount slider),
  9 adjust sliders (exposure/contrast/saturation/vibrance/temperature/tint/shadows/
  highlights/fade), HSL for 8 colour families (hue/saturation/lightness, grey-safe),
  apply-grade-to-all + reset, overlay look picker. Whole grade bakes into one 33^3 LUT
  applied via WebGL atlas (CPU fallback capped 720px), so preview/cover/both exports
  match; sample Sunset clip demos Golden Hour. Verified: 295/295 unit + 194/194 browser
  (look pixel-desaturation proof, histogram painted, auto/match on real frames, .cube
  file-chooser import, apply-all/reset, overlay look, no-emoji colour scan, 360px no
  overflow, real export with grade still green).
- **Day 13 — Speed ramp + reverse + freeze.** Curve-based speed (slow-mo sections), reverse
  clip, freeze frame, boomerang loop. Frame interpolation explicitly out of scope.
  ✅ **Done 2026-12-27.** Clip tab Speed studio: constant 0.1–4× (7 chips + fine slider),
  8 ramp presets with curve diagrams + resulting duration (Hero slow-mo, Speed up, Ease out,
  Fast in/out, Slow-mo intro, Beat pulse, Montage dip), draggable log-scale graph with
  playhead line, per-point speed/position sliders, add-point-at-playhead (max 8), reverse,
  boomerang and freeze-frame (captures playhead frame, 0.5–10s hold) — all combinable,
  timeline badges, source/timeline/average/speed-at-playhead readouts, copy-setup-to-all,
  reset. One exact time map (piecewise-linear speed over pass progress, analytic integral +
  inverse) drives preview, cover and both exports; split/trim/silence/transcript/beat-cut/
  duck/captions/template-swap all map through it (freeze/boomerang excluded from source-range
  cuts with plain notes, never silently mangled). Fast export reverses clip audio and rides
  the ramp rate curve; preview/realtime step backwards muted (browsers cannot play negative
  rates), labelled in UI. Verified: 326/326 unit + 209/209 browser (hero midpoint 0.25×,
  custom point, boomerang doubles, freeze pixel-identical frame, reversed-audio energy order
  in the mix, real reverse+boomerang fast export 2.42s, no-emoji speed scan, 360px no
  overflow).
- **Day 14 — Hardening + delight.** Proxy preview for 4K, OPFS streaming export, project
  export/import file, crash recovery, onboarding tour, performance budget audit.
  ✅ **Done 2026-12-28.** Tools tab opens with Project safety & performance: preview
  quality Full/Balanced/Smooth/Saver (proxy-style render sizes, export/cover always
  full size) with a suggestion from measured preview fps + device memory, live fps
  meter, plain-language performance budget (fps/memory/cores/storage/timeline,
  unknowns labelled unknown), project backup file (.cutlab.json, timeline + media
  inside, validated import with fresh ids so nothing on-device is overwritten,
  missing-media warnings), crash recovery (second autosave copy + clean-shutdown
  flag, restore banner on unclean exit, undoable), 7-step guided tour with
  spotlight (prompt for new users, replayable, skip/Escape), and fast export
  streaming to OPFS device storage where available (chunked StreamTarget, low
  memory, in-memory fallback plainly labelled). Verified: 354/354 unit + 226/226
  browser (tour flow, smooth 360px preview + fps measured, backup build/validate,
  recovery banner + restore, import id remap + undo, OPFS-streamed fast export,
  no-emoji health/tour scan, 360px no overflow).

- **Day 15 — Motion tracking.** MediaPipe pose/face anchor so stickers/text follow a face
  or person through the clip.
  📌 **Picked by owner 2026-12-28** over auto-reframe; scheduled 2026-12-29.
  ✅ **Done 2026-12-29.** Motion tracking panel on text/sticker/overlay props, three
  engines writing ordinary keyframe diamonds (preview/cover/both exports follow, every
  diamond tweakable, undo removes the track): Tap object (zero-download normalised
  cross-correlation patch tracking on downscaled grey frames — tap anything with texture,
  target-size slider, auto-widens a too-plain patch, velocity prediction, search widens
  while lost, template only refreshes on strong matches), Face (MediaPipe BlazeFace,
  explicit consent, ~230 KB model) and Person (MediaPipe Pose Landmarker lite, 5.5 MB,
  head/chest/left hand/right hand/hips anchors, stays with the person it started on).
  Placement on/above/below/left/right scaled by anchor size, smoothness + nudge sliders,
  grow/shrink-with-distance scale keyframes, scan progress with live anchor marker +
  cancel, honest seen-in-% report, plain failure with nothing changed when the target is
  lost most of the scan, clear-tracking button. Verified: 388/388 unit + 239/239 browser
  (synthetic moving target tracked end to end x .32→.77, 21 diamonds, 100% found,
  undo/redo/clear, consent gates with no auto-download, no-emoji tracking scan, 360px
  no overflow, real export with tracked sticker green). Face/person model downloads
  not run in sandbox (no CDN) — owner's first Download tap on a selfie clip is the
  live proof, same as Days 5/9.

Backlog after Day 15: **Day 16 next — auto-reframe (face-aware crop)** unless owner
redirects; then TTS voiceover (Kokoro from PocketMind), screen recording,
multicam-lite, collaboration links, stock library (Pexels API needs key —
owner decision), AI B-roll (server — out).

- **Day 16 — Auto-reframe.** Face/person-aware crop 9:16/16:9/1:1/4:5,
  manual override, preview variants.
  ✅ **Done 2026-12-30.** Clip tab Auto-reframe panel: aspect variant cards
  with per-clip crop-loss honesty (16:9 into 9:16 keeps ~32%), three fit
  modes (Fill crop following the subject / Blur fill whole-frame over a
  blurred copy / Fit + bars), three follow engines — Smart focus
  (zero-download saliency+motion centroid, honest that it does not know
  faces), Face and Person reusing the Day 15 MediaPipe models behind the
  same consent download, headroom slider for face/person. Scan this clip
  or all clips with progress + cancel; crop path stored as source-frame
  keys so one scan serves every aspect, smoothstep glide, deadzone so a
  still subject writes a still crop, split/trim slice keys with sampled
  boundaries. Manual override: focus X/Y + extra zoom sliders and
  tap-subject-on-preview writing a crop key at the playhead. Subject lost
  most of the scan = plain failure, nothing changed. Sample Mint outro
  demos a gliding crop. Verified: 403/403 unit + 253/253 browser (wide
  synthetic subject followed x .13→.85, seen 97%, subject centre-frame
  pixel-checked in 9:16, aspect variant switch keeps keys, blur-fill gaps
  are blurred picture, tap writes a key, undo/clear, no-emoji panel scan,
  360px no overflow, real export with moving crop green). Face/person
  model downloads not run in sandbox (no CDN) — same live proof as
  Days 5/9/15.

## 5. Quality bar checklist (every sprint)

- [ ] Custom SVG icons only, zero emoji UI (DOM-scan test stays green)
- [ ] Options depth: presets + manual control, never one default
- [ ] Works 360px mobile + desktop, tap targets ≥40px, no overflow
- [ ] Unit tests for new maths + browser test for the flow + real export still works
- [ ] Honest labels: download sizes, device limits, accuracy limits in UI
- [ ] Reduced-motion, focus rings, tooltips, keyboard path
- [ ] SW cache bump, commit, push, live-verify, screenshot to owner
- [ ] No regression: sample project, undo/redo, autosave all still pass

## Sources (checked 2026-12-16)
CapCut features, Descript text-editing, VEED/Kapwing/Clipchamp/Canva comparisons, Runway AI
tools, OpenShot/Shotcut/LosslessCut, WebCodecs support + Mediabunny (MPL-2.0, sizes),
ffmpeg.wasm limits (~30MB, 2GB, COOP/COEP), Whisper/Transformers.js model sizes,
MediaPipe selfie segmenter (~244KB), beat-detection algorithms, Konva/Fabric/wavesurfer/Remotion licences.

## Public-Ready Phase (January 2027, owner locked 2026-12-29)
Daily sprint continues ~13:01. Goal: public-ready flagship, ease + reliability + shareability.

- [x] Day 16 — Auto-reframe: face/person-aware crop 9:16/16:9/1:1/4:5, manual override, preview variants. ✅ 2026-12-30 (detail above).
- [x] Day 17 — Onboarding/first-edit: 60-second first video path, sample-to-own-media, empty states. ✅ 2026-12-31: first-edit card atop Media with 4 goal paths (quick social / talking / photo story / own media, template-backed where it fits), live 4-step checklist derived from the project (media → words → sound → export) with one contextual next button, sample clips are now replaceable slots with single + bulk sample-to-own (extra files reported, never silently added), sample-overlay warning, dismiss/reopen per project, empty timeline/stage states that say what to do. Verified 409/409 unit + 260/260 browser (bulk replace with real files, empty project, dismiss/reopen, no-emoji card scan, 360px).
- [x] Day 18 — Templates depth: more starter templates, categories, preview, brand kit. ✅ 2027-01-01: library doubled 6 → 12 (How-To Tutorial, Before & After, Unboxing, Customer Testimonial, Event Recap, Announcement), category chips with counts (Creator/Sell/Story/Business/Fun/Favourites), search across names/keywords/slots, sort (recommended/shortest/most slots/A–Z), favourites persisted, richer cards (headline, scene pacing, level + best-for chips), playable storyboard preview sheet (scene bars, prev/next/play, words + hints per scene, use from preview), and a saved brand kit (name/handle/tagline/CTA, primary+secondary colours, label style, corner-bug position + toggle) that fills placeholders, recolours accents/labels and rides new templates as an editable corner bug — existing projects untouched, saved own-templates strip the bug. Verified 415/415 unit + 270/270 browser (category/search/sort/favourites, storyboard play, brand applied to a real template load, no-emoji templates scan incl. brand card, 360px no overflow).
- [x] Day 18.5 — Dashboard shell (owner photo feedback 2027-01-01): desktop three-zone app shell (tools rail | centred stage with live project/selection context bar | inspector with sticky head), timeline full width below with unclipped pill track labels in a wider gutter, compact tracks so the preview gets real height, alive aurora stage with reduced-motion respect; mobile stacks stage → timeline → tools → inspector with no overlap or clipping. All features preserved. Verified 415/415 unit + 274/274 browser (desktop/mobile geometry, centred preview, unclipped labels, no overlap, real export green).
- [x] Day 18.6 — Timeline minimise (owner photo feedback 2027-01-01): the timeline was eating the dashboard, so it now tucks away — Minimise button / T shortcut / double-click the grip, collapsing to a seekable mini strip (clip segments, playhead, time) while stage, preview and inspector grow into the room (preview now sizes from the stage container, mobile stage grows too). Height presets Compact/Standard/Roomy plus a drag handle for custom height (drag far down to tuck away, arrow keys + Enter on the handle), all persisted per device. Verified 420/420 unit + 283/283 browser (desktop stage 490→664px and preview 319→487px when minimised, mini-strip seek, reload persistence, T restore, presets, drag-to-custom, mobile stage growth, no emoji, zero page errors).
- [ ] Day 19 — Export reliability: device/codec matrix, fallback clarity, file-size honesty, cancel/resume.
- [ ] Day 20 — Performance weak phones: proxy tuning, memory budget, long timeline stress.
- [ ] Day 21 — Captions depth: styles, translation-ready SRT, Pidgin/Hausa caption editing aids (honest limits).
- [ ] Day 22 — TTS voiceover: on-device Kokoro consent download, instant robotic preview, script-to-timeline.
- [ ] Day 23 — Screen recording + webcam record: capture into timeline, permissions honesty.
- [ ] Day 24 — Audio depth: noise cleanup, music library generated loops, loudness targets.
- [ ] Day 25 — Text/design depth: font library, lower-thirds, logo/watermark own-brand.
- [ ] Day 26 — Project safety: backup/import proof, version history, storage manager.
- [ ] Day 27 — Accessibility/mobile UX: tap targets, keyboard, reduced motion, 360px audit.
- [ ] Day 28 — Landing/share: share project card, export share sheet, hub/landing copy, SEO/social meta.
- [ ] Day 29 — PWA install/offline: install prompt, offline editor verify, update flow.
- [ ] Day 30 — Public launch pack: screenshots, promo video assets, help/FAQ in-app.
- [ ] Day 31 — Final hardening audit: regression suite, performance budget, launch checklist.
