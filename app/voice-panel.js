// Animate page: voice lines. Record or import a line for a character at the playhead; the mouth follows
// it (lip sync), it plays with the preview, it goes into the MP4, and its text can be a caption.
import { analyseSpeech } from '../engine/lipsync.js';
import { decodeClip, mixVoice, createPlayer } from '../engine/audio.js';
import { MAX_VOICE_SECONDS } from '../engine/voice.js';
import { addVoiceLine, moveVoiceLine, setVoiceText, setCaptions } from '../engine/edit.js';
import { saveClip, loadClip, pruneClips, newClipId } from '../engine/store.js';
import { frameTime } from '../engine/timeline.js';

const $ = id => document.getElementById(id);
const MAX_BYTES = 20 * 1024 * 1024;
const NUDGE = 0.25;
const MIC_ERROR = "Studio can't use the microphone. Allow it in your browser settings, or import a file.";
export const MISSING = '(sound missing)';
const RECORD_TYPES = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'];
const EXTENSIONS = { 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/aac': 'aac', 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/wave': 'wav', 'audio/webm': 'webm', 'audio/ogg': 'ogg' };
const extension = mime => EXTENSIONS[String(mime).split(';')[0]] ?? 'audio';

// getDb() is the open store, or null when autosave is off (lines then last only for this visit).
export function initVoicePanel(studio, { getDb, setPlaying }) {
  studio.voiceBuffers = new Map(); // clipId -> AudioBuffer
  studio.voiceBlobs = new Map(); // clipId -> { blob, mime }, for "Save a copy"
  studio.player = createPlayer();
  const status = text => { $('voice-status').textContent = text; };
  let recorder = null, recordTimer = 0;
  const copies = new Map(); // clipId -> data: URL for "Save a copy" (no blob: URLs)

  async function addLine(blob, mime) {
    if (blob.size > MAX_BYTES) throw new Error('That file is too big (over 20 MB).');
    const buffer = await decodeClip(blob);
    if (buffer.duration > MAX_VOICE_SECONDS + 0.05) throw new Error('Voice lines can be up to 60 seconds.');
    const cues = analyseSpeech(buffer.getChannelData(0), buffer.sampleRate, studio.anim.fps);
    const clip = { id: newClipId(), blob, mime, duration: buffer.duration };
    const db = getDb();
    if (db) await saveClip(db, clip);
    studio.voiceBuffers.set(clip.id, buffer);
    studio.voiceBlobs.set(clip.id, { blob, mime });
    // An export owns the stage and the edit controls; the line joins the shot once it has finished.
    while (studio.exporting) await studio.exportDone;
    const castIndex = Math.min(Number($('voice-cast').value) || 0, studio.anim.cast.length - 1);
    let id = null;
    studio.edit(a => { const [next, added] = addVoiceLine(a, { clipId: clip.id, castIndex, start: frameTime(studio.frame, a.fps), duration: buffer.duration, cues }); id = added; return next; });
    studio.selection = { kind: 'voice', id };
    studio.refresh();
  }

  const guarded = async (blob, mime) => {
    status('Adding the voice line…');
    try { await addLine(blob, mime); status(''); } catch (error) { status(error.message); }
  };

  $('import-voice').addEventListener('change', async () => {
    const file = $('import-voice').files?.[0];
    $('import-voice').value = '';
    if (!file) return;
    setPlaying(false);
    await guarded(file, file.type || 'audio/mpeg');
  });

  const stopRecording = () => { clearTimeout(recordTimer); if (recorder?.state === 'recording') recorder.stop(); };
  $('record-voice').addEventListener('click', async () => {
    if (recorder) { stopRecording(); return; }
    setPlaying(false);
    let stream;
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') throw new Error('unsupported');
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch { status(MIC_ERROR); return; }
    const mimeType = RECORD_TYPES.find(type => MediaRecorder.isTypeSupported?.(type));
    const chunks = [];
    recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    recorder.addEventListener('dataavailable', e => { if (e.data.size) chunks.push(e.data); });
    recorder.addEventListener('stop', async () => {
      stream.getTracks().forEach(track => track.stop());
      const mime = recorder.mimeType || mimeType || 'audio/webm';
      recorder = null;
      $('record-voice').textContent = '● Record';
      await guarded(new Blob(chunks, { type: mime }), mime);
    });
    recorder.start();
    recordTimer = setTimeout(stopRecording, MAX_VOICE_SECONDS * 1000);
    $('record-voice').textContent = '■ Stop';
    status('Recording… tap Stop when you are done.');
  });

  $('captions').addEventListener('change', () => studio.edit(a => setCaptions(a, $('captions').checked)));
  $('voice-text').addEventListener('change', () => {
    const id = studio.selection?.id;
    if (studio.selection?.kind === 'voice') studio.edit(a => setVoiceText(a, id, $('voice-text').value));
  });
  const nudge = by => {
    const line = selectedLine();
    if (line) studio.edit(a => moveVoiceLine(a, line.id, line.start + by));
  };
  $('voice-earlier').addEventListener('click', () => nudge(-NUDGE));
  $('voice-later').addEventListener('click', () => nudge(NUDGE));

  const voiceControls = () => ['record-voice', 'import-voice', 'captions', 'voice-cast', 'voice-text', 'voice-earlier', 'voice-later'].map($);
  const selectedLine = () => (studio.selection?.kind === 'voice' ? (studio.anim.voice || []).find(line => line.id === studio.selection.id) : null);

  return {
    selectedLine,
    // Timeline label for a line: its caption, else the speaker, flagged when its sound didn't load.
    label(line) {
      const name = line.text || studio.rigs[studio.anim.cast[line.castIndex]?.rigId]?.name || 'Voice';
      return studio.voiceBuffers.has(line.clipId) ? name : name + ' ' + MISSING;
    },
    missing: line => !studio.voiceBuffers.has(line.clipId),
    // Selection panel for a voice line (null hides the voice tools).
    showSelection(line) {
      $('voice-tools').hidden = !line;
      if (!line) return;
      if (document.activeElement !== $('voice-text')) $('voice-text').value = line.text || '';
      const copy = studio.voiceBlobs.get(line.clipId);
      const link = $('save-voice');
      link.hidden = !copies.has(line.clipId);
      if (!copy) return;
      link.download = line.id + '.' + extension(copy.mime);
      if (copies.has(line.clipId)) { link.href = copies.get(line.clipId); return; }
      const reader = new FileReader();
      reader.onload = () => {
        copies.set(line.clipId, reader.result);
        if (studio.selection?.kind === 'voice' && studio.selection.id === line.id) { link.href = reader.result; link.hidden = false; }
      };
      reader.readAsDataURL(copy.blob.type ? copy.blob : new Blob([copy.blob], { type: copy.mime }));
    },
    refresh() {
      const select = $('voice-cast'), chosen = select.value;
      select.replaceChildren(...studio.anim.cast.map((member, index) => {
        const option = document.createElement('option');
        option.value = String(index);
        option.textContent = studio.rigs[member.rigId]?.name ?? member.rigId;
        return option;
      }));
      if (chosen && Number(chosen) < studio.anim.cast.length) select.value = chosen;
      $('captions').checked = !!studio.anim.captions;
    },
    controls: () => voiceControls(),
    play(fromT) {
      // iPhone Safari mutes Web Audio with the ring/silent switch unless the page asks to play media.
      if (navigator.audioSession) navigator.audioSession.type = 'playback';
      studio.player.play(studio.anim, studio.voiceBuffers, fromT);
    },
    stop: () => { stopRecording(); studio.player.stop(); },
    stopRecording,
    recording: () => !!recorder,
    enable: () => { for (const control of voiceControls()) control.disabled = false; },
    // { audio, failed }: failed means there were lines to hear but the mix could not be made.
    async mix() {
      try { return { audio: await mixVoice(studio.anim, studio.voiceBuffers), failed: false }; }
      catch { return { audio: null, failed: true }; }
    },
    // Loads the sounds the shot uses, then forgets recordings no saved shot uses any more.
    // keep: clip ids of a saved shot that couldn't be opened, so its sounds are never deleted.
    async load(db, keep = [], { prune = true } = {}) {
      const ids = new Set((studio.anim.voice || []).map(line => line.clipId));
      for (const id of ids) {
        try {
          const clip = await loadClip(db, id);
          if (!clip) continue;
          studio.voiceBuffers.set(id, await decodeClip(clip.blob));
          studio.voiceBlobs.set(id, { blob: clip.blob, mime: clip.mime });
        } catch { /* shown as (sound missing) */ }
      }
      if (prune) await pruneClips(db, new Set([...ids, ...keep])).catch(() => 0);
      document.body.dataset.pruned = 'yes';
    }
  };
}
