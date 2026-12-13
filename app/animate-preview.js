// Milestone 1 preview page: play and scrub the starter shot.
import { createStage, setBackgrounds } from '../engine/renderer.js';
import { evaluate, frameCount, frameTime } from '../engine/timeline.js';
import { starterRig, starterShot, backgrounds } from '../engine/starter.js';
import { exportMp4 } from '../engine/export.js';

const $ = id => document.getElementById(id);
const fmt = t => Math.floor(t / 60) + ':' + (t % 60).toFixed(1).padStart(4, '0');

export const studio = { stage: null, anim: starterShot, rigs: { [starterRig.id]: starterRig }, frame: 0, playing: false };
globalThis.seekerAnimate = studio;

function show(frame) {
  const { anim, stage } = studio;
  studio.frame = Math.max(0, Math.min(frameCount(anim), frame));
  const t = frameTime(studio.frame, anim.fps);
  stage.draw(evaluate(anim, t));
  $('scrub').value = String(studio.frame);
  $('time').textContent = fmt(t) + ' / ' + fmt(anim.duration);
}

let startWall = 0, startFrame = 0, rafId = 0;
function tick(now) {
  rafId = 0;
  if (!studio.playing) return;
  const total = frameCount(studio.anim);
  const frame = startFrame + Math.floor(((now - startWall) / 1000) * studio.anim.fps);
  show(total ? frame % (total + 1) : 0);
  rafId = requestAnimationFrame(tick);
}

export function setPlaying(on) {
  if (studio.exporting) on = false; // the stage belongs to the exporter until it finishes
  if (rafId) { cancelAnimationFrame(rafId); rafId = 0; } // never run two playback loops
  studio.playing = on;
  $('play').textContent = on ? '❚❚' : '▶';
  $('play').setAttribute('aria-label', on ? 'Pause' : 'Play');
  if (on) { startWall = performance.now(); startFrame = studio.frame >= frameCount(studio.anim) ? 0 : studio.frame; rafId = requestAnimationFrame(tick); }
}
studio.show = show;
studio.setPlaying = setPlaying;

let downloadUrl = null;
async function runExport() {
  const button = $('export'), status = $('export-status'), link = $('download');
  const shownFrame = studio.frame;
  setPlaying(false);
  studio.exporting = true;
  button.disabled = $('play').disabled = $('scrub').disabled = true;
  link.hidden = true;
  status.textContent = 'Rendering 0%…';
  try {
    const blob = await exportMp4(studio.stage, studio.anim, { onProgress: p => { status.textContent = 'Rendering ' + p + '%…'; } });
    studio.lastExport = blob;
    if (downloadUrl) URL.revokeObjectURL(downloadUrl);
    downloadUrl = URL.createObjectURL(blob);
    link.href = downloadUrl;
    link.download = 'seeker-' + studio.anim.id + '.mp4';
    link.hidden = false;
    status.textContent = 'Done — ' + studio.anim.duration.toFixed(1) + ' s MP4 ready.';
  } catch (error) {
    status.textContent = error.message;
  } finally {
    studio.exporting = false;
    show(shownFrame);
    button.disabled = $('play').disabled = $('scrub').disabled = false;
  }
}

async function start() {
  try {
    setBackgrounds(backgrounds);
    studio.stage = await createStage($('stage'), { width: studio.anim.width, height: studio.anim.height });
    studio.stage.load(studio.anim, studio.rigs);
  } catch (error) {
    console.warn("stage start failed:", error && (error.stack || error.message));
    $('stage-error').textContent = "This browser couldn't start the animation stage.";
    $('stage-error').hidden = false;
    document.body.dataset.stage = 'error';
    return;
  }
  $('scrub').max = String(frameCount(studio.anim));
  $('scrub').addEventListener('input', () => { setPlaying(false); show(Number($('scrub').value)); });
  $('play').addEventListener('click', () => setPlaying(!studio.playing));
  $('export').addEventListener('click', runExport);
  $('export').disabled = false;
  show(0);
  document.body.dataset.stage = 'ready';
  document.dispatchEvent(new CustomEvent('stage-ready'));
}
start();
