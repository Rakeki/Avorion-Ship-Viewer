// "Warden": an Iron / Titanium armoured gunship (no Naonite, so no shields: protection comes from
// titanium armour and an integrity field). Fixed silhouette; build-warden.mjs tunes the hidden internals,
// scale and armour. Axes match Avorion: +Z forward, +Y up, X sideways.
import { IRON, TITANIUM } from './vanguard.mjs';

const B = { hull: 1, engine: 3, cargo: 5, quarters: 6, thruster: 7, armor: 8, dampener: 15, generator: 52, integrity: 53,
  glow: 150, edgeHull: 100, edgeArmor: 104, edgeGlass: 171 };
// Palette: bone-white plating, slate hull, dark machinery, teal accent, amber glow
const C = { plate: 'ffd9d3c5', hull: 'ff3b4350', dark: 'ff22262c', accent: 'ff1fb5a8', glow: 'ffffa43a', glass: 'ff6fd3ff', prow: 'ff1fb5a8' };

export const DEFAULTS = {
  s: 1,
  engL: 4, genL: 2, quartL: 3, cargoL: 0.5, dampL: 0.5, intL: 1, // internal sections
  tA: 0.6,       // titanium armour plating
  mw: 2,         // armour prong width
  sw: 2.6,       // engine sponson width/height
  thr: 2,        // sponson thruster length
  nEng: 2,       // sponson engine length
  port: 1.2,     // forward internal thruster depth
  hullTi: 1,     // share of filler hull in titanium
};

const Q = (v) => Math.round(v * 1000) / 1000;

export function buildWarden(p) {
  p = { ...DEFAULTS, ...p };
  const s = p.s;
  const blocks = [];
  const add = (index, material, color, x0, x1, y0, y1, z0, z1, cut = null) => {
    if (x1 - x0 < 1e-3 || y1 - y0 < 1e-3 || z1 - z0 < 1e-3) return;
    blocks.push({ index, material, color, lx: Q(x0), ux: Q(x1), ly: Q(y0), uy: Q(y1), lz: Q(z0), uz: Q(z1), cut });
  };
  const sym = (index, material, color, x0, x1, y0, y1, z0, z1, cut = null) => {
    add(index, material, color, x0, x1, y0, y1, z0, z1, cut);
    add(index, material, color, -x1, -x0, y0, y1, z0, z1, cut && cut.replace(/([+-])x/, (_, sg) => (sg === '+' ? '-' : '+') + 'x'));
  };
  const oct = (index, mat, color, x0, x1, y0, y1, z0, z1, edgeColor = color) => {
    const c = Math.min(x1 - x0, y1 - y0) * 0.28;
    add(index, mat, color, x0 + c, x1 - c, y0, y1, z0, z1);
    add(index, mat, color, x0, x0 + c, y0 + c, y1 - c, z0, z1);
    add(index, mat, color, x1 - c, x1, y0 + c, y1 - c, z0, z1);
    add(B.edgeHull, mat, edgeColor, x0, x0 + c, y1 - c, y1, z0, z1, '-x+y');
    add(B.edgeHull, mat, edgeColor, x1 - c, x1, y1 - c, y1, z0, z1, '+x+y');
    add(B.edgeHull, mat, edgeColor, x0, x0 + c, y0, y0 + c, z0, z1, '-x-y');
    add(B.edgeHull, mat, edgeColor, x1 - c, x1, y0, y0 + c, z0, z1, '+x-y');
  };
  const symOct = (index, mat, color, x0, x1, y0, y1, z0, z1, edgeColor) => {
    oct(index, mat, color, x0, x1, y0, y1, z0, z1, edgeColor);
    oct(index, mat, color, -x1, -x0, y0, y1, z0, z1, edgeColor);
  };

  // ---- silhouette
  const hw = 5 * s, hh = 2.2 * s;
  const zRear = -12 * s, zFront = 10 * s, zShell = zRear + 1 * s;
  const tA = p.tA, ow = hw + tA, oh = hh + tA;
  const taper = 3 * s, prowW = 3 * s, noseL = 4 * s;

  // ---- internals, rear to front (hidden)
  let z = zRear;
  const section = (len, index, mat, color) => { add(index, mat, color, -hw, hw, -hh, hh, z, z + len); z += len; };
  section(p.engL * s, B.engine, TITANIUM, C.dark);
  section(p.genL * s, B.generator, IRON, C.hull);
  section(p.quartL * s, B.quarters, IRON, C.hull);
  section(p.cargoL * s, B.cargo, IRON, C.hull);
  section(p.dampL * s, B.dampener, IRON, C.hull);
  section(p.intL * s, B.integrity, TITANIUM, C.hull);
  const portL = 4 * s, port = Math.min(p.port * s, hw * 0.4);
  const fill = zFront - portL - z;
  if (fill < 0) return null;
  section(fill * p.hullTi, B.hull, TITANIUM, C.hull);
  section(fill * (1 - p.hullTi), B.hull, IRON, C.hull);
  add(B.hull, p.hullTi >= 0.5 ? TITANIUM : IRON, C.hull, -hw + port, hw - port, -hh, hh, z, zFront);
  sym(B.thruster, IRON, C.dark, hw - port, hw, -hh, hh, z, zFront);

  // ---- titanium armour shell with chamfered edges
  add(B.armor, TITANIUM, C.plate, -hw, hw, hh, oh, zShell, zFront);
  add(B.armor, TITANIUM, C.plate, -hw, hw, -oh, -hh, zShell, zFront);
  sym(B.armor, TITANIUM, C.plate, hw, ow, -hh, hh, zShell, zFront);
  sym(B.edgeArmor, TITANIUM, C.plate, hw, ow, hh, oh, zShell, zFront, '+x+y');
  sym(B.edgeArmor, TITANIUM, C.plate, hw, ow, -oh, -hh, zShell, zFront, '+x-y');

  // ---- recessed arrowhead prow between the armour prongs
  add(B.hull, TITANIUM, C.hull, -prowW, prowW, -oh, oh, zFront, zFront + taper);
  sym(B.edgeHull, TITANIUM, C.plate, prowW, ow, -oh, oh, zFront, zFront + taper, '+x+z');
  sym(B.edgeArmor, TITANIUM, C.prow, 0, prowW, -oh, oh, zFront + taper, zFront + taper + noseL, '+x+z');

  // ---- forward armour prongs along the flanks (outer edge reaches furthest forward)
  const mw = p.mw * s, my = oh * 0.62, mz0 = 0, mz1 = zFront + 4 * s;
  sym(B.armor, TITANIUM, C.plate, ow, ow + mw, -my, my, mz0, mz1 - 5 * s);
  sym(B.edgeArmor, TITANIUM, C.plate, ow, ow + mw, -my, my, mz1 - 5 * s, mz1, '-x+z');
  sym(B.glow, IRON, C.accent, ow + mw, ow + mw + 0.06, -0.15 * s, 0.15 * s, mz0 + 1 * s, mz1 - 5.5 * s);

  // ---- engine sponsons built into the rear flanks
  const sw = p.sw * s, sy = sw / 2, sz0 = zRear - 1 * s, sz1 = mz0;
  symOct(B.engine, TITANIUM, C.dark, ow, ow + sw, -sy, sy, sz0 - p.nEng * s, sz0);
  sym(B.glow, IRON, C.glow, ow + 0.25 * s, ow + sw - 0.25 * s, -sy + 0.25 * s, sy - 0.25 * s, sz0 - p.nEng * s - 0.12, sz0 - p.nEng * s);
  symOct(B.thruster, IRON, C.dark, ow, ow + sw, -sy, sy, sz0, sz0 + p.thr * s, C.hull);
  symOct(B.hull, IRON, C.plate, ow, ow + sw, -sy, sy, sz0 + p.thr * s, sz1, C.hull);
  sym(B.glow, IRON, C.glow, ow + sw, ow + sw + 0.06, -0.12 * s, 0.12 * s, sz0 + p.thr * s + 0.5, sz1 - 0.5);

  // ---- flat turret deck on top, low bridge at the rear
  const deck = oh + 0.4 * s, dx = hw - 0.8 * s, dz0 = zShell + 2.5 * s, dz1 = zFront - 1.5 * s;
  add(B.armor, TITANIUM, C.plate, -dx, dx, oh, deck, dz0, dz1);
  add(B.edgeArmor, TITANIUM, C.plate, -dx, dx, oh, deck, dz1, dz1 + 1.5 * s, '+y+z');
  add(B.edgeArmor, TITANIUM, C.plate, -dx, dx, oh, deck, dz0 - 1.5 * s, dz0, '+y-z');
  const bz0 = dz0 + 0.5 * s, bz1 = bz0 + 3.5 * s;
  add(B.hull, IRON, C.hull, -2 * s, 2 * s, deck, deck + 1.1 * s, bz0, bz1);
  add(B.edgeGlass, IRON, C.glass, -2 * s, 2 * s, deck, deck + 1.1 * s, bz1, bz1 + 1.4 * s, '+y+z');
  add(B.edgeHull, IRON, C.hull, -2 * s, 2 * s, deck, deck + 1.1 * s, bz0 - 1.1 * s, bz0, '+y-z');
  // teal stripe down the deck's centre line, ahead of the bridge
  add(B.glow, IRON, C.accent, -0.2 * s, 0.2 * s, deck, deck + 0.05, bz1 + 2 * s, dz1 - 0.5 * s);

  // ---- ventral keel
  add(B.hull, IRON, C.hull, -1.6 * s, 1.6 * s, -oh - 0.8 * s, -oh, zRear + 2 * s, zFront - 1 * s);
  add(B.edgeHull, IRON, C.hull, -1.6 * s, 1.6 * s, -oh - 0.8 * s, -oh, zFront - 1 * s, zFront + 2 * s, '-y+z');

  // ---- main engine glow on the rear face
  add(B.glow, IRON, C.glow, -hw + 0.4 * s, hw - 0.4 * s, -hh + 0.4 * s, hh - 0.4 * s, zRear - 0.12, zRear);

  return blocks;
}
