import test from 'node:test'; import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { syncToMason, STUDIO_FILES } from '../../scripts/sync-to-mason.mjs';

test('copies the studio into <public>/studio with animate.html as index.html', () => {
  const pub = mkdtempSync(join(tmpdir(), 'mason-pub-'));
  const result = syncToMason(pub);
  assert.ok(existsSync(join(pub, 'studio', 'index.html')));
  assert.equal(readFileSync(join(pub, 'studio', 'index.html'), 'utf8'), readFileSync(new URL('../../animate.html', import.meta.url), 'utf8'));
  for (const f of STUDIO_FILES.filter(f => f !== 'animate.html')) assert.ok(existsSync(join(pub, 'studio', f)), f);
  assert.equal(result.files, STUDIO_FILES.length);
});

test('removes stale files from a previous sync', () => {
  const pub = mkdtempSync(join(tmpdir(), 'mason-pub-'));
  mkdirSync(join(pub, 'studio', 'engine'), { recursive: true });
  writeFileSync(join(pub, 'studio', 'engine', 'old.js'), 'x');
  writeFileSync(join(pub, 'keep.txt'), 'mason file');
  syncToMason(pub);
  assert.equal(existsSync(join(pub, 'studio', 'engine', 'old.js')), false);
  assert.equal(readFileSync(join(pub, 'keep.txt'), 'utf8'), 'mason file');
});

test('refuses a target that is not a Mason public folder argument', () => {
  assert.throws(() => syncToMason(''), /public folder/);
});

test('the Characters page and its modules are synced under their own names', () => {
  for (const f of ['characters.html', 'app/characters.js', 'app/characters.css', 'engine/rig-edit.js', 'engine/swaps.js', 'engine/images.js']) assert.ok(STUDIO_FILES.includes(f), f);
  const pub = mkdtempSync(join(tmpdir(), 'mason-pub-'));
  syncToMason(pub);
  assert.equal(readFileSync(join(pub, 'studio', 'characters.html'), 'utf8'), readFileSync(new URL('../../characters.html', import.meta.url), 'utf8'));
});

test('every module a shipped file imports is shipped too', () => {
  const missing = [];
  for (const file of STUDIO_FILES.filter(f => f.endsWith('.js') && !f.startsWith('vendor/'))) {
    const text = readFileSync(new URL('../../' + file, import.meta.url), 'utf8');
    for (const [, spec] of text.matchAll(/(?:import|from)\s*\(?\s*'(\.{1,2}\/[^']+)'/g)) {
      const target = join(file, '..', spec).replace(/\\/g, '/');
      if (!STUDIO_FILES.includes(target)) missing.push(file + ' -> ' + target);
    }
  }
  assert.deepEqual(missing, []);
});
