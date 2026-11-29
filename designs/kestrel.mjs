// "Kestrel": an early-game Iron / Titanium light frigate (titanium only where the game requires it, since early
// titanium is scarce). Fixed silhouette; build-kestrel.mjs tunes the hidden internals, scale, armour and nacelles.
// Axes match Avorion: +Z forward, +Y up, X sideways.
//
// Looks follow .claude/skills/avorion-ship-design/visual-guide.md: a slim hull about 3:1 long with a blunt chamfered
// bow (no pointed fronts: user rule), swept wings in the rear half with the engine nacelles slung underneath them (the widest point of the plan
// view), a stepped spine and bridge, and a "dark ship" paint scheme: slate-blue hull, steel spine and wings, near-black
// keel and engines, four red bands painted round the hull, red nose and wingtips, warm-white running lights.
// No surface plating: shape and minor details only.
import { makeBuilder, IRON, TITANIUM, B } from './lib/geometry.mjs';
import { bandRanges, banded, makeLights } from './lib/skin.mjs';

const C = { base: 'ff5f7680', trim: 'ff1c1f22', steel: 'ff9aa6ad', accent: 'ffcd2a1e', light: 'fff2ecd8', exhaust: 'ffff8a3a', glass: 'ff6fd3ff' };

export const DEFAULTS = {
  s: 1,
  engL: 3, genL: 2, quartL: 3, cargoL: 0.5, dampL: 0.5, intL: 0.3, // internal sections
  tA: 0.4,       // iron armour plating
  nw: 2.2,       // nacelle width/height
  thr: 1.6,      // nacelle thruster length (front and rear of each nacelle)
  nEng: 2,       // nacelle engine length
  port: 0.8,     // forward internal thruster depth
  hullTi: 0,     // share of filler hull in titanium
  detail: 1,     // running lights and windows (the tuner turns them off for its wide search)
};

export function buildKestrel(p) {
  p = { ...DEFAULTS, ...p };
  const s = p.s;
  const { blocks, add, sym, symOct, bow } = makeBuilder();

  // ---- silhouette
  const hw = 2.6 * s, hh = 1.3 * s;
  const zRear = -14 * s, zFront = 10 * s, zShell = zRear + 1 * s;
  const tA = p.tA, ow = hw + tA, oh = hh + tA;

  // ---- internals, rear to front (hidden)
  let z = zRear;
  const section = (len, index, mat, color) => { add(index, mat, color, -hw, hw, -hh, hh, z, z + len); z += len; };
  section(p.engL * s, B.engine, IRON, C.trim);
  section(p.genL * s, B.generator, TITANIUM, C.base); // generators need titanium or better in game
  section(p.quartL * s, B.quarters, IRON, C.base);
  section(p.cargoL * s, B.cargo, IRON, C.base);
  section(p.dampL * s, B.dampener, IRON, C.base);
  section(p.intL * s, B.integrity, TITANIUM, C.base);
  const portL = 3.5 * s, port = Math.min(p.port * s, hw * 0.45);
  const fill = zFront - portL - z;
  if (fill < 0) return null;
  section(fill * p.hullTi, B.hull, TITANIUM, C.base);
  section(fill * (1 - p.hullTi), B.hull, IRON, C.base);
  add(B.hull, IRON, C.base, -hw + port, hw - port, -hh, hh, z, zFront);
  sym(B.thruster, IRON, C.trim, hw - port, hw, -hh, hh, z, zFront);

  // ---- iron armour shell with chamfered edges; four red bands painted round it
  const bandsZ = bandRanges(zShell, zFront, 4, 0.7 * s);
  banded(add, B.armor, IRON, C.base, C.accent, -hw, hw, hh, oh, zShell, zFront, bandsZ);
  banded(add, B.armor, IRON, C.base, C.accent, -hw, hw, -oh, -hh, zShell, zFront, bandsZ);
  banded(sym, B.armor, IRON, C.base, C.accent, hw, ow, -hh, hh, zShell, zFront, bandsZ);
  banded(sym, B.edgeArmor, IRON, C.base, C.accent, hw, ow, hh, oh, zShell, zFront, bandsZ, '+x+y');
  banded(sym, B.edgeArmor, IRON, C.base, C.accent, hw, ow, -oh, -hh, zShell, zFront, bandsZ, '+x-y');

  // ---- blunt bow: short taper, armoured bow block with a flat nose face, red chamfer on top
  bow({ index: B.armor, edgeIndex: B.edgeArmor, mat: IRON, color: C.base, accent: C.accent, ow, oh, fw: 0.62 * ow,
    z0: zFront, taperL: 3 * s, bowL: 2 * s, ch: 0.4 * s });

  // ---- stepped spine and bridge on top (rear third)
  const spW = 1.1 * s, st = oh + 0.6 * s, sp0 = zShell + 1.5 * s, sp1 = zFront - 3 * s;
  add(B.hull, IRON, C.steel, -spW, spW, oh, st, sp0, sp1);
  add(B.edgeHull, IRON, C.base, -spW, spW, oh, st, sp1, sp1 + 3 * s, '+y+z');
  add(B.edgeHull, IRON, C.base, -spW, spW, oh, st, sp0 - 1.2 * s, sp0, '+y-z');
  const brW = 0.85 * s, bt = st + 0.9 * s, bz0 = zRear + 5 * s, bz1 = bz0 + 3.5 * s;
  add(B.hull, IRON, C.base, -brW, brW, st, bt, bz0, bz1);
  add(B.edgeGlass, TITANIUM, C.glass, -brW, brW, st, bt, bz1, bz1 + 1.3 * s, '+y+z');
  add(B.edgeHull, IRON, C.base, -brW, brW, st, bt, bz0 - 0.9 * s, bz0, '+y-z');

  // ---- ventral keel
  add(B.hull, IRON, C.trim, -0.9 * s, 0.9 * s, -oh - 0.6 * s, -oh, zRear + 2 * s, zFront - 1 * s);
  add(B.edgeHull, IRON, C.trim, -0.9 * s, 0.9 * s, -oh - 0.6 * s, -oh, zFront - 1 * s, zFront + 2 * s, '-y+z');

  // ---- main engine glow on the rear face
  add(B.glow, IRON, C.exhaust, -hw + 0.4 * s, hw - 0.4 * s, -hh + 0.4 * s, hh - 0.4 * s, zRear - 0.12, zRear);

  // ---- swept wings, rear half, with the nacelles slung underneath (engines flush at the back)
  const nw = p.nw * s, wy0 = -0.3 * s, wy1 = 0.2 * s;
  const nx0 = ow + 0.9 * s, nx1 = nx0 + nw, wx1 = nx1 + 0.4 * s;          // wing reaches just past the nacelle
  const nRear = zRear, nz1 = zRear + 13 * s, nz0 = nRear + p.nEng * s;
  if (nz0 + 2 * p.thr * s > nz1 - 1.5 * s) return null;
  const sweep = 5 * s, wz1 = nz1 - 1 * s;                                  // straight trailing part, swept leading edge
  sym(B.hull, IRON, C.steel, ow, wx1 - 0.6 * s, wy0, wy1, nRear + 1 * s, wz1 - sweep);
  sym(B.hull, IRON, C.accent, wx1 - 0.6 * s, wx1, wy0, wy1, nRear + 1 * s, wz1 - sweep);            // red wingtips
  sym(B.edgeHull, IRON, C.steel, ow, wx1, wy0, wy1, wz1 - sweep, wz1 + 1.5 * s, '+x+z');
  const ny1 = wy0, ny0 = wy0 - nw;                                           // nacelle hangs from the wing
  symOct(B.engine, IRON, C.trim, nx0, nx1, ny0, ny1, nRear, nz0, C.base);
  sym(B.glow, IRON, C.exhaust, nx0 + 0.4 * s, nx1 - 0.4 * s, ny0 + 0.4 * s, ny1 - 0.4 * s, nRear - 0.12, nRear);
  symOct(B.thruster, IRON, C.trim, nx0, nx1, ny0, ny1, nz0, nz0 + p.thr * s, C.accent);       // red engine ring
  symOct(B.hull, IRON, C.base, nx0, nx1, ny0, ny1, nz0 + p.thr * s, nz1 - p.thr * s, C.base);
  symOct(B.thruster, IRON, C.trim, nx0, nx1, ny0, ny1, nz1 - p.thr * s, nz1, C.base);
  // blunt red nacelle cap (no pointed noses)
  sym(B.hull, IRON, C.accent, nx0 + nw * 0.2, nx1 - nw * 0.2, ny0 + nw * 0.2, ny1 - nw * 0.2, nz1, nz1 + 0.5 * s);

  if (p.detail >= 0.5) {
    // ---- lights: warm-white running lights along the flanks, windows down the spine, a strip along each nacelle
    const L = makeLights();
    L.row({ axis: 'x', at: ow, dir: 1, u: [hh * 0.35, hh * 0.65], v: [zShell + 1 * s, zFront - 1 * s], every: 1.8 * s, len: 0.6 * s, color: C.light, mirror: true });
    L.row({ axis: 'x', at: spW, dir: 1, u: [oh + 0.2 * s, oh + 0.4 * s], v: [sp0 + 0.5 * s, sp1 - 0.5 * s], every: 0.9 * s, len: 0.45 * s, color: C.light, mirror: true });
    L.patch({ axis: 'x', at: nx1, dir: 1, u: [(ny0 + ny1) / 2 - 0.1 * s, (ny0 + ny1) / 2 + 0.1 * s], v: [nz0 + p.thr * s + 0.4 * s, nz1 - p.thr * s - 0.4 * s], color: C.light, mirror: true });
    L.apply(blocks);
  }
  return blocks;
}
