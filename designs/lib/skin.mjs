// Minor details for code-built ships: accent paint bands on the structure and small running lights.
// See .claude/skills/avorion-ship-design/visual-guide.md.
//
// No surface plating: the user rejected plates laid over the hull ("the beauty of a design is the shape and minor
// details, putting plates over everything is not detail"). The hull shows its own blocks; detail comes from the
// silhouette, chamfers, a few accent bands painted onto the structure, engine rings, nose tips and lights.
//
//   const ranges = bandRanges(zShell, zFront, 4, 0.9);          // evenly spaced accent bands
//   banded(add, B.armor, TITANIUM, C.base, C.accent, x0, x1, y0, y1, z0, z1, ranges);   // a block split at the bands
//   const lights = makeLights();
//   lights.row({ axis: 'x', at: ow, dir: 1, u: [y0, y1], v: [z0, z1], every: 1.4, len: 0.6, color, mirror: true });
//   lights.apply(blocks);                                         // drops lights that would overlap the structure
import { B, IRON } from './geometry.mjs';

// [start, end] z ranges of `n` bands of width `w`, evenly spaced over [a, b]
export function bandRanges(a, b, n, w) {
  const step = (b - a) / (n + 1);
  return Array.from({ length: n }, (_, k) => [a + step * (k + 1) - w / 2, a + step * (k + 1) + w / 2]);
}

// Add one block, split along z so the parts inside `ranges` take the accent colour (a band painted round the hull).
// `place` is the builder's add or sym.
export function banded(place, index, mat, color, accent, x0, x1, y0, y1, z0, z1, ranges, cut = null) {
  const cuts = [z0];
  for (const [a, b] of ranges) { if (a > z0 && a < z1) cuts.push(a); if (b > z0 && b < z1) cuts.push(b); }
  cuts.push(z1);
  cuts.sort((p, q) => p - q);
  for (let i = 0; i < cuts.length - 1; i++) {
    const za = cuts[i], zb = cuts[i + 1], mid = (za + zb) / 2;
    const inBand = ranges.some(([a, b]) => mid > a && mid < b);
    place(index, mat, inBand ? accent : color, x0, x1, y0, y1, za, zb, cut);
  }
}

const AX = { x: ['y', 'z'], y: ['x', 'z'], z: ['x', 'y'] };

// Small glow blocks set on a surface: dashed rows of running lights, windows, strips.
export function makeLights({ thick = 0.06 } = {}) {
  const items = [];
  const push = (axis, at, dir, ua, ub, va, vb, color, mirror) => {
    const [uAx, vAx] = AX[axis];
    const r = { x: null, y: null, z: null };
    r[axis] = dir > 0 ? [at, at + thick] : [at - thick, at];
    r[uAx] = [ua, ub]; r[vAx] = [va, vb];
    const b = { index: B.glow, material: IRON, color, lx: r.x[0], ux: r.x[1], ly: r.y[0], uy: r.y[1], lz: r.z[0], uz: r.z[1], cut: null, deco: true };
    items.push(b);
    if (mirror) items.push({ ...b, lx: -r.x[1], ux: -r.x[0] });
  };
  // A dashed row along v: dashes `len` long every `every`, spanning u (the row's height or width), centred in [v0, v1].
  const row = ({ axis, at, dir = 1, u, v, every, len, color, mirror = false }) => {
    const n = Math.max(1, Math.floor((v[1] - v[0] - len) / every) + 1);
    const start = (v[0] + v[1]) / 2 - ((n - 1) * every) / 2;
    for (let k = 0; k < n; k++) { const c = start + k * every; push(axis, at, dir, u[0], u[1], c - len / 2, c + len / 2, color, mirror); }
  };
  // One light patch (a window or a strip).
  const patch = ({ axis, at, dir = 1, u, v, color, mirror = false }) => push(axis, at, dir, u[0], u[1], v[0], v[1], color, mirror);

  // Append the lights to `blocks`, skipping any that would overlap the structure or an earlier light.
  const apply = (blocks) => {
    const solid = blocks.filter((b) => !b.deco);
    const hit = (a, b) => a.lx < b.ux - 1e-6 && b.lx < a.ux - 1e-6 && a.ly < b.uy - 1e-6 && b.ly < a.uy - 1e-6 && a.lz < b.uz - 1e-6 && b.lz < a.uz - 1e-6;
    const r3 = (q) => Math.round(q * 1000) / 1000;
    const kept = [];
    for (const p of items) {
      for (const k of ['lx', 'ux', 'ly', 'uy', 'lz', 'uz']) p[k] = r3(p[k]);
      if (p.ux - p.lx < 1e-3 || p.uy - p.ly < 1e-3 || p.uz - p.lz < 1e-3) continue;
      if (solid.some((b) => hit(p, b)) || kept.some((b) => hit(p, b))) continue;
      kept.push(p);
    }
    blocks.push(...kept);
    return kept.length;
  };
  return { row, patch, apply };
}
