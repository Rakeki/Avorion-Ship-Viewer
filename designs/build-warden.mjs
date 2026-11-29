// Tunes the Warden layout against the measured Avorion cost and stats models, then writes designs/Warden.xml.
// Usage: node designs/build-warden.mjs
import { writeFileSync } from 'node:fs';
import { planCost } from '../src/costs.js';
import { shipStats, derivedStats } from '../src/shipstats.js';
import { withOrientation, toXml, overlaps } from './vanguard.mjs';
import { buildWarden } from './warden.mjs';

// Budget, with a small safety margin under each limit
const BUDGET = { credits: 100000, iron: 65000, titanium: 12000, naonite: 0 };
const MARGIN = 0.99;

const BOUNDS = {
  s: [0.7, 1.5], engL: [1, 8], genL: [0.3, 4], quartL: [0.5, 6], cargoL: [0, 2], dampL: [0, 2], intL: [0.3, 3],
  tA: [0.2, 2], mw: [1.2, 3], sw: [1.8, 3.2], thr: [1, 4], nEng: [0.5, 4], port: [0.4, 1.8], hullTi: [0, 1],
};

function evaluate(p) {
  const raw = buildWarden(p);
  if (!raw) return { ok: false, score: -Infinity, blocks: [] };
  const blocks = withOrientation(raw);
  const cost = planCost(blocks);
  const st = shipStats(blocks);
  const vol = blocks.reduce((s, b) => s + (b.ux - b.lx) * (b.uy - b.ly) * (b.uz - b.lz) * (b.cut ? 0.5 : 1), 0);
  const d = derivedStats(st, vol);
  const quartersVol = 10 * p.s * 4.4 * p.s * p.quartL * p.s;
  const integrityVol = 10 * p.s * 4.4 * p.s * p.intL * p.s;
  const ok = cost.credits <= BUDGET.credits * MARGIN && cost.resources[0] <= BUDGET.iron * MARGIN &&
    cost.resources[1] <= BUDGET.titanium * MARGIN && cost.resources[2] <= BUDGET.naonite;
  // Balanced combat score. Effective HP counts shield 2x (it regenerates mid-fight). Speed and turning
  // have diminishing returns past ~10 m/s2 and ~120 deg/s2, so the search spends the rest on toughness,
  // turret capacity (processing power) and power. Minimums keep it from becoming a brick.
  const ehp = st.durability; // no shields without naonite
  // Spare power after every block is running: what is left for turrets (the game cuts systems when short)
  const spare = (st.energyYield - st.energyRequired) / 1e9;
  const soft = (v, cap) => Math.log(Math.min(v, cap)) + 0.08 * Math.log(Math.max(v / cap, 1));
  let score = Math.log(ehp) + 1.0 * soft(Math.max(d.acceleration, 0.01), 10) + 0.6 * soft(Math.max(d.turning, 0.01), 120) +
    0.6 * Math.log(st.processingPower) + 0.4 * Math.log(Math.max(spare, 0.1)) + 0.3 * Math.log(1 + Math.min(d.braking, 8));
  const pen = Math.max(0, 7 - d.acceleration) + Math.max(0, 60 - d.turning) / 10 + Math.max(0, 3 - d.braking) +
    Math.max(0, 3.5 - spare) * 3 + Math.max(0, 0.05 * vol - quartersVol) / 20 +
    Math.max(0, 0.015 * vol - integrityVol) / 5; // integrity field is the main damage protection without shields
  score -= pen;
  return { ok, score, cost, st, d, vol, blocks };
}

// Random search, then coordinate hill-climb from the best few
let seed = 12345;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const randomParams = () => Object.fromEntries(Object.entries(BOUNDS).map(([k, [a, b]]) => [k, a + rnd() * (b - a)]));
const valid = (p) => { const e = evaluate(p); return e.ok && e.blocks.length && !overlaps(e.blocks) ? e : null; };

let pool = [];
for (let i = 0; i < 80000; i++) {
  const p = randomParams();
  const e = valid(p);
  if (e) pool.push({ p, e });
}
pool.sort((a, b) => b.e.score - a.e.score);
pool = pool.slice(0, 12);
console.log('feasible starts', pool.length);

for (const cand of pool) {
  let step = 0.25;
  for (let iter = 0; iter < 400 && step > 0.002; iter++) {
    let improved = false;
    for (const [k, [a, b]] of Object.entries(BOUNDS)) {
      for (const dir of [1, -1]) {
        const q = { ...cand.p, [k]: Math.min(b, Math.max(a, cand.p[k] + dir * step * (b - a))) };
        const e = valid(q);
        if (e && e.score > cand.e.score + 1e-9) { cand.p = q; cand.e = e; improved = true; }
      }
    }
    if (!improved) step *= 0.5;
  }
}
pool.sort((a, b) => b.e.score - a.e.score);
const best = pool[0];

// round the parameters to tidy sizes (0.05 m) and re-check the budget
let fin = best;
for (const down of [0, 0.05, 0.1, 0.15, 0.2, 0.3, 0.4, 0.5, 0.75, 1]) {
  const tidy = Object.fromEntries(Object.entries(best.p).map(([k, v]) => [k, k === 'hullTi' ? Math.round(v * 20) / 20 : k === 's' ? Math.round(v * 100) / 100 - down * 0.05 : Math.round(v * 20) / 20]));
  const ev = valid(tidy);
  if (ev) { fin = { p: tidy, e: ev }; break; }
}

const { e } = fin;
writeFileSync(new URL('./Warden.xml', import.meta.url), toXml(e.blocks));
console.log('params', JSON.stringify(fin.p));
console.log(`blocks ${e.blocks.length}, volume ${e.vol.toFixed(0)} m3, length ${(Math.max(...e.blocks.map((b) => b.uz)) - Math.min(...e.blocks.map((b) => b.lz))).toFixed(1)} m`);
console.log(`cost: ${e.cost.credits} credits, ${e.cost.resources[0]} iron, ${e.cost.resources[1]} titanium, ${e.cost.resources[2]} naonite`);
console.log(`mass ${(e.st.mass / 1000).toFixed(1)} kt, hull ${Math.round(e.st.durability)} HP, shield ${Math.round(e.st.shield)}, energy ${(e.st.energyYield / 1e9).toFixed(2)} GW (needs ${(e.st.energyRequired / 1e9).toFixed(2)}, spare ${((e.st.energyYield - e.st.energyRequired) / 1e9).toFixed(2)}), processing ${e.st.processingPower.toFixed(0)}, cargo ${e.st.cargoHold.toFixed(0)}`);
console.log(`accel ${e.d.acceleration.toFixed(2)} m/s2, turning ${e.d.turning.toFixed(1)} deg/s2, braking ${e.d.braking.toFixed(2)} m/s2, power ${e.d.powerDensity.toFixed(3)} GW/kt, armour ${e.d.toughness.toFixed(1)} HP/m3`);
