// Seeker Studio animation engine: voice sound with the Web Audio API.
// Sound is decoded from bytes and played from buffers, never through an audio element with a blob: URL, which the
// Mason security policy would block.

export const AUDIO_ERROR = "This sound couldn't be opened. Try an M4A, MP3 or WAV file.";
export const SAMPLE_RATE = 48000;

export async function decodeClip(blob) {
  try {
    return await new OfflineAudioContext(1, 1, SAMPLE_RATE).decodeAudioData(await blob.arrayBuffer());
  } catch {
    throw new Error(AUDIO_ERROR);
  }
}

// Lines that have sound and start inside the shot.
const playable = (anim, buffers) => (anim.voice || []).filter(line => buffers.has(line.clipId) && line.start < anim.duration);

// One stereo buffer as long as the shot, every line placed at its start; null when nothing sounds.
export async function mixVoice(anim, buffers, sampleRate = SAMPLE_RATE) {
  const lines = playable(anim, buffers);
  if (!lines.length) return null;
  const context = new OfflineAudioContext(2, Math.round(anim.duration * sampleRate), sampleRate);
  for (const line of lines) {
    const source = context.createBufferSource();
    source.buffer = buffers.get(line.clipId);
    source.connect(context.destination);
    source.start(line.start);
  }
  return context.startRendering();
}

// Preview playback. play() must be called from a tap so iPhone Safari allows the sound.
export function createPlayer() {
  let context = null;
  let sources = [];
  const stop = () => {
    for (const source of sources) { try { source.stop(); } catch { /* already ended */ } source.disconnect(); }
    sources = [];
  };
  return {
    play(anim, buffers, fromT) {
      stop();
      context ??= new AudioContext();
      context.resume?.().catch(() => {}); // resolves once the browser allows sound; sources wait for it
      const now = context.currentTime;
      for (const line of playable(anim, buffers)) {
        const buffer = buffers.get(line.clipId);
        const end = Math.min(line.start + buffer.duration, anim.duration);
        if (end <= fromT) continue;
        const from = Math.max(line.start, fromT);
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.connect(context.destination);
        source.start(now + (from - fromT), from - line.start, end - from);
        source.onended = () => { sources = sources.filter(s => s !== source); };
        sources.push(source);
      }
    },
    stop,
    get playing() { return sources.length > 0; }
  };
}
