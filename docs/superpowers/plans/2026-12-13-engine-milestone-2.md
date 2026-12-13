# Animation Engine Milestone 2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the Animate page an editor. Drag body parts to pose them (auto-keyframe at the playhead), see and edit keyframes on a timeline, apply camera presets and shake, add anime FX (speed lines, impact flash, eye glow, background run), get automatic blinking, undo, and autosave.

**Architecture:** Effects and blinking are evaluated by pure functions (`engine/fx.js`) that `evaluate()` calls, so the preview and the export stay identical. Edits are pure, immutable operations (`engine/edit.js`) returning a new animation, which makes undo a stack of snapshots. The renderer gains FX layers, blink, eye glow and pointer hit-testing. The page is split into the main controller (`app/animate-preview.js`) and a timeline view (`app/timeline-view.js`). Animations autosave to IndexedDB (`engine/store.js`).

**Tech Stack:** As in milestone 1. Plain ES modules; PixiJS 8.23.0 global build plus the no-eval add-on; Mediabunny; `node --test` and Playwright.

**Spec:** `docs/superpowers/specs/2026-12-13-animation-engine-overhaul-design.md` (Build order step 2; the Data section's `seeker_studio_anim_v1` `animations` store)

## Global Constraints

- Everything in milestone 1's Global Constraints still applies, including the Mason Live CSP and its test harness. Every browser test fails on any CSP violation.
- Positioning DOM elements uses CSSOM (`el.style.left = …`), never `style="…"` markup or `setAttribute('style', …)`.
- Tap targets are ≥44px. The stage canvas has `touch-action: none`, so dragging on iPhone doesn't scroll the page.
- Keyframe times snap to frames: `Math.round(t * fps) / fps`.
- After this milestone, `scripts/sync-to-mason.mjs` `STUDIO_FILES` lists every new file, and the sync is re-run into `Codex-Trader-AI/mason_live/public`. Mason Live's `tests/studio.test.mjs` must pass.

## Review Focus

1. Dragging a part when the playhead is between keys inserts a key with the *evaluated* pose (other parts keep their in-between values, not their rest values). Covered by Task 2 test.
2. Overlapping FX clips of the same type combine sensibly: flash takes the max, scroll offsets add, shake adds. Covered by Task 1 test.
3. A flipped character (`flip: true`) rotates in the direction of the drag. Covered by Task 4 test.
4. Reloading the page restores the last edit, and "Reset shot" returns to the starter. A corrupt saved record falls back to the starter instead of breaking the page. Covered by Task 5 test.
5. Undo after an FX add, a camera preset or a key delete restores the previous state exactly. Covered by Task 4 test.

---

## Data additions (shared by all tasks)

```js
// rig
{ ..., eyes: ['eyeL', 'eyeR'] }   // parts that blink and glow
// anim
{ ..., fx: [ { id: 'fx-1', type: 'speedLines'|'impactFlash'|'eyeGlow'|'bgScroll'|'shake', start: 1, end: 2, params: {} } ] }
// FX defaults and default lengths when added at the playhead
speedLines  { angle: 0, count: 28, color: 0xffffff }  1.0 s
impactFlash { color: 0xffffff }                       0.3 s
eyeGlow     { color: 0xb48cff }                       1.5 s
bgScroll    { speed: 600 }                            whole shot (start 0, end duration)
shake       { amplitude: 14 }                         0.4 s
// evaluate(anim, t) result gains
{ camera: { x, y, zoom },            // shake already added to x, y
  cast: [ { ..., blink: 0..1 } ],
  fx: { speedLines: null | { angle, count, color, alpha, phase }, flash: 0..1, flashColor,
        eyeGlow: 0..1, eyeGlowColor, bgOffset: px } }
```

FX rules: a clip is active for `start <= t < end`. `u = (t - start) / (end - start)`.
- speedLines: `alpha` ramps linearly 0→1 over the first 0.1 s and 1→0 over the last 0.1 s; `phase = t - start`.
- impactFlash: `flash = 1 - u` (max across clips); 0 outside.
- eyeGlow: ramps in and out over 0.2 s (max across clips).
- bgScroll: `bgOffset = Σ speed * clamp(t - start, 0, end - start)` (keeps its position after the clip ends).
- shake: `dx = A(1-u)·(sin(71t) + sin(113t + 1.3))/2`, `dy = A(1-u)·(sin(89t + 0.7) + sin(127t))/2`, summed across clips, added to the camera.

Blink: period 3.4 s; per-member phase `= (hash(rigId) + 0.9 * castIndex) mod 3.4`, where `hash` = the sum of char codes × 0.37. The eyes are closed for 0.15 s, with `blink` a triangle peaking at 1 halfway through. Off when `member.blink === false`.

---

### Task 1: FX and blink evaluation

**Files:** Create `engine/fx.js`. Modify `engine/timeline.js` (call into fx) and `engine/starter.js` (`eyes`, `fx: []`). Test `tests/engine/fx.test.js`.

**Interfaces:**
- Produces: `evaluateFx(anim, t) -> FxState`; `shakeOffset(anim, t) -> { dx, dy }`; `blinkAmount(rigId, castIndex, t) -> number`; `FX_TYPES` (an object of `{ params, length }` keyed by type, using the defaults above). `evaluate()` now returns `fx`, `cast[i].blink`, and a shaken camera.

- [ ] **Step 1: Write failing tests:**
  - `no fx → zero state`: `evaluateFx(anim, 1)` → `{ speedLines: null, flash: 0, eyeGlow: 0, bgOffset: 0 }` (color fields may be present).
  - `flash decays`: clip 1–1.3 → flash at t=1 is 1, at t=1.15 is 0.5 (±1e-9), at 1.3 is 0.
  - `overlapping flashes take max`, `overlapping scrolls add` (two clips of speed 100, at t past both ends → 100·len1 + 100·len2).
  - `bgOffset holds after end`.
  - `speedLines ramps`: alpha at start+0.05 is 0.5, at the middle is 1, and null outside.
  - `shake only inside range and deterministic`: the camera equals the unshaken camera outside; inside, it differs; two calls are equal.
  - `blink closes at least once in 6 s and is open most of the time`: sample 0..6 at 1/240 → some ≥ 0.9; at least 90% of samples === 0.
  - `blink off when member.blink === false`.
  - `starter rig declares eyes eyeL and eyeR`.
- [ ] **Step 2: Run** `npm test` → FAIL (module missing).
- [ ] **Step 3: Implement** to the rules above.
- [ ] **Step 4: Run** `npm test` → PASS. Run `npm run test:browser` → still PASS (export, determinism).
- [ ] **Step 5: Commit** `engine: FX and blink evaluation`.

---

### Task 2: Pure editing operations

**Files:** Create `engine/edit.js`. Test `tests/engine/edit.test.js`.

**Interfaces:**
- Consumes: `evaluate`, `FX_TYPES`.
- Produces (every op returns a NEW anim and never mutates):
  - `snapTime(anim, t) -> number`
  - `keyIndexAt(keys, t, fps) -> number` (−1 if none within half a frame)
  - `setPartRotation(anim, castIndex, partId, degrees, t) -> anim`
  - `setPosition(anim, castIndex, x, y, t) -> anim`
  - `setKeyEase(anim, track /* {cast:i} | 'camera' */, keyIndex, ease) -> anim`
  - `deleteKey(anim, track, keyIndex) -> anim` (refuses to delete the last remaining key: returns anim unchanged)
  - `applyCameraPreset(anim, name /* hold|pushIn|pullBack|panLeft|panRight */) -> anim`
  - `addFx(anim, type, t) -> anim` (start = snapped t; length from `FX_TYPES`, clamped to the duration; bgScroll spans the whole shot; id = `'fx-' + (max existing number + 1)`)
  - `removeFx(anim, id) -> anim`

Auto-key rule: if `keyIndexAt` finds a key, edit that key's pose. Otherwise insert `{ t: snapped, ease: 'easeInOut', pose: <evaluated pose of that member at t, without blink> }`, then edit it. Keys stay sorted.

Camera presets (w, h = anim size; c = { x: w/2, y: h/2 }): hold `[{t:0, …c, zoom:1}]`; pushIn zoom 1 → 1.25; pullBack 1.25 → 1; panLeft x c.x+160 → c.x−160 at zoom 1.15; panRight the reverse. The second key is at `t = duration` with `ease: 'easeInOut'`; the first is `'linear'`.

- [ ] **Step 1: Write failing tests:** `inserts key with evaluated in-between pose` (between keys with head 0 and 40, at t=1 of 0..2, set armR_upper=90 → the new key has head 20 and armR_upper 90); `edits existing key within half a frame`; `does not mutate input`; `keys stay sorted`; `snaps to frames` (t=1.013 at 24 fps → 1.0); `setPosition` likewise; `setKeyEase` changes only that key; `deleteKey` removes it, and the last key can't be deleted; each camera preset's exact keys; `addFx` default length, clamped at the end, bgScroll spans the shot, ids increment; `removeFx`.
- [ ] **Step 2: Run** `npm test` → FAIL.
- [ ] **Step 3: Implement** `engine/edit.js`.
- [ ] **Step 4: Run** `npm test` → PASS.
- [ ] **Step 5: Commit** `engine: pure editing operations`.

---

### Task 3: Renderer: FX layers, blink, eye glow, hit-testing

**Files:** Modify `engine/renderer.js`, `app/animate.css` (`.stage canvas { touch-action: none }`). Test `tests/browser/render-fx.test.js`.

**Interfaces:**
- Consumes: the evaluated state from Task 1; `rig.eyes`.
- Produces on `Stage`:
  - `onPointer(handler)`, where handler gets `{ phase: 'down'|'move'|'up', castIndex, partId, x, y }`, with `x, y` in stage pixels (0..width). On `down`, `castIndex`/`partId` name the part hit (null if none). `move`/`up` repeat the part from the `down`.
  - `pivotOnStage(castIndex, partId) -> { x, y }` (stage pixels, after camera)
  - `toWorld(x, y) -> { x, y }` (stage → world, inverting the camera)

Layer order, back to front: world { background sky+moon (static), rooftops layer (x offset `-bgOffset mod (width + 400)`, drawn twice for wrap-around), cast }; then screen-space overlays not affected by the camera: speed lines (count lines radiating from outside the frame towards the centre, at angle ± spread, offset by phase), eye glow (in world space under the cast: soft circles at each eye, alpha = eyeGlow), flash (a full-frame rect, alpha = flash × 0.85). Blink: eye parts' `scale.y = 1 - 0.9 * blink`.

- [ ] **Step 1: Write failing browser tests** (each asserts no CSP problems):
  - `flash brightens the frame`: an anim with an impactFlash clip at 1–1.3; the average luminance at t=1 is higher than at t=0.9 by > 60.
  - `speed lines change the picture only inside the clip`.
  - `background run moves rooftops`: a pixel row at y=560 differs between t=0 and t=1 with bgScroll, and is identical without it.
  - `blink squashes eyes`: render at a t with blink ≥ 0.9 vs blink 0 → the snapshots differ.
  - `pivotOnStage maps head pivot inside the canvas` and `pointer down on head reports partId head` (dispatch via `page.mouse` at the pivot point minus 30px up, converted to client coordinates through the canvas bounding rect).
- [ ] **Step 2: Run** `npm run test:browser` → new tests FAIL.
- [ ] **Step 3: Implement.** Use Pixi `eventMode = 'static'` on part graphics and `'static'` on the stage with `hitArea = app.screen`, so moves outside a part are still received.
- [ ] **Step 4: Run** both suites → PASS. Take a screenshot at frame 24 of a shot with speed lines + eye glow and look at it.
- [ ] **Step 5: Commit** `engine: FX layers, blinking, eye glow and pointer hit-testing`.

---

### Task 4: Editor UI: drag to pose, timeline, camera and FX buttons, undo

**Files:** Create `app/timeline-view.js`. Modify `animate.html`, `app/animate-preview.js`, `app/animate.css`. Test `tests/browser/editor.test.js`.

**Interfaces:**
- Consumes: `Stage.onPointer`, `pivotOnStage`, `toWorld`; everything in `engine/edit.js`.
- Produces: `renderTimeline(container, anim, { frame, selection, onSelect })`, where `selection` = `{ kind:'key', track, index } | { kind:'fx', id } | null`. Each key is a `<button class="key">` (◆), each FX clip a `<button class="clip">` with its type label. Positions use CSSOM `left`/`width` in %. Rows are one per cast member (the rig name), then "Camera", then "Effects".
- `studio` gains `edit(fn)` (pushes an undo snapshot, applies `fn(anim)`, redraws the current frame, re-renders the timeline, schedules autosave), `undo()`, and `selection`.

UI (all buttons ≥ 44px; one screen on iPhone, scrolling below the stage):
- Under the scrubber: `Undo`, and a selection panel that appears when something is selected. A key shows an ease `<select>` (Smooth = easeInOut, Linear, Snap) and `Delete`. An FX clip shows its type and `Delete`.
- "Camera" row of buttons: Hold, Push in, Pull back, Pan ←, Pan →, Shake (adds a shake FX at the playhead).
- "Effects" row: Speed lines, Impact flash, Eye glow, Background run.
- Dragging on the stage pauses playback. Down on `torso` moves the character: `setPosition` with the start pose position + the world-space delta. Down on any other part rotates it: angle = `atan2` from `pivotOnStage` to the pointer; new rotation = rotation at down + (angle − angle at down) in degrees, negated when the member's evaluated `flip` is true. Each `move` replaces the in-progress edit: one undo step per drag, not per move.

- [ ] **Step 1: Write failing browser tests:**
  - `dragging the right forearm creates a key and changes the picture`: scrub to frame 12, drag from the hand position (pivotOnStage of `handR`) by (+40, −60); a new ◆ appears on the Seeker row at 0:00.5; the evaluated `armR_lower` at t=0.5 changed.
  - `dragging the torso moves the character`: x increases by about the drag distance / zoom (±3 px).
  - `one drag = one undo step`: after Undo, the anim JSON equals the pre-drag JSON.
  - `flipped character rotates with the drag`: set flip true via `studio.edit`; a drag that increases the angle increases the on-screen rotation of the part (compare pivot-to-hand vector angles before and after).
  - `tapping a key selects it; ease change and delete work`; `cannot delete the last camera key` (Delete is disabled).
  - `camera preset Pull back sets zoom keys 1.25 → 1`; Undo restores.
  - `effect buttons add clips at the playhead`; tapping a clip and Delete removes it; Undo restores.
  - `all buttons ≥ 44px` (extends the existing check to the new UI) and no CSP problems.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** both suites → PASS. Take an iPhone-sized screenshot (390×844, isMobile) of the editor and look at it: the controls wrap cleanly and nothing overflows horizontally.
- [ ] **Step 5: Commit** `studio: animate editor with timeline, camera, effects and undo`.

---

### Task 5: Autosave, reset, and Mason sync

**Files:** Create `engine/store.js`. Modify `app/animate-preview.js`, `animate.html` (a `Reset shot` button), `scripts/sync-to-mason.mjs` (`STUDIO_FILES` += `engine/fx.js`, `engine/edit.js`, `engine/store.js`, `app/timeline-view.js`). Test `tests/browser/store.test.js`. Re-run the sync into `/home/user/Codex-Trader-AI/mason_live/public` and run Mason Live's `node --test tests/studio.test.mjs`.

**Interfaces:**
- Produces: `openStore() -> Promise<IDBDatabase>` (name `seeker_studio_anim_v1`, version 1, object stores `rigs` and `animations`, keyPath `id`); `saveAnimation(db, anim) -> Promise<void>`; `loadAnimation(db, id) -> Promise<anim|null>` (returns null for a record that fails a shape check: `duration > 0`, `fps > 0`, `cast` and `camera` are arrays).
- Autosave runs 300 ms after the last edit. On start, load `'shot-1'`, falling back to `starterShot`. `Reset shot` asks `confirm('Reset this shot to the starter animation?')`; on yes it pushes undo and replaces the shot with `starterShot`. Storage failure (private mode) shows `Autosave is off in this browser.` in the status area and keeps editing working.

- [ ] **Step 1: Write failing browser tests:** `edit survives reload`; `reset returns to starter and is undoable` (auto-accept the dialog); `corrupt record falls back to starter` (write `{id:'shot-1', duration:-1}` directly, then reload); `storage failure keeps the editor working` (init script makes `indexedDB.open` throw).
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement**, update `STUDIO_FILES`, run the sync.
- [ ] **Step 4: Run** `npm test && npm run test:browser` → PASS. In Codex-Trader-AI: `cd mason_live && node --test tests/studio.test.mjs` → PASS.
- [ ] **Step 5: Commit both repos** (`studio: autosave and reset` in Seeker-s-Studio-AI; `Mason Live: sync Seeker Studio milestone 2` in Codex-Trader-AI) and push both branches.
