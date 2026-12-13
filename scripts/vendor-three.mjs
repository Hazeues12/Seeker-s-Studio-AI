// Copies three.js and three-vrm into vendor/three/ for the 3D mode.
// The Mason Live security policy forbids inline <script type="importmap">, so bare 'three' imports are
// rewritten to relative paths here, once, instead of being mapped in the page.
// Usage: node scripts/vendor-three.mjs <unpacked three package dir> <unpacked @pixiv/three-vrm package dir>
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'vendor', 'three');
const [threeDir, vrmDir] = process.argv.slice(2);
if (!threeDir || !vrmDir) throw new Error('Usage: node scripts/vendor-three.mjs <three dir> <three-vrm dir>');
const version = dir => JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).version;

const rewrite = text => text
  .replace(/(['"])three\1/g, "'./three.module.js'")
  .replace(/(['"])three\/addons\/(?:[\w-]+\/)*([\w-]+\.js)\1/g, "'./$2'")
  .replace(/(['"])\.\.\/(?:utils|loaders)\/([\w-]+\.js)\1/g, "'./$2'");

const files = [
  [threeDir, 'build/three.module.js', 'three.js', 'MIT'],
  [threeDir, 'build/three.core.js', 'three.js', 'MIT'],
  [threeDir, 'examples/jsm/loaders/GLTFLoader.js', 'three.js', 'MIT'],
  [threeDir, 'examples/jsm/utils/BufferGeometryUtils.js', 'three.js', 'MIT'],
  [threeDir, 'examples/jsm/utils/SkeletonUtils.js', 'three.js', 'MIT'],
  [vrmDir, 'lib/three-vrm.module.js', '@pixiv/three-vrm', 'MIT']
];
mkdirSync(out, { recursive: true });
for (const [dir, path, name, licence] of files) {
  const header = `// Vendored from ${name} ${version(dir)} (${licence}), ${path}; 'three' imports rewritten to relative paths.\n`;
  writeFileSync(join(out, basename(path)), header + rewrite(readFileSync(join(dir, path), 'utf8')));
}
console.log('Vendored ' + files.length + ' files to ' + out);
