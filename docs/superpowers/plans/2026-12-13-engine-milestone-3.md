# Engine Milestone 3 — Characters (rig builder, swap sets) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The owner can build their own characters on an iPhone — layers with shapes or imported pictures, pivots, parents, eye/mouth/expression swap sets — and put them into the Animate shot.

**Architecture:** Rig editing is a set of pure functions (`engine/rig-edit.js`) over the rig model, like `engine/edit.js` is for animations. Which shape a part shows (base, a swap option, a blink state) is decided by a pure resolver (`engine/swaps.js`) that the renderer applies, so preview and export stay identical. A new page `characters.html` (with `app/characters.js`) edits rigs and autosaves them to the existing `rigs` store; `animate.html` loads saved rigs, can add/remove cast members, and set swap options on keys. Pictures are stored as Blobs and decoded with `createImageBitmap` (no `blob:` URLs — the Mason CSP forbids them).

**Tech Stack:** Plain ES modules, PixiJS 8 (global `PIXI`), IndexedDB, `node --test`, Playwright Chromium.

**Spec:** `docs/superpowers/specs/2026-12-13-animation-engine-overhaul-design.md` (Characters tab, `engine/rig.js`, Data). Milestones 1–2 plans in the same folder show the existing interfaces.

## Global Constraints

- Static site, no build step; no new vendored libraries in this milestone.
- Mason CSP, verbatim: `default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'` — no inline script/style/handlers, no eval/`new Function`, no `blob:` URLs, no workers. CSSOM (`el.style.x =`) is fine.
- iPhone Safari: touch-first, 44px minimum tap target, no hover-only UI, safe-area padding.
- Storage: IndexedDB `seeker_studio_anim_v1` (version 1) stores `rigs` and `animations`, keyPath `id`. Image parts are stored as Blobs inside the rig record. Do not bump the DB version.
- Mouth swap names are Rhubarb's: `X A B C D E F G H`. Eye swap names: `open half closed`.
- Part ids never change after creation (keys reference them); only the display `name` is editable. New ids are `part-N`, swap set ids `mouth`, `eyes`, `swap-N`.
- Imported pictures are shrunk so the longer side is at most 1024 px, stored as PNG.
- Canon character cards are NOT linked in this milestone (they live inside `index.html` until milestone 5); a character's name is free text. Do not copy canon data.
- Every page change is mirrored to Mason Live by `scripts/sync-to-mason.mjs`; `STUDIO_FILES` must list every new file.
- Copy is plain and friendly; errors say what to do next.

## Review Focus

1. A full-size phone photo (4032×3024 JPEG) imported as a part → stored ≤1024 px and the editor stays responsive; a file the browser can't decode (e.g. HEIC on Chrome) → "This picture couldn't be opened. Try a PNG or JPEG." and nothing changes. (Task 4)
2. Deleting a part that keys, swap sets or `eyes` reference → the rig stays valid and Animate still opens the saved shot; key values for the missing part are ignored. (Tasks 1, 5)
3. Deleting a character that the saved shot uses → refused with "Seeker is in your shot. Remove them from the shot in Animate first."; renaming never breaks the shot. (Task 6)
4. Moving a pivot or changing a part's parent → the part does not jump on screen at rest pose. (Task 1)
5. A character with no eye parts, no eye swap set, or a swap option missing a shape for one of its parts → blink is a no-op / falls back to scaling, and the missing part shows its base shape. (Task 2)

---

### Task 1: Rig model v2 and pure rig edits

**Files:**
- Modify: `engine/rig.js`
- Create: `engine/rig-edit.js`
- Test: `tests/engine/rig.test.js` (extend), `tests/engine/rig-edit.test.js`

**Interfaces:**
- Consumes: existing `validateRig(rig)`, `partOrder(rig)`.
- Produces (rig.js): `MOUTH_SHAPES = ['X','A','B','C','D','E','F','G','H']`, `EYE_STATES = ['open','half','closed']`, `rootPart(rig) → part` (first part with `parent == null`), `validateRig` accepting shape `{type:'image', w, h, image: Blob}` (w, h > 0) and `rig.swaps = [{id, label, kind:'mouth'|'eyes'|'custom', parts:[partId], options:{[name]: {[partId]: shape}}}]`.
- Produces (rig-edit.js), each returns a NEW rig and never mutates its input (structuredClone; Blobs survive):
  - `addPart(rig, {parent, name, shape}) → [rig, partId]` — rest `{x:0,y:0,rotation:0}`, pivot at `(w/2, 0)`, z one above its highest sibling.
  - `removePart(rig, partId)` — children re-attached to the removed part's parent keeping their on-screen place; id removed from `eyes`, from every swap set's `parts` and options. Throws `A character needs at least one part.` on the last part.
  - `updatePart(rig, partId, patch)` — `patch` may hold `name`, `z`, `shape` (shape is merged).
  - `movePart(rig, partId, dx, dy)` — rest += (dx, dy) in parent space.
  - `movePivot(rig, partId, dx, dy)` — pivot += d (part space); rest += d rotated by `rest.rotation`; every child's rest −= d. Net effect: nothing moves on screen.
  - `setParent(rig, partId, parentId | null)` — keeps the on-screen rest position; throws `A part can't be attached to its own child.` on a cycle.
  - `setEye(rig, partId, on)`.
  - `addSwapSet(rig, kind, {label, parts}) → [rig, setId]` — `mouth` options `MOUTH_SHAPES`, `eyes` options `EYE_STATES`, `custom` one option `neutral`; every option starts as a copy of each target part's base shape. Throws `This character already has mouth shapes.` / `…eye states.` on a second mouth/eyes set.
  - `addSwapOption(rig, setId, name)` (custom only; duplicate name throws), `setSwapShape(rig, setId, option, partId, shape)`, `removeSwapSet(rig, setId)`.

- [ ] **Step 1: Write failing tests** in `tests/engine/rig-edit.test.js` and extend `tests/engine/rig.test.js`:
  - `validateRig accepts image shapes and swap sets, rejects swaps naming unknown parts or bad mouth names` (e.g. option `Z` in a mouth set throws `/mouth shape/`).
  - `rootPart returns the part without a parent` (`rootPart(starterRig).id === 'torso'`).
  - `edits never mutate the input` — `JSON.stringify(starterRig)` unchanged after one call of each edit.
  - `movePivot keeps the part and its children in place` — compute rest-pose world position of `armR_lower`'s pivot-relative corner and of `handR` via a test helper `worldPoint(rig, partId, localX, localY)` (chain rest + rotation − pivot up the parents); equal within 1e-9 before/after `movePivot(rig,'armR_lower', 5, -3)`.
  - `setParent keeps the on-screen position and refuses cycles` (`setParent(r,'head','handR')` keeps head's world point; `setParent(r,'torso','head')` throws `/own child/`).
  - `removePart re-attaches children in place and cleans eyes and swap sets` (remove `head`: `eyeL` now child of `torso` at the same world point; `eyes` no longer lists removed ids when removing `eyeL`; last-part throws).
  - `addSwapSet seeds options from base shapes; second mouth set throws`.
- [ ] **Step 2: Run** `npm test` — the new tests FAIL (missing exports).
- [ ] **Step 3: Implement** `rig.js` additions and `rig-edit.js`. Put the world-point math in `rig-edit.js` as an exported `worldPoint(rig, partId, x, y)` and reuse it for `setParent`/`removePart` (the test uses the same export).
- [ ] **Step 4: Run** `npm test` — all pass.
- [ ] **Step 5: Commit** `engine: rig model v2 (images, swap sets) and pure rig edits`.

### Task 2: Swap resolution in the timeline and renderer (shapes, pictures, blink)

**Files:**
- Create: `engine/swaps.js`, `engine/images.js` (decode half only; shrink is Task 4)
- Modify: `engine/timeline.js`, `engine/renderer.js`
- Test: `tests/engine/swaps.test.js`, `tests/engine/timeline.test.js` (extend), `tests/browser/render-swaps.test.js`

**Interfaces:**
- Consumes: Task 1 rig shape/swap format.
- Produces:
  - Pose keys may hold `swaps: {[setId]: optionName}`. `evaluate` returns `cast[i].swaps` — step values, chosen like `flip` (from the earlier key until the next key is reached), merged across keys: for each set, the latest key ≤ t that names it.
  - `resolveShapes(rig, pose) → Map<partId, string>` in `swaps.js`: value `'base'` or `'<setId>:<option>'`. Eye set: if the rig has an `eyes` set, `blink >= 0.6 → 'closed'`, `blink >= 0.2 → 'half'` (or `'closed'` when there is no `half`), else the key's eye option or `open`. A swap option that has no shape for a part leaves that part `'base'`.
  - `usesEyeScale(rig) → boolean` — true when the rig has `eyes` parts but no `eyes` swap set (keeps today's scale blink).
  - `decodeImages(rigs) → Promise<Map<Blob, ImageBitmap>>` in `images.js` — every image Blob in base shapes and swap options, decoded with `createImageBitmap`; failures are skipped.
  - Renderer: `stage.load(anim, rigsById, images = new Map())`. Each part node holds one display object per shape key (`base` plus each option targeting it); `draw` shows only the resolved one. Image shapes render as a `PIXI.Sprite` from `Texture.from(bitmap)` sized `w×h`, wrapped in a container whose `pivot` is the part pivot; a missing bitmap draws a grey `0x555566` rect. All shape objects keep `eventMode 'static'` and `seekerPart`.
  - Renderer: `toPartSpace(castIndex, partId, x, y, {parent = false}) → {x, y}` — stage pixels to the part's (or its parent's) local space; used by Task 6.
- [ ] **Step 1: Write failing tests:**
  - `evaluate steps swaps and merges them across keys` — keys t0 `{mouth:'A'}`, t1 `{eyes:'half'}`, t2 `{mouth:'E'}`: at 1.5 → `{mouth:'A', eyes:'half'}`; at 2 → `{mouth:'E', eyes:'half'}`.
  - `resolveShapes picks blink states, falls back to closed without half, and to base for a missing option shape`.
  - `a rig with eye parts but no eye set keeps scale blink; a rig without eyes is a no-op` (`usesEyeScale`).
  - Browser `render-swaps.test.js` (using the harness, under the CSP): load a rig whose mouth set's `E` option is a 30×30 `0x00ff00` rect; draw a pose with `swaps:{mouth:'E'}` → a green pixel at the mouth; with `'X'` → none. Load a part with an image shape (a red PNG Blob made in-page with a canvas and `toBlob`), `decodeImages`, draw → a red pixel; with an empty images map → a grey pixel. No CSP problems.
- [ ] **Step 2: Run** `npm test` and `node --test tests/browser/render-swaps.test.js` — FAIL.
- [ ] **Step 3: Implement.** Keep the existing eye-glow child and scale blink when `usesEyeScale(rig)`.
- [ ] **Step 4: Run** `npm test && npm run test:browser` — all pass (milestone 1–2 tests unchanged).
- [ ] **Step 5: Commit** `engine: swap sets, pictures and blink states in the renderer`.

### Task 3: Saving rigs

**Files:**
- Modify: `engine/store.js`
- Test: `tests/browser/store.test.js` (extend)

**Interfaces:**
- Produces: `saveRig(db, rig)`, `loadRigs(db) → Promise<rig[]>` (records failing `validateRig` are skipped), `deleteRig(db, id)`. A saved rig whose id is `seeker` overrides the built-in starter.
- [ ] **Step 1: Failing browser test** `a saved rig with a picture survives a reload and a damaged rig is skipped` — in-page: `openStore`, `saveRig` a rig whose part has an image Blob, put a second record `{id:'bad'}` directly, reload, `loadRigs` → one rig, its Blob `size` matches.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm run test:browser` — pass.
- [ ] **Step 5: Commit** `engine: save and load rigs`.

### Task 4: Importing pictures

**Files:**
- Modify: `engine/images.js`
- Test: `tests/browser/images.test.js`

**Interfaces:**
- Produces: `shrinkImage(blob, max = 1024) → Promise<{blob, w, h}>` — `createImageBitmap(blob)`, draw into a `<canvas>` scaled so the longer side ≤ `max` (never enlarged), `canvas.toBlob(…, 'image/png')`. Rejects with `Error('This picture couldn\'t be opened. Try a PNG or JPEG.')` when decoding fails.
- [ ] **Step 1: Failing tests:** `a 4032×3024 picture is shrunk to 1024×768 PNG`; `a small picture keeps its size`; `bytes that aren't a picture reject with the friendly message`.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.** Close the ImageBitmap after drawing.
- [ ] **Step 4: Run** — pass.
- [ ] **Step 5: Commit** `engine: shrink imported pictures`.

### Task 5: Your characters in Animate

**Files:**
- Modify: `engine/edit.js`, `app/animate-preview.js`, `animate.html`, `app/animate.css`
- Test: `tests/engine/edit.test.js` (extend), `tests/browser/cast.test.js`

**Interfaces:**
- Consumes: `loadRigs`, `decodeImages`, `rootPart`, `stage.load(anim, rigs, images)`, `evaluate(...).cast[i].swaps`.
- Produces:
  - `addCastMember(anim, rigId, t) → anim` — one key at `t` (snapped) with pose `{x: anim.width/2 + 180*(n%3) - 180, y: 540, scale: 1.4, flip: false, parts: {}}` where n is the current cast count.
  - `removeCastMember(anim, index)` — returns the same object for the last member.
  - `setSwap(anim, castIndex, setId, option, t)` — auto-keys at t like `setPartRotation`, sets `pose.swaps[setId]`.
  - Animate start: `studio.rigs` = built-in starter, then saved rigs over it; `studio.images` = `decodeImages(Object.values(studio.rigs))`; `canOpen` keeps checking every cast `rigId` exists.
  - Dragging a rig's `rootPart` moves the character (replaces the hard-coded `'torso'`).
  - `animate.html`: a "Characters in this shot" section `#cast` listing members (`button[data-remove-cast=i]`, disabled when only one), a `select#add-cast` of all rigs plus `button#add-cast-button`; a header link `<a href="characters.html">Characters</a>`; in `#selection`, when a cast key is selected, one `select[data-swap=setId]` per swap set of that rig (label = set label; first choice `(automatic)` = remove the swap).
- [ ] **Step 1: Failing tests:**
  - Engine: `addCastMember spreads characters; removeCastMember keeps the last one; setSwap auto-keys and is undoable as one step`.
  - Browser `cast.test.js`: saved custom rig (seeded via `saveRig` in page, then reload) appears in `#add-cast`; adding it adds a timeline row and the stage draws it; removing it removes the row; a custom rig whose root part is `body` can be dragged to move; a saved shot whose key has `parts.deletedPart` still opens (Review Focus 2); selecting a key of a rig with a custom `swap-1` set shows the `select[data-swap="swap-1"]` and changing it sets `pose.swaps`.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test && npm run test:browser` — pass.
- [ ] **Step 5: Commit** `studio: your characters in Animate (cast, swaps)`.

### Task 6: Characters page — character list, layers and posing the rig

**Files:**
- Create: `characters.html`, `app/characters.js`, `app/characters.css`
- Modify: `scripts/sync-to-mason.mjs`, `tests/engine/sync.test.js`
- Test: `tests/browser/characters.test.js`

**Interfaces:**
- Consumes: Task 1 edits, Task 2 renderer (`toPartSpace`), Task 3 store, `loadAnimation(db,'shot-1')`.
- Produces: page global `globalThis.seekerCharacters = { rig, rigs, selected, mode, undoStack, edit(fn), undo() }`; `document.body.dataset.stage` = `ready | error` like Animate; `body.dataset.saved = 'yes'` after an autosave (300 ms).
- Page layout (ids are the test contract):
  - header: `<a class="back" href="./">← Animate</a>`, title "Characters".
  - `#character-list` of `button[data-rig=id]`, `button#new-character` (prompt-free: creates "New character" from a copy of the starter's parts with id `rig-<Date.now()>`), `input#character-name`, `button#duplicate-character`, `button#delete-character` (for `seeker`: label "Restore original", deletes the saved override after `confirm`).
  - `#rig-stage` (720×720 preview: one cast member, no background, `blink:false`, pose swaps from the swap editor's preview choice); mode buttons `button[data-mode=move]` "Move part" / `button[data-mode=pivot]` "Move pivot".
  - `#layers`: `button[data-part=id]` per part in `partOrder`, indented by depth via CSSOM `paddingLeft`; `button#add-part`.
  - `#part-panel` (hidden with no selection): `input#part-name`, `select#part-parent` (excluding itself and its descendants; `(none)`), `select#part-shape` Box/Oval/Picture, `input#part-color` (`type=color`), `input#part-w`, `input#part-h`, `button#part-back`, `button#part-forward`, `input#part-eye` (checkbox "Blinks like an eye"), `input#part-image` (`type=file accept="image/*"`, Task 7 wires it), `button#delete-part`.
  - `button#undo`, `#save-status`.
- Behaviour: tapping a part on the stage selects it; dragging in Move-part mode calls `movePart` with the drag delta in parent space (`toPartSpace(…, {parent:true})`), Move-pivot mode calls `movePivot` in part space; one drag = one undo step; tap slop 6 screen px as in Animate. Deleting a character refused when `loadAnimation(db,'shot-1')` uses it: `<Name> is in your shot. Remove them from the shot in Animate first.` Animate's header links here; this page's header links back.
- [ ] **Step 1: Failing browser tests** (`characters.test.js`, under the CSP, also at 390×844): page ready with no problems; Seeker listed; New character creates and autosaves (survives reload); renaming keeps the id; selecting a layer shows its panel; changing width redraws (pixel check) and is undoable; dragging a part in Move-part mode changes its `rest`, in Move-pivot mode changes `pivot` without moving the part's pixels; deleting a character used by the shot shows the refusal (Review Focus 3); every visible button is ≥44 px tall. Sync test: `STUDIO_FILES` includes `characters.html`, `app/characters.js`, `app/characters.css`, `engine/rig-edit.js`, `engine/swaps.js`, `engine/images.js`, and characters.html is synced under its own name.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.** Re-`load` the stage after each edit (rigs are small).
- [ ] **Step 4: Run** all suites — pass.
- [ ] **Step 5: Commit** `studio: Characters page (layers, pivots, parents)`.

### Task 7: Characters page — pictures and swap sets, then Mason Live

**Files:**
- Modify: `characters.html`, `app/characters.js`, `app/characters.css`
- Test: `tests/browser/characters.test.js` (extend); Mason: `/home/user/Codex-Trader-AI/mason_live/tests/studio.test.mjs`

**Interfaces:**
- Consumes: `shrinkImage`, `decodeImages`, Task 1 swap edits.
- Produces (ids): `#swap-sets` with `button#add-mouth`, `button#add-eyes`, `button#add-expression`; per set a `button[data-set=id]`; when a set is selected: `#swap-options` of `button[data-option=name]` (+ `button#add-option` for custom sets, using `input#option-name`), and per target part a row with `select[data-swap-shape=partId]` Box/Oval/Picture and `input[data-swap-image=partId]` (`type=file`). The selected option is what the preview shows.
- Picture import (`#part-image` and swap rows): `shrinkImage` → shape `{type:'image', image: blob, w, h}` scaled so its longer side equals the part's current longer side; failure shows the friendly message in `#save-status` and changes nothing.
- [ ] **Step 1: Failing tests:** picking a picture file (Playwright `setInputFiles` with a generated PNG) turns the part into a picture and the stage shows its colour; a non-image file shows `couldn't be opened` and leaves the rig unchanged (Review Focus 1); Add mouth shapes creates 9 options; editing option `E`'s shape changes the preview only when `E` is selected; Add expression + Add option "angry" works; the rig with sets survives a reload.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test && npm run test:browser` — pass.
- [ ] **Step 5: Mason Live.** Run `node scripts/sync-to-mason.mjs /home/user/Codex-Trader-AI/mason_live/public`. Extend `studio.test.mjs` so the inline-code and shipped-files checks also run on `studio/characters.html`. Run `node --test mason_live/tests/studio.test.mjs` — pass. Commit both repos and push the branch.
