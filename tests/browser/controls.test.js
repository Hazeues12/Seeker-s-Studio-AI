import test from 'node:test'; import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { openStudio, waitReady, root } from './harness.js';

const withStudio = async fn => { const s = await openStudio(); try { await waitReady(s.page); await fn(s.page); } finally { await s.close(); } };

test('play and scrub are locked during export, then the shown frame returns', () => withStudio(async page => {
  await page.evaluate(() => globalThis.seekerAnimate.show(72));
  await page.click('#export');
  assert.equal(await page.isDisabled('#play'), true);
  assert.equal(await page.isDisabled('#scrub'), true);
  await page.evaluate(() => globalThis.seekerAnimate.setPlaying(true)); // a stray play request mid-export
  await page.waitForSelector('#download:not([hidden])', { timeout: 60000 });
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => globalThis.seekerAnimate.playing), false);
  assert.equal(await page.inputValue('#scrub'), '72');
  assert.equal(await page.isDisabled('#play'), false);
  assert.equal(await page.isDisabled('#scrub'), false);
}));

test('rapid play toggles run only one playback loop', () => withStudio(async page => {
  const r = await page.evaluate(async () => {
    const st = globalThis.seekerAnimate; let draws = 0; const draw = st.stage.draw;
    st.stage.draw = s => { draws++; draw(s); };
    for (let i = 0; i < 5; i++) { st.setPlaying(false); st.setPlaying(true); }
    draws = 0; let frames = 0;
    await new Promise(done => { const step = () => (++frames < 20 ? requestAnimationFrame(step) : done()); requestAnimationFrame(step); });
    st.setPlaying(false);
    return { draws, frames };
  });
  assert.ok(r.draws <= r.frames + 2, `draws ${r.draws} over ${r.frames} frames`);
}));

test('layout respects iPhone safe areas on every side', async () => {
  const css = await readFile(root + 'app/animate.css', 'utf8');
  for (const side of ['left', 'right', 'bottom', 'top']) assert.match(css, new RegExp('env\\(safe-area-inset-' + side + '\\)'), side);
});
