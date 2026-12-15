# CutLab ✂️

Bangees' own CapCut-style video editor — free/open-source browser tech only, no server, no watermark.

**Core loop:** import video/photo/audio → multi-track timeline (trim, split, duplicate, reorder, zoom, scrub) → filters/presets, speed, transitions (crossfade/zoom/slide), animated text + emoji stickers, music with waveform + fades → export MP4 (where the browser supports it) or WebM at 720p/1080p.

- Canvas compositor preview; sample project with generated gradient clips + WebAudio beat loop demos instantly.
- Projects + media autosave in IndexedDB; undo/redo; aspect ratios 9:16 / 16:9 / 1:1 / 4:5.
- Export mixes music + clip audio via WebAudio into the recording.

**Honest limits:** export renders in real time (a 30s video takes ~30s, keep tab open); format depends on browser; large 4K clips may struggle on low-RAM phones; single main video track (text/sticker + audio tracks separate).

Publish: create empty public repo `cutlab`, push `main`, `git subtree push --prefix site origin gh-pages`, add hub entry.
Tests: `node test-unit.js` (20), `node test-browser.js` (13, incl. real export).
