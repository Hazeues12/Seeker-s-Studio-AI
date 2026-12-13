# Seeker Studio — anime studio expansion (voice, 3D, AI helpers, social formats) — design

Extends `2026-12-13-animation-engine-overhaul-design.md` (the "overhaul spec"). Where the two disagree,
this document wins; everything else in the overhaul spec still stands.

## Intent and why

The owner's end goal is **to make their own anime**: their own characters, voiced and lip-synced,
in 2D and 3D, cut into episodes and short clips they can post — from an iPhone, without paying for
tools. Milestones 1–3 gave them a 2D puppet engine and a character builder. This expansion adds what
an anime still lacks: voices and lip sync, a 3D mode with anime-style characters (three.js), AI help
for art and voices through their own Mason setup, and vertical short-video output for social media.

The owner asked to learn from free open-source projects by independent creators on GitHub and adapt
what works. We reuse permissively licensed libraries and copy *techniques* (cel shading, outlines,
limited animation, auto-captions), never other creators' characters, art or music.

## Goals

- Characters talk: record or import a voice line per shot, mouths move automatically (lip sync),
  the voice is in the exported MP4, captions can be burned in.
- A **3D mode** next to the 2D mode: anime 3D characters (VRM models, e.g. made free in VRoid
  Studio) posed on the same timeline, with anime shading (cel/toon + outlines), simple 3D sets,
  real 3D camera moves, the same effects and the same MP4 export.
- The anime "feel" in both modes: animate **on twos** (12 drawings a second held for 2 frames,
  per shot, default on for 3D), speed lines, impact flash, eye glow, shake (existing).
- **AI helpers through Mason**: describe a background or a character part and get a picture; type a
  line and get an AI voice. Optional, off until the owner switches it on, capped per day.
- **Social formats**: 16:9 and vertical 9:16 shots, burned-in captions, export one shot or an
  episode (several shots in order) as one MP4.
- Keep everything from the overhaul spec (4-tab shell, data carry-over, backup V3) — it becomes the
  last milestone.

## Non-goals

- Text-to-video generation (typing a prompt and getting a finished clip from a video model such as
  Wan, LTX-Video, HunyuanVideo). Those models need large GPUs; they cannot run on an iPhone or on the
  owner's free Cloudflare site, and no free hosted service does it reliably. The existing per-shot
  "Use AI instead" flow from the overhaul spec stays as the door for any paid/GPU video service later.
- Building a 3D modelling tool. 3D characters are imported VRM files; 3D sets are built from
  simple shapes and the owner's pictures (as backdrops/billboards).
- Motion capture from the camera (Kalidokit/MediaPipe): MediaPipe needs WebAssembly, which the site's
  security policy blocks (see Constraints). Possible later.
- Posting to social media for the owner. We export files; they post.

## Anti-goals (a failure even if it technically works)

- Losing saved shots, characters or voice recordings.
- Any cost the owner did not approve: AI helpers are off by default and never call a paid service.
- Copying other creators' characters, art, music or exact styles; using code whose licence does
  not allow it.
- A UI that hides the main action on a phone, or a 3D mode that makes the 2D mode harder to use.
- Claiming a feature works on iPhone when it was only tested in desktop Chromium.

## Constraints

- Everything in the overhaul spec's Constraints still applies (static site, no build step, vendored
  libraries, iPhone Safari, 44 px targets, 5 min / 256 MB export cap, storage that must be kept).
- **Mason Live security policy** (unchanged, verbatim):
  `default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'`.
  Consequences for this expansion:
  - **No WebAssembly** (needs `'wasm-unsafe-eval'`). So the Rhubarb WASM port named in the overhaul
    spec is out; lip sync is our own JavaScript audio analysis. Any library that needs WASM
    (onnxruntime-web, kokoro-js, MediaPipe, a WASM AAC encoder) is out unless the owner later
    approves changing the policy.
  - No `blob:` URLs: audio plays through the Web Audio API from decoded buffers, never `<audio src=blob:>`;
    3D models and textures load from ArrayBuffers/Blobs in memory.
  - No eval: three.js and three-vrm must be used as plain ES modules (they do not need eval);
    shader code is fine (it is GPU code, not script).
  - `connect-src 'self'`: AI helpers go through the Mason Live worker (`/api/...`, same origin),
    never straight from the page to a third party.
- **Mason Live worker** (`mason_live/worker.mjs`) today has bindings `ASSETS` and `DB` only, and
  `/api` needs the owner's access key. A Workers AI binding is a change to the owner's deployment
  and to their Cloudflare usage; it needs the owner's explicit approval (Codex-Trader-AI CLAUDE.md).
  The code ships disabled; enabling it is one documented step for the owner.
- Licences: only MIT, Apache-2.0, BSD, ISC, zlib or similar for vendored code; record each in
  `vendor/LICENSES.md` with the version and source URL, checked at vendoring time.
- Memory: iPhone Safari kills tabs around 1–1.5 GB; VRM models and textures are capped
  (model file ≤ 30 MB, textures ≤ 2048 px) and only the shot's characters are loaded.

## Approaches considered

| Area | Option | Trade-off | Verdict |
|---|---|---|---|
| 3D | **three.js + @pixiv/three-vrm (MToon toon shader)** | Free, MIT, runs on iPhone, VRM is the standard for anime avatars (VRoid Studio exports it free), MToon gives cel shading + outlines out of the box | **Picked** (owner asked for three.js) |
| 3D | Babylon.js | Equally capable, but owner named three.js and VRM support is weaker | Rejected |
| 3D | PixiJS 2.5D only (parallax layers) | Cheap, but not real 3D characters or cameras | Rejected as the 3D mode (parallax stays possible in 2D) |
| Lip sync | **Own JS analyser** (per-frame loudness + brightness of the sound → mouth shapes X/A–H; optional hint from the line's text) | No WASM, tiny, deterministic, good enough for anime (anime mostly uses closed/half/open) | **Picked** |
| Lip sync | Rhubarb (WASM port) | Better phoneme accuracy, blocked by the security policy | Rejected |
| Voices | **Record on the phone / import a file; AI voice through Mason (Workers AI TTS) when enabled** | Free, works offline for recorded voices | **Picked** |
| Voices | Browser speech (speechSynthesis) | Free and nice on iPhone, but its sound cannot be captured into the export | Rejected |
| Voices | kokoro-js / Piper in the browser | Great free voices, need WASM | Rejected (policy) |
| AI art | **Mason worker → Workers AI image model (e.g. FLUX.1 schnell), daily cap** | Free tier, same origin, one place to switch off | **Picked**, off by default |
| AI art | Hugging Face Spaces / other free endpoints from the page | Blocked by `connect-src`, unreliable, terms vary | Rejected |
| AI video | Wan / LTX-Video / HunyuanVideo | Need large GPUs, not free | Non-goal (door stays open via "Use AI instead") |

## Design

### Milestone order (replaces the overhaul spec's build order from step 4)

4. **Voice and lip sync (2D)** — voice track per shot, record/import, lip sync, audio in export.
5. **3D mode** — three.js stage, VRM characters, posing, 3D sets, camera, anime look, export.
6. **AI helpers through Mason** — pictures and voices from a description, disabled until approved.
7. **Social formats and episodes** — 9:16 shots, burned-in captions, multi-shot episode export.
8. **The 4-tab shell** — Story · Characters · Animate · Export + More, data carry-over, backup V3
   (overhaul spec steps 5).

Each milestone is its own plan, shipped to Mason Live (`/studio/`) like milestones 1–3.

### 4. Voice and lip sync

- A shot gains `voice: [{ id, start, clipId, castIndex, text }]` — a line spoken by one cast member,
  starting at `start` seconds. Audio clips live in a new IndexedDB store `audio` (in
  `seeker_studio_anim_v1`, DB version 2 — the upgrade adds the store and keeps `rigs`/`animations`)
  as `{ id, blob, mime, duration, cues }`.
- Getting a voice: **Record** (MediaRecorder on the microphone; iPhone Safari records AAC/MP4),
  **Import** an audio file, or (milestone 6) AI voice. Audio is decoded with
  `AudioContext.decodeAudioData` and played with Web Audio, never through a `blob:` URL.
- **Lip sync** (`engine/lipsync.js`, pure on PCM samples): per 1/24 s frame compute loudness (RMS)
  and brightness (zero-crossing rate / spectral centroid), smooth, and map to mouth shapes:
  silence → X; quiet → A/B; loud + dark (oo) → F; loud + bright (ee/s) → C/E; very loud → D;
  f/v-like noise → G. Result: `cues = [{ t, shape }]`, cached on the clip. The mapping is a small
  table that can be tuned; tests use synthetic signals (silence, tone, noise).
- Timeline: a **Voice** row shows each line as a clip (tap to select, drag to move — or nudge
  buttons — delete). While a line plays, the speaking character's `mouth` swap set follows the cues
  **unless** a key explicitly sets the mouth (explicit beats automatic; "(automatic)" hands it back —
  the rule milestone 3 already implements). Characters without a mouth set get a mouth-height squash
  like the blink fallback.
- Export mixes the voice lines into the MP4 audio track (Mediabunny audio encoding). If the browser
  cannot encode audio without WASM, export still makes the video and says "This browser can't add the
  sound; the video is silent." (Codec choice left to the builder; must not need WASM.)
- Captions: each line's `text` (typed by the owner) can be burned in at the bottom (milestone 7 adds
  styles; milestone 4 ships one plain style behind a toggle).

### 5. 3D mode

- A shot gains `mode3d: true` and a `set` (3D set id). Same timeline, keys, eases, camera presets,
  effects, undo and export; a different stage (`engine/stage3d.js`) with the same interface as the
  2D renderer: `load(anim, characters, assets)`, `draw(state)`, `onPointer`, `pivotOnStage`,
  synchronous draw for export. The exporter does not change.
- **Characters**: import a `.vrm` file on the Characters page (stored as a Blob in `rigs` with
  `kind: 'vrm'`). Loaded with three.js GLTFLoader + `@pixiv/three-vrm` from ArrayBuffers. Pose keys
  store humanoid bone rotations (`parts: { [boneName]: {x,y,z} }` in degrees, eased like 2D) plus
  position/turn; face expressions (VRM blend shapes: happy, angry, sad, surprised, blink, aa/ih/ou/ee/oh)
  are swap-like values; lip sync drives aa/ih/ou/ee/oh from the same cues (X→closed, D→aa, C/E→ee/ih,
  F→ou, B→oh-ish). Blink uses the VRM blink shape.
- **Posing on a phone**: tap a body part (hit-test against bone capsules) → a ring handle appears;
  drag rotates the bone around the axis facing the camera; a small "twist / bend / turn" switch picks
  the axis. Pose presets (stand, walk cycle frames, run, fight stance, point, sit) ship as data so the
  owner starts from something good.
- **Sets**: a ground, a sky (gradient or the owner's picture), and placeable blocks/billboards
  (pictures standing in the scene). A starter set: a night rooftop under the Pink Heart Moon,
  matching the 2D starter.
- **Anime look**: MToon (cel shading, outlines) from the VRM; scene lighting tuned for cel shading;
  optional bloom for glows; existing 2D effects (speed lines, flash, shake) drawn as an overlay layer;
  **on twos** per shot (`onTwos: true` holds each evaluated pose for 2 frames; camera stays smooth).
- Memory: one WebGL context per page; dispose geometries/textures on reload; textures capped at
  2048 px; warn above 30 MB per model.

### 6. AI helpers through Mason

- Mason Live worker gains two endpoints behind the existing access key:
  `POST /api/studio/image { prompt, size }` → PNG, and `POST /api/studio/voice { text, voice }` →
  audio, using a Workers AI binding (`AI`). Both return 503 "AI helpers are off" until the binding is
  configured, and count calls and estimated neurons per day in D1 with caps (default 20 images, 100 voice lines, and never above 80% of the free daily allocation); over the
  cap → 429 with a plain message. Prompts are not stored beyond the daily counter.
- Studio: "Make a picture" next to every picture picker (backgrounds, parts, swap options, billboards)
  and "Make a voice" next to Record/Import. Results are stored like imported files; nothing is sent
  anywhere else.
- Style presets for prompts (anime cel, painterly background, chibi, dark fantasy…) are our own
  prompt text — no named living artists.
- **Owner approval needed** before the binding is enabled (cost and scope); the code and tests ship
  with it disabled and mocked.

### 7. Social formats and episodes

- Shot size: 1280×720 (16:9) or 720×1280 (9:16); changing it keeps positions relative to the centre.
- Captions: burned-in text from voice lines, 2–3 styles (clean, bold outline, anime subtitle), safe
  margins for TikTok/Shorts/Reels UI.
- Episode export: pick shots in order → one MP4 (each shot rendered in turn, one audio track).
  Still capped at 5 minutes / 256 MB.

### 8. The 4-tab shell

As in the overhaul spec (Story, Characters, Animate, Export, More; data carry-over; backup V3 now
also includes the `audio` store and VRM rigs; canon cards link to characters).

### Learning from creators' open-source projects

Studied for techniques, vendored only when the licence allows and the security policy permits:
three.js (MIT), @pixiv/three-vrm (MIT; MToon, VRM loading, expressions), three.js examples for
outlines/bloom (MIT), Motion Canvas and Remotion (timeline/editor ideas only — no code needed),
MoneyPrinterTurbo/ShortGPT (short-video pipeline ideas: captions, 9:16, voice-first), Rhubarb
(mouth-shape set X/A–H, already our format), Papagayo (amplitude-based lip sync idea).

## Owner's answers (2026-12-13)

The owner said: "You have my ok on anything as long as it don't cost money and find work around
whenever you can."

- **Sound on iPhone:** try the workaround first. Export uses the browser's own audio encoder
  (WebCodecs AAC, then Opus), so the Mason security policy does not change. If testing shows that iPhone exports
  come out silent, the owner has already approved adding `'wasm-unsafe-eval'` to the
  Mason CSP, which needs no money. It is added only then, with a test, and the hand-over says so.
- **AI helpers:** approved on the condition that they never cost money. We do not know the
  owner's Cloudflare plan, so the caps are set so the helpers stay well under Cloudflare's free daily
  Workers AI allocation, whichever plan it is. The worker counts estimated neurons per call in D1 and stops at 80% of the
  free allocation. Default caps are lowered so that daily use fits under it (20 pictures, 100 voice lines). Only the
  Studio endpoints use the `AI` binding. Adding the binding in `deploy.mjs` is approved.

## Calls made after the builder check (owner can overrule)

- **Episodes** use one size: the first shot's size and 24 fps. Shots of another size are left out
  with a message naming them. 2D and 3D shots can be mixed, and "on twos" applies per shot.
- **Keeping recordings safe:** milestone 4 asks the browser to keep storage
  (`navigator.storage.persist()`). It also adds "Save a copy" for a voice line (the file is
  downloaded through a data URL or the share sheet, not a `blob:` URL). The full backup still comes in milestone 8.
- **VRM size:** files over 30 MB are refused with a plain message. There is no warn-only path.
- **iPhone testing:** a milestone counts as done in desktop Chromium. The owner reports how it
  works on their iPhone, and the hand-over for each milestone says plainly that it has not been checked on an iPhone.
- **The old `audio-generation.js`** (it calls `*.hf.space` from the page) stays in the standalone
  site only. It is not synced to Mason, where `/api/studio/voice` replaces it.
- **The AI helpers need the Mason Live login**, like the rest of `/api`. When the owner is signed
  out, Studio shows "Log in to Mason Live to use AI helpers." The static `/studio/` pages stay public.
- **Mediabunny's licence (MPL-2.0)** is accepted for an unmodified vendored file and recorded in
  `vendor/LICENSES.md`. Its WASM AAC encoder add-on is not used.

## Left to the builder

- Exact lip-sync thresholds (tuned against recorded speech; tests pin behaviour on synthetic audio).
- Audio codec for export, as long as no WASM is needed and the failure message above is kept.
- The 3D posing gesture details and which pose presets ship (at least stand, walk, run, point).
- Visual styling, keeping the existing dark theme and 44 px targets.
- Which Workers AI models (must be on Cloudflare's free allocation at the time of building).
