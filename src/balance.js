// Frame balancer: turns a ship's framework blocks (id 9) into the systems that best balance its stats, for the
// Building Knowledge tier the player has. Same goals as the info card's rating bars:
//   - every bar aimed at 3 (the middle of [4, 8) x base on a log scale)
//   - braking at least 12 m/s2 and at least 1.5 x the acceleration
//   - brake thrust (thrusters pushing back) at least half the engine thrust
//   - spare power above zero (output minus the game's Req. Energy)
//   - protection: every block inside an integrity field (before Naonite), or shields worth a share of the hull
//   - processing power under the tier's subsystem-socket limit, so that tier's knowledge can build the ship
// Stats come from the same engine-measured model as the card (src/shipstats.js), updated one block at a time.
import { PROFILES, ID_PROFILE, ENERGY_REQ, FLIGHT_DRAW, MIN_REVERSE } from './shipstats.js';
import { shapeFor, trianglesFor } from './shapes.js';

export const TIERS = ['Iron', 'Titanium', 'Naonite', 'Trinium', 'Xanion', 'Ogonite', 'Avorion'];
// processing power where the next socket starts, for the most sockets each tier's knowledge allows
// (Iron 4, Titanium 5, Naonite 6, Trinium 8, Xanion 10; Ogonite 12 and Avorion 15 aren't limiting in practice)
export const PROCESSING_CAP = [800, 2000, 3160, 8000, 20000, Infinity, Infinity];
const FRAMEWORK = 9;
const FIELD_SCALE = 9.25;          // integrity field reach: a box this many half-sizes round the generator
const BASE_ENERGY = 5e8, THRUSTER_FORCE = 3e7, DIRECTIONAL_FORCE = 1.25e7;
const ARMOR_MATS = [0, 1, 3, 5];
// what a frame may become, and the materials the game builds each one in
const FILLS = [
  { id: 9, ok: () => true },                     // stays framework
  { id: 3, ok: () => true },                     // engine
  { id: 7, ok: () => true },                     // thruster: a medium push along every axis
  // directional thruster: 2.5x a thruster's turning push, but only along its facing (engine-measured), so it's placed
  // facing sideways (yaw) or up/down (pitch); facing forward/back it turns nothing but gives brake thrust
  { id: 13, ok: () => true, looks: [0, 2, 4] },
  { id: 15, ok: () => true },                    // inertia dampener (braking)
  { id: 52, ok: (m) => m >= 1 },                 // generator
  { id: 8, ok: (m) => ARMOR_MATS.includes(m) },  // armour
  { id: 53, ok: (m) => m >= 1, protect: 'integrity' },
  { id: 50, ok: (m) => m >= 2, protect: 'shield' },
];
// What the game builds (from player/workshop builds and the game's own plans): the lowest material each block allows,
// and armour, which has no Naonite, Xanion or Avorion version. A plan loads with other pairs, but the game won't build them.
const MIN_MATERIAL = { 50: 2, 55: 2, 152: 2, 153: 2, 154: 2, 51: 1, 52: 1, 53: 1, 170: 1, 171: 1, 172: 1, 173: 1, 174: 1 };
const NOT_IN_MATERIAL = Object.fromEntries([8, 104, 105, 106, 107].map((id) => [id, [2, 4, 6]]));
export const buildable = (id, m) => m >= (MIN_MATERIAL[id] ?? 0) && !(NOT_IN_MATERIAL[id] || []).includes(m);
// what a block the tier can't build at all becomes: glow and glass shapes turn to hull of the same shape, cube systems
// (shield, hyperspace core, battery, generator, integrity field) to framework for the balancer to refill
const LOWER_SUBSTITUTE = { 152: 101, 153: 102, 154: 103, 170: 1, 171: 100, 172: 101, 173: 102, 174: 103 };

// Lower tech: for every block above the tier (or in a material the game doesn't build it in), the block and material it
// becomes: the same block in the best buildable material at or below both its own and the tier, else the best one the
// tier builds, else a substitute. Returns Map(index -> { id, m }).
function planLowering(blocks, tier) {
  const plan = new Map();
  blocks.forEach((b, i) => {
    const id = b.index, m = b.material;
    if (m <= tier && buildable(id, m)) return;
    for (let k = Math.min(m, tier); k >= 0; k--) if (buildable(id, k)) return plan.set(i, { id, m: k });
    for (let k = tier; k > m; k--) if (buildable(id, k)) return plan.set(i, { id, m: k });
    const sub = LOWER_SUBSTITUTE[id] ?? FRAMEWORK;
    for (let k = Math.min(m, tier); k >= 0; k--) if (buildable(sub, k)) return plan.set(i, { id: sub, m: k });
  });
  return plan;
}

const RATING = { acceleration: 2, turning: 25, braking: 2, powerDensity: 0.04, toughness: 2 };

const rates = (id, m) => { const p = PROFILES[ID_PROFILE[id] ?? ID_PROFILE[1]]; return p[m] || p[0]; };
const shapeVol = {};
function unitVolume(shape) {
  if (shapeVol[shape] !== undefined) return shapeVol[shape];
  const t = trianglesFor(shape); let v = 0;
  for (let i = 0; i < t.length; i += 3) { const [a, b, c] = [t[i], t[i + 1], t[i + 2]];
    v += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]); }
  return (shapeVol[shape] = Math.abs(v) / 6);
}
const energyReq = (id, m, V) => {
  const er = ENERGY_REQ[id] ?? ((ID_PROFILE[id] ?? ID_PROFILE[1]) === ID_PROFILE[1] ? ENERGY_REQ[1] : null);
  return er ? (er[Math.min(m, 2)] || 0) * V : 0;
};

// options: { tier (0-6), protect: 'integrity' | 'shield', shieldShare (0-1), effort (seconds), systems (also rebalance
// existing engines, thrusters, dampeners, generators, armour, integrity and shield blocks), lower (first move every block
// down to the tier's materials; blocks the tier can't build at all become framework and join the fill), onProgress(fraction) }
export function balanceFrames(blocks, options = {}) {
  const tier = options.tier ?? 1;
  const protect = options.protect ?? (tier >= 2 ? 'shield' : 'integrity');
  const shieldShare = options.shieldShare ?? (tier >= 3 ? 0.5 : 0.3);
  let cap = PROCESSING_CAP[tier] * 0.98;
  const seconds = options.effort ?? 10;

  const n = blocks.length;
  const B = blocks.map((b) => {
    const x = b.ux - b.lx, y = b.uy - b.ly, z = b.uz - b.lz;
    return { x, y, z, V: x * y * z, px: (b.lx + b.ux) / 2, py: (b.ly + b.uy) / 2, pz: (b.lz + b.uz) / 2, look: +b.look };
  });
  // slots: whole-cube framework blocks, and with `systems` the system blocks a frame could have become
  const SYSTEM_IDS = new Set(FILLS.map((f) => f.id));
  const lowering = options.lower ? planLowering(blocks, tier) : new Map();
  const slots = [];
  blocks.forEach((b, i) => {
    const id = lowering.get(i)?.id ?? b.index;
    if ((id === FRAMEWORK || (options.systems && SYSTEM_IDS.has(id))) && shapeFor(id) === 'cube') slots.push(i);
  });
  const options_ = [];
  for (const f of FILLS) {
    if (f.protect && f.protect !== protect) continue;
    // each system in its best buildable material, plus Titanium and Iron where they're different (lighter / cheaper)
    const mats = [];
    for (let m = tier; m >= 0; m--) if (f.ok(m)) { mats.push(m); break; }
    for (const m of [1, 0]) if (m <= tier && f.ok(m) && !mats.includes(m)) mats.push(m);
    // fill code: id * 100 + facing * 10 + material (facing 9: whatever the block already faces)
    for (const m of mats) for (const L of f.looks ?? [9]) options_.push(f.id * 100 + L * 10 + m);
  }
  const cur = blocks.map((b) => ({ id: b.index, m: b.material, look: +b.look }));
  const codeOf = (i) => cur[i].id * 100 + (cur[i].id === 13 ? cur[i].look : 9) * 10 + cur[i].m;

  // ---- running totals (same sums as shipStats)
  const T = { mass: 0, durability: 0, thrust: 0, damp: 0, yield: BASE_ENERGY, shield: 0, proc: 0, req: 0, flight: 0,
    mx: 0, my: 0, mz: 0, sxx: 0, syy: 0, szz: 0, bxx: 0, byy: 0, bzz: 0 };
  let volume = 0;
  const addBlock = (i, id, m, s) => {
    const b = B[i], r = rates(id, m), V = b.V;
    const mass = r[0] * V * s;
    T.mass += mass; T.durability += r[1] * V * s; T.thrust += r[2] * V * s; T.damp += r[3] * V * s;
    if (id === 60) T.yield += r[4] * 2 * (b.x * b.y + b.y * b.z + b.x * b.z) * s; else T.yield += r[4] * V * s;
    T.shield += r[6] * V * s; T.proc += r[7] * V * s;
    T.req += energyReq(id, m, V) * s; T.flight += (FLIGHT_DRAW[id] || 0) * V * s;
    T.mx += mass * b.px; T.my += mass * b.py; T.mz += mass * b.pz;
    T.sxx += mass * b.px * b.px; T.syy += mass * b.py * b.py; T.szz += mass * b.pz * b.pz;
    T.bxx += (mass * b.x * b.x) / 12; T.byy += (mass * b.y * b.y) / 12; T.bzz += (mass * b.z * b.z) / 12;
  };
  blocks.forEach((b, i) => { addBlock(i, b.index, b.material, 1); volume += B[i].V * unitVolume(shapeFor(b.index)); });
  const fixedThrusters = [], slotThrusters = new Set(), isSlot = new Set(slots);
  blocks.forEach((b, i) => { if (b.index === 7 || b.index === 13) (isSlot.has(i) ? slotThrusters.add(i) : fixedThrusters.push(i)); });

  // ---- integrity coverage, kept up to date as generators come and go
  const covered = new Int32Array(n);
  let uncovered = n;
  const covCache = new Map();
  const covOf = (i) => {
    if (covCache.has(i)) return covCache.get(i);
    const b = blocks[i], f = [];
    for (const [lo, hi] of [[b.lx, b.ux], [b.ly, b.uy], [b.lz, b.uz]]) { const c = (lo + hi) / 2, h = ((hi - lo) / 2) * FIELD_SCALE; f.push(c - h, c + h); }
    const list = [];
    for (let j = 0; j < n; j++) { const q = blocks[j];
      if (q.lx < f[1] && f[0] < q.ux && q.ly < f[3] && f[2] < q.uy && q.lz < f[5] && f[4] < q.uz) list.push(j); }
    covCache.set(i, list); return list;
  };
  const field = (i, d) => { for (const j of covOf(i)) { if (d > 0) { if (covered[j]++ === 0) uncovered--; } else if (--covered[j] === 0) uncovered++; } };
  if (protect === 'integrity') blocks.forEach((b, i) => { if (b.index === 53) field(i, 1); });

  const set = (i, code) => {
    const id = Math.floor(code / 100), L = Math.floor(code / 10) % 10, m = code % 10, was = cur[i];
    const look = L === 9 ? B[i].look : L;   // only directional thrusters take a facing; the rest keep their own
    if (was.id === id && was.m === m && was.look === look) return;
    addBlock(i, was.id, was.m, -1); addBlock(i, id, m, 1);
    if (protect === 'integrity') { if (was.id === 53 && id !== 53) field(i, -1); else if (was.id !== 53 && id === 53) field(i, 1); }
    if (was.id === 7 || was.id === 13) slotThrusters.delete(i);
    if (id === 7 || id === 13) slotThrusters.add(i);
    cur[i] = { id, m, look };
  };

  // ---- stats from the totals (as derivedStats)
  function stats() {
    const M = T.mass, kg = M * 1000;
    const cx = T.mx / M, cy = T.my / M, cz = T.mz / M;
    const qx = T.sxx - M * cx * cx + T.bxx, qy = T.syy - M * cy * cy + T.byy, qz = T.szz - M * cz * cz + T.bzz;
    const I = { pitch: qy + qz, yaw: qx + qz };
    let yaw = 0, pitch = 0, back = 0;
    const torque = (i, id, look) => {
      const p = B[i], rx = p.px - cx, ry = p.py - cy, rz = p.pz - cz;
      if (id === 7) {
        const S = 2 * (p.x * p.y + p.y * p.z + p.x * p.z), k = (THRUSTER_FORCE * p.V) / S;
        const fx = k * p.y * p.z, fy = k * p.x * p.z, fz = k * p.x * p.y;
        yaw += fx * Math.abs(rz) + fz * Math.abs(rx); pitch += fy * Math.abs(rz) + fz * Math.abs(ry); back += fz;
      } else {
        const F = DIRECTIONAL_FORCE * p.V, a = look >> 1, f = [a === 0 ? F : 0, a === 1 ? F : 0, a === 2 ? F : 0];
        if (a === 2) back += F;
        pitch += Math.abs(ry * f[2] - rz * f[1]); yaw += Math.abs(rz * f[0] - rx * f[2]);
      }
    };
    for (const i of fixedThrusters) torque(i, cur[i].id, B[i].look);
    for (const i of slotThrusters) torque(i, cur[i].id, cur[i].look);
    const rate = (t, q) => (q > 0 ? (t / (q * 1000)) * (180 / Math.PI) : 0);
    const spare = T.yield - (T.req + T.flight);
    return {
      acceleration: kg ? T.thrust / kg : 0,
      turning: (rate(yaw, I.yaw) + rate(pitch, I.pitch)) / 2,
      braking: kg ? T.damp / kg : 0,
      reverse: T.thrust ? Math.max(MIN_REVERSE, back / T.thrust) : 0,
      powerDensity: M ? spare / 1e9 / (M / 1000) : 0,
      toughness: volume ? (T.durability + T.shield) / volume : 0,
      spare, processing: T.proc, shieldShare: T.shield / (T.durability || 1), uncovered,
    };
  }

  // ---- the goal
  const TARGET = Object.entries(RATING).map(([key, base]) => ({ key, lo: 4 * base, hi: 8 * base, mid: 4 * Math.SQRT2 * base }));
  Object.assign(TARGET.find((t) => t.key === 'braking'), { lo: 12, mid: 16, hi: 64 });
  function loss(s) {
    let L = 0;
    for (const t of TARGET) {
      const v = s[t.key];
      if (!(v > 0)) { L += t.key === 'powerDensity' ? 100 + 400 * Math.max(0, -v) / t.lo : 40; continue; }
      const d = Math.log2(v / t.mid);
      L += d * d + (v < t.lo || v >= t.hi ? 4 + 4 * Math.abs(d) : 0);
    }
    if (s.acceleration > 0 && s.braking < 1.5 * s.acceleration) L += 4 + 8 * Math.log2((1.5 * s.acceleration) / Math.max(s.braking, 0.1));
    if (s.acceleration > 0 && s.reverse < 0.5) L += 4 + 8 * Math.log2(0.5 / s.reverse);
    if (protect === 'integrity') { if (s.uncovered > 0) L += 30 + 0.5 * s.uncovered; }
    else if (s.shieldShare < shieldShare) L += 20 + 60 * (shieldShare - s.shieldShare);
    if (s.processing > cap) L += 50 + 400 * (s.processing / cap - 1);
    return L;
  }

  const before = stats();
  // lower tech: swap every block down before balancing, so `before` is still the ship as loaded
  let toFrame = 0;
  for (const [i, { id, m }] of lowering) { set(i, id * 100 + 90 + m); if (id === FRAMEWORK && blocks[i].index !== FRAMEWORK) toFrame++; }
  // processing the slots can't change: every block but framework and armour adds 1 per m3, so a big ship's hull alone
  // can be over the tier's limit. Then no fill gets under it, and chasing it would only strip out every engine and
  // generator, so drop that goal (the result says the ship is too big for the tier).
  const fixedProc = T.proc - slots.reduce((s, i) => s + rates(cur[i].id, cur[i].m)[7] * B[i].V, 0);
  const tooBig = fixedProc > cap;
  if (tooBig) cap = Infinity;
  const t0 = Date.now(), deadline = t0 + seconds * 1000;
  let lastReport = 0;
  const report = (f) => { const now = Date.now(); if (options.onProgress && now - lastReport > 150) { lastReport = now; options.onProgress(Math.min(1, f)); } };
  let rnd = 12345;
  const rand = () => ((rnd = (rnd * 1103515245 + 12345) % 2147483648) / 2147483648);

  // 1) greedy passes: each slot takes whatever lowers the loss most
  let curLoss = loss(stats());
  for (let pass = 0, improved = true; improved && pass < 12 && Date.now() < deadline; pass++) {
    improved = false;
    const order = [...slots].sort(() => rand() - 0.5);
    for (let k = 0; k < order.length; k++) {
      const i = order[k], keep = codeOf(i);
      let bestCode = keep, bestL = curLoss;
      for (const c of options_) { if (c === keep) continue; set(i, c); const l = loss(stats()); if (l < bestL - 1e-9) { bestL = l; bestCode = c; } }
      set(i, bestCode);
      if (bestCode !== keep) { curLoss = bestL; improved = true; }
      if ((k & 31) === 0) report(((Date.now() - t0) / (seconds * 1000)) * 0.5);
    }
  }
  // 2) anneal until the time is up: random single-slot changes, accepting some worse ones early on
  let best = { loss: curLoss, fill: slots.map(codeOf) };
  if (slots.length) {
    const start = Date.now(), span = Math.max(1, deadline - start);
    for (let step = 0; ; step++) {
      if ((step & 255) === 0) { const now = Date.now(); if (now >= deadline) break; report(0.5 + ((now - start) / span) * 0.5); }
      const frac = (Date.now() - start) / span, temp = 2 * (1 - frac) ** 2 + 1e-3;
      const i = slots[Math.floor(rand() * slots.length)], keep = codeOf(i);
      const c = options_[Math.floor(rand() * options_.length)];
      if (c === keep) continue;
      set(i, c);
      const l = loss(stats());
      if (l <= curLoss || rand() < Math.exp((curLoss - l) / temp)) {
        curLoss = l;
        if (l < best.loss) best = { loss: l, fill: slots.map(codeOf) };
      } else set(i, keep);
    }
    slots.forEach((i, k) => set(i, best.fill[k]));
  }
  const after = stats();
  const changes = [];
  blocks.forEach((_, i) => {
    const c = cur[i];
    if (c.id === blocks[i].index && c.m === blocks[i].material && (c.id !== 13 || c.look === +blocks[i].look)) return;
    const ch = { i, index: c.id, material: c.m };
    if (c.id === 13 && (blocks[i].index !== 13 || c.look !== +blocks[i].look)) Object.assign(ch, { look: String(c.look), up: (c.look >> 1) === 0 ? '3' : '0' });   // directional: its facing
    changes.push(ch);
  });
  options.onProgress?.(1);
  return { before, after, changes, slots: slots.length, protect, shieldShare, cap: PROCESSING_CAP[tier], tier, tooBig, fixedProc,
    lowered: lowering.size, toFrame, above: cur.filter((c) => c.m > tier || !buildable(c.id, c.m)).length };
}
