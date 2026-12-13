// Copies the Seeker Studio animation page into the MasonAI website (Mason Live) so it is
// served at /studio/. Usage: node scripts/sync-to-mason.mjs <path-to>/mason_live/public
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export const STUDIO_FILES = [
  'animate.html',
  'app/animate.css',
  'app/animate-preview.js',
  'app/timeline-view.js',
  'characters.html',
  'app/characters.js',
  'app/characters.css',
  'engine/timeline.js',
  'engine/rig.js',
  'engine/starter.js',
  'engine/renderer.js',
  'engine/export.js',
  'engine/fx.js',
  'engine/edit.js',
  'engine/store.js',
  'engine/rig-edit.js',
  'engine/swaps.js',
  'engine/images.js',
  'engine/lipsync.js',
  'engine/voice.js',
  'engine/poses3d.js',
  'engine/audio.js',
  'app/voice-panel.js',
  'app/models-panel.js',
  'engine/models.js',
  'engine/starter3d.js',
  'engine/stage3d.js',
  'engine/overlay2d.js',
  'app/pose3d-panel.js',
  'vendor/pixi.min.js',
  'vendor/pixi-unsafe-eval.min.js',
  'vendor/mediabunny.min.js',
  'vendor/three/three.module.js',
  'vendor/three/three.core.js',
  'vendor/three/GLTFLoader.js',
  'vendor/three/BufferGeometryUtils.js',
  'vendor/three/SkeletonUtils.js',
  'vendor/three/three-vrm.module.js'
];

export function syncToMason(publicDir) {
  if (!publicDir) throw new Error('Give the Mason Live public folder, e.g. ../Codex-Trader-AI/mason_live/public');
  const target = join(resolve(publicDir), 'studio');
  rmSync(target, { recursive: true, force: true });
  for (const file of STUDIO_FILES) {
    const dest = join(target, file === 'animate.html' ? 'index.html' : file);
    mkdirSync(dirname(dest), { recursive: true });
    cpSync(join(root, file), dest);
  }
  return { target, files: STUDIO_FILES.length };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { target, files } = syncToMason(process.argv[2]);
  let commit = 'unknown';
  try { commit = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(); } catch {}
  // Provenance note lives next to public/, not inside it, so it is not served.
  writeFileSync(join(resolve(process.argv[2]), '..', 'studio_source.json'),
    JSON.stringify({ repo: 'Hazeues12/Seeker-s-Studio-AI', commit, files: STUDIO_FILES }, null, 2) + '\n');
  console.log('Synced ' + files + ' files to ' + target + ' from ' + commit.slice(0, 7));
}
