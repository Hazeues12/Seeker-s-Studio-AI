# Animation Engine Milestone 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One starter character on a night-rooftop background, animated by a keyframe timeline, previewed with play and scrub, and exported to MP4. All in the browser, in a standalone `animate.html`.

**Architecture:** Pure, deterministic engine modules (`engine/timeline.js`, `engine/rig.js`) evaluate a shot at time `t` into a plain state object. A PixiJS renderer (`engine/renderer.js`) draws that state. The exporter (`engine/export.js`) steps frame by frame at 24 fps through the same evaluate-then-draw path and encodes the stage canvas with the already-vendored Mediabunny. So the preview equals the export.

**Tech Stack:** Plain ES modules, no build step. PixiJS 8.23.0 vendored as `vendor/pixi.min.mjs`. Mediabunny v1.61.6 (already vendored, UMD global). Tests use `node --test` for the pure modules and Playwright (preinstalled; `require('playwright')`) for browser checks.

**Spec:** `docs/superpowers/specs/2026-12-13-animation-engine-overhaul-design.md` (milestone = Build order step 1)

## Global Constraints

- Static site, no build step; new libraries vendored under `vendor/`.
- 24 fps; export cap 5 minutes (`5 * 60 * 24` frames) and 256 MB, the same as `sequence.js`.
- Stage size 1280×720 for milestone 1.
- iPhone Safari: touch-first, 44px minimum tap targets, no hover-only controls.
- Do not touch existing storage keys or files (`index.html`, `sequence*.js`, `episodes.js`, …) in this milestone.
- No API key, account or network call needed to animate or export.
- Must run unchanged on the MasonAI website (Mason Live, Cloudflare Worker), which sends this CSP on HTML:
  `default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'`.
  So: no inline `<script>` / `<style>` / `style=""` attributes / inline event handlers; no `eval`/`new Function`; no `blob:` images or media. `tests/browser/serve.js` sends this exact header on `.html` responses, and every browser test fails on any CSP violation (listen for `securitypolicyviolation` and console errors). The MP4 download is an `<a download>` with a `blob:` href (navigation is not covered by this CSP); there is no in-page `<video>` preview in this milestone.

## Review Focus

1. A shot whose keyframes are out of time order, or that has zero or one keyframe, must still evaluate (sorted; holds the value). Covered by Task 1 tests.
2. A browser with no H.264 encoder (older iOS) must give the same plain-language message `sequence-worker.js` uses, not a stack trace. Covered by Task 4 test.
3. A shot longer than 5 minutes must be refused before rendering starts. Covered by Task 4 test.
4. If WebGL fails to start, the page shows "This browser couldn't start the animation stage." instead of a blank page. Covered by Task 3 test.
5. Scrubbing to the exact end time (`t === duration`) shows the last pose, not a blank or wrapped frame. Covered by Task 1 test.

---

## Data formats (shared by all tasks)

```js
// Rig
{ id:'seeker', name:'Seeker', parts:[
  { id:'torso', parent:null, z:0,
    shape:{ type:'rect'|'ellipse', w:60, h:90, radius:12, fill:0x2b3a67 },
    pivot:{ x:30, y:10 },          // in part-local px from its top-left corner
    rest:{ x:0, y:0, rotation:0 } } // position of pivot in parent's space; degrees
]}
// Keyframe for a cast member
{ t:1.5, ease:'linear'|'easeInOut'|'snap',
  pose:{ x:640, y:520, scale:1, flip:false, parts:{ head:-8, armL_upper:30 } } }
// Shot animation
{ id:'shot-1', duration:6, fps:24, width:1280, height:720, background:'rooftop-night',
  cast:[ { rigId:'seeker', keys:[ /* keyframes */ ] } ],
  camera:[ { t:0, ease:'linear', x:640, y:360, zoom:1 } ] }
// Evaluated state
{ camera:{ x, y, zoom }, cast:[ { rigId, x, y, scale, flip, parts:{ [partId]:degrees } } ] }
```

Interpolation rules: keys are sorted by `t`. Before the first key → first key's values; after the last → last key's values. Between keys A and B, `u = (t - A.t) / (B.t - A.t)`, eased by **B.ease** (how you arrive), then a linear blend. Rotations blend as plain degrees (no shortest-path), so animators can spin deliberately. A part missing from a key counts as `0`. `flip` takes A's value until `u >= 1`.

---

### Task 1: Timeline evaluation

**Files:**
- Create: `package.json` (`{"private":true,"type":"module","scripts":{"test":"node --test tests/engine/"}}`)
- Create: `engine/timeline.js`
- Test: `tests/engine/timeline.test.js`

**Interfaces:**
- Produces: `ease(name: string, u: number) -> number`; `evaluate(anim, t: number) -> State`; `frameCount(anim) -> number` (= `Math.round(anim.duration * anim.fps)`); `frameTime(i: number, fps: number) -> number` (= `i / fps`).

- [ ] **Step 1: Write the failing tests**

```js
import test from 'node:test'; import assert from 'node:assert/strict';
import { ease, evaluate, frameCount, frameTime } from '../../engine/timeline.js';
const key = (t, x, head, e='linear') => ({ t, ease:e, pose:{ x, y:0, scale:1, flip:false, parts:{ head } } });
const anim = keys => ({ duration:4, fps:24, width:1280, height:720, cast:[{ rigId:'r', keys }], camera:[{ t:0, ease:'linear', x:640, y:360, zoom:1 }] });

test('ease endpoints', () => { for (const n of ['linear','easeInOut','snap']) { assert.equal(ease(n,0),0); assert.equal(ease(n,1),1); } });
test('easeInOut is symmetric', () => assert.equal(ease('easeInOut',0.5),0.5));
test('snap holds until 0.7', () => { assert.equal(ease('snap',0.69),0); assert.ok(ease('snap',0.85) > 0.5); });
test('unknown ease throws', () => assert.throws(() => ease('bogus',0.5), /Unknown ease/));
test('linear midpoint', () => { const s = evaluate(anim([key(0,0,0), key(2,100,40)]),1).cast[0]; assert.equal(s.x,50); assert.equal(s.parts.head,20); });
test('holds before first and after last', () => { const a = anim([key(1,10,0), key(2,20,0)]); assert.equal(evaluate(a,0).cast[0].x,10); assert.equal(evaluate(a,4).cast[0].x,20); });
test('t === duration shows last pose', () => assert.equal(evaluate(anim([key(0,0,0), key(4,99,0)]),4).cast[0].x,99));
test('unsorted keys are sorted', () => assert.equal(evaluate(anim([key(2,100,0), key(0,0,0)]),1).cast[0].x,50));
test('single key holds', () => assert.equal(evaluate(anim([key(1,7,0)]),3).cast[0].x,7));
test('missing part counts as 0', () => { const b = key(2,0,0); delete b.pose.parts.head; assert.equal(evaluate(anim([key(0,0,40), b]),1).cast[0].parts.head,20); });
test('rotation does not take shortest path', () => assert.equal(evaluate(anim([key(0,0,0), key(2,0,360)]),1).cast[0].parts.head,180));
test('destination ease is used', () => assert.equal(evaluate(anim([key(0,0,0), key(2,100,0,'snap')]),1).cast[0].x,0));
test('camera interpolates', () => { const a = anim([key(0,0,0)]); a.camera.push({ t:4, ease:'linear', x:640, y:360, zoom:2 }); assert.equal(evaluate(a,2).camera.zoom,1.5); });
test('does not mutate input', () => { const a = anim([key(2,100,0), key(0,0,0)]); const before = JSON.stringify(a); evaluate(a,1); assert.equal(JSON.stringify(a),before); });
test('frames', () => { assert.equal(frameCount({ duration:6, fps:24 }),144); assert.equal(frameTime(12,24),0.5); });
```

- [ ] **Step 2: Run to verify it fails** — `npm test` → FAIL (cannot find module `engine/timeline.js`).

- [ ] **Step 3: Implement `engine/timeline.js`** following the interpolation rules above. Exact ease curves:

```js
linear:    u => u
easeInOut: u => u < 0.5 ? 4*u*u*u : 1 - Math.pow(-2*u + 2, 3) / 2
snap:      u => u < 0.7 ? 0 : 1 - Math.pow(1 - (u - 0.7) / 0.3, 3)
```

Clamp `u` to [0, 1] before easing. Sort a copy of the keys; never mutate the input.

- [ ] **Step 4: Run** `npm test` → all PASS.
- [ ] **Step 5: Commit** — `git add package.json engine/timeline.js tests/engine/timeline.test.js && git commit -m "engine: deterministic timeline evaluation"`

---

### Task 2: Rig model and starter content

**Files:**
- Create: `engine/rig.js`, `engine/starter.js`
- Test: `tests/engine/rig.test.js`

**Interfaces:**
- Produces: `validateRig(rig) -> rig` (throws `Error` with a message naming the bad part id); `partOrder(rig) -> Part[]` (parents before children; siblings by `z`, then by array order); `starterRig` (the `'seeker'` rig); `starterShot` (the `'shot-1'` animation, 6 s); `backgrounds` (`{ 'rooftop-night': { sky:[topHex,bottomHex], moon:{x,y,r,fill}, rooftops:[{x,y,w,h,fill}] } }`).

- [ ] **Step 1: Write the failing tests**

```js
import test from 'node:test'; import assert from 'node:assert/strict';
import { validateRig, partOrder } from '../../engine/rig.js';
import { starterRig, starterShot, backgrounds } from '../../engine/starter.js';
import { evaluate } from '../../engine/timeline.js';
const p = (id, parent=null, z=0) => ({ id, parent, z, shape:{ type:'rect', w:10, h:10, fill:0 }, pivot:{ x:0, y:0 }, rest:{ x:0, y:0, rotation:0 } });

test('duplicate id rejected', () => assert.throws(() => validateRig({ id:'r', parts:[p('a'), p('a')] }), /a/));
test('unknown parent rejected', () => assert.throws(() => validateRig({ id:'r', parts:[p('a','ghost')] }), /a/));
test('cycle rejected', () => assert.throws(() => validateRig({ id:'r', parts:[p('a','b'), p('b','a')] }), /cycle/i));
test('bad shape type rejected', () => { const x = p('a'); x.shape.type = 'star'; assert.throws(() => validateRig({ id:'r', parts:[x] }), /a/); });
test('parents before children', () => { const ids = partOrder({ id:'r', parts:[p('hand','arm'), p('arm','torso'), p('torso')] }).map(x => x.id); assert.ok(ids.indexOf('torso') < ids.indexOf('arm') && ids.indexOf('arm') < ids.indexOf('hand')); });
test('starter rig is valid and has core parts', () => { validateRig(starterRig); for (const id of ['torso','head','armL_upper','armL_lower','armR_upper','armR_lower','legL','legR']) assert.ok(starterRig.parts.some(x => x.id === id), id); });
test('starter shot evaluates every frame', () => { for (let i = 0; i <= 144; i++) { const s = evaluate(starterShot, i/24); assert.ok(Number.isFinite(s.cast[0].x)); } });
test('starter shot animates head and arms', () => { const a = evaluate(starterShot,0).cast[0].parts, b = evaluate(starterShot,3).cast[0].parts; assert.notEqual(a.head, b.head); assert.notEqual(a.armR_upper, b.armR_upper); });
test('starter background exists', () => assert.ok(backgrounds[starterShot.background]));
```

- [ ] **Step 2: Run** `npm test` → FAIL (missing modules).
- [ ] **Step 3: Implement `validateRig` and `partOrder` in `engine/rig.js`** (allowed shape types: `rect`, `ellipse`). **Write `engine/starter.js`**: a simple anime-proportioned figure from shapes (big head, dark hair ellipse, slim torso, two-segment arms, legs). Use the colour scheme of the art direction in the existing Director draft (Pink Heart Moon `0xff7eb6`, night sky `0x0b1030`→`0x2a1650`, pale-stone rooftops). The starter shot: 6 s; the figure stands, turns its head to look out (snap at 1.5 s), raises its right arm to shield its eyes (easeInOut at 3 s), lowers it (5 s); the camera pushes in from zoom 1 to 1.15 over the 6 s.
- [ ] **Step 4: Run** `npm test` → all PASS.
- [ ] **Step 5: Commit** — `git add engine/rig.js engine/starter.js tests/engine/rig.test.js && git commit -m "engine: rig model and starter character"`

---

### Task 3: PixiJS renderer and preview page

**Files:**
- Create: `vendor/pixi.min.mjs` (from the npm tarball `pixi.js@8.23.0`, file `dist/pixi.min.mjs`; add a header comment with the version and source URL, matching how `sequence-worker.js` cites Mediabunny)
- Create: `engine/renderer.js`, `animate.html`, `app/animate-preview.js`
- Test: `tests/browser/serve.js`, `tests/browser/preview.test.js`; add `"test:browser":"node --test tests/browser/"` to `package.json`

**Interfaces:**
- Consumes: `evaluate`, `frameCount` (Task 1); `partOrder`, `starterRig`, `starterShot`, `backgrounds` (Task 2).
- Produces: `createStage(host: HTMLElement, { width, height }) -> Promise<Stage>`, where `Stage = { canvas: HTMLCanvasElement, load(anim, rigsById), draw(state), destroy() }`. `draw` renders **synchronously** (`app.renderer.render(app.stage)`; the Pixi ticker is stopped), so the exporter can grab the canvas right after it. Init with `preserveDrawingBuffer: true`, `antialias: true`, `preference: 'webgl'`.
- `tests/browser/serve.js` exports `serve(rootDir) -> Promise<{ url, close() }>` (a node `http` static server on port 0, with correct `.mjs`/`.js` MIME `text/javascript`).

Rendering rules: each part is a Pixi `Container` positioned at `rest.x/y`, rotated `rest.rotation + parts[id]` degrees, with its `Graphics` offset by `-pivot`. Children are added under the parent container in `partOrder`. The character root sits at `(x, y)` with `scale` (and `scale.x` negated when `flip`). Camera: the world container is scaled by `zoom` and positioned so that `(camera.x, camera.y)` sits at the stage centre. The background is drawn in world space beneath the cast.

Page `animate.html`: the stage (fits the width, keeps 16:9), a ▶/❚❚ button, a scrub `<input type=range>` over frames, a time label `0:00.0 / 0:06.0`, and a disabled "Export MP4" button (Task 4 enables it). All buttons are ≥44px. If `createStage` rejects, show the text "This browser couldn't start the animation stage." in `#stage-error`.

- [ ] **Step 1: Write the failing browser tests** (Chromium via `require('playwright')` using `createRequire`; open `serve(repoRoot).url + '/animate.html'`):
  - `stage renders non-blank pixels`: after load, read `canvas` pixels with `toDataURL`, decode in-page via `getImageData`; assert > 2 distinct colours and the centre pixel ≠ the corner pixel.
  - `scrub is deterministic`: set the range to frame 72, capture `toDataURL`; go to 0, then back to 72; assert identical strings.
  - `scrub changes the picture`: frame 0 vs. frame 72 `toDataURL` differ.
  - `stage failure shows message`: use `page.addInitScript` to make `HTMLCanvasElement.prototype.getContext` return `null`; assert `#stage-error` contains "couldn't start the animation stage".
  - `tap targets ≥ 44px`: every `button` bounding box height ≥ 44.
- [ ] **Step 2: Run** `npm run test:browser` → FAIL (no page).
- [ ] **Step 3: Vendor PixiJS, implement `engine/renderer.js`, `animate.html`, `app/animate-preview.js`.** Playback uses `requestAnimationFrame` with wall-clock time, wraps at the end, and updates the scrubber.
- [ ] **Step 4: Run** `npm run test:browser && npm test` → all PASS. Then take one screenshot at deviceScaleFactor 1 of frame 72 and look at it yourself: the figure is visible on the rooftop, the moon is in the sky, nothing is cropped.
- [ ] **Step 5: Commit** — `git add vendor/pixi.min.mjs engine/renderer.js animate.html app/animate-preview.js tests/browser package.json && git commit -m "engine: PixiJS stage with play and scrub preview"`

---

### Task 4: MP4 export

**Files:**
- Create: `engine/export.js`
- Modify: `animate.html` (load `vendor/mediabunny.min.js` as a classic script), `app/animate-preview.js` (enable the button, show progress `Rendering 42%…`, offer a download link `seeker-shot-1.mp4`)
- Test: `tests/browser/export.test.js`

**Interfaces:**
- Consumes: `Stage` (Task 3), `evaluate`, `frameCount`, `frameTime` (Task 1); `globalThis.Mediabunny`.
- Produces: `exportMp4(stage, anim, { onProgress?: (percent:number)=>void, signal?: AbortSignal }) -> Promise<Blob>` (type `video/mp4`); `MAX_FRAMES = 5 * 60 * 24`.

Read `globalThis.Mediabunny.*` at call time inside `exportMp4` (do not destructure at module load), so tests can stub `canEncodeVideo` and spy on `Output`. Approach: mirror `sequence-worker.js`: `Output` + `Mp4OutputFormat({ fastStart:'in-memory' })` + `BufferTarget`; `CanvasSource(stage.canvas, { codec:'avc', quality:new Quality({ bitrate:3_200_000 }), keyFrameInterval:2 })`; `addVideoTrack(src, { frameRate:24 })`. For each frame `i`: `stage.draw(evaluate(anim, frameTime(i, fps)))`, then `await src.add(frameTime(i, fps), 1/fps)`. Pause preview playback during export, and restore the previously shown frame afterwards. If the result is over 256 MB, throw `'This shot is too large to export (over 256 MB).'`.

Exact error copy:
- over cap: `'Shots can be up to 5 minutes long.'` (thrown before `output.start()`)
- no encoder (`canEncodeVideo('avc', …)` false): `'This browser cannot encode H.264 MP4. Try opening Studio in Safari or Chrome.'`
- aborted: `'Export cancelled.'`

- [ ] **Step 1: Write the failing browser tests:**
  - `exports a playable mp4`: click Export, wait for the download link; in-page, `Mediabunny.Input` over a `BlobSource` of the blob → assert `(await input.computeDuration())` is within 0.1 s of 6, and the primary video track is 1280×720.
  - `progress reaches 100`: collect `onProgress` values; last === 100, monotonic non-decreasing.
  - `refuses over 5 minutes`: call `exportMp4(stage, { ...starterShot, duration: 301 })` in-page → rejects with "up to 5 minutes"; assert no encoder was started (spy on `Mediabunny.Output` constructor count === 0).
  - `no encoder message`: in-page, override `Mediabunny.canEncodeVideo = async () => false` → rejects with "cannot encode H.264 MP4".
  - `cancel`: abort after the first progress tick → rejects with "Export cancelled.".
- [ ] **Step 2: Run** `npm run test:browser` → new tests FAIL.
- [ ] **Step 3: Implement `engine/export.js`** and wire the button.
- [ ] **Step 4: Run** `npm test && npm run test:browser` → all PASS.
- [ ] **Step 5: Commit** — `git add engine/export.js animate.html app/animate-preview.js tests/browser/export.test.js && git commit -m "engine: export shots to MP4"`
- [ ] **Step 6: Push** — `git -C /home/user/seeker-s-studio-ai -c push.negotiate=true push -u origin claude/nifty-clarke-5keigx`
