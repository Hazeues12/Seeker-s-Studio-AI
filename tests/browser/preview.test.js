import test from 'node:test'; import assert from 'node:assert/strict';
import { openStudio, waitReady, setFrame, snapshot } from './harness.js';

test('stage renders non-blank pixels under the Mason CSP', async () => {
  const s = await openStudio();
  try {
    await waitReady(s.page);
    assert.equal(await s.page.evaluate(() => document.body.dataset.stage), 'ready');
    const stats = await s.page.evaluate(async () => {
      const src = document.querySelector('#stage canvas');
      const c = new OffscreenCanvas(src.width, src.height); const g = c.getContext('2d');
      g.drawImage(src, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data;
      const px = (x, y) => { const i = (y * c.width + x) * 4; return d[i] + ',' + d[i+1] + ',' + d[i+2]; };
      const colours = new Set(); for (let i = 0; i < d.length; i += 4 * 997) colours.add(d[i] + ',' + d[i+1] + ',' + d[i+2]);
      return { distinct: colours.size, centre: px(c.width >> 1, c.height >> 1), corner: px(2, 2) };
    });
    assert.ok(stats.distinct > 2, 'distinct colours ' + stats.distinct);
    assert.notEqual(stats.centre, stats.corner);
    assert.deepEqual(s.problems, []);
  } finally { await s.close(); }
});

test('scrub is deterministic', async () => {
  const s = await openStudio();
  try {
    await waitReady(s.page);
    await setFrame(s.page, 72); const a = await snapshot(s.page);
    await setFrame(s.page, 0); await setFrame(s.page, 72); const b = await snapshot(s.page);
    assert.equal(a, b);
  } finally { await s.close(); }
});

test('scrub changes the picture', async () => {
  const s = await openStudio();
  try {
    await waitReady(s.page);
    await setFrame(s.page, 0); const a = await snapshot(s.page);
    await setFrame(s.page, 72); const b = await snapshot(s.page);
    assert.notEqual(a, b);
    assert.match(await s.page.textContent('#time'), /^0:03\.0 \/ 0:06\.0$/);
  } finally { await s.close(); }
});

test('stage failure shows message', async () => {
  const s = await openStudio({ init: () => { HTMLCanvasElement.prototype.getContext = () => null; } });
  try {
    await waitReady(s.page);
    assert.match(await s.page.textContent('#stage-error'), /couldn't start the animation stage/);
  } finally { await s.close(); }
});

test('tap targets are at least 44px', async () => {
  const s = await openStudio();
  try {
    await waitReady(s.page);
    const heights = await s.page.$$eval('button', bs => bs.filter(b => b.offsetParent).map(b => b.getBoundingClientRect().height));
    assert.ok(heights.length >= 2);
    for (const h of heights) assert.ok(h >= 44, 'button height ' + h);
  } finally { await s.close(); }
});
