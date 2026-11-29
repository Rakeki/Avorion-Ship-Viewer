// "Vanguard" Mk II: an Iron / Titanium / Naonite combat frigate with a designed silhouette.
// The look is fixed (proportions below); the tuner in build-vanguard.mjs only resizes the hidden internals,
// overall scale, armour thickness and nacelles. Axes match Avorion: +Z forward, +Y up, X sideways.
import { rotationFor } from '../src/shapes.js';

export const IRON = 0, TITANIUM = 1, NAONITE = 2;
const B = { hull: 1, engine: 3, cargo: 5, quarters: 6, thruster: 7, armor: 8, dampener: 15, shield: 50,
  generator: 52, integrity: 53, glow: 150, edgeHull: 100, cornerHull: 101, edgeArmor: 104, edgeGlass: 171 };
// Palette: light steel plating, gunmetal hull, dark machinery, orange accent, cyan glow
const C = { plate: 'ffb9c1c9', hull: 'ff4a525c', dark: 'ff23272d', accent: 'ffe0761f', nose: 'ff8c2f2f', glow: 'ff33d6ff', glass: 'ff6fd3ff' };

export const DEFAULTS = {
  s: 1,                   // overall scale of the silhouette
  engL: 4,                // main engine block depth (inside the rear of the hull)
  genL: 2, quartL: 3, cargoL: 0.5, dampL: 0.5, intL: 0.5, shieldL: 1, // internal system sections
  tA: 0.6,                // titanium armour plating thickness
  tN: 1.2,                // naonite prow cap thickness
  nw: 2.4,                // nacelle width/height
  thr: 1.8,               // nacelle thruster length (front and rear of each nacelle)
  nEng: 2,                // nacelle engine length (rear of each nacelle)
  hullTi: 1,              // share of the internal filler hull in titanium
  noseNao: 1,             // >= 0.5: prow armour in naonite, else titanium
  port: 0.9,              // forward thruster port depth
};

const Q = (v) => Math.round(v * 1000) / 1000;

export function buildVanguard(p) {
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

  // Octagonal prism along z: centre slab, side bars and four chamfer wedges (corner wedges use hull edges)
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

  // ---- silhouette (scaled)
  const hw = 4 * s, hh = 2 * s;                  // core half-width / half-height
  const zRear = -14 * s, zFront = 10 * s;        // core extent
  const zShell = zRear + 2 * s;                  // armour shell starts here (engine sides stay visible)
  const tA = p.tA, ow = hw + tA, oh = hh + tA;   // outer half sizes incl. armour
  const taper = 6 * s, prowW = 2.6 * s, noseL = 5 * s;

  // ---- core internals, rear to front (hidden by the shell)
  let z = zRear;
  const section = (len, index, mat, color) => { add(index, mat, color, -hw, hw, -hh, hh, z, z + len); z += len; };
  section(p.engL * s, B.engine, TITANIUM, C.dark);
  section(p.genL * s, B.generator, IRON, C.hull);
  section(p.quartL * s, B.quarters, IRON, C.hull);
  section(p.cargoL * s, B.cargo, IRON, C.hull);
  section(p.dampL * s, B.dampener, IRON, C.hull);
  section(p.intL * s, B.integrity, TITANIUM, C.hull);
  section(p.shieldL, B.shield, NAONITE, C.hull); // absolute length: shield size set by the naonite budget, not hull scale
  // last 4 m of the core: forward thrusters built into the flanks (hidden behind the armour)
  const portL = 4 * s, port = Math.min(p.port * s, hw * 0.45);
  const fill = zFront - portL - z;
  if (fill < 0) return null; // internals don't fit this hull
  section(fill * p.hullTi, B.hull, TITANIUM, C.hull);
  section(fill * (1 - p.hullTi), B.hull, IRON, C.hull);
  add(B.hull, p.hullTi >= 0.5 ? TITANIUM : IRON, C.hull, -hw + port, hw - port, -hh, hh, z, zFront);
  sym(B.thruster, IRON, C.dark, hw - port, hw, -hh, hh, z, zFront);

  // ---- titanium armour shell with chamfered edges
  add(B.armor, TITANIUM, C.plate, -hw, hw, hh, oh, zShell, zFront);                 // top
  add(B.armor, TITANIUM, C.plate, -hw, hw, -oh, -hh, zShell, zFront);               // bottom
  sym(B.armor, TITANIUM, C.plate, hw, ow, -hh, hh, zShell, zFront);                 // sides
  sym(B.edgeArmor, TITANIUM, C.plate, hw, ow, hh, oh, zShell, zFront, '+x+y');      // top chamfers
  sym(B.edgeArmor, TITANIUM, C.plate, hw, ow, -oh, -hh, zShell, zFront, '+x-y');    // bottom chamfers

  // ---- forward taper: hull narrows from the shell to the prow
  add(B.hull, TITANIUM, C.hull, -prowW, prowW, -oh, oh, zFront, zFront + taper);
  sym(B.edgeHull, TITANIUM, C.plate, prowW, ow, -oh, oh, zFront, zFront + taper, '+x+z');

  // ---- prow armour (naonite or titanium): cap, then an arrowhead nose
  const NM = p.noseNao >= 0.5 ? NAONITE : TITANIUM;
  add(B.armor, NM, C.nose, -prowW, prowW, -oh, oh, zFront + taper, zFront + taper + p.tN);
  const zn = zFront + taper + p.tN;
  sym(B.edgeArmor, NM, C.nose, 0, prowW, -oh, oh, zn, zn + noseL, '+x+z');

  // ---- stepped armour deck, then the dorsal spine and bridge on top of it
  const deck = oh + 0.45 * s, dx = hw - 0.9 * s, dz0 = zShell + 2 * s, dz1 = zFront - 2 * s;
  add(B.armor, TITANIUM, C.plate, -dx, dx, oh, deck, dz0, dz1);
  add(B.edgeArmor, TITANIUM, C.plate, -dx, dx, oh, deck, dz1, dz1 + 2 * s, '+y+z');
  add(B.edgeArmor, TITANIUM, C.plate, -dx, dx, oh, deck, dz0 - 2 * s, dz0, '+y-z');
  const spineH = 0.9 * s, sp0 = dz0 + 1 * s, sp1 = dz1 - 1 * s;
  add(B.hull, IRON, C.hull, -1.6 * s, 1.6 * s, deck, deck + spineH, sp0, sp1);
  add(B.edgeHull, IRON, C.hull, -1.6 * s, 1.6 * s, deck, deck + spineH, sp1, sp1 + 3 * s, '+y+z');
  add(B.edgeHull, IRON, C.hull, -1.6 * s, 1.6 * s, deck, deck + spineH, sp0 - 2 * s, sp0, '+y-z');
  const bt = deck + spineH, bz0 = zRear + 6 * s, bz1 = bz0 + 5 * s;
  add(B.hull, IRON, C.plate, -1.2 * s, 1.2 * s, bt, bt + 1.3 * s, bz0, bz1);
  add(B.edgeGlass, IRON, C.glass, -1.2 * s, 1.2 * s, bt, bt + 1.3 * s, bz1, bz1 + 1.6 * s, '+y+z');
  add(B.edgeHull, IRON, C.plate, -1.2 * s, 1.2 * s, bt, bt + 1.3 * s, bz0 - 1.2 * s, bz0, '+y-z');

  // ---- ventral keel
  add(B.hull, IRON, C.hull, -1.2 * s, 1.2 * s, -oh - 0.7 * s, -oh, zRear + 3 * s, zFront);
  add(B.edgeHull, IRON, C.hull, -1.2 * s, 1.2 * s, -oh - 0.7 * s, -oh, zFront, zFront + 3 * s, '-y+z');

  // ---- engine exhaust glow on the rear face
  add(B.glow, IRON, C.glow, -hw + 0.4 * s, hw - 0.4 * s, -hh + 0.4 * s, hh - 0.4 * s, zRear - 0.12, zRear);

  // ---- twin nacelles on pylons: rear engines + thrusters at both ends (long lever arms)
  const nw = p.nw * s, nx0 = ow + 0.6 * s, nx1 = nx0 + nw, ny = nw / 2;
  const nz0 = zRear + 1 * s, nz1 = zRear + 15 * s; // nacelle body extent (rear 60% of the hull)
  // swept wing joining hull and nacelle: straight trailing section, then a swept leading edge
  sym(B.hull, IRON, C.hull, ow, nx0, -0.45 * s, 0.45 * s, nz0 + 1 * s, nz1 - 6 * s);
  sym(B.edgeHull, IRON, C.hull, ow, nx0, -0.45 * s, 0.45 * s, nz1 - 6 * s, nz1 + 1 * s, '+x+z');

  symOct(B.engine, TITANIUM, C.dark, nx0, nx1, -ny, ny, nz0 - p.nEng * s, nz0);                    // nacelle engine
  sym(B.glow, IRON, C.glow, nx0 + 0.25 * s, nx1 - 0.25 * s, -ny + 0.25 * s, ny - 0.25 * s, nz0 - p.nEng * s - 0.12, nz0 - p.nEng * s);
  symOct(B.thruster, IRON, C.dark, nx0, nx1, -ny, ny, nz0, nz0 + p.thr * s, C.hull);                // rear thruster
  symOct(B.hull, IRON, C.plate, nx0, nx1, -ny, ny, nz0 + p.thr * s, nz1 - p.thr * s, C.hull);        // nacelle body
  symOct(B.thruster, IRON, C.dark, nx0, nx1, -ny, ny, nz1 - p.thr * s, nz1, C.hull);                // front thruster
  sym(B.edgeHull, IRON, C.accent, nx0 + nw * 0.28, nx1, -ny * 0.44, ny * 0.44, nz1, nz1 + 2.5 * s, '+x+z'); // nacelle prow
  // trim: glow stripe along each nacelle's outer face, accent stripe along the hull flank
  sym(B.glow, IRON, C.glow, nx1, nx1 + 0.06, -0.12 * s, 0.12 * s, nz0 + p.thr * s + 0.5, nz1 - p.thr * s - 0.5);
  sym(B.glow, IRON, C.accent, ow, ow + 0.06, 0.9 * s, 1.15 * s, zShell + 1 * s, zFront - 1 * s);

  return blocks;
}

// ---------- orientation for wedge cuts ----------
const EDGE_MISSING = [[0, 1, 0], [1, 1, 0]];
const PAIRS = [];
for (let l = 0; l < 6; l++) for (let u = 0; u < 6; u++) if (l !== u && (l >> 1) !== (u >> 1)) PAIRS.push([l, u]);
function orientFor(cut) {
  const want = {};
  for (const [, sg, a] of cut.matchAll(/([+-])([xyz])/g)) want['xyz'.indexOf(a)] = sg === '+' ? 1 : -1;
  for (const [l, u] of PAIRS) {
    const R = rotationFor(String(l), String(u));
    const ok = EDGE_MISSING.every((pt) => {
      const c = pt.map((v) => v - 0.5);
      const r = [0, 1, 2].map((i) => R[i * 3] * c[0] + R[i * 3 + 1] * c[1] + R[i * 3 + 2] * c[2]);
      return Object.entries(want).every(([ax, sgn]) => Math.sign(Math.round(r[ax] * 2)) === sgn);
    });
    if (ok) return [l, u];
  }
  throw new Error('No orientation for cut ' + cut);
}

export function withOrientation(blocks) {
  return blocks.map((b) => { const [look, up] = b.cut ? orientFor(b.cut) : [1, 3]; return { ...b, look, up }; });
}

export function toXml(blocks) {
  let xml = '<?xml version="1.0" encoding="utf-8"?>\n<plan accumulateHealth="true" convex="false">\n';
  blocks.forEach((b, i) => {
    xml += `\t<item parent="${i === 0 ? -1 : 0}" index="${i}">\n\t\t<block lx="${b.lx}" ly="${b.ly}" lz="${b.lz}" ux="${b.ux}" uy="${b.uy}" uz="${b.uz}" index="${b.index}" material="${b.material}" look="${b.look}" up="${b.up}" color="${b.color}"/>\n\t</item>\n`;
  });
  return xml + '</plan>\n';
}

export function overlaps(blocks) {
  for (let i = 0; i < blocks.length; i++) for (let j = i + 1; j < blocks.length; j++) {
    const a = blocks[i], b = blocks[j];
    if (a.lx < b.ux - 1e-6 && b.lx < a.ux - 1e-6 && a.ly < b.uy - 1e-6 && b.ly < a.uy - 1e-6 && a.lz < b.uz - 1e-6 && b.lz < a.uz - 1e-6) return [i, j];
  }
  return null;
}
