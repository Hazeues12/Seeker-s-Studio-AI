import test from 'node:test'; import assert from 'node:assert/strict';
import { openStudio, waitReady } from './harness.js';

// Runs fn inside the Animate page (which has Mediabunny) with a fresh 3D stage holding the starter 3D shot.
const with3d = async (fn, arg) => {
  const s = await openStudio();
  try {
    await waitReady(s.page);
    await s.page.evaluate(async () => {
      const { createStage3d } = await import('/engine/stage3d.js');
      const { starter3dShot } = await import('/engine/starter.js');
      const { starterModel } = await import('/engine/models.js');
      const host = document.createElement('div'); host.id = 'host3d'; document.body.append(host);
      const stage = await createStage3d(host, { width: 1280, height: 720 });
      const m = starterModel();
      await stage.load(starter3dShot, { [m.id]: m });
      globalThis.t3 = { stage, shot: starter3dShot, host };
    });
    const out = await s.page.evaluate(fn, arg);
    assert.deepEqual(s.problems, []);
    return out;
  } finally { await s.close(); }
};


test('draws the starter 3D shot with the character in the middle', async () => {
  const r = await with3d(async () => {
    const { evaluate } = await import('/engine/timeline.js');
    const { stage, shot } = globalThis.t3;
    stage.draw(evaluate(shot, 0));
    const c = document.createElement('canvas'); c.width = 1280; c.height = 720;
    const ctx = c.getContext('2d'); ctx.drawImage(stage.canvas, 0, 0);
    const px = ctx.getImageData(0, 0, 1280, 720).data;
    const colours = new Set(); let hoodie = 0;
    for (let i = 0; i < px.length; i += 4 * 97) colours.add(px[i] >> 4 << 8 | px[i + 1] >> 4 << 4 | px[i + 2] >> 4);
    const head = stage.jointOnStage(0, 'head'), hips = stage.jointOnStage(0, 'hips');
    for (let y = Math.round(head.y); y < hips.y; y++) {
      const i = (y * 1280 + Math.round(hips.x)) * 4;
      if (px[i + 2] > px[i] + 40 && px[i + 2] > 80) hoodie++;
    }
    const a = stage.canvas.toDataURL(); stage.draw(evaluate(shot, 0));
    return { colours: colours.size, hoodie, same: a === stage.canvas.toDataURL(), head, hips };
  });
  assert.ok(r.colours > 10, 'canvas looks flat: ' + r.colours);
  assert.ok(r.head.y < r.hips.y && Math.abs(r.hips.x - 640) < 40, JSON.stringify(r));
  assert.ok(r.hoodie > 5, 'no hoodie colour down the middle');
  assert.ok(r.same, 'two draws of one state differ');
});

test('lip sync, faces and bone rotations change the picture', async () => {
  const r = await with3d(async () => {
    const { evaluate } = await import('/engine/timeline.js');
    const { stage, shot } = globalThis.t3;
    const crop = (p, r) => { const c = document.createElement('canvas'); c.width = c.height = r * 2;
      c.getContext('2d').drawImage(stage.canvas, p.x - r, p.y - r, r * 2, r * 2, 0, 0, r * 2, r * 2); return c.toDataURL(); };
    const base = evaluate(shot, 0);
    const at = patch => { const st = structuredClone(base); Object.assign(st.cast[0], patch); stage.draw(st); };
    at({ talk: 'X' }); const head = stage.jointOnStage(0, 'head'); const closed = crop(head, 60);
    at({ talk: 'D' }); const open = crop(head, 60);
    at({ swaps: {} }); const neutral = crop(head, 60);
    at({ swaps: { face: 'happy' } }); const happy = crop(head, 60);
    at({}); const hand = stage.jointOnStage(0, 'leftHand');
    at({ parts: { ...base.cast[0].parts, 'leftUpperArm.z': 60 } }); const raised = stage.jointOnStage(0, 'leftHand');
    at({}); stage.draw(base);
    const h = stage.jointOnStage(0, 'leftHand');
    return { talk: closed !== open, face: neutral !== happy, moved: Math.hypot(raised.x - hand.x, raised.y - hand.y),
      pick: stage.pickJoint(h.x, h.y), miss: stage.pickJoint(h.x + 60, h.y - 60) };
  });
  assert.ok(r.talk, 'mouth did not change');
  assert.ok(r.face, 'face did not change');
  assert.ok(r.moved > 20, 'hand moved only ' + r.moved);
  assert.deepEqual(r.pick, { castIndex: 0, bone: 'leftHand' });
  assert.equal(r.miss, null);
});

test('a missing model draws as a stand-in and effects and captions paint on top', async () => {
  const r = await with3d(async () => {
    const { evaluate } = await import('/engine/timeline.js');
    const { stage, shot } = globalThis.t3;
    const two = structuredClone(shot);
    two.cast.push({ rigId: 'gone', keys: [{ t: 0, ease: 'linear', pose: { x: 900, y: 540, scale: 1, flip: false, parts: {} } }] });
    await stage.load(two, {});
    const st = evaluate(two, 0); stage.draw(st); const plain = stage.canvas.toDataURL();
    stage.draw({ ...st, fx: { ...st.fx, flash: 1, flashColor: 0xffffff } }); const flash = stage.canvas.toDataURL();
    stage.draw({ ...st, caption: 'Hello rooftop' }); const cap = stage.canvas.toDataURL();
    const standIn = stage.jointOnStage(1, 'head');
    return { flash: flash !== plain, cap: cap !== plain && cap !== flash, standIn };
  });
  assert.ok(r.flash && r.cap, JSON.stringify(r));
  assert.ok(r.standIn && r.standIn.x > 700, 'stand-in not placed: ' + JSON.stringify(r.standIn));
});

test('the 3D stage exports an mp4 and can be disposed and made again', async () => {
  const r = await with3d(async () => {
    const { exportMp4 } = await import('/engine/export.js');
    const { createStage3d } = await import('/engine/stage3d.js');
    const { starterModel } = await import('/engine/models.js');
    const { stage, shot, host } = globalThis.t3;
    const blob = await exportMp4(stage, { ...shot, duration: 1 });
    const M = globalThis.Mediabunny;
    const input = new M.Input({ source: new M.BlobSource(blob), formats: M.ALL_FORMATS });
    const track = await input.getPrimaryVideoTrack();
    stage.dispose();
    const again = await createStage3d(host, { width: 1280, height: 720 });
    const m = starterModel(); await again.load(shot, { [m.id]: m });
    const { evaluate } = await import('/engine/timeline.js');
    again.draw(evaluate(shot, 0)); again.dispose();
    return { w: track.displayWidth, h: track.displayHeight, canvases: host.querySelectorAll('canvas').length };
  });
  assert.deepEqual(r, { w: 1280, h: 720, canvases: 0 });
});
