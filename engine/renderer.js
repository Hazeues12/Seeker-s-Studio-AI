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
  g.position.set(-pivot.x, -pivot.y);
  g.zIndex = 0;
  return g;
}

const mix = (a, b, k) => {
  const ch = s => Math.round(((a >> s) & 255) + ((((b >> s) & 255) - ((a >> s) & 255)) * k));
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
};

function backgroundGraphic(bg, width, height) {
  const g = new (pixi().Graphics)();
  const pad = 400, bands = 32, top = -pad, h = height + pad * 2;
  for (let i = 0; i < bands; i++) {
    g.rect(-pad, top + (h * i) / bands, width + pad * 2, h / bands + 1).fill(mix(bg.sky[0], bg.sky[1], i / (bands - 1)));
  }
  if (bg.moon) {
    g.circle(bg.moon.x, bg.moon.y, bg.moon.r * 1.5).fill({ color: bg.moon.fill, alpha: 0.12 });
    g.circle(bg.moon.x, bg.moon.y, bg.moon.r).fill(bg.moon.fill);
  }
  for (const r of bg.rooftops || []) g.rect(r.x, r.y, r.w, r.h).fill(r.fill);
  return g;
}

function buildCharacter(rig) {
  validateRig(rig);
  const root = new (pixi().Container)();
  root.sortableChildren = true;
  const nodes = new Map();
  for (const part of partOrder(rig)) {
    const node = new (pixi().Container)();
    node.sortableChildren = true;
    node.zIndex = part.z ?? 0;
    node.position.set(part.rest.x, part.rest.y);
    node.addChild(shapeGraphic(part.shape, part.pivot));
    (part.parent == null ? root : nodes.get(part.parent).node).addChild(node);
    nodes.set(part.id, { node, rest: part.rest.rotation ?? 0 });
  }
  return { root, nodes };
}

export async function createStage(host, { width, height }) {
  const app = new (pixi().Application)();
  await app.init({ width, height, preference: 'webgl', antialias: true, preserveDrawingBuffer: true, autoStart: false, background: 0x000000 });
  app.ticker.stop();
  host.appendChild(app.canvas);
  const world = new (pixi().Container)();
  app.stage.addChild(world);
  let characters = [];

  return {
    canvas: app.canvas,
    load(anim, rigsById) {
      world.removeChildren().forEach(child => child.destroy({ children: true }));
      const bg = anim.background && backgrounds(anim.background);
      if (bg) world.addChild(backgroundGraphic(bg, width, height));
      characters = anim.cast.map(member => {
        const rig = rigsById[member.rigId];
        if (!rig) throw new Error('Missing rig: ' + member.rigId);
        const character = buildCharacter(rig);
        world.addChild(character.root);
        return character;
      });
    },
    draw(state) {
      const { camera } = state;
      world.scale.set(camera.zoom);
      world.position.set(width / 2 - camera.x * camera.zoom, height / 2 - camera.y * camera.zoom);
      state.cast.forEach((pose, i) => {
        const character = characters[i];
        if (!character) return;
        character.root.position.set(pose.x, pose.y);
        character.root.scale.set(pose.flip ? -pose.scale : pose.scale, pose.scale);
        for (const [id, { node, rest }] of character.nodes) node.angle = rest + (pose.parts[id] ?? 0);
      });
      app.renderer.render(app.stage);
    },
    destroy() { app.destroy(true, { children: true }); }
  };
}

// Background presets are looked up through a setter so the renderer stays data-driven.
let backgroundTable = {};
const backgrounds = name => backgroundTable[name];
export function setBackgrounds(table) { backgroundTable = table; }
