// Design rules shared by every balancer: the viewer's Balance frames panel (src/balance.js), the module kit's stage
// variants and fleet build (designs/modules/variants.mjs, build-fleet.mjs), and the deploy check. Change a goal here
// and all of them follow. Game facts the rules rest on (engine-measured unless noted) are in the comments.

// ---- rating bars (the info card's, src/card.js): 1 bar at `base`, each bar doubles, 5 bars at 16 x base
export const RATING_BASE = { acceleration: 2, turning: 25, braking: 2, powerDensity: 0.04, toughness: 2 };
// every bar aimed at 3: the middle of [4, 8) x base on a log scale
export const TARGET = Object.entries(RATING_BASE).map(([key, base]) => ({ key, lo: 4 * base, hi: 8 * base, mid: 4 * Math.SQRT2 * base }));

// ---- braking (user, Nov 2026: "braking power seems quite bad"; Dec 2026: "Skiff has bad braking thrusters")
// The panel's Deceleration = (thruster brake thrust + inertia dampening) / mass, dampeners only when crewed
// (Skiff uncrewed 6.46 = brake thrust alone; Lancer crewed 19.03 vs 18.1 modelled).
export const BRAKE_MIN = 12;        // dampening / mass, m/s2: the top half of bar 3 and up
export const BRAKE_OF_ACC = 1.5;    // and at least this x acceleration
export const REVERSE_MIN = 0.5;     // brake thrust (Engine.reverseThrust) at least this x engine thrust
Object.assign(TARGET.find((t) => t.key === 'braking'), { lo: BRAKE_MIN, mid: 16, hi: 64 });

// ---- turning: `turning` in the stats is the weaker of yaw and pitch (src/shipstats.js derivedStats); the panel's
// rad/s = 0.146 x torque / inertia on every axis (Skiff and Lancer). A finished ship fails the check if its weaker axis
// is under TURN_BALANCE x the stronger (the old Skiff: yaw 0.12 vs pitch 0.56 rad/s).
export const TURN_BALANCE = 0.5;

// ---- power: spare power (output minus Req. Energy) above zero; the model's Req. Energy is ~2.5x the panel's on a
// crewed Lancer (4.56 vs 11.8 GW), so the margin is on the safe side

// ---- protection (user rule): before Naonite every block inside an integrity field, from Naonite on shields
export const FIELD_SCALE = 9.25;    // integrity reach: a box this many half-sizes round the generator, any material
export const SHIELD_OF_HULL = 0.3;  // shields at least this x hull HP (Trinium stages ask 0.5)

// ---- subsystem sockets: Building Knowledge caps them by material (buildingknowledgeutility.lua), the engine gives
// them by processing power: 4 from 400, 5 from 800, 6 from 2000, 7 from ~3165, 8 from 5000, 9 from 8000, 10 from
// ~12500, 11 from 20000, 12 from ~31500. A tier's ship stays under the processing where its cap + 1 starts.
export const TIERS = ['Iron', 'Titanium', 'Naonite', 'Trinium', 'Xanion', 'Ogonite', 'Avorion'];
export const SOCKETS = [4, 5, 6, 8, 10, 12, 15];
export const PROCESSING_CAP = [800, 2000, 3160, 8000, 20000, Infinity, Infinity];
export const PROC_MARGIN = 0.98;

// ---- what the game builds (player/workshop builds and the game's plans): the lowest material per block, and armour,
// which has no Naonite, Xanion or Avorion form. A plan loads with other pairs, but the game never builds them.
export const ARMOR_IDS = [8, 104, 105, 106, 107, 230, 231, 232, 233, 234, 235, 236, 237];
const MIN_MATERIAL = { 10: 3, 50: 2, 55: 2, 152: 2, 153: 2, 154: 2, 51: 1, 52: 1, 53: 1,
  170: 1, 171: 1, 172: 1, 173: 1, 174: 1, 175: 1, 176: 1, 177: 1 };
const NOT_IN_MATERIAL = Object.fromEntries(ARMOR_IDS.map((id) => [id, [2, 4, 6]]));
export const minMaterial = (id) => MIN_MATERIAL[id] ?? 0;
export const buildable = (id, m) => m >= minMaterial(id) && !(NOT_IN_MATERIAL[id] || []).includes(m);

// ---- the loss every balancer minimises
// s: { acceleration, turning, braking, reverseThrust, powerDensity, toughness, processing, uncovered, shieldShare }
// opts: { margin (stay this much inside each bar), weights ({ key: w }), protect: 'integrity' | 'shield', shieldShare,
//         cap (processing limit) }
export function ruleLoss(s, { margin = 1, weights = {}, protect = 'integrity', shieldShare = SHIELD_OF_HULL, cap = Infinity } = {}) {
  let L = 0;
  for (const t of TARGET) {
    const v = s[t.key];
    // spare power below zero means the engines can't all run: never acceptable (graded, so each generator helps)
    if (!(v > 0)) { L += t.key === 'powerDensity' ? 100 + 400 * Math.max(0, -v) / t.lo : 40; continue; }
    const d = Math.log2(v / t.mid), w = weights[t.key] ?? 1;
    L += w * (d * d + (v < t.lo * margin || v >= t.hi / margin ? 4 + 4 * Math.abs(d) : 0));
  }
  const acc = s.acceleration;
  if (acc > 0 && s.braking < BRAKE_OF_ACC * acc) L += 4 + 8 * Math.log2(BRAKE_OF_ACC * acc / Math.max(s.braking, 0.1));
  if (acc > 0 && s.reverseThrust < REVERSE_MIN) L += 4 + 8 * Math.log2(REVERSE_MIN / Math.max(s.reverseThrust, 0.05));
  if (protect === 'integrity') { if (s.uncovered > 0) L += 30 + 0.5 * s.uncovered; }
  else if (s.shieldShare < shieldShare) L += 20 + 60 * (shieldShare - s.shieldShare);
  if (s.processing > cap) L += 50 + 400 * (s.processing / cap - 1);
  return L;
}

// Pass/fail for a finished ship (model stats, or engine figures where the probe has them). Returns a list of failures.
// d: derived stats; extra: { uncovered, shieldShare, processing, tier, protect, shieldShareMin, spare (W) }
export function ruleCheck(d, { uncovered = 0, shieldShare = 0, processing = 0, tier = 1, protect = 'integrity', shieldShareMin = SHIELD_OF_HULL, spare } = {}) {
  const bad = [];
  if (protect === 'integrity' ? uncovered > 0 : shieldShare < shieldShareMin) bad.push(protect === 'integrity' ? `${uncovered} unprotected blocks` : `shield ${(100 * shieldShare).toFixed(0)}% of hull`);
  if ((spare ?? d.spareEnergy) <= 0) bad.push('no spare power');
  if (d.braking < BRAKE_MIN || d.braking < BRAKE_OF_ACC * d.acceleration) bad.push(`dampener braking ${d.braking.toFixed(1)}`);
  if (d.reverseThrust < REVERSE_MIN * 0.95) bad.push(`brake thrust ${d.reverseThrust.toFixed(2)}`);
  if (d.yaw > 0 && d.pitch > 0 && Math.min(d.yaw, d.pitch) < TURN_BALANCE * Math.max(d.yaw, d.pitch)) bad.push(`yaw ${d.yaw.toFixed(0)} vs pitch ${d.pitch.toFixed(0)}`);
  if (processing > PROCESSING_CAP[tier] * 0.99) bad.push(`processing ${processing.toFixed(0)} over ${PROCESSING_CAP[tier]}`);
  return bad;
}
