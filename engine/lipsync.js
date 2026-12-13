// Seeker Studio animation engine: lip sync from a voice recording.
// Pure JavaScript (no WebAssembly, which the Mason security policy blocks): per video frame it measures
// how loud the voice is and how hissy it is, and picks one of Rhubarb's mouth shapes X, A–H.

const MIN_RUN = 2; // a shape must hold this many frames, so mouths don't flicker
const SILENT_RMS = 0.01;

function frameShape(rms, zcr, peak) {
  if (rms < SILENT_RMS || rms < 0.1 * peak) return 'X';
  if (zcr > 0.3) return 'B'; // s, t, ee: teeth together
  const rel = rms / peak;
  if (zcr > 0.15 && rel < 0.5) return 'G'; // f, v
  if (rel >= 0.8) return 'D'; // aa: wide open
  if (rel >= 0.5) return zcr < 0.04 ? 'E' : 'C'; // dark o / open eh
  if (rel >= 0.25) return zcr < 0.03 ? 'F' : 'B'; // oo / clenched
  return 'A'; // m, b, p: closed lips
}

// Cues [{ t, shape }] at each change, starting at t = 0; times are frame boundaries.
export function analyseSpeech(samples, sampleRate, fps = 24) {
  const size = Math.max(1, Math.round(sampleRate / fps));
  const frames = Math.ceil(samples.length / size);
  const stats = [];
  for (let f = 0; f < frames; f++) {
    const from = f * size, to = Math.min(samples.length, from + size);
    let sum = 0, crossings = 0;
    for (let i = from; i < to; i++) {
      sum += samples[i] * samples[i];
      if (i > from && (samples[i] >= 0) !== (samples[i - 1] >= 0)) crossings++;
    }
    const n = to - from;
    stats.push({ rms: Math.sqrt(sum / n), zcr: n > 1 ? crossings / (n - 1) : 0 });
  }
  const peak = stats.reduce((m, s) => Math.max(m, s.rms), 0);
  const shapes = stats.map(s => frameShape(s.rms, s.zcr, peak));

  // Smooth: a run shorter than MIN_RUN frames takes the shape before it (or after it, at the start).
  const runs = [];
  for (const shape of shapes) {
    if (runs.length && runs.at(-1).shape === shape) runs.at(-1).length++;
    else runs.push({ shape, length: 1 });
  }
  for (let i = 0; i < runs.length; i++) {
    if (runs[i].length >= MIN_RUN || runs.length === 1) continue;
    runs[i].shape = i > 0 ? runs[i - 1].shape : runs[i + 1].shape;
  }
  const cues = [];
  let frame = 0;
  for (const run of runs) {
    if (!cues.length || cues.at(-1).shape !== run.shape) cues.push({ t: Math.round((frame / fps) * 1e6) / 1e6, shape: run.shape });
    frame += run.length;
  }
  return cues.length ? cues : [{ t: 0, shape: 'X' }];
}
