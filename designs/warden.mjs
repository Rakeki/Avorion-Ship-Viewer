// "Warden" Mk II: an Iron / Titanium armoured gunship (no Naonite, so no shields: protection comes from
// titanium armour and an integrity field). Fixed silhouette; build-warden.mjs tunes the hidden internals,
// scale and armour. Axes match Avorion: +Z forward, +Y up, X sideways.
//
// Looks follow .claude/skills/avorion-ship-design/visual-guide.md: long and low (about 3:1 length to width),
// twin blunt armour prongs either side of a recessed blunt bow (no pointed fronts: user rule), widest at the engine sponsons two thirds of the way back, a
// stepped bridge in the rear third, and a "light ship" paint scheme (bone hull, near-black keel and recesses, four
// teal bands painted round the hull, amber running lights). No surface plating: shape and minor details only.
import { makeBuilder, IRON, TITANIUM, B } from './lib/geometry.mjs';
import { bandRanges, banded, makeLights } from './lib/skin.mjs';

// bone base, near-black trim (recesses, keel, engines), slate machinery, teal accent, amber lights
const C = { base: 'ffd9d3c5', trim: 'ff1e2226', slate: 'ff3b4350', accent: 'ff1fb5a8', light: 'ffffa43a', glass: 'ff6fd3ff' };

export const DEFAULTS = {
  s: 1,
  engL: 4, genL: 2, quartL: 3, cargoL: 0.5, dampL: 0.5, intL: 1, // internal sections
  tA: 0.6,       // titanium armour plating
  mw: 1.6,       // armour prong width
  sw: 2.6,       // engine sponson width/height
  thr: 2,        // sponson thruster length
  nEng: 2,       // sponson engine length
  port: 1.0,     // forward internal thruster depth
  hullTi: 1,     // share of filler hull in titanium
  detail: 1,     // running lights and windows (the tuner turns them off for its wide search)
};

export function buildWarden(p) {
  p = { ...DEFAULTS, ...p };
  const s = p.s;
  const { blocks, add, sym, symOct, bow } = makeBuilder();

  // ---- silhouette
  const hw = 3.2 * s, hh = 1.6 * s;
  const zRear = -16 * s, zFront = 12 * s, zShell = zRear + 1 * s;
  const tA = p.tA, ow = hw + tA, oh = hh + tA;

  // ---- internals, rear to front (hidden)
  let z = zRear;
  const section = (len, index, mat, color) => { add(index, mat, color, -hw, hw, -hh, hh, z, z + len); z += len; };
  section(p.engL * s, B.engine, TITANIUM, C.trim);
  section(p.genL * s, B.generator, TITANIUM, C.slate); // generators need titanium or better in game
  section(p.quartL * s, B.quarters, IRON, C.slate);
  section(p.cargoL * s, B.cargo, IRON, C.slate);
  section(p.dampL * s, B.dampener, IRON, C.slate);
  section(p.intL * s, B.integrity, TITANIUM, C.slate);
  const portL = 4 * s, port = Math.min(p.port * s, hw * 0.4);
  const fill = zFront - portL - z;
  if (fill < 0) return null;
  section(fill * p.hullTi, B.hull, TITANIUM, C.slate);
  section(fill * (1 - p.hullTi), B.hull, IRON, C.slate);
  add(B.hull, p.hullTi >= 0.5 ? TITANIUM : IRON, C.slate, -hw + port, hw - port, -hh, hh, z, zFront);
  sym(B.thruster, IRON, C.trim, hw - port, hw, -hh, hh, z, zFront);

  // ---- titanium armour shell with chamfered edges; four teal bands painted round it
  const bandsZ = bandRanges(zShell, zFront, 4, 0.9 * s);
  banded(add, B.armor, TITANIUM, C.base, C.accent, -hw, hw, hh, oh, zShell, zFront, bandsZ);
  banded(add, B.armor, TITANIUM, C.base, C.accent, -hw, hw, -oh, -hh, zShell, zFront, bandsZ);
  banded(sym, B.armor, TITANIUM, C.base, C.accent, hw, ow, -hh, hh, zShell, zFront, bandsZ);
  banded(sym, B.edgeArmor, TITANIUM, C.base, C.accent, hw, ow, hh, oh, zShell, zFront, bandsZ, '+x+y');
  banded(sym, B.edgeArmor, TITANIUM, C.base, C.accent, hw, ow, -oh, -hh, zShell, zFront, bandsZ, '+x-y');

  // ---- recessed blunt bow between the armour prongs, teal chamfer on top
  bow({ index: B.armor, edgeIndex: B.edgeArmor, mat: TITANIUM, color: C.base, accent: C.accent, ow, oh, fw: 0.6 * ow,
    z0: zFront, taperL: 2 * s, bowL: 2.5 * s, ch: 0.45 * s });

  // ---- forward armour prongs along the flanks, ending blunt with the outer front corner chamfered
  const mw = p.mw * s, my = oh * 0.62, mz0 = zRear + 14 * s, mz1 = zFront + 4 * s, mzw = mz1 - 1.2 * s, mi = ow + mw * 0.4;
  sym(B.armor, TITANIUM, C.base, ow, ow + mw, -my, my, mz0, mzw);
  sym(B.armor, TITANIUM, C.base, ow, mi, -my, my, mzw, mz1);
  sym(B.edgeArmor, TITANIUM, C.base, mi, ow + mw, -my, my, mzw, mz1, '+x+z');

  // ---- engine sponsons along the rear flanks: the widest point of the plan view
  // engines at the back of each sponson, ending 1 m behind the stern (nothing trails behind the ship)
  const sw = p.sw * s, sy = sw / 2, sx0 = ow, sx1 = ow + sw, sRear = zRear - 1 * s, sz0 = sRear + p.nEng * s, sz1 = mz0;
  if (sz0 + p.thr * s > sz1 - 2 * s) return null;
  symOct(B.engine, TITANIUM, C.trim, sx0, sx1, -sy, sy, sRear, sz0, C.slate);
  sym(B.glow, IRON, C.light, sx0 + 0.45 * s, sx1 - 0.45 * s, -sy + 0.45 * s, sy - 0.45 * s, sRear - 0.12, sRear);
  symOct(B.thruster, IRON, C.trim, sx0, sx1, -sy, sy, sz0, sz0 + p.thr * s, C.accent); // teal engine ring
  symOct(B.hull, IRON, C.base, sx0, sx1, -sy, sy, sz0 + p.thr * s, sz1, C.base);
  // sponson nose: a 45-degree chamfer back into the prong (a fairing, not a point)
  sym(B.edgeHull, IRON, C.base, sx0 + mw, sx1, -sy * 0.44, sy * 0.44, sz1, sz1 + (sw - mw), '+x+z');

  // ---- stepped decks: armour deck over the middle, two-tier bridge in the rear third
  const deck = oh + 0.4 * s, dx = hw - 0.6 * s, dz0 = zShell + 2.5 * s, dz1 = zFront - 1.5 * s;
  banded(add, B.armor, TITANIUM, C.base, C.accent, -dx, dx, oh, deck, dz0, dz1, bandsZ);
  add(B.edgeArmor, TITANIUM, C.base, -dx, dx, oh, deck, dz1, dz1 + 1.5 * s, '+y+z');
  add(B.edgeArmor, TITANIUM, C.base, -dx, dx, oh, deck, dz0 - 1.5 * s, dz0, '+y-z');
  const b1 = deck + 0.8 * s, bz0 = dz0 + 0.8 * s, bz1 = bz0 + 6 * s;         // lower tier
  add(B.hull, IRON, C.slate, -1.9 * s, 1.9 * s, deck, b1, bz0, bz1);
  add(B.edgeHull, IRON, C.base, -1.9 * s, 1.9 * s, deck, b1, bz1, bz1 + 1.4 * s, '+y+z');
  add(B.edgeHull, IRON, C.base, -1.9 * s, 1.9 * s, deck, b1, bz0 - 1.0 * s, bz0, '+y-z');
  const b2 = b1 + 0.8 * s, cz0 = bz0 + 0.8 * s, cz1 = cz0 + 3 * s;          // upper tier with the canopy
  add(B.hull, IRON, C.base, -1.2 * s, 1.2 * s, b1, b2, cz0, cz1);
  add(B.edgeGlass, TITANIUM, C.glass, -1.2 * s, 1.2 * s, b1, b2, cz1, cz1 + 1.2 * s, '+y+z');
  add(B.edgeHull, IRON, C.base, -1.2 * s, 1.2 * s, b1, b2, cz0 - 0.8 * s, cz0, '+y-z');

  // ---- ventral keel
  add(B.hull, IRON, C.trim, -1.4 * s, 1.4 * s, -oh - 0.8 * s, -oh, zRear + 2 * s, zFront - 1 * s);
  add(B.edgeHull, IRON, C.trim, -1.4 * s, 1.4 * s, -oh - 0.8 * s, -oh, zFront - 1 * s, zFront + 2 * s, '-y+z');

  // ---- main engine glow on the rear face
  add(B.glow, IRON, C.light, -hw + 0.4 * s, hw - 0.4 * s, -hh + 0.4 * s, hh - 0.4 * s, zRear - 0.12, zRear);

  if (p.detail >= 0.5) {
    // ---- lights: amber running lights along the flanks and sponsons, bridge windows, a teal strip on each prong
    const L = makeLights();
    L.row({ axis: 'x', at: ow, dir: 1, u: [hh * 0.5, hh * 0.8], v: [zShell + 1 * s, zFront - 1 * s], every: 1.6 * s, len: 0.6 * s, color: C.light, mirror: true });
    L.row({ axis: 'x', at: 1.9 * s, dir: 1, u: [deck + 0.3 * s, deck + 0.55 * s], v: [bz0 + 0.4 * s, bz1 - 0.4 * s], every: 0.8 * s, len: 0.45 * s, color: C.light, mirror: true });
    L.patch({ axis: 'x', at: ow + mw, dir: 1, u: [-0.12 * s, 0.12 * s], v: [mz0 + 1 * s, mzw - 0.5 * s], color: C.accent, mirror: true });
    L.row({ axis: 'x', at: sx1, dir: 1, u: [-0.15 * s, 0.15 * s], v: [sz0 + p.thr * s + 0.5 * s, sz1 - 0.5 * s], every: 1.6 * s, len: 0.6 * s, color: C.light, mirror: true });
    L.apply(blocks);
  }
  return blocks;
}
