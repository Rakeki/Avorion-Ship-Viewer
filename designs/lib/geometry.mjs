// Shared geometry helpers for designing Avorion ship plans in code.
// Axes match Avorion: +Z forward, +Y up, X sideways. Sizes are in plan units (metres).
import { rotationFor } from '../../src/shapes.js';

export const IRON = 0, TITANIUM = 1, NAONITE = 2, TRINIUM = 3, XANION = 4, OGONITE = 5, AVORION = 6;

// Block ids (see src/shapes.js for the full shape mapping)
export const B = {
  hull: 1, blankHull: 2, engine: 3, cargo: 5, quarters: 6, thruster: 7, armor: 8, framework: 9,
  dirThruster: 13, gyro: 14, dampener: 15, shield: 50, battery: 51, generator: 52, integrity: 53, hyperspace: 55, solar: 60,
  glow: 150, glass: 170,
  edgeHull: 100, cornerHull: 101, innerCornerHull: 102, outerCornerHull: 103,
  edgeArmor: 104, edgeGlow: 151, edgeGlass: 171,
};

const Q = (v) => Math.round(v * 1000) / 1000;

// A block list with helpers. Wedges take a `cut` naming the edge that is sliced off, e.g. '+y+z' removes the
// top-front edge (a ramp sloping down toward the nose). Only edge shapes (100, 104, 151, 171, ...) take a cut.
export function makeBuilder() {
  const blocks = [];
  const add = (index, material, color, x0, x1, y0, y1, z0, z1, cut = null) => {
    if (x1 - x0 < 1e-3 || y1 - y0 < 1e-3 || z1 - z0 < 1e-3) return;
    blocks.push({ index, material, color, lx: Q(x0), ux: Q(x1), ly: Q(y0), uy: Q(y1), lz: Q(z0), uz: Q(z1), cut });
  };
  // add a block and its mirror across x = 0 (cuts with an x term are mirrored too)
  const sym = (index, material, color, x0, x1, y0, y1, z0, z1, cut = null) => {
    add(index, material, color, x0, x1, y0, y1, z0, z1, cut);
    add(index, material, color, -x1, -x0, y0, y1, z0, z1, cut && cut.replace(/([+-])x/, (_, sg) => (sg === '+' ? '-' : '+') + 'x'));
  };
  // octagonal prism along z: centre slab, side bars and four chamfer wedges (chamfers use hull edges)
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
  // Blunt bow (the user rejected pointed fronts): a short taper from the hull's outer half-width `ow` to the bow's
  // half-width `fw`, then a bow block ending in a flat nose face, its top and bottom front edges chamfered. The top
  // chamfer takes `accent` (a coloured nose seen from above). Returns the z of the nose face.
  const bow = ({ index, edgeIndex, mat, color, accent = color, ow, oh, fw, z0, taperL, bowL, ch }) => {
    add(B.hull, mat, color, -fw, fw, -oh, oh, z0, z0 + taperL);
    sym(B.edgeHull, mat, color, fw, ow, -oh, oh, z0, z0 + taperL, '+x+z');
    const zb = z0 + taperL, ze = zb + bowL;
    add(index, mat, color, -fw, fw, -oh + ch, oh - ch, zb, ze);
    add(edgeIndex, mat, accent, -fw, fw, oh - ch, oh, zb, ze, '+y+z');
    add(edgeIndex, mat, color, -fw, fw, -oh, -oh + ch, zb, ze, '-y+z');
    return ze;
  };
  return { blocks, add, sym, oct, symOct, bow };
}

// ---------- wedge orientation ----------
// The edge shape in its unit cube is missing the corners at y=1, z=0. Find the look/up pair whose
// rotation moves that missing edge to the requested one.
const EDGE_MISSING = [[0, 1, 0], [1, 1, 0]];
const PAIRS = [];
for (let l = 0; l < 6; l++) for (let u = 0; u < 6; u++) if (l !== u && (l >> 1) !== (u >> 1)) PAIRS.push([l, u]);
export function orientFor(cut) {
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

// Blocks with look/up resolved (what the cost/stats models and the XML need)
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

// First pair of overlapping blocks, or null. Avorion builds may overlap, but designs here shouldn't.
export function overlaps(blocks) {
  for (let i = 0; i < blocks.length; i++) for (let j = i + 1; j < blocks.length; j++) {
    const a = blocks[i], b = blocks[j];
    if (a.lx < b.ux - 1e-6 && b.lx < a.ux - 1e-6 && a.ly < b.uy - 1e-6 && b.ly < a.uy - 1e-6 && a.lz < b.uz - 1e-6 && b.lz < a.uz - 1e-6) return [i, j];
  }
  return null;
}

// Lowest material the game lets you build each block in. From 120 player/workshop builds and the game's own plans
// (never trust a plan that only appears in our own designs: iron generators load fine in a file but are never
// built, which left a ship with no power). Blocks not listed work in iron.
export const MIN_MATERIAL = { [B.shield]: NAONITE, [B.hyperspace]: NAONITE, [B.integrity]: TITANIUM, [B.battery]: TITANIUM,
  [B.generator]: TITANIUM, [B.glass]: TITANIUM, 152: NAONITE, 153: NAONITE, 154: NAONITE };

// Armour exists only in iron, titanium, trinium and ogonite: no naonite, xanion or avorion armour (Avorion wiki,
// and none of 120 player builds has any). Ids: armour 8 and its shapes 104-107.
const ARMOR_IDS = [8, 104, 105, 106, 107];
export const NOT_IN_MATERIAL = Object.fromEntries(ARMOR_IDS.map((id) => [id, [NAONITE, XANION, AVORION]]));

// Blocks the game can't build in their material (empty = buildable)
export function unbuildable(blocks) {
  return blocks.filter((b) => b.material < (MIN_MATERIAL[b.index] ?? 0) || (NOT_IN_MATERIAL[b.index] || []).includes(b.material));
}
