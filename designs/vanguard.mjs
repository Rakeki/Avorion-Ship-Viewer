// "Vanguard" Mk III: an Iron / Titanium / Naonite combat frigate with a designed silhouette.
// The look is fixed (proportions below); the tuner in build-vanguard.mjs only resizes the hidden internals,
// overall scale, armour thickness and nacelles. Axes match Avorion: +Z forward, +Y up, X sideways.
//
// Looks follow .claude/skills/avorion-ship-design/visual-guide.md: long and low (about 3:1), a blunt chamfered bow
// with an orange nose (no pointed fronts: user rule), twin nacelles on swept wings in the rear half (the widest point), a stepped spine and
// bridge, and a "dark ship" paint scheme (gunmetal hull, steel deck and bridge, near-black keel and engines, five
// orange bands painted round the hull, cyan running lights and windows). No surface plating: shape and minor details.
import { makeBuilder, IRON, TITANIUM, NAONITE, B } from './lib/geometry.mjs';
import { bandRanges, banded, makeLights } from './lib/skin.mjs';

const C = { base: 'ff4a525c', trim: 'ff1c1f23', steel: 'ff8a939c', accent: 'ffe0761f', nose: 'ffe0761f', light: 'ff33d6ff', glass: 'ff6fd3ff' };

export const DEFAULTS = {
  s: 1,                   // overall scale of the silhouette
  engL: 4,                // main engine block depth (inside the rear of the hull)
  genL: 2, quartL: 3, cargoL: 0.5, dampL: 0.5, intL: 0.5, shieldL: 1, // internal system sections
  tA: 0.6,                // titanium armour plating thickness
  nw: 2.4,                // nacelle width/height
  thr: 1.8,               // nacelle thruster length (front and rear of each nacelle)
  nEng: 2,                // nacelle engine length (rear of each nacelle)
  hullTi: 1,              // share of the internal filler hull in titanium
  port: 0.9,              // forward thruster port depth
  detail: 1,              // running lights and windows (the tuner turns them off for its wide search)
};

export function buildVanguard(p) {
  p = { ...DEFAULTS, ...p };
  const s = p.s;
  const { blocks, add, sym, symOct, bow } = makeBuilder();

  // ---- silhouette (scaled)
  const hw = 3.1 * s, hh = 1.55 * s;             // core half-width / half-height
  const zRear = -17 * s, zFront = 11 * s;        // core extent
  const zShell = zRear + 1.5 * s;                // armour shell starts here
  const tA = p.tA, ow = hw + tA, oh = hh + tA;   // outer half sizes incl. armour

  // ---- core internals, rear to front (hidden by the shell)
  let z = zRear;
  const section = (len, index, mat, color) => { add(index, mat, color, -hw, hw, -hh, hh, z, z + len); z += len; };
  section(p.engL * s, B.engine, TITANIUM, C.trim);
  section(p.genL * s, B.generator, TITANIUM, C.base); // generators need titanium or better in game
  section(p.quartL * s, B.quarters, IRON, C.base);
  section(p.cargoL * s, B.cargo, IRON, C.base);
  section(p.dampL * s, B.dampener, IRON, C.base);
  section(p.intL * s, B.integrity, TITANIUM, C.base);
  section(p.shieldL, B.shield, NAONITE, C.base); // absolute length: shield size set by the naonite budget, not hull scale
  const portL = 4 * s, port = Math.min(p.port * s, hw * 0.45);
  const fill = zFront - portL - z;
  if (fill < 0) return null; // internals don't fit this hull
  section(fill * p.hullTi, B.hull, TITANIUM, C.base);
  section(fill * (1 - p.hullTi), B.hull, IRON, C.base);
  add(B.hull, p.hullTi >= 0.5 ? TITANIUM : IRON, C.base, -hw + port, hw - port, -hh, hh, z, zFront);
  sym(B.thruster, IRON, C.trim, hw - port, hw, -hh, hh, z, zFront);

  // ---- titanium armour shell with chamfered edges; five orange bands painted round it
  const bandsZ = bandRanges(zShell, zFront, 5, 0.7 * s);
  banded(add, B.armor, TITANIUM, C.base, C.accent, -hw, hw, hh, oh, zShell, zFront, bandsZ);
  banded(add, B.armor, TITANIUM, C.base, C.accent, -hw, hw, -oh, -hh, zShell, zFront, bandsZ);
  banded(sym, B.armor, TITANIUM, C.base, C.accent, hw, ow, -hh, hh, zShell, zFront, bandsZ);
  banded(sym, B.edgeArmor, TITANIUM, C.base, C.accent, hw, ow, hh, oh, zShell, zFront, bandsZ, '+x+y');
  banded(sym, B.edgeArmor, TITANIUM, C.base, C.accent, hw, ow, -oh, -hh, zShell, zFront, bandsZ, '+x-y');

  // ---- blunt bow: short taper, armoured bow block with a flat nose face and chamfered top/bottom edges
  bow({ index: B.armor, edgeIndex: B.edgeArmor, mat: TITANIUM, color: C.base, accent: C.nose, ow, oh, fw: 0.62 * ow,
    z0: zFront, taperL: 3 * s, bowL: 2.2 * s, ch: 0.45 * s });

  // ---- stepped decks: armour deck, dorsal spine, bridge in the rear third
  const deck = oh + 0.45 * s, dx = hw - 0.7 * s, dz0 = zShell + 2 * s, dz1 = zFront - 1.5 * s;
  banded(add, B.armor, TITANIUM, C.steel, C.accent, -dx, dx, oh, deck, dz0, dz1, bandsZ);
  add(B.edgeArmor, TITANIUM, C.base, -dx, dx, oh, deck, dz1, dz1 + 2 * s, '+y+z');
  add(B.edgeArmor, TITANIUM, C.base, -dx, dx, oh, deck, dz0 - 2 * s, dz0, '+y-z');
  const spW = 1.3 * s, spineH = 0.8 * s, sp0 = dz0 + 1 * s, sp1 = dz1 - 2 * s, st = deck + spineH;
  add(B.hull, IRON, C.base, -spW, spW, deck, st, sp0, sp1);
  add(B.edgeHull, IRON, C.base, -spW, spW, deck, st, sp1, sp1 + 3 * s, '+y+z');
  add(B.edgeHull, IRON, C.base, -spW, spW, deck, st, sp0 - 1.5 * s, sp0, '+y-z');
  const brW = 1.0 * s, bt = st + 1.1 * s, bz0 = zRear + 6 * s, bz1 = bz0 + 4.5 * s;
  add(B.hull, IRON, C.steel, -brW, brW, st, bt, bz0, bz1);
  add(B.edgeGlass, TITANIUM, C.glass, -brW, brW, st, bt, bz1, bz1 + 1.5 * s, '+y+z');
  add(B.edgeHull, IRON, C.base, -brW, brW, st, bt, bz0 - 1.1 * s, bz0, '+y-z');

  // ---- ventral keel
  add(B.hull, IRON, C.trim, -1.1 * s, 1.1 * s, -oh - 0.7 * s, -oh, zRear + 3 * s, zFront);
  add(B.edgeHull, IRON, C.trim, -1.1 * s, 1.1 * s, -oh - 0.7 * s, -oh, zFront, zFront + 3 * s, '-y+z');

  // ---- engine exhaust glow on the rear face
  add(B.glow, IRON, C.light, -hw + 0.4 * s, hw - 0.4 * s, -hh + 0.4 * s, hh - 0.4 * s, zRear - 0.12, zRear);

  // ---- twin nacelles on swept wings, rear half: engines at the back (flush), thrusters at both ends
  const nw = p.nw * s, nx0 = ow + 0.8 * s, nx1 = nx0 + nw, ny = nw / 2;
  const nRear = zRear, nz0 = nRear + p.nEng * s, nz1 = zRear + 15 * s;
  if (nz0 + 2 * p.thr * s > nz1 - 2 * s) return null;
  const wy = 0.4 * s;
  sym(B.hull, IRON, C.base, ow, nx0, -wy, wy, nz0, nz1 - 5 * s);
  sym(B.edgeHull, IRON, C.base, ow, nx0, -wy, wy, nz1 - 5 * s, nz1 + 1 * s, '+x+z');
  symOct(B.engine, TITANIUM, C.trim, nx0, nx1, -ny, ny, nRear, nz0, C.base);
  sym(B.glow, IRON, C.light, nx0 + 0.4 * s, nx1 - 0.4 * s, -ny + 0.4 * s, ny - 0.4 * s, nRear - 0.12, nRear);
  symOct(B.thruster, IRON, C.trim, nx0, nx1, -ny, ny, nz0, nz0 + p.thr * s, C.accent);                // orange ring
  symOct(B.hull, IRON, C.base, nx0, nx1, -ny, ny, nz0 + p.thr * s, nz1 - p.thr * s, C.base);         // nacelle body
  symOct(B.thruster, IRON, C.trim, nx0, nx1, -ny, ny, nz1 - p.thr * s, nz1, C.base);                  // front thruster
  sym(B.hull, IRON, C.accent, nx0 + nw * 0.2, nx1 - nw * 0.2, -ny * 0.6, ny * 0.6, nz1, nz1 + 0.5 * s); // blunt orange nacelle cap

  if (p.detail >= 0.5) {
    // ---- lights: cyan running lights along the flanks, windows down the spine, a strip along each nacelle
    const L = makeLights();
    L.row({ axis: 'x', at: ow, dir: 1, u: [hh * 0.45, hh * 0.75], v: [zShell + 1 * s, zFront - 1 * s], every: 1.8 * s, len: 0.6 * s, color: C.light, mirror: true });
    L.row({ axis: 'x', at: spW, dir: 1, u: [deck + 0.3 * s, deck + 0.55 * s], v: [sp0 + 0.5 * s, sp1 - 0.5 * s], every: 0.9 * s, len: 0.45 * s, color: C.light, mirror: true });
    L.patch({ axis: 'x', at: nx1, dir: 1, u: [-0.12 * s, 0.12 * s], v: [nz0 + p.thr * s + 0.5 * s, nz1 - p.thr * s - 0.5 * s], color: C.light, mirror: true });
    L.apply(blocks);
  }
  return blocks;
}
