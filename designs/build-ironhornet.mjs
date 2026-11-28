// Generates "Iron Hornet": an early-game iron/titanium frigate as an Avorion ship plan XML.
// Usage: node designs/build-ironhornet.mjs  -> writes designs/IronHornet.xml
// Axes (matching Avorion): +Z forward, +Y up, X sideways.
import { writeFileSync } from 'node:fs';
import { rotationFor } from '../src/shapes.js';

const IRON = 0, TITANIUM = 1;
const B = { hull: 1, engine: 3, cargo: 5, quarters: 6, thruster: 7, armor: 8, dampener: 15,
  generator: 52, integrity: 53, glow: 150, edgeHull: 100, edgeArmor: 104, edgeGlass: 171 };
const C = { hull: 'ff6b7078', dark: 'ff2e3136', armor: 'ffd0d4da', accent: 'ffe07a1f', glow: 'ffff8a1c', glass: 'ff6fd3ff' };

const blocks = [];
// cut: for wedge blocks, the edge that is sliced off, e.g. '+y+z' = top-front edge removed (ramp down toward the nose)
function add(index, material, color, [x0, x1], [y0, y1], [z0, z1], cut = null) {
  blocks.push({ index, material, color, lx: x0, ux: x1, ly: y0, uy: y1, lz: z0, uz: z1, cut });
}
// Add a block and its left/right mirror (mirror X range, flip any x in the cut)
function sym(index, material, color, [x0, x1], y, z, cut = null) {
  add(index, material, color, [x0, x1], y, z, cut);
  add(index, material, color, [-x1, -x0], y, z, cut && cut.replace(/([+-])x/, (_, s) => (s === '+' ? '-' : '+') + 'x'));
}

const H = [-1.5, 1.5]; // main body height

// --- Engine section (rear)
sym(B.engine, IRON, C.dark, [2, 5], H, [-14, -10]);
add(B.generator, IRON, C.hull, [-2, 2], H, [-14, -10]);
add(B.hull, IRON, C.hull, [-5, 5], [1.5, 2], [-14, -10]);
add(B.hull, IRON, C.hull, [-5, 5], [-2, -1.5], [-14, -10]);

// --- Core
sym(B.thruster, IRON, C.hull, [3, 5], H, [-10, -4]);
add(B.generator, IRON, C.hull, [-3, 3], H, [-10, -6]);
add(B.quarters, IRON, C.hull, [-3, 3], H, [-6, -2]);
sym(B.hull, IRON, C.hull, [3, 5], H, [-4, 0]);
add(B.integrity, TITANIUM, C.hull, [-1, 1], H, [-2, 0]);
sym(B.cargo, IRON, C.hull, [1, 3], H, [-2, 0]);
add(B.dampener, IRON, C.hull, [-3, 3], H, [0, 2]);
sym(B.thruster, IRON, C.hull, [3, 5], H, [0, 4]);
add(B.hull, IRON, C.hull, [-3, 3], H, [2, 4]);

// --- Nose: hull, titanium armour cap, pointed armour wedges
add(B.hull, IRON, C.hull, [-3, 3], H, [4, 10]);
add(B.armor, TITANIUM, C.armor, [-3, 3], H, [10, 12]);
add(B.edgeArmor, TITANIUM, C.armor, [-3, 3], [0, 1.5], [12, 14], '+y+z');
add(B.edgeArmor, TITANIUM, C.armor, [-3, 3], [-1.5, 0], [12, 14], '-y+z');
sym(B.edgeHull, IRON, C.accent, [3, 5], H, [4, 7], '+x+z');

// --- Titanium armour plating top & bottom, with chamfered shoulders
add(B.armor, TITANIUM, C.armor, [-3, 3], [1.5, 2], [-10, 12]);
add(B.armor, TITANIUM, C.armor, [-3, 3], [-2, -1.5], [-10, 12]);
sym(B.edgeArmor, TITANIUM, C.armor, [3, 5], [1.5, 2], [-10, 4], '+x+y');
sym(B.edgeArmor, TITANIUM, C.armor, [3, 5], [-2, -1.5], [-10, 4], '+x-y');

// --- Side sponsons (turret mounting surface), wedge ends, glow strips
sym(B.hull, IRON, C.hull, [5, 8], [-1, 1], [-12, 2]);
sym(B.edgeHull, IRON, C.accent, [5, 8], [-1, 1], [2, 5], '+x+z');
sym(B.edgeHull, IRON, C.hull, [5, 8], [-1, 1], [-14, -12], '+x-z');
sym(B.glow, IRON, C.glow, [8, 8.15], [-0.2, 0.2], [-10, 0]);

// --- Bridge with glass canopy
add(B.hull, IRON, C.hull, [-1.5, 1.5], [2, 3.5], [0, 5]);
add(B.edgeGlass, IRON, C.glass, [-1.5, 1.5], [2, 3.5], [5, 7], '+y+z');
add(B.edgeHull, IRON, C.hull, [-1.5, 1.5], [2, 3.5], [-2, 0], '+y-z');

// ---------- orientation solver ----------
// Edge shape in its unit cube is missing the corners at y=1,z=0. Find the look/up whose rotation
// moves that missing edge to the requested one.
const EDGE_MISSING = [[0, 1, 0], [1, 1, 0]];
const PAIRS = [];
for (let l = 0; l < 6; l++) for (let u = 0; u < 6; u++) if (l !== u && (l >> 1) !== (u >> 1)) PAIRS.push([l, u]);
function orientFor(cut) {
  const want = {};
  for (const [, s, a] of cut.matchAll(/([+-])([xyz])/g)) want['xyz'.indexOf(a)] = s === '+' ? 1 : -1;
  for (const [l, u] of PAIRS) {
    const R = rotationFor(String(l), String(u));
    const ok = EDGE_MISSING.every((p) => {
      const c = p.map((v) => v - 0.5);
      const r = [0, 1, 2].map((i) => R[i * 3] * c[0] + R[i * 3 + 1] * c[1] + R[i * 3 + 2] * c[2]);
      return Object.entries(want).every(([ax, sgn]) => Math.sign(Math.round(r[ax] * 2)) === sgn);
    });
    if (ok) return [l, u];
  }
  throw new Error('No orientation for cut ' + cut);
}

// ---------- sanity checks ----------
const vol = (b) => (b.ux - b.lx) * (b.uy - b.ly) * (b.uz - b.lz) * (b.cut ? 0.5 : 1);
for (let i = 0; i < blocks.length; i++)
  for (let j = i + 1; j < blocks.length; j++) {
    const a = blocks[i], b = blocks[j];
    if (a.lx < b.ux && b.lx < a.ux && a.ly < b.uy && b.ly < a.uy && a.lz < b.uz && b.lz < a.uz)
      throw new Error(`Blocks ${i} and ${j} overlap`);
  }

// ---------- write XML ----------
let xml = '<?xml version="1.0" encoding="utf-8"?>\n<plan accumulateHealth="true" convex="false">\n';
blocks.forEach((b, i) => {
  const [look, up] = b.cut ? orientFor(b.cut) : [1, 3];
  xml += `\t<item parent="${i === 0 ? -1 : 0}" index="${i}">\n\t\t<block lx="${b.lx}" ly="${b.ly}" lz="${b.lz}" ux="${b.ux}" uy="${b.uy}" uz="${b.uz}" index="${b.index}" material="${b.material}" look="${look}" up="${up}" color="${b.color}"/>\n\t</item>\n`;
});
xml += '</plan>\n';
writeFileSync(new URL('./IronHornet.xml', import.meta.url), xml);

// ---------- summary ----------
const names = Object.fromEntries(Object.entries(B).map(([k, v]) => [v, k]));
const sum = {};
for (const b of blocks) {
  const key = `${names[b.index]} (${b.material ? 'titanium' : 'iron'})`;
  sum[key] = (sum[key] || 0) + vol(b);
}
console.log(`${blocks.length} blocks`);
for (const [k, v] of Object.entries(sum).sort((a, b) => b[1] - a[1])) console.log(`  ${k.padEnd(24)} ${v.toFixed(1)} m3`);
const tot = (m) => blocks.filter((b) => b.material === m).reduce((s, b) => s + vol(b), 0);
console.log(`Iron ${tot(IRON).toFixed(0)} m3, titanium ${tot(TITANIUM).toFixed(0)} m3`);
