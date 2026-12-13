// Seeker Studio animation engine: render a shot frame by frame and encode it to MP4.
// Uses the same evaluate() + stage.draw() path as the preview, so the file matches what you saw.
// Mediabunny comes from vendor/mediabunny.min.js (a classic script); `media` lets tests pass a stand-in.
import { evaluate, frameCount, frameTime } from './timeline.js';

export const MAX_FRAMES = 5 * 60 * 24;
const MAX_BYTES = 256 * 1024 * 1024;
const BITRATE = 3_200_000;
const AUDIO_BITRATE = 128_000;

// audio: the shot's mixed voice (an AudioBuffer) or null. When the browser has no AAC or Opus encoder
// (no WebAssembly encoder is used: the Mason security policy blocks it) the video is exported silent
// and onSilent() is called so the page can say so.
export async function exportMp4(stage, anim, { audio = null, onSilent, onProgress, signal, media = globalThis.Mediabunny } = {}) {
  const M = media;
  const total = frameCount(anim);
  if (total > MAX_FRAMES) throw new Error('Shots can be up to 5 minutes long.');
  if (total < 1) throw new Error('This shot has no frames to export.');
  const size = { width: stage.canvas.width, height: stage.canvas.height, bitrate: BITRATE };
  if (!(await M.canEncodeVideo('avc', size))) {
    throw new Error('This browser cannot encode H.264 MP4. Try opening Studio in Safari or Chrome.');
  }
  const cancelled = () => new Error('Export cancelled.');
  if (signal?.aborted) throw cancelled();

  const target = new M.BufferTarget();
  const output = new M.Output({ target, format: new M.Mp4OutputFormat({ fastStart: 'in-memory' }) });
  const video = new M.CanvasSource(stage.canvas, { codec: 'avc', quality: new M.Quality({ bitrate: BITRATE }), keyFrameInterval: 2 });
  output.addVideoTrack(video, { frameRate: anim.fps });
  let sound = null;
  if (audio) {
    const codec = await M.getFirstEncodableAudioCodec(['aac', 'opus'], { numberOfChannels: audio.numberOfChannels, sampleRate: audio.sampleRate, bitrate: AUDIO_BITRATE });
    if (codec) {
      sound = new M.AudioBufferSource({ codec, bitrate: AUDIO_BITRATE });
      output.addAudioTrack(sound);
    } else onSilent?.();
  }
  await output.start();
  try {
    if (sound) { await sound.add(audio); sound.close(); }
    let last = -1;
    for (let i = 0; i < total; i++) {
      const t = frameTime(i, anim.fps);
      stage.draw(evaluate(anim, t));
      await video.add(t, 1 / anim.fps);
      const percent = Math.floor(((i + 1) / total) * 100);
      if (percent !== last) { last = percent; onProgress?.(percent); }
      if (signal?.aborted) throw cancelled();
    }
    video.close();
    await output.finalize();
  } catch (error) {
    await output.cancel().catch(() => {});
    throw error;
  }
  if (target.buffer.byteLength > MAX_BYTES) throw new Error('This shot is too large to export (over 256 MB).');
  return new Blob([target.buffer], { type: 'video/mp4' });
}
