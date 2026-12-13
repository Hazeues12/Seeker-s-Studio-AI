// The Characters page: character list, layers, pivots and parents, autosave. Runs under the Mason CSP.
import test from 'node:test'; import assert from 'node:assert/strict';
import { openStudio, waitReady } from './harness.js';

const open = opts => openStudio({ path: '/characters.html', ...opts });
const withPage = async (fn, viewport) => {
  const s = await open();
  try { if (viewport) await s.page.setViewportSize(viewport); await waitReady(s.page); await fn(s.page); assert.deepEqual(s.problems, []); } finally { await s.close(); }
};
const ch = (page, fn, arg) => page.evaluate(fn, arg);
const part = (page, id) => ch(page, id => globalThis.seekerCharacters.rig.parts.find(p => p.id === id), id);
const saved = page => page.waitForFunction(() => document.body.dataset.saved === 'yes', null, { timeout: 5000 });
const reload = async page => { await page.reload(); await waitReady(page); };
const pixels = page => page.evaluate(() => {
  const src = document.querySelector('#rig-stage canvas');
  const c = new OffscreenCanvas(src.width, src.height); const g = c.getContext('2d'); g.drawImage(src, 0, 0);
  return Array.from(g.getImageData(0, 0, c.width, c.height).data);
});
const diff = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 30) n++; return n; };
const client = (page, p) => page.evaluate(p => { const c = document.querySelector('#rig-stage canvas'); const r = c.getBoundingClientRect(); return { x: r.left + p.x * r.width / c.width, y: r.top + p.y * r.height / c.height }; }, p);
async function dragStage(page, from, dx, dy) {
  await page.locator('#rig-stage canvas').scrollIntoViewIfNeeded();
  const a = await client(page, from), b = await client(page, { x: from.x + dx, y: from.y + dy });
  await page.mouse.move(a.x, a.y); await page.mouse.down();
  for (let i = 1; i <= 5; i++) await page.mouse.move(a.x + (b.x - a.x) * i / 5, a.y + (b.y - a.y) * i / 5);
  await page.mouse.up();
}
const headPoint = async page => { const p = await ch(page, () => globalThis.seekerCharacters.stage.pivotOnStage(0, 'head')); return { x: p.x, y: p.y - 40 }; };

test('the page opens with Seeker listed and phone-sized controls', () => withPage(async page => {
  assert.equal(await page.locator('button[data-rig="seeker"]').count(), 1);
  assert.equal(await page.inputValue('#character-name'), 'Seeker');
  assert.ok(await page.locator('#layers button[data-part]').count() >= 15);
  const small = await page.$$eval('button, select, input, a', els => els.filter(e => e.offsetParent && e.type !== 'checkbox' && e.type !== 'file' && e.getBoundingClientRect().height < 44).map(e => e.id || e.textContent));
  assert.deepEqual(small, []);
}, { width: 390, height: 844 }));

test('New character is created, autosaved and still there after a reload; renaming keeps the id', () => withPage(async page => {
  await page.click('#new-character');
  const id = await ch(page, () => globalThis.seekerCharacters.rig.id);
  assert.match(id, /^rig-/);
  await page.fill('#character-name', 'Rin');
  await page.dispatchEvent('#character-name', 'change');
  assert.equal(await ch(page, () => globalThis.seekerCharacters.rig.id), id);
  assert.match(await page.textContent(`button[data-rig="${id}"]`), /Rin/);
  await saved(page);
  await reload(page);
  assert.match(await page.textContent(`button[data-rig="${id}"]`), /Rin/);
}));

test('selecting a layer shows its panel; changing the width redraws and can be undone', () => withPage(async page => {
  assert.equal(await page.isVisible('#part-panel'), false);
  await page.click('#layers button[data-part="head"]');
  assert.equal(await page.isVisible('#part-panel'), true);
  assert.equal(await page.inputValue('#part-name'), 'head');
  const before = await pixels(page);
  await page.fill('#part-w', '120');
  await page.locator('#part-w').blur();
  assert.equal((await part(page, 'head')).shape.w, 120);
  assert.ok(diff(before, await pixels(page)) > 200, 'the head got wider');
  await page.click('#undo');
  assert.equal((await part(page, 'head')).shape.w, 66);
}));

test('dragging in Move part mode moves the part; Move pivot changes the pivot without moving pixels', () => withPage(async page => {
  const rest0 = (await part(page, 'head')).rest;
  await dragStage(page, await headPoint(page), 40, 0);
  assert.equal(await ch(page, () => globalThis.seekerCharacters.selected), 'head');
  assert.ok((await part(page, 'head')).rest.x > rest0.x + 15, 'head moved right');
  await page.click('#undo');
  await page.click('button[data-mode="pivot"]');
  const pivot0 = (await part(page, 'head')).pivot, before = await pixels(page);
  await dragStage(page, await headPoint(page), 0, -30);
  const pivot1 = (await part(page, 'head')).pivot;
  assert.ok(Math.abs(pivot1.y - pivot0.y) > 8, `pivot ${pivot0.y} -> ${pivot1.y}`);
  assert.ok(diff(before, await pixels(page)) < 40, 'nothing moved on screen');
  assert.equal(await page.isVisible('#pivot-marker'), true);
}));

test('a part can be added, re-parented in place, and deleted', () => withPage(async page => {
  const n = await page.locator('#layers button[data-part]').count();
  await page.click('#layers button[data-part="head"]');
  await page.click('#add-part');
  const id = await ch(page, () => globalThis.seekerCharacters.selected);
  assert.equal((await part(page, id)).parent, 'head');
  assert.equal(await page.locator('#layers button[data-part]').count(), n + 1);
  await page.selectOption('#part-parent', 'handR');
  assert.equal((await part(page, id)).parent, 'handR');
  assert.equal(await page.locator('#part-parent option[value="' + id + '"]').count(), 0, 'a part cannot be its own parent');
  await page.click('#delete-part');
  assert.equal(await page.locator('#layers button[data-part]').count(), n);
}));

test('a character used by the saved shot cannot be deleted; others can; Seeker can be restored', () => withPage(async page => {
  page.on('dialog', d => d.accept());
  await page.click('#new-character');
  const used = await ch(page, () => globalThis.seekerCharacters.rig.id);
  await page.fill('#character-name', 'Kai'); await page.dispatchEvent('#character-name', 'change');
  await saved(page);
  await page.evaluate(async id => {
    const { openStore, saveAnimation } = await import('/engine/store.js');
    const { starterShot } = await import('/engine/starter.js');
    const { addCastMember } = await import('/engine/edit.js');
    const db = await openStore(); await saveAnimation(db, addCastMember(starterShot, id, 0)); db.close();
  }, used);
  await page.click('#delete-character');
  await page.waitForFunction(() => /Kai is in your shot\. Remove them from the shot in Animate first\./.test(document.getElementById('save-status').textContent), null, { timeout: 3000 });
  assert.equal(await page.locator(`button[data-rig="${used}"]`).count(), 1);
  await page.click('#new-character');
  const spare = await ch(page, () => globalThis.seekerCharacters.rig.id);
  await page.click('#delete-character');
  await page.locator(`button[data-rig="${spare}"]`).waitFor({ state: 'detached', timeout: 3000 });
  await page.click('button[data-rig="seeker"]');
  assert.equal(await page.textContent('#delete-character'), 'Restore original');
  await page.fill('#character-name', 'Changed'); await page.dispatchEvent('#character-name', 'change');
  await saved(page);
  await page.click('#delete-character');
  await page.waitForFunction(() => document.getElementById('character-name').value === 'Seeker', null, { timeout: 3000 });
  await reload(page);
  assert.equal(await page.inputValue('#character-name'), 'Seeker');
}));

// ---- pictures and swap sets ----
const png = async (page, w, h, color) => Buffer.from((await page.evaluate(([w, h, color]) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, w, h);
  return c.toDataURL('image/png').split(',')[1];
}, [w, h, color])), 'base64');
const countColor = (data, [r, g, b]) => { let n = 0; for (let i = 0; i < data.length; i += 4) if (Math.abs(data[i] - r) < 12 && Math.abs(data[i + 1] - g) < 12 && Math.abs(data[i + 2] - b) < 12) n++; return n; };

test('picking a picture turns the part into that picture, sized to the part', () => withPage(async page => {
  await page.click('#layers button[data-part="head"]');
  await page.setInputFiles('#part-image', { name: 'face.png', mimeType: 'image/png', buffer: await png(page, 50, 30, '#ff0000') });
  await page.waitForFunction(() => globalThis.seekerCharacters.rig.parts.find(p => p.id === 'head').shape.type === 'image', null, { timeout: 5000 });
  const shape = (await part(page, 'head')).shape;
  assert.deepEqual([shape.w, Math.round(shape.h * 10) / 10], [74, 44.4]);
  assert.ok(countColor(await pixels(page), [255, 0, 0]) > 1000, 'the red picture is drawn');
  assert.equal(await page.inputValue('#part-shape'), 'image');
}));

test('a file that is not a picture shows a friendly message and changes nothing', () => withPage(async page => {
  await page.click('#layers button[data-part="head"]');
  const before = JSON.stringify(await part(page, 'head'));
  await page.setInputFiles('#part-image', { name: 'photo.heic', mimeType: 'image/heic', buffer: Buffer.from('not a picture') });
  await page.waitForFunction(() => /couldn't be opened/.test(document.getElementById('save-status').textContent), null, { timeout: 5000 });
  assert.equal(JSON.stringify(await part(page, 'head')), before);
}));

test('mouth shapes: nine options, and an edited option shows only when chosen', () => withPage(async page => {
  await page.click('#layers button[data-part="mouth"]');
  await page.click('#add-mouth');
  assert.deepEqual(await page.$$eval('#swap-options button[data-option]', bs => bs.map(b => b.dataset.option)), ['X', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']);
  await page.click('#swap-options button[data-option="X"]');
  const plain = await pixels(page);
  await page.click('#swap-options button[data-option="E"]');
  await page.fill('input[data-swap-w="mouth"]', '40');
  await page.locator('input[data-swap-w="mouth"]').blur();
  await page.fill('input[data-swap-h="mouth"]', '24');
  await page.locator('input[data-swap-h="mouth"]').blur();
  assert.deepEqual(await ch(page, () => { const o = globalThis.seekerCharacters.rig.swaps[0].options.E.mouth; return [o.w, o.h]; }), [40, 24]);
  assert.ok(diff(plain, await pixels(page)) > 100, 'E looks different');
  await page.click('#swap-options button[data-option="X"]');
  assert.ok(diff(plain, await pixels(page)) < 5, 'X is unchanged');
  await page.click('#layers button[data-part="mouth"]');
  await page.click('#add-mouth');
  assert.match(await page.textContent('#save-status'), /already has mouth shapes/);
}));

test('an expression set takes named options, a swap picture, and survives a reload', () => withPage(async page => {
  await page.click('#layers button[data-part="head"]');
  await page.click('#add-expression');
  await page.fill('#option-name', 'angry');
  await page.click('#add-option');
  assert.deepEqual(await page.$$eval('#swap-options button[data-option]', bs => bs.map(b => b.dataset.option)), ['neutral', 'angry']);
  await page.click('#swap-options button[data-option="angry"]');
  await page.setInputFiles('input[data-swap-image="head"]', { name: 'angry.png', mimeType: 'image/png', buffer: await png(page, 40, 40, '#00ff00') });
  await page.waitForFunction(() => globalThis.seekerCharacters.rig.swaps[0].options.angry.head.type === 'image', null, { timeout: 5000 });
  assert.ok(countColor(await pixels(page), [0, 255, 0]) > 1000, 'the angry face is drawn while previewed');
  await page.click('#swap-options button[data-option="neutral"]');
  assert.equal(countColor(await pixels(page), [0, 255, 0]), 0);
  await saved(page);
  await reload(page);
  assert.deepEqual(await ch(page, () => globalThis.seekerCharacters.rig.swaps.map(s => [s.label, Object.keys(s.options)])), [['Expression', ['neutral', 'angry']]]);
  assert.equal(await ch(page, () => globalThis.seekerCharacters.rig.swaps[0].options.angry.head.image instanceof Blob), true);
}));
