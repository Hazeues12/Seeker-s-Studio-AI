// Seeker Studio animation engine: PixiJS stage.
// draw(state) renders synchronously, so the exporter can capture the canvas right after.
import { partOrder, validateRig } from './rig.js';

// PixiJS is loaded as classic scripts (vendor/pixi.min.js + pixi-unsafe-eval.min.js) so it runs under
// the MasonAI website's no-eval security policy; read it lazily from the global.
const pixi = () => globalThis.PIXI;

function shapeGraphic(shape, pivot) {
  const g = new (pixi().Graphics)();
  if (shape.type === 'ellipse') g.ellipse(shape.w / 2, shape.h / 2, shape.w / 2, shape.h / 2);
  else if (shape.radius) g.roundRect(0, 0, shape.w, shape.h, shape.radius);
  else g.rect(0, 0, shape.w, shape.h);
  g.fill(shape.fill);
  // Pivot (not an offset position) so scaling, e.g. blinking, happens around the pivot.
  g.pivot.set(pivot.x, pivot.y);
  g.zIndex = 0;
  return g;
}

const mix = (a, b, k) => {
  const ch = s => Math.round(((a >> s) & 255) + ((((b >> s) & 255) - ((a >> s) & 255)) * k));
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
};

function skyGraphic(bg, width, height) {
  const g = new (pixi().Graphics)();
  const pad = 400, bands = 32, top = -pad, h = height + pad * 2;
  for (let i = 0; i < bands; i++) {
    g.rect(-pad, top + (h * i) / bands, width + pad * 2, h / bands + 1).fill(mix(bg.sky[0], bg.sky[1], i / (bands - 1)));
  }
  if (bg.moon) {
    g.circle(bg.moon.x, bg.moon.y, bg.moon.r * 1.5).fill({ color: bg.moon.fill, alpha: 0.12 });
    g.circle(bg.moon.x, bg.moon.y, bg.moon.r).fill(bg.moon.fill);
  }
  return g;
}

// Rooftops tile horizontally so "background run" can scroll them forever.
function rooftopLayer(bg) {
  const roofs = bg.rooftops || [];
  const layer = new (pixi().Container)();
  if (!roofs.length) return { layer, tile: 0 };
  const left = Math.min(...roofs.map(r => r.x)), right = Math.max(...roofs.map(r => r.x + r.w));
  const tile = right - left;
  for (const copy of [-1, 0, 1, 2]) {
    const g = new (pixi().Graphics)();
    for (const r of roofs) g.rect(r.x + copy * tile, r.y, r.w, r.h).fill(r.fill);
    layer.addChild(g);
  }
  return { layer, tile };
}

function buildCharacter(rig, castIndex) {
  validateRig(rig);
  const root = new (pixi().Container)();
  root.sortableChildren = true;
  const nodes = new Map();
  const eyes = new Set(rig.eyes || []);
  const eyeParts = [];
  for (const part of partOrder(rig)) {
    const node = new (pixi().Container)();
    node.sortableChildren = true;
    node.zIndex = part.z ?? 0;
    node.position.set(part.rest.x, part.rest.y);
    const shape = shapeGraphic(part.shape, part.pivot);
    shape.eventMode = 'static';
    shape.cursor = 'grab';
    shape.seekerPart = { castIndex, partId: part.id };
    node.addChild(shape);
    if (eyes.has(part.id)) {
      const glow = new (pixi().Graphics)();
      const r = Math.max(part.shape.w, part.shape.h) * 0.85;
      glow.circle(0, 0, r).fill({ color: 0xffffff, alpha: 0.35 });
      glow.circle(0, 0, r * 0.6).fill({ color: 0xffffff, alpha: 0.5 });
      glow.zIndex = 1;
      glow.alpha = 0;
      glow.eventMode = 'none';
      node.addChild(glow);
      eyeParts.push({ shape, glow });
    }
    (part.parent == null ? root : nodes.get(part.parent).node).addChild(node);
    nodes.set(part.id, { node, rest: part.rest.rotation ?? 0 });
  }
  return { root, nodes, eyeParts };
}

// Anime speed lines: thin wedges converging on the centre, their inner ends flickering with phase.
function drawSpeedLines(g, lines, width, height) {
  g.clear();
  if (!lines || lines.alpha <= 0) return;
  const cx = width / 2, cy = height / 2, outer = Math.hypot(width, height) / 2 + 40;
  const rot = (lines.angle || 0) * Math.PI / 180;
  for (let i = 0; i < lines.count; i++) {
    const seed = Math.sin(i * 12.9898) * 43758.5453;
    const jitter = (seed - Math.floor(seed)) - 0.5;
    const a = rot + (2 * Math.PI * (i + jitter * 0.6)) / lines.count;
    const inner = outer * (0.42 + 0.12 * Math.sin(lines.phase * 23 + i * 1.7));
    const spread = 0.012 + 0.008 * Math.abs(jitter);
    g.poly([
      cx + Math.cos(a) * inner, cy + Math.sin(a) * inner,
      cx + Math.cos(a - spread) * outer, cy + Math.sin(a - spread) * outer,
      cx + Math.cos(a + spread) * outer, cy + Math.sin(a + spread) * outer
    ]).fill({ color: lines.color, alpha: 0.85 * lines.alpha });
  }
}

export async function createStage(host, { width, height }) {
  const app = new (pixi().Application)();
  await app.init({ width, height, preference: 'webgl', antialias: true, preserveDrawingBuffer: true, autoStart: false, background: 0x000000 });
  app.ticker.stop();
  host.appendChild(app.canvas);
  const world = new (pixi().Container)();
  const speedLines = new (pixi().Graphics)();
  const flash = new (pixi().Graphics)().rect(0, 0, width, height).fill(0xffffff);
  speedLines.eventMode = flash.eventMode = 'none';
  flash.alpha = 0;
  app.stage.addChild(world, speedLines, flash);
  let characters = [], roofs = null;

  // Pointer input: one handler gets down/move/up in stage pixels; the part is chosen on "down".
  app.stage.eventMode = 'static';
  app.stage.hitArea = app.screen;
  // Only the finger that started the drag counts; other fingers are ignored until it lifts.
  let handler = null, held = null, heldId = null;
  const emit = (phase, e, part) => handler?.({ phase, castIndex: part?.castIndex ?? null, partId: part?.partId ?? null, x: e.global.x, y: e.global.y });
  app.stage.on('pointerdown', e => {
    if (held) return;
    let target = e.target;
    while (target && !target.seekerPart) target = target.parent;
    held = target?.seekerPart ?? { castIndex: null, partId: null };
    heldId = e.pointerId;
    emit('down', e, held);
  });
  app.stage.on('globalpointermove', e => { if (held && e.pointerId === heldId) emit('move', e, held); });
  const release = e => { if (held && e.pointerId === heldId) { const part = held; held = null; emit('up', e, part); } };
  app.stage.on('pointerup', release);
  app.stage.on('pointerupoutside', release);
  // Pixi does not report pointercancel (iOS sends it when a system gesture takes the touch).
  const cancel = e => { if (held && e.pointerId === heldId) { const part = held; held = null; handler?.({ phase: 'cancel', castIndex: part.castIndex, partId: part.partId }); } };
  app.canvas.addEventListener('pointercancel', cancel);

  const render = () => app.renderer.render(app.stage);

  return {
    canvas: app.canvas,
    load(anim, rigsById) {
      world.removeChildren().forEach(child => child.destroy({ children: true }));
      roofs = null;
      const bg = anim.background && backgrounds(anim.background);
      if (bg) {
        world.addChild(skyGraphic(bg, width, height));
        roofs = rooftopLayer(bg);
        world.addChild(roofs.layer);
      }
      characters = anim.cast.map((member, castIndex) => {
        const rig = rigsById[member.rigId];
        if (!rig) throw new Error('Missing rig: ' + member.rigId);
        const character = buildCharacter(rig, castIndex);
        world.addChild(character.root);
        return character;
      });
    },
    draw(state) {
      const { camera } = state;
      const fx = state.fx || {};
      world.scale.set(camera.zoom);
      world.position.set(width / 2 - camera.x * camera.zoom, height / 2 - camera.y * camera.zoom);
      if (roofs?.tile) roofs.layer.x = -(((fx.bgOffset || 0) % roofs.tile) + roofs.tile) % roofs.tile;
      state.cast.forEach((pose, i) => {
        const character = characters[i];
        if (!character) return;
        character.root.position.set(pose.x, pose.y);
        character.root.scale.set(pose.flip ? -pose.scale : pose.scale, pose.scale);
        for (const [id, { node, rest }] of character.nodes) node.angle = rest + (pose.parts[id] ?? 0);
        for (const { shape, glow } of character.eyeParts) {
          shape.scale.y = 1 - 0.9 * (pose.blink || 0);
          glow.alpha = fx.eyeGlow || 0;
          glow.tint = fx.eyeGlowColor ?? 0xb48cff;
        }
      });
      drawSpeedLines(speedLines, fx.speedLines, width, height);
      flash.alpha = 0.85 * (fx.flash || 0);
      flash.tint = fx.flashColor ?? 0xffffff;
      render();
    },
    onPointer(fn) { handler = fn; },
    pivotOnStage(castIndex, partId) {
      const node = characters[castIndex]?.nodes.get(partId)?.node;
      if (!node) return null;
      const p = node.getGlobalPosition();
      return { x: p.x, y: p.y };
    },
    toWorld(x, y) {
      const p = world.toLocal({ x, y });
      return { x: p.x, y: p.y };
    },
    destroy() { app.destroy(true, { children: true }); }
  };
}

// Background presets are looked up through a setter so the renderer stays data-driven.
let backgroundTable = {};
const backgrounds = name => backgroundTable[name];
export function setBackgrounds(table) { backgroundTable = table; }
