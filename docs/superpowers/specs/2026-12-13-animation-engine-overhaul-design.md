# Seeker Studio overhaul + built-in animation engine — design

Date: 2026-12-13 · Status: approved in conversation (approach and layout)

## Intent and why

Seeker Studio is the owner's production desk for turning their Seeker's Codex
novels (Royal Road) into an anime. Today every frame comes from free, shared AI
video generators (Hugging Face Spaces: LTX Video). That means waiting on GPU
queues and characters who drift off-model from shot to shot.

The owner wants:

1. **Their own animation engine** inside the studio, so they pose their own
   characters and the studio renders the frames itself: consistent characters,
   no queue, no server.
2. **A complete overhaul into a much simpler interface.** Today it's 9 pages
   and a 1,600-line `index.html`. It becomes 4 tabs.

Success: on an iPhone or a computer, the owner can open a story beat, get a
shot with their character on a background, pose them on a timeline, add a
voice line that drives the mouth, and export the episode to MP4.

## Goals

- Four tabs: **Story · Characters · Animate · Export**.
- A 2D cut-out ("puppet") animation engine: layered character rigs, keyframe
  timeline with easing, camera moves, anime effects, lip sync, MP4 export.
- Keep everything that works today, folded into the simpler layout: the chapter
  library, the episode beat planner, canon character cards, the Gemini helper,
  AI voice and music, AI video as a per-shot option, sequence and MP4 export.
- Runs entirely in the browser, works on iPhone Safari, and stays a static site
  with no server.

## Non-goals (for this overhaul)

- 3D characters or 3D scenes.
- Frame-by-frame hand drawing (a drawing tool). Rig parts are imported images,
  or drawn with simple built-in shapes.
- Mesh deformation and weighted skinning (Spine-style). Rigid parts with
  pivots only; possibly later.
- Multi-user collaboration or cloud sync.

## Anti-goals (a failure even if it technically works)

- **Losing the owner's saved data.** Chapters, shots, sequence clips, the
  episode position and provider retry state must all survive the upgrade.
- A UI that is *more* complicated than today, or that hides the primary action
  on a phone screen.
- Requiring a paid tool, account or API key to animate. AI stays optional.
- Inventing canon. The existing rules stay: dialogue comes from the published
  text, and spoiler locks on character cards are respected.

## Constraints

- Static site, no build step. The current repo ships plain JS files and
  vendored libraries (`vendor/mediabunny*.min.js`). New libraries are vendored
  the same way: PixiJS, plus the lip-sync WASM and its model files.
- iPhone Safari: touch-first controls, a 44px minimum tap target, no hover-only
  UI, memory-conscious rendering (WebGL with a canvas fallback), and the export
  length limit already used (5 min at 24 fps, 256 MB).
- Existing storage that must be kept and read:
  - `localStorage['seekers_codex_studio_v1']`: shots and the director draft
    (`{version:1, shots, draft}`)
  - IndexedDB `seeker_studio_brain_v2`: the chapter library (store `chapters`)
  - IndexedDB `seeker_studio_sequence`: sequence clips (store `clips`)
  - `localStorage['seeker_studio_episode_position']`,
    `localStorage['seeker_provider_retry_v1']`
- The V2 backup and restore format must keep working, and is extended to
  include rigs and animations.
- API keys stay in memory only and are never stored or included in backups
  (current behaviour).

## Approaches considered

| Approach | Trade-off | Verdict |
|---|---|---|
| **Own engine on PixiJS** (open-source WebGL 2D renderer) + our own rig and timeline format, Mediabunny export, Rhubarb-WASM lip sync | We write the rig, timeline and editor ourselves, so there's more code. In return: full control, free, works offline and on iPhone, and reuses the existing encoder | **Picked** |
| Spine or Rive runtimes | Polished, but the editors are paid and closed, and characters get built in another tool | Rejected |
| Motion Canvas or Remotion | You animate by writing code, so it isn't a studio for a non-programmer | Rejected |
| Three.js 3D | A 3D model per character: far more art work, and it looks less like anime | Rejected |

The owner handed over the how ("everything you need to make this the best
engine"), so the pick is Claude's call, stated to and accepted by the owner.

## Design

### Tabs

```
[ Story ]  [ Characters ]  [ Animate ]  [ Export ]          ⋯ More
```

- **Story**: the series selector, then a chapter list (saved text plus the
  Royal Road index), then that chapter's beats as a plain list. Tapping a beat
  creates (or opens) a shot pre-filled with the beat's passage, cast, setting
  and exact dialogue, and jumps to Animate. Adding or importing chapter text
  lives here too.
- **Characters**: the canon cards (Rin, Kai, Yobokari, …) with a rig for each.
  The rig builder has a layer list (head, torso, arms split into upper and
  lower, legs, eyes, mouth). Each layer gets an image or a built-in shape, a
  draggable pivot point and parent bone. Each character also has swap sets:
  mouth shapes (Rhubarb's A–H plus X), eyes (open, half, closed) and
  expressions. A sample starter rig ships, so there's something to animate on
  day one.
- **Animate**: a stage preview with a timeline under it.
  - Tracks: one per cast member (its pose keyframes), camera, background, FX,
    and voice.
  - Drag a body part on the stage to rotate it around its pivot, or drag the
    whole character to move them. A keyframe is set at the playhead.
  - Easing per keyframe: linear, ease in/out, or anime "snap" (hold, then a
    fast move).
  - Camera: hold, push in, pull back, pan, and a shake effect.
  - FX: speed lines, impact flash, Viatra eye glow, and a background scroll
    for the running look.
  - Automatic blinking. The mouth is driven by the voice track's lip-sync data.
  - Per shot, the **"Use AI instead"** toggle hands the shot to the existing
    AI video flow, so both kinds of shot end up in the same sequence.
- **Export**: shots in episode order (drag to reorder), the voice and music
  mix, burned-in captions, then render and download the MP4.
- **⋯ More**: continuity check, the Gemini writing helper, AI voice and music
  generation, backup and restore, and settings.

### Engine (modules)

- `engine/rig.js`: the rig model (a tree of parts with pivot, rest transform,
  z-order and swap sets) and serialization.
- `engine/timeline.js`: keyframes per track, easing, `evaluate(shot, t)`
  returning the full pose, camera and FX state. Pure and deterministic, so the
  preview and the export are identical frame for frame.
- `engine/renderer.js`: PixiJS scene graph built from rigs, which applies an
  evaluated state. It renders to the on-screen canvas or an offscreen one.
- `engine/fx.js`: speed lines, impact flash, glow, shake, scroll.
- `engine/lipsync.js`: audio in, mouth cue timings out (Rhubarb WASM in a
  worker), cached per voice clip.
- `engine/export.js`: steps through the timeline at 24 fps, draws each frame,
  and encodes it with Mediabunny plus the audio mix. It hands the MP4 to the
  existing sequence store, so engine shots and AI clips sit side by side.

### Data

- New IndexedDB `seeker_studio_anim_v1` with stores `rigs` (with image parts
  as Blobs) and `animations` (timeline per shot id).
- A shot gains `mode: 'engine' | 'ai'` and `animationId`. The existing
  `seekers_codex_studio_v1` record is read as-is. New fields are additive, so
  no destructive migration is needed.
- Backup and restore V3 = V2 + rigs + animations. V2 files still restore.

### Code structure

`index.html` shrinks to the tab shell. The page logic moves into
`app/story.js`, `app/characters.js`, `app/animate.js`, `app/export.js` and
`app/more.js`, plus the `engine/` modules. Today's helpers are reused, not
rewritten: `episodes.js`, `sequence.js`, `sequence-worker.js`,
`audio-generation.js` and `provider-errors.js`.

## Left to the builder

- Exact visual styling: dark theme, matching today's look, simplified.
- The keyframe interaction details on touch (long-press versus a key button).
- The art style of the starter rig.
- Test harness choice. It must run headless in CI (Playwright is available),
  and the timeline evaluation and storage migration need unit tests.

## Build order

1. Engine core (rig, timeline, renderer) with one starter character on a
   background, a timeline, and MP4 export. This is the first milestone the
   owner sees.
2. Animate tab UI, camera, FX, blink.
3. Characters tab (rig builder, swap sets).
4. Lip sync plus the voice track.
5. The 4-tab shell, with Story, Export and More rebuilt over the existing
   modules, plus the data carry-over and backup V3.
