# Milestone 4: voice and lip sync (2D) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Characters talk. The owner records or imports a voice line for a cast member at the playhead. The mouth moves by itself, the line plays in the preview, its sound goes into the exported MP4, and its text can be burned in as a caption.

**Architecture:**
- Lip-sync cues are computed once, when a line is added, by a pure analyser on PCM samples. They are stored on the voice line inside the animation, so `evaluate(anim, t)` stays pure and the preview and the export pick the same mouth.
- The audio bytes live in a new IndexedDB store, `audio`.
- Sound is decoded and mixed with the Web Audio API and never goes through `blob:` media URLs. Export adds one audio track through Mediabunny with the browser's own encoder, or exports silently and says so.

**Tech Stack:** ES modules (no build step), PixiJS 8 (vendored global), Mediabunny 1.61.6 (vendored global), Web Audio API, MediaRecorder, IndexedDB, `node --test`, and Playwright Chromium.

**Spec:** `docs/superpowers/specs/2026-12-13-anime-studio-expansion-design.md` (section "4. Voice and lip sync", "Owner's answers", "Calls made after the builder check"); base spec `docs/superpowers/specs/2026-12-13-animation-engine-overhaul-design.md`.

## Global Constraints

- The pages must run under the Mason CSP, unchanged: `default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'`. That means no inline script or style, no eval, no WebAssembly, no `<audio src=blob:>`, and no workers. The only `blob:` URL allowed is the download link, the way the MP4 link already works.
- There is no build step. New files are ES modules that the pages import directly.
- Every new file must be added to `STUDIO_FILES` in `scripts/sync-to-mason.mjs`.
- Touch targets are at least 44 px. Keep the dark theme in `app/animate.css`.
- The export cap stays at 5 minutes and 256 MB.
- Voice lines are at most 60 seconds long, and imported files at most 20 MB.
- The mouth-shape names are Rhubarb's `X A B C D E F G H` (`MOUTH_SHAPES` in `engine/rig.js`).
- Saved data must never be lost. The DB upgrade from version 1 to version 2 keeps `rigs` and `animations`.
- Exact user-facing messages:
  - Sound not encoded: `This browser can't add the sound; the video is silent.`
  - Bad audio file: `This sound couldn't be opened. Try an M4A, MP3 or WAV file.`
  - Too long: `Voice lines can be up to 60 seconds.`
  - Too big: `That file is too big (over 20 MB).`
  - No microphone: `Studio can't use the microphone. Allow it in your browser settings, or import a file.`
  - Missing sound: `(sound missing)`
- Do not put model identifiers in commits.
- Commit messages end with these two lines:
  - `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
  - `Claude-Session: https://claude.ai/code/session_01BNGVrpXbtvZkN9JYxFYeeW`

## Review Focus

Each item has a test in the task named in brackets.

1. **A character with voice lines is removed from the shot.** Their lines go too, and other lines keep pointing at the right character, whose index shifts down. [Task 2]
2. **A voice line runs past the end of the shot, or is moved past it.** The start is clamped inside the shot. Lip sync, playback and the mix all stop at the shot's end. [Tasks 2, 4]
3. **A line's saved sound is gone,** because storage was cleared or the clip was pruned. The line shows `(sound missing)`. Play and export skip it without an error, and the mouth still follows the stored cues. [Task 6]
4. **A file that is not audio, too long or too big is imported.** A plain message is shown, nothing is added, and nothing is saved. [Task 6]
5. **The page is reloaded.** Lines, captions and their sounds come back. A sound used only by a line that was undone is pruned at the next start, and never during the session. [Tasks 3, 6]

---

### Task 1: Lip-sync analyser

**Files:**
- Create: `engine/lipsync.js`
- Test: `tests/engine/lipsync.test.js`

**Interfaces:**
- Produces: `analyseSpeech(samples: Float32Array, sampleRate: number, fps = 24) -> Array<{ t: number, shape: string }>`. Cues are sorted and appear only where the shape changes. The first cue is always at `t = 0`. Each `t` is a multiple of `1/fps`, rounded to 1e-6.

- [ ] **Step 1: Write the failing tests** (helpers `tone(freq, amp, secs, sr=48000)` and `noise(amp, secs)` with a seeded LCG, and `concat`)

```js
test('silence is one X cue', () => assert.deepEqual(analyseSpeech(new Float32Array(48000), 48000), [{ t: 0, shape: 'X' }]));
test('a very quiet hum is still silence', () => assert.deepEqual(analyseSpeech(tone(220, 0.005, 1), 48000), [{ t: 0, shape: 'X' }]));
test('a loud steady low vowel is wide open', () => assert.deepEqual(analyseSpeech(tone(220, 0.5, 1), 48000).map(c => c.shape), ['D']));
test('hiss is the clenched B shape', () => assert.ok(analyseSpeech(noise(0.5, 1), 48000).every(c => c.shape === 'B')));
test('speech after a pause starts on the right frame', () => {
  const cues = analyseSpeech(concat(new Float32Array(24000), tone(220, 0.5, 0.5)), 48000);
  assert.deepEqual(cues, [{ t: 0, shape: 'X' }, { t: 0.5, shape: 'D' }]);
});
test('a rising voice opens through smaller shapes first', () => {
  const shapes = analyseSpeech(ramp(220, 0.05, 0.5, 2), 48000).map(c => c.shape);   // amplitude 0.05 → 0.5 over 2 s
  assert.notEqual(shapes[0], 'D'); assert.equal(shapes.at(-1), 'D'); assert.ok(!shapes.slice(1).includes('X'));
});
test('a shape must hold at least 2 frames', () => {
  const cues = analyseSpeech(concat(tone(220, 0.5, 0.5), noise(0.5, 1 / 24), tone(220, 0.5, 0.5)), 48000);
  assert.deepEqual(cues.map(c => c.shape), ['D']);
});
test('cue times sit on frame boundaries', () => { for (const c of analyseSpeech(ramp(220, 0.05, 0.5, 2), 48000)) assert.ok(Math.abs(c.t * 24 - Math.round(c.t * 24)) < 1e-6); });
```

- [ ] **Step 2: Run `node --test tests/engine/lipsync.test.js`.** It should FAIL because the module is not found.

- [ ] **Step 3: Implement `analyseSpeech` in `engine/lipsync.js`.** Each frame is a window of `sampleRate/fps` samples. For each window, compute the RMS and the zero-crossing rate (crossings per sample, `zcr`). `peak` is the clip's largest frame RMS. Each frame gets a shape from the first rule that matches, in this order:

  | Condition | Shape |
  |---|---|
  | `rms < 0.01` or `rms < 0.1*peak` | `X` |
  | `zcr > 0.3` | `B` |
  | `zcr > 0.15` and `rel < 0.5` (`rel = rms/peak`) | `G` |
  | `rel ≥ 0.8` | `D` |
  | `rel ≥ 0.5` | `zcr < 0.04` ? `E` : `C` |
  | `rel ≥ 0.25` | `zcr < 0.03` ? `F` : `B` |
  | otherwise | `A` |

  Then smooth: a run shorter than 2 frames takes the previous shape. Finally emit only the changes. Thresholds may be tuned later, but these tests must keep passing.

- [ ] **Step 4: Run the same command.** It should PASS, and so should `npm test`.

- [ ] **Step 5: Commit** `engine/lipsync.js` and its test, with the message "Engine: lip-sync analyser (mouth shapes from voice audio)".

### Task 2: Voice lines in the animation, `evaluate`, and mouth shapes

**Files:**
- Create: `engine/voice.js`
- Modify: `engine/timeline.js` (`evaluate`), `engine/swaps.js`, `engine/edit.js`, `engine/store.js` (`looksValid` only)
- Test: `tests/engine/voice.test.js`, `tests/engine/swaps.test.js`, `tests/engine/edit.test.js`, `tests/engine/timeline.test.js`

**Interfaces:**
- Consumes the cue format from Task 1.
- Produces the line format: `anim.voice: Array<{ id: 'voice-N', clipId: string, castIndex: number, start: number, duration: number, cues: [{t, shape}], text: string }>`, plus `anim.captions: boolean` and `anim.lastVoiceNumber`.
- `engine/voice.js`:
  - `talkAt(anim, castIndex, t) -> string | null` returns the cue shape of the active line for that cast member, where a line is active while `start ≤ t < min(start+duration, anim.duration)`. When lines overlap, the one with the latest start wins. With no active line it returns `null`.
  - `captionAt(anim, t) -> string | null` returns the trimmed text of the active line with the latest start, but only when `anim.captions` is true and the text is not empty.
  - `MAX_VOICE_SECONDS = 60`.
- `evaluate` now returns `cast[i].talk` (from `talkAt`) and a top-level `caption` (from `captionAt`).
- `engine/swaps.js`:
  - `resolveShapes` handles `kind:'mouth'` sets like this. When `pose.swaps[set.id]` is unset and `pose.talk` is set, the option is `pose.talk`. If the set has no such option, it walks `MOUTH_FALLBACK[talk]` and then uses `'base'`. An explicit key always wins, and `(automatic)`, which is null and removed, hands control back.
  - Exports `MOUTH_FALLBACK = { D:['C','B'], E:['F','C','B'], F:['E','B'], G:['B','A'], H:['C','B'], C:['B'], B:['C'], A:['X'], X:['A'] }`.
  - Exports `MOUTH_OPEN = { X:1, A:1, B:1.6, C:2.4, D:3.2, E:2.6, F:2, G:1.3, H:2.2 }`.
  - Exports `mouthParts(rig) -> string[]`: the ids of parts where `id === 'mouth'` or `/mouth/i.test(name)`, but only when the rig has no mouth swap set, and otherwise `[]`.
- `engine/edit.js` gets these pure functions. Each returns a new animation and never mutates its input.
  - `addVoiceLine(anim, { clipId, castIndex, start, duration, cues, text = '' }) -> [anim, id]` snaps `start` and clamps it to `[0, duration_of_shot - 1/fps]`.
  - `moveVoiceLine(anim, id, start)`, with the same snap and clamp.
  - `setVoiceText(anim, id, text)` trims the text and cuts it to 200 characters.
  - `removeVoiceLine(anim, id)` and `setCaptions(anim, on)`.
  - `removeCastMember` also drops that member's lines and lowers by one the `castIndex` of lines whose index was higher.
- In `store.js`, `looksValid` also accepts a missing `voice`. A record whose `voice` is present but not an array counts as damaged.

- [ ] **Step 1: Write the failing tests.**
  - voice:
    - `talkAt` returns the right cue mid-line.
    - It returns null before `start` and at `start+duration`.
    - It returns null past `anim.duration` even when the line is longer (Review Focus 2).
    - On overlap, the latest start wins.
    - `captionAt` returns null when `captions` is false or the text is empty.
  - swaps:
    - A rig with mouth set options `X, A, D` and talk `D` shows `'<setId>:D'`.
    - A set with options `X, B` and talk `C` falls back to `B`; a set with only `X` and talk `D` shows `'base'`.
    - An explicit swap `A` while talking `D` shows `A`.
    - `mouthParts(starterSeeker)` is `['mouth']`.
  - edit:
    - `addVoiceLine` gives ids `voice-1`, `voice-2` and never reuses an id after a remove.
    - The start is clamped: 99 becomes `duration - 1/24`, and -1 becomes 0.
    - `removeCastMember(anim, 0)` with lines for members 0, 1 and 2 leaves two lines, with castIndex 0 and 1, in the same order (Review Focus 1).
    - The input is not mutated (deep-equal to a copy).
  - timeline:
    - `evaluate(anim, t).cast[0].talk === 'D'` while a line plays.
    - `evaluate(anim, t).caption` follows `captionAt`.
    - Old animations without `voice` still evaluate, with `talk` null and `caption` null.

- [ ] **Step 2: Run `npm test`.** The new tests should FAIL.
- [ ] **Step 3: Implement** the signatures above.
- [ ] **Step 4: Run `npm test`.** Everything should PASS, the old tests included.
- [ ] **Step 5: Commit** with the message "Engine: voice lines drive mouths and captions".

### Task 3: Audio storage (DB version 2)

**Files:**
- Modify: `engine/store.js`
- Test: `tests/browser/store.test.js`

**Interfaces:**
- Produces:
  - `openStore()` opens version 2. The upgrade creates `audio` and keeps the existing stores and records.
  - `saveClip(db, { id, blob, mime, duration })`
  - `loadClip(db, id) -> record | null`
  - `pruneClips(db, keepIds: Set<string>) -> Promise<number>`, which returns how many were deleted.
  - `newClipId() -> string` (`'clip-' + crypto.randomUUID()`).

- [ ] **Step 1: Write the failing browser tests.**
  - A version 1 database seeded with a rig and an animation, using raw `indexedDB.open(DB_NAME, 1)` in the page, still has both after `openStore()`, and the new store exists (Review Focus 5).
  - A clip round-trips, and its blob bytes are equal.
  - `loadClip` of an unknown id is `null`.
  - `pruneClips(db, new Set(['a']))` with clips `a` and `b` returns 1 and keeps `a`.
- [ ] **Step 2: Run `node --test tests/browser/store.test.js`.** It should FAIL.
- [ ] **Step 3: Implement.** Bump the version to 2 and create any missing store among `rigs`, `animations`, `audio` in `onupgradeneeded`.
- [ ] **Step 4: Run the same command, then `npm run test:browser`.** Both should PASS.
- [ ] **Step 5: Commit** with the message "Store: keep voice recordings (DB v2 audio store)".

### Task 4: Decoding, mixing and preview playback

**Files:**
- Create: `engine/audio.js`
- Test: `tests/browser/audio.test.js`

**Interfaces:**
- Produces:
  - `AUDIO_ERROR`, holding the exact bad-file message.
  - `decodeClip(blob) -> Promise<AudioBuffer>` decodes through `new OfflineAudioContext(1, 1, 48000).decodeAudioData(await blob.arrayBuffer())`. On failure it rejects with `AUDIO_ERROR`.
  - `mixVoice(anim, buffers: Map<clipId, AudioBuffer>, sampleRate = 48000) -> Promise<AudioBuffer | null>` returns 2 channels of length `round(anim.duration*sampleRate)`. Each line starts at its `start`, and lines whose clip is missing are skipped. It returns null when nothing is left to mix.
  - `createPlayer() -> { play(anim, buffers, fromT), stop(), get playing }` uses one lazily created `AudioContext` that is resumed inside `play()`. Call `play()` from a tap. A line that is already running at `fromT` starts part-way in, at offset `fromT - start`, and nothing plays past `anim.duration`.

- [ ] **Step 1: Write the failing browser tests.** In the page, build WAV bytes with a small helper (16-bit PCM, 0.5 s of 440 Hz).
  - `decodeClip` returns a buffer whose duration is about 0.5.
  - `decodeClip(new Blob(['nope']))` rejects with the exact `AUDIO_ERROR` text.
  - `mixVoice`, with a line at start 1 on a 2 s shot, is silent before 1 s and has an RMS above 0.1 in 1.1–1.4 s.
  - A line at start 1.8 with a 0.5 s clip leaves the mix exactly 2 s long (Review Focus 2).
  - A missing clip returns `null`.
  - `createPlayer().play` followed by `stop` raises no errors and leaves `playing` false.
- [ ] **Step 2: Run `node --test tests/browser/audio.test.js`.** It should FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the same command.** It should PASS.
- [ ] **Step 5: Commit** with the message "Engine: decode, mix and play voice lines with Web Audio".

### Task 5: Export with sound

**Files:**
- Modify: `engine/export.js`
- Test: `tests/browser/export.test.js`

**Interfaces:**
- Consumes `mixVoice` from Task 4.
- Changes `exportMp4(stage, anim, { audio: AudioBuffer | null = null, onSilent, onProgress, signal, media })`. The return value is still a `Blob`.
  - When `audio` is set: pick the codec with `await M.getFirstEncodableAudioCodec(['aac', 'opus'], { numberOfChannels: 2, sampleRate: audio.sampleRate })`.
  - If a codec is found: add a `new M.AudioBufferSource({ codec, bitrate: 128000 })` track and `add(audio)` it once, before the video loop.
  - If none is found: call `onSilent?.()` and export the video only.
  - Do not use the vendored WASM AAC encoder.

- [ ] **Step 1: Write the failing browser tests.**
  - An export with a 2 s mixed tone has an audio track, read with `input.getPrimaryAudioTrack()`, and the video duration is still about 6.
  - With `media = Object.assign(Object.create(Mediabunny), { getFirstEncodableAudioCodec: async () => null })`, the export succeeds without an audio track and `onSilent` was called once.
  - Without `audio`, the existing tests are unchanged.
- [ ] **Step 2: Run `node --test tests/browser/export.test.js`.** It should FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the same command.** It should PASS.
- [ ] **Step 5: Commit** with the message "Export: voice sound in the MP4, silent fallback with a message".

### Task 6: Voice panel and voice row on the Animate page

**Files:**
- Create: `app/voice-panel.js`
- Modify: `animate.html`, `app/animate-preview.js`, `app/timeline-view.js`, `app/animate.css`, `tests/browser/harness.js`
- Test: `tests/browser/voice.test.js`

**Interfaces:**
- Consumes everything above. `studio` (`globalThis.seekerAnimate`) gains `voiceBuffers: Map<clipId, AudioBuffer>` and `player`.
- The harness gets `openStudio({ media: true })`. This launches with `--use-fake-ui-for-media-stream` and `--use-fake-device-for-media-stream`, and grants `microphone`.
- DOM, in a new `<section class="tools" aria-label="Voices">` after "Characters in this shot":
  - `#voice-cast` (select: who speaks)
  - `#record-voice` (text `● Record`, which becomes `■ Stop`)
  - `#import-voice` (`<input type=file accept="audio/*">` with a 44 px label)
  - `#captions` (checkbox "Show captions")
  - `#voice-status` (`role=status`)
- Timeline: a `Voice` row (`data-track="voice"`) is drawn after the cast rows. It has one `button.clip.voice[data-voice-id]` per line, with left and width from `start` and `duration`. Its label is the text, or else the speaker's name, or `(sound missing)` when the clip didn't load. Tapping one selects `{ kind: 'voice', id }`.
- Selection panel for a voice line:
  - Hide `#ease` and show `#voice-text` (input, maxlength 200), `#voice-earlier` and `#voice-later` (move ±0.25 s), and `#save-voice` (a download link `voice-<id>.<ext>`, same `blob:` approach as the MP4 link).
  - `#delete-selection` removes the line.
- Behaviour:
  - Recording uses MediaRecorder with the first supported type of `['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm']`, and stops itself at 60 s.
  - Recording or importing goes through these steps: size check → `decodeClip` → length check → `analyseSpeech(channel 0)` → `saveClip` → `studio.edit(addVoiceLine at the playhead for #voice-cast)`.
  - Any failure shows the exact message in `#voice-status`, and nothing is saved or added.
  - Play starts `player.play` from the current time. Pause, scrub, export and leaving the page call `player.stop()`.
  - Export passes `audio: await mixVoice(...)` and `onSilent` (which appends the silent message to the Done status).
  - When the page starts:
    - load each referenced clip into `voiceBuffers` (a missing one is just left out);
    - call `navigator.storage?.persist?.()` (ignore the result);
    - call `pruneClips` with the clip ids the saved animation uses.
  - `#voice-cast` follows the cast list.
  - Edit controls are disabled during export, just like the existing ones.

- [ ] **Step 1: Write the failing browser tests** (`openStudio({ media: true })`).
  - Importing a generated WAV, set with `setInputFiles` and a buffer, adds one Voice clip. The mouth then changes between two frames inside the line: the snapshot differs from the same frame with the line deleted.
  - Recording for about 1 s and then stopping adds a clip. Recording uses the fake microphone.
  - Typing caption text and ticking `#captions` changes the bottom of the canvas at a frame inside the line.
  - After a reload, the line, its text and `#captions` are all still there, and its clip is not shown as missing (Review Focus 5).
  - Deleting a clip record from IndexedDB and then reloading shows `(sound missing)`. Play works and export finishes, with no problems recorded (Review Focus 3).
  - Importing a text file shows the exact bad-file message. A 61 s WAV shows the 60-second message. In both cases no clip is added and `audio` stays empty (Review Focus 4).
  - An export with a line has an audio track.
  - `#voice-earlier` and `#voice-later` move the clip by 0.25 s. Undo brings it back.
  - All of these record no CSP violations or page errors (`s.problems` is empty).
- [ ] **Step 2: Run `node --test tests/browser/voice.test.js`.** It should FAIL.
- [ ] **Step 3: Implement.** Keep `animate-preview.js` changes to wiring. The panel logic lives in `app/voice-panel.js` as `initVoicePanel(studio, { onChange })`. In `engine/renderer.js`:
  - Draw the caption as Pixi `Text`, centred near the bottom (white fill, dark stroke). The font is `height*0.045` px and wraps at `width*0.8`. Hide it when `state.caption` is null.
  - Scale the parts from `mouthParts` by `MOUTH_OPEN[pose.talk] ?? 1` in y. Build that list once per character in `load`.
- [ ] **Step 4: Run `node --test tests/browser/voice.test.js`, then `npm test` and `npm run test:browser`.** All should PASS.
- [ ] **Step 5: Commit** with the message "Animate: record or import voice lines, lip sync, captions".

### Task 7: Ship to Mason Live

**Files:**
- Modify: `scripts/sync-to-mason.mjs` (`STUDIO_FILES`: add `engine/lipsync.js`, `engine/voice.js`, `engine/audio.js`, `app/voice-panel.js`), `tests/engine/sync.test.js` if it lists files.
- In Codex-Trader-AI: `mason_live/public/studio/*` and `mason_live/studio_source.json`, both produced by the sync.

- [ ] **Step 1: Run `npm test`.** The sync test should fail if it checks that every imported module is listed. Otherwise, add that assertion first: every `import` in the shipped files resolves to a listed file.
- [ ] **Step 2: Add the files and run `node scripts/sync-to-mason.mjs`.** The Mason copy should be updated.
- [ ] **Step 3: In `/home/user/Codex-Trader-AI/mason_live`, run `node --test tests/studio.test.mjs`.** 8 of 8 should PASS, with every referenced file shipped and no inline code. Then confirm that `worker.mjs` sends no `Permissions-Policy` that blocks `microphone`.
- [ ] **Step 4: Check end to end from `mason_live/public` at 390×844, under the Mason CSP:**
  - import a WAV for Seeker;
  - check that the mouth moves;
  - turn captions on;
  - export, and confirm the MP4 has an audio track;
  - confirm zero CSP or page problems.
- [ ] **Step 5: Commit and push both repos.**
  - Seeker is pushed with `git -c push.negotiate=true push`.
  - Mason's message is "Mason Live: sync Seeker Studio milestone 4 (voice and lip sync)".
