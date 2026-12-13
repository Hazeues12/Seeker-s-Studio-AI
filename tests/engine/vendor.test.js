import test from 'node:test'; import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';

const dir = new URL('../../vendor/three/', import.meta.url);
const files = existsSync(dir) ? readdirSync(dir).filter(f => f.endsWith('.js')) : [];

test('three.js and three-vrm are vendored', () => {
  for (const f of ['three.module.js', 'three.core.js', 'GLTFLoader.js', 'BufferGeometryUtils.js', 'SkeletonUtils.js', 'three-vrm.module.js']) assert.ok(files.includes(f), f);
});
test('vendored 3D modules use only relative imports (the CSP forbids import maps)', () => {
  for (const f of files) {
    const text = readFileSync(new URL(f, dir), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    // Static import/export statements and dynamic import() calls (not strings that merely follow the word "from").
    const specs = [...text.matchAll(/^\s*(?:import|export)\b[^;'"]*?\bfrom\s*['"]([^'"]+)['"]/gm), ...text.matchAll(/^\s*import\s*['"]([^'"]+)['"]/gm), ...text.matchAll(/\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g)];
    assert.ok(f !== 'three-vrm.module.js' || specs.length > 0, 'no imports found in ' + f);
    for (const [, spec] of specs) assert.match(spec, /^\.\.?\//, f + ' imports ' + spec);
  }
});
test('vendored 3D modules need no eval and no WebAssembly', () => {
  for (const f of files) {
    const text = readFileSync(new URL(f, dir), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    assert.doesNotMatch(text, /\beval\(|new Function\(|WebAssembly/, f);
  }
});
test('licences are recorded', () => {
  const text = readFileSync(new URL('../../vendor/LICENSES.md', import.meta.url), 'utf8');
  for (const line of ['three.js 0.187.0 — MIT', '@pixiv/three-vrm 3.6.1 — MIT', 'PixiJS 8.23.0 — MIT', 'Mediabunny 1.61.6 — MPL-2.0']) assert.ok(text.includes(line), line);
});
