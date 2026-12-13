# Milestone 5: 3D mode (three.js and VRM anime characters) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a second shot, the **3D shot**, next to the existing 2D one. In it, the owner animates anime 3D characters (VRM, free to make in VRoid Studio) with cel shading and outlines on a night rooftop set. They use the same timeline, keys, eases, camera presets, effects, voices, lip sync, captions, undo and MP4 export as the 2D shot.

**Architecture:**
- **Rendering.** A new `engine/stage3d.js` has the same interface as the 2D stage (`load`, `draw`, `onPointer`, `canvas`), so the exporter and most of the Animate page need no changes.
- **Pose data.** 3D bone rotations are stored as flat scalar parts named `<bone>.x|y|z` (degrees). That lets the existing pure `evaluate()` blend them unchanged.
- **Faces.** Expressions use the swap mechanism (one `face` set). Lip sync and blink map onto VRM expressions.
- **Storage.** VRM files are kept in a new IndexedDB store, `models`.
- **Libraries.** three.js and three-vrm are vendored as ES modules, with their bare `three` imports rewritten to relative paths. The Mason CSP forbids inline import maps.

**Tech Stack:** three.js 0.187.0 (MIT), @pixiv/three-vrm 3.6.1 (MIT), the existing PixiJS, Mediabunny and Web Audio stack, `node --test`, and Playwright Chromium (WebGL via SwiftShader).

**Spec:** `docs/superpowers/specs/2026-12-13-anime-studio-expansion-design.md` (section "5. 3D mode", "Owner's answers", "Calls made after the builder check"). Findings are recorded in the Mason library (`Codex-Trader-AI/MASON_FREE_AI_CATALOG.md`, "Seeker Studio animation findings").

## Global Constraints

- Mason CSP, unchanged: `default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'`. That means no inline scripts or import maps, no eval, no WebAssembly, and no `blob:` URLs for loading models or textures. Models are parsed from ArrayBuffers (`GLTFLoader.parse`). Textures embedded in a GLB are decoded from bytes, through the loader's `createImageBitmap` path.
- There is no build step. Vendored files live under `vendor/three/` and are added to `STUDIO_FILES`.
- VRM files over **30 MB are refused**, with the message `That 3D character is too big (over 30 MB).` Files that are not VRM get the message `This file isn't a VRM 3D character. Export one from VRoid Studio.`
- Textures are capped at 2048 px: larger ones are downscaled on load. Only the shot's characters are loaded. Geometries, materials and textures are disposed on reload.
- One WebGL context per page. The 2D Pixi stage and the 3D stage are never both alive.
- Licences are recorded in `vendor/LICENSES.md`: three.js (MIT), three-vrm (MIT), PixiJS (MIT) and Mediabunny (MPL-2.0, unmodified). Each entry has its version and source URL.
- Touch targets are at least 44 px, and the dark theme is kept.
- Saved data is never lost. The DB upgrade from version 2 to version 3 keeps `rigs`, `animations` and `audio`.
- Commit messages end with the two attribution lines:
  - `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
  - `Claude-Session: https://claude.ai/code/session_01BNGVrpXbtvZkN9JYxFYeeW`
- No model identifiers in commits.
- The spec says VRM characters are "stored as a Blob in `rigs` with `kind: 'vrm'`". **Decision:** they go in a new `models` store instead. `rigs` is validated as 2D puppets everywhere, and a separate store keeps the Characters page's 2D editor and `loadRigs` untouched. The owner-facing behaviour is unchanged: import on the Characters page, use in Animate.

## Review Focus

Each item has a test in the task named in brackets.

1. **Switching between the 2D and 3D shot.** Each shot keeps its own cast, keys, voices and undo history, and nothing from one leaks into the other. A switch in the middle of an export is impossible. [Task 6]
2. **A VRM that is broken, isn't VRM 0.x/1.0, or is too big.** The owner gets a plain message, nothing is stored, and the page keeps working. [Task 3]
3. **A 3D character used in the shot is deleted.** The shot still opens, with a stand-in figure. The pattern is the same as for deleted 2D characters. [Tasks 3, 6]
4. **Reload of a 3D shot.** Poses, the camera, expressions, voices and on-twos come back. Two exports of the same shot give identical frames, so rendering is deterministic. [Tasks 5, 6]
5. **Phone-sized screens.** Picking a joint needs at most a 44 px finger target, and every 3D control fits at 390×844. [Task 6]

---

### Task 1: Vendor three.js and three-vrm under the CSP

**Files:**
- Create: `scripts/vendor-three.mjs`, `vendor/three/three.module.js`, `vendor/three/three.core.js`, `vendor/three/GLTFLoader.js`, `vendor/three/BufferGeometryUtils.js`, `vendor/three/SkeletonUtils.js` (only if GLTFLoader needs it), `vendor/three/three-vrm.module.js`, `vendor/LICENSES.md`
- Test: `tests/engine/vendor.test.js`, `tests/browser/three.test.js`

**Interfaces:**
- Produces: `vendor/three/three.module.js`, importable as an ES module and exporting the three.js API. `vendor/three/GLTFLoader.js` exports `GLTFLoader`. `vendor/three/three-vrm.module.js` exports `VRMLoaderPlugin` and `VRMUtils`.
- `scripts/vendor-three.mjs <three-package-dir> <three-vrm-package-dir>` copies the files and rewrites the imports:
  - `'three'` becomes a relative path to `three.module.js`;
  - `'three/addons/...'` and `'../utils/X.js'` become `./X.js`.
- Each file gets a header comment naming the package, its version and its licence.

- [ ] **Step 1: Write the failing tests.**
  - `vendor.test.js`:
    - No file under `vendor/three/` contains a bare import (`from 'three'` or `from "three"`, or anything not starting with `.` or `/`).
    - No file contains `eval(`, `new Function(` or `WebAssembly`.
    - `LICENSES.md` names `three.js 0.187.0 MIT`, `@pixiv/three-vrm 3.6.1 MIT` and `Mediabunny 1.61.6 MPL-2.0`.
  - `three.test.js`, on a blank CSP page (`openStudio({ path: '/package.json' })`): dynamic-import the three modules and render one frame of a cube with `WebGLRenderer({ preserveDrawingBuffer: true })` to a canvas. Assert that some pixel is not black and that `s.problems` is empty.
- [ ] **Step 2: Run both tests.** They should FAIL.
- [ ] **Step 3:** Fetch the packages with `npm pack three@0.187.0 @pixiv/three-vrm@3.6.1` into a scratch directory, never into the repo, and run the script. Use `lib/three-vrm.module.js` (the readable build).
- [ ] **Step 4: Run both tests.** They should PASS.
- [ ] **Step 5: Commit** with the message "Vendor three.js 0.187 and three-vrm 3.6 for the 3D mode (imports rewritten for the CSP)".

### Task 2: A built-in starter 3D character (VRM made in code)

**Files:**
- Create: `engine/starter3d.js`
- Test: `tests/engine/starter3d.test.js`, `tests/browser/three.test.js`

**Interfaces:**
- Produces:
  - `makeStarterVrm() -> ArrayBuffer`. The GLB is generated with no binary asset committed: a blocky chibi figure in Seeker's colours, our own design (dark blue hoodie `0x2c3e7a`, skin `0xf2d0b8`, dark hair `0x1b1b2a`, pink eyes `0xff7eb6`).
    - It is a VRM 1.0 (`VRMC_vrm`) model whose humanoid has every required bone: hips, spine, chest, neck, head, and the left and right upperArm, lowerArm, hand, upperLeg, lowerLeg and foot.
    - It has morph-target expressions `aa`, `ih`, `ou`, `ee`, `oh`, `blink`, `happy`, `angry`, `sad` and `surprised`, driven by a mouth box and eyelid boxes.
    - Its materials use `VRMC_materials_mtoon` (shade colour and outline width).
  - `STARTER_MODEL_ID = 'starter-3d'`, `STARTER_MODEL_NAME = 'Seeker 3D'`.
  - This file doubles as the test fixture for every 3D test.
- Spec values: humanoid bone names are VRM 1.0 camelCase. The figure is about 1.4 m tall with its feet at y = 0.

- [ ] **Step 1: Write the failing tests.**
  - Node: the GLB header magic is `glTF` version 2. The JSON chunk has `extensionsUsed` including `VRMC_vrm`. All 17 humanoid bones map to existing nodes. All 10 expression names are present.
  - Browser (`three.test.js`): `GLTFLoader` plus `VRMLoaderPlugin` parse it with `userData.vrm` set. `vrm.humanoid.getNormalizedBoneNode('leftUpperArm')` exists. `vrm.expressionManager.getExpression('aa')` exists. The meta name is `Seeker 3D`.
- [ ] **Step 2: Run them.** They should FAIL.
- [ ] **Step 3: Implement.** Build boxes as indexed geometry, with one skin and joints at the bone nodes. Morph targets live on the head mesh (mouth, eyelids).
- [ ] **Step 4: Run them.** They should PASS.
- [ ] **Step 5: Commit** with the message "Engine: built-in starter 3D character generated as a VRM".

### Task 3: 3D characters in storage and on the Characters page

**Files:**
- Modify: `engine/store.js`, `characters.html`, `app/characters.js`, `app/characters.css`
- Create: `engine/models.js`
- Test: `tests/browser/store.test.js`, `tests/browser/models.test.js`

**Interfaces:**
- `engine/store.js`:
  - DB version 3 adds `models`, and the upgrade keeps the existing stores.
  - `saveModel(db, { id, name, file: Blob, size })`
  - `loadModels(db) -> [{ id, name, file, size }]` skips records without a `Blob` file.
  - `deleteModel(db, id)`
- `engine/models.js`:
  - `MAX_MODEL_BYTES = 30 * 1024 * 1024`, plus the two exact messages from Global Constraints: `MODEL_TOO_BIG` and `MODEL_ERROR`.
  - `parseVrm(arrayBuffer) -> Promise<VRM>`:
    - uses GLTFLoader with VRMLoaderPlugin;
    - rejects with `MODEL_ERROR` when there is no `userData.vrm` or no humanoid;
    - calls `VRMUtils.removeUnnecessaryVertices` and `combineSkeletons` where available;
    - downscales textures over 2048 px.
  - `checkModelFile(file) -> Promise<{ name, vrm }>` rejects too-big files before reading them. `name` comes from the VRM meta, else from the file name.
  - `starterModel() -> { id: 'starter-3d', name: 'Seeker 3D', file: Blob }` is never stored and can't be deleted.
- Characters page: a new section `<section aria-label="3D characters">` below the 2D editor.
  - `#models` lists `li[data-model]` items with the name and a `Delete` button (`[data-delete-model]`, absent for the starter).
  - `#import-model` is a file input (`accept=".vrm"`) wrapped in a 44 px label, "Import 3D character (.vrm)".
  - `#model-status` (role=status).
  - A link-styled hint: "Make one free in VRoid Studio".
  - Delete is refused while the 3D shot uses the character, with the message `<Name> is in your 3D shot. Remove them from the shot in Animate first.`

- [ ] **Step 1: Write the failing tests.**
  - store: the v2 → v3 upgrade keeps an audio clip and a rig, and the `models` store exists. A model round-trips.
  - models:
    - Importing `makeStarterVrm()` bytes as `hero.vrm` lists the model with its meta name. A reload keeps it.
    - A 31 MB file (zeros) shows the too-big message and stores nothing.
    - A PNG renamed `x.vrm` shows the not-VRM message and stores nothing.
    - Delete removes it.
    - The starter shows and has no Delete button.
    - The page reports no CSP violations or page errors.
- [ ] **Step 2: Run the tests.** They should FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the tests, then `npm run test:browser`.** All should PASS.
- [ ] **Step 5: Commit** with the message "Characters: import and keep VRM 3D characters (DB v3)".

### Task 4: Engine data for 3D: bone parts, on twos, pose presets, faces

**Files:**
- Create: `engine/poses3d.js`
- Modify: `engine/timeline.js`, `engine/edit.js`
- Test: `tests/engine/poses3d.test.js`, `tests/engine/timeline.test.js`, `tests/engine/edit.test.js`

**Interfaces:**
- `engine/poses3d.js`:
  - `BONES`: the 17 humanoid bone names.
  - `AXES = ['x','y','z']`
  - `partKey(bone, axis) -> 'bone.axis'`
  - `boneRotation(parts, bone) -> { x, y, z }` in degrees, with missing axes as 0.
  - `POSES`: `stand`, `walkA`, `walkB`, `run`, `point`, `fight` and `sit`, each `{ label, parts: { 'leftUpperArm.z': -70, ... } }`. Arms rest down, so `stand` has the upper arms about 70° from T-pose.
  - `FACES = ['neutral','happy','angry','sad','surprised']`
  - `TALK_TO_VRM = { X:null, A:null, B:'ih', C:'ee', D:'aa', E:'oh', F:'ou', G:'ih', H:'ee' }`
- `engine/timeline.js`: when `anim.onTwos` is true, cast poses, swaps and talk are evaluated at `floor(t * 12) / 12` (held for 2 frames at 24 fps). The camera, effects and caption still use `t`. `evaluate` stays pure.
- `engine/edit.js`:
  - `applyPose(anim, castIndex, poseName, t)` sets every part of the preset on the key at the playhead and leaves the other parts alone.
  - `setBoneRotation(anim, castIndex, bone, axis, degrees, t)` delegates to the existing `setPartRotation` with `partKey`.
  - `setOnTwos(anim, on)`
  - The face is chosen with the existing `setSwap(anim, castIndex, 'face', name|null, t)`.

- [ ] **Step 1: Write the failing tests.**
  - With `onTwos`, the 0.04 s and 0.08 s frames show the same cast pose but different camera positions.
  - Without `onTwos`, the result is unchanged (the old tests pass).
  - `applyPose(stand)` sets `leftUpperArm.z` and keeps an unrelated `head.y`.
  - Every `POSES` key is `bone.axis` with a known bone and axis, and every value is within ±180.
  - `boneRotation({ 'head.y': 20 }, 'head')` returns `{ x:0, y:20, z:0 }`.
  - `TALK_TO_VRM` covers all of `MOUTH_SHAPES`.
- [ ] **Step 2: Run `npm test`.** The new tests should FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run `npm test`.** Everything should PASS.
- [ ] **Step 5: Commit** with the message "Engine: 3D bone poses, pose presets, faces and animating on twos".

### Task 5: The 3D stage

**Files:**
- Create: `engine/stage3d.js`, `engine/overlay2d.js`
- Modify: `engine/starter.js` (add `starter3dShot`)
- Test: `tests/browser/stage3d.test.js`

**Interfaces:**
- `createStage3d(host, { width, height }) -> Promise<stage>`, where stage is:
  - `canvas`
  - `async load(anim, models: { [id]: { file: Blob, name } })` parses each cast member's VRM. A missing model becomes a stand-in made from the starter, tinted grey.
  - `draw(state)` is synchronous. It applies `parts` through `boneRotation` to normalized bones, root position and turn, expressions (`face` swap, `blink`, `talk` through `TALK_TO_VRM`) and the camera, then calls `vrm.update(0)` and renders.
  - `onPointer(fn)`
  - `pickJoint(x, y) -> { castIndex, bone } | null`: the nearest projected joint within 44 px.
  - `jointOnStage(castIndex, bone) -> { x, y }`
  - `dispose()`
- Camera mapping (spec: the same presets as 2D): the 2D camera's `{ x, y, zoom }` drives a perspective camera with a 35° field of view.
  - World x = `(cam.x - width/2) / 320` metres, and height = `1.1 + (height/2 - cam.y) / 320`.
  - Distance = `4.2 / zoom` along +z, looking at `(worldX, height - 0.2, 0)`.
- Cast placement: stage x of 640 is world x 0, and 320 px is 1 m. The key `scale` multiplies the model scale. `flip: true` turns the character 180° about y.
- Look:
  - The MToon materials come from the VRM.
  - Lights: a directional light at `(1, 2, 1.5)` with intensity 2.2 and an ambient light at 0.6.
  - `renderer.outputColorSpace = SRGBColorSpace`.
  - Set `'rooftop-night'`: a sky gradient on a big inverted sphere (colours from `backgrounds['rooftop-night'].sky`), the moon as an unlit pink disc, 6 rooftop boxes behind, and a roof floor `0xd9d2c5`.
- `engine/overlay2d.js`, `drawOverlay(ctx2d, state, width, height)`, paints the effects (speed lines, flash, eye glow as a soft pink vignette) and the caption on a 2D canvas. That canvas is shown as a full-screen quad in an orthographic overlay scene and re-uploaded only when its content changes.
- `starter3dShot`:
  - `id 'shot-3d-1'`, 6 s, 24 fps, 1280×720, `mode3d: true`, `onTwos: true`, `background 'rooftop-night'`.
  - Cast: `starter-3d` at x 640, y 540, scale 1. It plays a short wave: `stand` at 0, a raised right arm at 1.5 and 3, back to `stand` at 4.5.
  - Camera: the same as the 2D starter.

- [ ] **Step 1: Write the failing browser tests.**
  - Load `starter3dShot` and draw frame 0. The canvas is not uniform, and the centre column holds character colours.
  - Two draws of the same state give identical `toDataURL` (Review Focus 4).
  - Drawing `talk: 'D'` differs from `talk: 'X'` in a crop around the head, found with `jointOnStage(0,'head')`.
  - The face `happy` differs from `neutral`.
  - `pickJoint` at `jointOnStage(0,'leftHand')` returns that bone, and 60 px away it returns null.
  - Changing `leftUpperArm.z` moves `jointOnStage(0,'leftHand')`.
  - A cast member with a missing model draws without throwing.
  - `exportMp4(stage3d, starter3dShot)`, run with a 1 s duration, gives a 1280×720 MP4.
  - Calling `dispose()` and then creating a new stage works, with no WebGL context-lost errors.
  - `s.problems` is empty.
- [ ] **Step 2: Run them.** They should FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them, then `npm run test:browser`.** All should PASS.
- [ ] **Step 5: Commit** with the message "Engine: 3D stage with VRM characters, toon look, rooftop set and effects overlay".

### Task 6: The 3D shot on the Animate page

**Files:**
- Modify: `animate.html`, `app/animate-preview.js`, `app/animate.css`, `app/voice-panel.js` (only if it needs the cast name source)
- Create: `app/pose3d-panel.js`
- Test: `tests/browser/shot3d.test.js`

**Interfaces:**
- Header: a `#shot-switch` group of two 44 px buttons, `[data-shot="2d"]` ("2D shot") and `[data-shot="3d"]` ("3D shot"), with the current one `aria-pressed="true"`. The page opens on the last shot used, remembered in `localStorage` as `seekerShot`, and defaults to the 2D shot.
- Switching:
  - flushes the pending save;
  - stops playback and sound;
  - disposes the current stage;
  - loads the other shot (`shot-1` or `shot-3d-1`, falling back to its starter);
  - creates the matching stage;
  - clears the undo stack and the selection;
  - rebuilds the panels.
  - The switch is disabled while exporting or recording.
- In the 3D shot:
  - **Characters in this shot** lists 3D models (the starter plus `loadModels`). Adding one uses `addCastMember` with the model id.
  - The 2D swap pickers are replaced by a **Face** select (`[data-face]`, with `(automatic)` plus `FACES`) on the selected key.
  - A **Pose** row (`#pose-presets button[data-pose]`) applies `applyPose` at the playhead to the selected cast member, or to member 0.
  - An **Animate on twos** checkbox (`#on-twos`), on by default for 3D.
  - **Posing:** pressing near a joint (`pickJoint`) selects that bone. Dragging horizontally rotates it by `dx * 0.5`° on the active axis, chosen in `#bone-axis` (`Bend` = z, `Twist` = y, `Turn` = x; Bend is the default). Dragging on empty space moves the character's root, as in 2D. Each drag is one undo step, and tap slop is 6 px.
  - The hint text reads "Drag a joint to pose it. Choose Bend, Twist or Turn. Drag the floor to move."
  - Voices, lip sync, captions, camera presets, effects and export work unchanged through the stage interface.
- A deleted model in the saved 3D shot opens as a stand-in, with the message `A 3D character in this shot was deleted, so a stand-in is showing in their place.`

- [ ] **Step 1: Write the failing browser tests.**
  - The page opens on the 2D shot. Clicking `[data-shot="3d"]` shows the 3D canvas.
    - The cast lists `Seeker 3D`.
    - Switching back gives the 2D shot with its fx and voices intact.
    - Neither shot's undo affects the other (Review Focus 1).
  - Dragging from the `leftHand` joint 80 px to the right changes `anim.cast[0].keys` at the playhead, setting `leftUpperArm.z` or `leftLowerArm.z`. Undo restores it.
  - `[data-pose="point"]` sets the preset parts. Face `happy` is saved on the key.
  - Importing a voice line in the 3D shot makes the mouth move: the head crop differs with the line versus after deleting it.
  - With `#on-twos` on, frames 1 and 2 are identical; with it off, they differ.
  - Exporting the 3D shot gives an MP4 with video and audio tracks.
  - After a reload the 3D shot is restored with its pose, face, voice and on-twos (Review Focus 4).
  - A deleted model gives the stand-in message, and play and export still work (Review Focus 3).
  - At 390×844, every control in the 3D shot is at least 44 px tall, and the shot switch is visible without scrolling (Review Focus 5).
  - During an export, `[data-shot]` buttons are disabled.
  - No CSP violations or page errors.
- [ ] **Step 2: Run them.** They should FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them, then `npm test` and `npm run test:browser`.** All should PASS.
- [ ] **Step 5: Commit** with the message "Animate: the 3D shot — VRM characters, joint posing, pose presets, faces, on twos".

### Task 7: Ship to Mason Live

**Files:**
- Modify: `scripts/sync-to-mason.mjs` (`STUDIO_FILES` gets every new engine, app and vendor file), and the Mason copy in Codex-Trader-AI.

- [ ] **Step 1: Run `npm test`.** The sync import check from milestone 4 should list the missing files. Add them, then run it again; it should PASS.
- [ ] **Step 2: Sync, then run `node --test tests/studio.test.mjs` in `mason_live`.** 8 of 8 should PASS, with every referenced file shipped.
- [ ] **Step 3: Check end to end from `mason_live/public` at 390×844, under the CSP:**
  - open the 3D shot;
  - pose an arm;
  - apply `point`;
  - import a voice;
  - export, and confirm the MP4 has video and audio;
  - confirm zero CSP or page problems;
  - take a screenshot and look at it.
- [ ] **Step 4: Commit and push both repos.**
  - Mason's message is "Mason Live: sync Seeker Studio milestone 5 (3D mode)".
  - Update the Mason library entry `three_js` and `three_vrm` status from `checked` to `in_use`.
