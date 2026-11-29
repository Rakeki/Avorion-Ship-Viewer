// Shared tuner for code-built Avorion ships: evaluates a design with the measured cost and stats models
// (src/costs.js, src/shipstats.js) and searches its parameters for the best balanced combat ship that fits
// a budget, has spare power for turrets and enough crew quarters.
import { writeFileSync } from 'node:fs';
import { planCost } from '../../src/costs.js';
import { shipStats, derivedStats } from '../../src/shipstats.js';
import { withOrientation, toXml, overlaps, unbuildable } from './geometry.mjs';

const volOf = (b) => (b.ux - b.lx) * (b.uy - b.ly) * (b.uz - b.lz) * (b.cut ? 0.5 : 1);

// Everything the tuner and reports need about one set of blocks
export function measure(rawBlocks) {
  const blocks = withOrientation(rawBlocks);
  const cost = planCost(blocks);
  const st = shipStats(blocks);
  const vol = blocks.reduce((s, b) => s + volOf(b), 0);
  const d = derivedStats(st, vol);
  const sumV = (ids) => blocks.filter((b) => ids.includes(b.index)).reduce((s, b) => s + volOf(b), 0);
  // Crew: quarters capacity is measured (4 + 0.525 per m3 of quarters). The hull's own crew need is an
  // estimate kept at ~2x what the engine reports, so designs stay safe; probe.mjs reports the real figure.
  const crewCap = 4 + Math.floor(0.525 * sumV([6]));
  const crewNeed = 2 + Math.ceil(vol / 400) + Math.ceil(sumV([3, 7, 13, 50, 52, 53]) / 60);
  const spare = (st.energyYield - st.energyInFlight) / 1e9; // GW left for turrets with engines and thrusters running
  return { blocks, cost, st, d, vol, crewCap, crewNeed, spare, sumV };
}

export const DEFAULT_RULES = {
  margin: 0.99,          // stay this fraction under each budget limit
  shieldWeight: 2,       // shield HP counts double (it regenerates)
  minAccel: 7,           // m/s2
  minTurning: 60,        // deg/s2
  minBraking: 3,         // m/s2
  minSpareGW: 3.5,       // power left for turrets
  gunnerBerths: 30,      // quarters kept free for turret gunners (1-4 per turret in early space)
  minShieldOfHull: 0,    // e.g. 0.2: shield should be at least 20% of hull HP
  minIntegrityFrac: 0,   // e.g. 0.015: integrity field at least 1.5% of ship volume
};

// Balanced combat score. Speed and turning have diminishing returns past ~10 m/s2 and ~120 deg/s2, so the
// search spends the rest on toughness, turret capacity (processing) and spare power. Penalties enforce
// the minimums (they're soft so the search can cross infeasible regions, but the defaults are rarely broken).
export function score(m, rules) {
  const { st, d, spare } = m;
  const ehp = st.durability + rules.shieldWeight * st.shield;
  const soft = (v, cap) => Math.log(Math.min(v, cap)) + 0.08 * Math.log(Math.max(v / cap, 1));
  let s = Math.log(ehp) + 1.0 * soft(Math.max(d.acceleration, 0.01), 10) + 0.6 * soft(Math.max(d.turning, 0.01), 120) +
    0.6 * Math.log(st.processingPower) + 0.4 * Math.log(Math.max(spare, 0.1)) + 0.3 * Math.log(1 + Math.min(d.braking, 8));
  const pen = Math.max(0, rules.minAccel - d.acceleration) + Math.max(0, rules.minTurning - d.turning) / 10 +
    Math.max(0, rules.minBraking - d.braking) + Math.max(0, rules.minSpareGW - spare) * 3 +
    Math.max(0, rules.gunnerBerths - (m.crewCap - m.crewNeed)) * 0.5 +
    (rules.minShieldOfHull ? Math.max(0, rules.minShieldOfHull * st.durability - st.shield) / 2000 : 0) +
    (rules.minIntegrityFrac ? Math.max(0, rules.minIntegrityFrac * m.vol - m.sumV([53])) / 5 : 0);
  return s - pen;
}

export function withinBudget(cost, budget, margin) {
  const lim = (v, cap) => (cap === 0 ? v === 0 : v <= cap * margin);
  return lim(cost.credits, budget.credits) && lim(cost.resources[0], budget.iron ?? 0) && lim(cost.resources[1], budget.titanium ?? 0) &&
    lim(cost.resources[2], budget.naonite ?? 0) && lim(cost.resources[3], budget.trinium ?? 0) && lim(cost.resources[4], budget.xanion ?? 0) &&
    lim(cost.resources[5], budget.ogonite ?? 0) && lim(cost.resources[6], budget.avorion ?? 0);
}

// Search the design's parameters. `build(params)` returns raw blocks (or null if the params don't fit).
// `switches` are params treated as on/off (>= 0.5). Returns { params, m, score }.
// With `detail: true` the build is called with params.detail = 0 for the wide search (structure only, fast) and
// then with detail = 1 (surface plating, paint and lights from designs/lib/skin.mjs): the scale is shrunk until the
// detailed ship fits again, and a local search re-balances the internals with the detail included.
export function tune({ build, bounds, budget, rules: userRules = {}, switches = [], samples = 80000, starts = 12, seed = 12345, detail = false }) {
  const rules = { ...DEFAULT_RULES, ...userRules };
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const evaluate = (p) => {
    const raw = build(p);
    if (!raw || !raw.length) return null;
    const m = measure(raw);
    // only blocks the game can actually build in their material (see MIN_MATERIAL / NOT_IN_MATERIAL)
    if (unbuildable(m.blocks).length || !withinBudget(m.cost, budget, rules.margin) || overlaps(m.blocks.filter((b) => !b.deco))) return null;
    return { m, score: score(m, rules) };
  };

  let pool = [];
  for (let i = 0; i < samples; i++) {
    const p = Object.fromEntries(Object.entries(bounds).map(([k, [a, b]]) => [k, a + rnd() * (b - a)]));
    const e = evaluate(p);
    if (e) pool.push({ p, e });
    if (pool.length > starts * 50) { pool.sort((a, b) => b.e.score - a.e.score); pool.length = starts; } // keep memory bounded
  }
  pool.sort((a, b) => b.e.score - a.e.score);
  pool = pool.slice(0, starts);
  if (!pool.length) throw new Error('No design within budget: widen the bounds or shrink the hull.');

  const climb = (cand, step = 0.25, minStep = 0.002) => {
    for (let iter = 0; iter < 400 && step > minStep; iter++) {
      let improved = false;
      for (const [k, [a, b]] of Object.entries(bounds)) {
        for (const dir of [1, -1]) {
          const q = { ...cand.p, [k]: Math.min(b, Math.max(a, cand.p[k] + dir * step * (b - a))) };
          const e = evaluate(q);
          if (e && e.score > cand.e.score + 1e-9) { cand.p = q; cand.e = e; improved = true; }
        }
      }
      if (!improved) step *= 0.5;
    }
  };
  if (detail) for (const c of pool) c.p.detail = 0;
  for (const cand of pool) climb(cand);
  pool.sort((a, b) => b.e.score - a.e.score);
  let best = pool[0];

  if (detail) {
    // add the surface detail, shrink the scale until it fits the budget, then re-balance locally
    let p = { ...best.p, detail: 1 }, e = evaluate(p);
    for (let k = 0; !e && k < 60; k++) { p = { ...p, s: p.s - 0.01 }; e = evaluate(p); }
    if (!e) throw new Error('The detailed ship does not fit the budget at any nearby scale.');
    best = { p, e };
    climb(best, 0.06, 0.004);
  }

  // tidy the sizes (0.05 m, scale to 0.01) and re-check; shrink the scale a touch if rounding breaks the budget
  for (const down of [0, 0.05, 0.1, 0.15, 0.2, 0.3, 0.4, 0.5, 0.75, 1]) {
    const tidy = Object.fromEntries(Object.entries(best.p).map(([k, v]) => [k,
      switches.includes(k) || k === 'detail' ? (v >= 0.5 ? 1 : 0) : k === 's' ? Math.round(v * 100) / 100 - down * 0.05 : Math.round(v * 20) / 20]));
    const e = evaluate(tidy);
    if (e) return { params: tidy, m: e.m, score: e.score };
  }
  return { params: best.p, m: best.e.m, score: best.e.score };
}

export function report(name, params, m) {
  const { cost, st, d, vol, blocks } = m;
  const MAT = ['iron', 'titanium', 'naonite', 'trinium', 'xanion', 'ogonite', 'avorion'];
  const res = cost.resources.map((v, i) => (v ? `${v} ${MAT[i]}` : null)).filter(Boolean).join(', ');
  const len = Math.max(...blocks.map((b) => b.uz)) - Math.min(...blocks.map((b) => b.lz));
  console.log(`${name}  params ${JSON.stringify(params)}`);
  console.log(`  ${blocks.length} blocks, ${vol.toFixed(0)} m3, ${len.toFixed(1)} m long`);
  console.log(`  cost   ${cost.credits} credits, ${res}`);
  console.log(`  hull   ${Math.round(st.durability)} HP, shield ${Math.round(st.shield)}, mass ${(st.mass / 1000).toFixed(1)} kt, processing ${st.processingPower.toFixed(0)}, cargo ${st.cargoHold.toFixed(0)}`);
  console.log(`  power  ${(st.energyInFlight / 1e9).toFixed(2)} of ${(st.energyYield / 1e9).toFixed(2)} GW used in flight (${(st.energyRequired / 1e9).toFixed(2)} at rest), spare ${m.spare.toFixed(2)} GW`);
  console.log(`  crew   quarters hold ${m.crewCap}, hull needs ~${m.crewNeed} (estimate), ${m.crewCap - m.crewNeed} berths free for gunners`);
  console.log(`  motion accel ${d.acceleration.toFixed(2)} m/s2, turning ${d.turning.toFixed(1)} deg/s2, braking ${d.braking.toFixed(2)} m/s2`);
}

export function writeXml(url, m) { writeFileSync(url, toXml(m.blocks)); }
