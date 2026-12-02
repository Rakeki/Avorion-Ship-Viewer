// Comic-book info card (630 x 389): ship bursting out of a panel on the left, stats on the right.
import * as THREE from 'three';
import { shapeFor, trianglesFor } from './shapes.js';
import { shipStats, derivedStats } from './shipstats.js';
import { RATING_BASE } from './rules.js';

export const CARD_W = 630;
export const CARD_H = 389;

export const MATERIALS = [
  { name: 'Iron', color: '#b08d72' },
  { name: 'Titanium', color: '#e9eef2' },
  { name: 'Naonite', color: '#57d65a' },
  { name: 'Trinium', color: '#4aa8ff' },
  { name: 'Xanion', color: '#ffd23f' },
  { name: 'Ogonite', color: '#ff8a3d' },
  { name: 'Avorion', color: '#ff4f6d' },
];

// ---------- stats from the plan ----------
const shapeVolume = {};
function unitVolume(shape) {
  if (shapeVolume[shape] !== undefined) return shapeVolume[shape];
  const t = trianglesFor(shape);
  let v = 0;
  for (let i = 0; i < t.length; i += 3) {
    const [a, b, c] = [t[i], t[i + 1], t[i + 2]];
    v += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
  }
  return (shapeVolume[shape] = Math.abs(v) / 6);
}

// Ratings from the engine-accurate stats (src/shipstats.js). Log scale: each bar doubles the value,
// 1 bar at `base`, 5 bars at 16 x base (src/rules.js RATING_BASE, shared with the balancers).
export const RATINGS = [
  { key: 'acceleration', label: 'SPEED', base: RATING_BASE.acceleration, unit: 'm/s²', digits: 1 },     // thrust / mass
  { key: 'turning', label: 'TURNING', base: RATING_BASE.turning, unit: '°/s²', digits: 0 },       // thruster torque / inertia, weaker of yaw and pitch
  { key: 'braking', label: 'BRAKING', base: RATING_BASE.braking, unit: 'm/s²', digits: 1 },        // inertia dampening / mass
  { key: 'powerDensity', label: 'POWER', base: RATING_BASE.powerDensity, unit: 'GW/kt', digits: 2 },  // spare energy (after all blocks run) / mass
  { key: 'toughness', label: 'ARMOUR', base: RATING_BASE.toughness, unit: 'HP/m³', digits: 1 },      // (hull + shield) / volume
];
const rate = (v, base) => (v <= 0 ? 0 : Math.max(1, Math.min(5, 1 + Math.floor(Math.log2(v / base)))));

export function computeStats(blocks) {
  let total = 0;
  const byMat = new Array(7).fill(0);
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const b of blocks) {
    const v = (b.ux - b.lx) * (b.uy - b.ly) * (b.uz - b.lz) * unitVolume(shapeFor(b.index));
    total += v;
    if (b.material >= 0 && b.material < 7) byMat[b.material] += v;
    min[0] = Math.min(min[0], b.lx); min[1] = Math.min(min[1], b.ly); min[2] = Math.min(min[2], b.lz);
    max[0] = Math.max(max[0], b.ux); max[1] = Math.max(max[1], b.uy); max[2] = Math.max(max[2], b.uz);
  }
  const engine = shipStats(blocks);
  const derived = derivedStats(engine, total);
  const ratings = {};
  for (const r of RATINGS) ratings[r.key] = rate(derived[r.key], r.base);
  return {
    blocks: blocks.length,
    volume: total,
    size: { w: max[0] - min[0], h: max[1] - min[1], l: max[2] - min[2] },
    materials: byMat.map((v, i) => ({ ...MATERIALS[i], index: i, volume: v })).filter((m) => m.volume > 0),
    engine,
    derived,
    ratings,
  };
}

// ---------- ship still (transparent, supersampled) ----------
export function renderShipStill(styled, scene, placeCamera, size, ss = 2) {
  const big = size * ss;
  const rt = new THREE.WebGLRenderTarget(big, big, { type: THREE.UnsignedByteType });
  const cam = new THREE.PerspectiveCamera(35, 1, 0.1, 1000);
  placeCamera(cam);
  styled.render(scene, cam, big, big, rt, ss);
  const buf = new Uint8Array(big * big * 4);
  styled.renderer.readRenderTargetPixels(rt, 0, 0, big, big, buf);
  rt.dispose();
  styled.renderer.setRenderTarget(null);
  const c = document.createElement('canvas');
  c.width = c.height = big;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(big, big);
  const row = big * 4;
  for (let y = 0; y < big; y++) img.data.set(buf.subarray((big - 1 - y) * row, (big - y) * row), y * row);
  ctx.putImageData(img, 0, 0);
  return c;
}

// ---------- drawing ----------
const INK = '#130d0d';
// Deep-space palette
const SPACE = '#0a1220';
const PANEL = '#0f1a2b';
const LINE = '#5fb6d9';
const CYAN = '#6fd3ff';
const TEXT = '#eef6ff';
const MUTED = '#7f9bb0';
const VIOLET = '#b07cff';
// small deterministic RNG so the starfield is the same on every export
function rng(seed) { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }
const TITLE_FONT = 'Impact, "Arial Black", "Arial Narrow Bold", sans-serif';
const BODY_FONT = '"Arial Black", "Segoe UI Black", Arial, sans-serif';

function poly(ctx, pts) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
}

function inkText(ctx, text, x, y, { size, fill = '#fff', stroke = INK, width = 0, font = TITLE_FONT, align = 'left', shadow = 3 }) {
  ctx.font = `${size}px ${font}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.lineJoin = 'round';
  if (shadow) { ctx.fillStyle = INK; ctx.fillText(text, x + shadow, y + shadow); }
  if (width) { ctx.lineWidth = width; ctx.strokeStyle = stroke; ctx.strokeText(text, x, y); }
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

function fitSize(ctx, text, font, maxW, start, minSize = 12) {
  let s = start;
  for (; s > minSize; s--) { ctx.font = `${s}px ${font}`; if (ctx.measureText(text).width <= maxW) break; }
  return s;
}

const fmt = (n) => Math.round(n).toLocaleString('en-US');
// 1,234 / 12.3k / 1.2M style for tight stat cells
const compact = (n) => (n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + 'M' : n >= 1e4 ? (n / 1e3).toFixed(n >= 1e5 ? 0 : 1) + 'k' : fmt(n));

// Bounding box of the ship's opaque pixels after rotating by `angle` about the image centre (source px).
const boundsCache = new WeakMap();
function shipBounds(img, angle) {
  const hit = boundsCache.get(img);
  if (hit && hit.angle === angle) return hit;
  const n = img.width;
  const data = img.getContext('2d').getImageData(0, 0, n, n).data;
  const c = Math.cos(angle), s = Math.sin(angle);
  const b = { angle, minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
  for (let y = 0; y < n; y += 2) for (let x = 0; x < n; x += 2) {
    if (data[(y * n + x) * 4 + 3] < 128) continue;
    const px = x - n / 2, py = y - n / 2;
    const rx = px * c - py * s, ry = px * s + py * c;
    if (rx < b.minX) b.minX = rx; if (rx > b.maxX) b.maxX = rx;
    if (ry < b.minY) b.minY = ry; if (ry > b.maxY) b.maxY = ry;
  }
  if (!Number.isFinite(b.minX)) Object.assign(b, { minX: -n / 2, maxX: n / 2, minY: -n / 2, maxY: n / 2 });
  boundsCache.set(img, b);
  return b;
}


// Key-stat figures the card can show (pick up to 6, in order)
export const FACTS = {
  slots: {
    label: 'SLOTS',
    value: (s) => { const n = socketsFor(s.engine.processingPower), k = knowledgeFor(n);
      return `${n === 12 ? '12+' : n}${k ? ' · ' + k : ''}`; },   // 12+: higher steps not measured
  },
  length: { label: 'LENGTH', value: (s) => `${s.size.l.toFixed(1)} m` },
  size: { label: 'SIZE', value: (s) => `${s.size.w.toFixed(0)}×${s.size.h.toFixed(0)}×${s.size.l.toFixed(0)}` },
  mass: { label: 'MASS', value: (s) => (s.engine.mass >= 1000 ? `${(s.engine.mass / 1000).toFixed(s.engine.mass >= 1e5 ? 0 : 1)} kt` : `${fmt(s.engine.mass)} t`) },
  volume: { label: 'VOLUME', value: (s) => `${compact(s.volume)} m³` },
  blocks: { label: 'BLOCKS', value: (s) => fmt(s.blocks) },
  hull: { label: 'HULL', value: (s) => `${compact(s.engine.durability)} HP` },
  shield: { label: 'SHIELD', value: (s) => (s.engine.shield > 0 ? compact(s.engine.shield) : '—') },
  energy: { label: 'ENERGY', value: (s) => `${gw(s.engine.energyInFlight)} / ${gw(s.engine.energyYield)} GW` },
  spare: {
    label: 'SPARE POWER',
    value: (s) => { const v = s.engine.energyYield - s.engine.energyInFlight; return `${v >= 0 ? '+' : '−'}${gw(Math.abs(v))} GW`; },
    color: (s) => (s.engine.energyYield - s.engine.energyInFlight < 0 ? '#ff5a5a' : null),
  },
  output: { label: 'OUTPUT', value: (s) => `${gw(s.engine.energyYield)} GW` },
  thrust: { label: 'THRUST', value: (s) => `${compact(s.engine.thrust / 1e6)} MN` },
  cargo: { label: 'CARGO', value: (s) => (s.engine.cargoHold > 0 ? compact(s.engine.cargoHold) : '—') },
  processing: { label: 'PROCESSING', value: (s) => compact(s.engine.processingPower) },
  battery: { label: 'BATTERY', value: (s) => `${compact(s.engine.storableEnergy / 1e9)} GJ` },
};
export const DEFAULT_FACTS = ['slots', 'mass', 'hull', 'shield', 'energy', 'spare'];

// Subsystem sockets (slots) by processing power, measured in the Avorion 2.5 engine (ShipSystem(ship).numSockets on
// spawned ships): [processing from, sockets]. Thresholds above 12 sockets weren't measured.
export const SOCKET_STEPS = [[0, 1], [100, 2], [200, 3], [400, 4], [800, 5], [2000, 6], [3165, 7], [5000, 8], [8000, 9],
  [12500, 10], [20000, 11], [31500, 12]];
export function socketsFor(processing) {
  let n = 1;
  for (const [from, k] of SOCKET_STEPS) if (processing >= from) n = k;
  return n;
}
// the lowest Building Knowledge that can build a ship with n sockets (data/scripts/lib/buildingknowledgeutility.lua)
const KNOWLEDGE = [[4, 'Iron'], [5, 'Titanium'], [6, 'Naonite'], [8, 'Trinium'], [10, 'Xanion'], [12, 'Ogonite'], [15, 'Avorion']];
export function knowledgeFor(n) { return KNOWLEDGE.find(([max]) => n <= max)?.[1] ?? null; }
// GW with one decimal below 10 GW
function gw(w) { const v = w / 1e9; return v.toFixed(v >= 10 ? 0 : 1); }

// Cached horizontally mirrored copy of the ship image
const flipCache = new WeakMap();
function flipped(img) {
  let c = flipCache.get(img);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const g = c.getContext('2d');
  g.translate(img.width, 0); g.scale(-1, 1); g.drawImage(img, 0, 0);
  flipCache.set(img, c);
  return c;
}

export function drawCard(ctx, opts) {
  const {
    ship, stats, name, subtitle, tagline, credits, resources,
    accent = '#2a9fd8', highlight = CYAN, cardBg = SPACE,
    shipScale = 1, shipTilt = -0.22, offsetX = 0, offsetY = 0, flip = false, popOut = true,
    backdrop = 'burst', halftone = true, slanted = false,
    show = {}, facts = DEFAULT_FACTS,
  } = opts;
  const showCost = show.cost !== false, showStats = show.stats !== false, showRatings = show.ratings !== false, showTagline = show.tagline !== false;
  const W = CARD_W, H = CARD_H;
  ctx.save();
  ctx.clearRect(0, 0, W, H);

  // ---------- card background ----------
  ctx.fillStyle = cardBg;
  ctx.fillRect(0, 0, W, H);
  const neb = ctx.createRadialGradient(W * 0.78, H * 0.2, 0, W * 0.78, H * 0.2, 300);
  neb.addColorStop(0, 'rgba(90, 60, 160, 0.30)');
  neb.addColorStop(1, 'rgba(90, 60, 160, 0)');
  ctx.fillStyle = neb; ctx.fillRect(0, 0, W, H);
  if (halftone) {
    ctx.fillStyle = 'rgba(111, 211, 255, 0.07)';
    for (let y = 0; y < H; y += 6) for (let x = (y / 6) % 2 ? 3 : 0; x < W; x += 6) { ctx.beginPath(); ctx.arc(x, y, 0.9, 0, Math.PI * 2); ctx.fill(); }
  }
  const rand = rng(4242);
  for (let i = 0; i < 140; i++) {
    const x = rand() * W, y = rand() * H, m = rand();
    ctx.fillStyle = m > 0.9 ? 'rgba(200,235,255,0.95)' : 'rgba(255,255,255,' + (0.25 + m * 0.5) + ')';
    ctx.beginPath(); ctx.arc(x, y, m > 0.95 ? 1.4 : 0.7, 0, Math.PI * 2); ctx.fill();
  }

  // ---------- left panel ----------
  const box = slanted ? [[16, 58], [318, 44], [324, 372], [22, 376]] : [[18, 18], [322, 18], [322, 371], [18, 371]];
  const bx = 18, by = slanted ? 50 : 18, bw = 304, bh = slanted ? 324 : 353;
  const cx = bx + bw * 0.5, cy = by + bh * 0.5;

  ctx.save();
  poly(ctx, box);
  ctx.clip();
  if (backdrop === 'plain') {
    ctx.fillStyle = '#0c1626';
    ctx.fillRect(0, 0, W, H);
  } else {
    const g = ctx.createRadialGradient(cx, cy, 10, cx, cy, 260);
    g.addColorStop(0, '#4a8fd6');
    g.addColorStop(0.4, '#1b3a6b');
    g.addColorStop(1, '#060b16');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    const nb = ctx.createRadialGradient(bx + bw * 0.2, by + bh * 0.8, 0, bx + bw * 0.2, by + bh * 0.8, 200);
    nb.addColorStop(0, accent + '88');
    nb.addColorStop(1, accent + '00');
    ctx.fillStyle = nb; ctx.fillRect(0, 0, W, H);
  }
  const pr = rng(777);
  for (let i = 0; i < 90; i++) {
    const x = bx + pr() * bw, y = by + pr() * bh, m = pr();
    ctx.fillStyle = 'rgba(255,255,255,' + (0.3 + m * 0.6) + ')';
    ctx.beginPath(); ctx.arc(x, y, m > 0.93 ? 1.5 : 0.8, 0, Math.PI * 2); ctx.fill();
  }
  if (backdrop === 'burst') {
    ctx.fillStyle = 'rgba(170, 220, 255, 0.10)';
    for (let i = 0; i < 28; i++) {
      const a0 = (i / 28) * Math.PI * 2, a1 = a0 + 0.07;
      poly(ctx, [[cx, cy], [cx + Math.cos(a0) * 500, cy + Math.sin(a0) * 500], [cx + Math.cos(a1) * 500, cy + Math.sin(a1) * 500]]);
      ctx.fill();
    }
  }
  if (halftone) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    for (let y = by; y < by + bh + 10; y += 9) for (let x = bx + ((y / 9) % 2 ? 4.5 : 0); x < bx + bw + 10; x += 9) {
      const d = Math.hypot(x - cx, y - cy) / 210;
      const r = Math.max(0, d - 0.35) * 4.2;
      if (r > 0.2) { ctx.beginPath(); ctx.arc(x, y, Math.min(r, 4), 0, Math.PI * 2); ctx.fill(); }
    }
  }
  ctx.restore();

  // ---------- ship ----------
  // Placed from its measured outline. Breaking out: a little bigger than the panel and drawn over the frame,
  // kept inside the card so the nose is never cut off. Inside: fits within the panel and is clipped to it.
  let drawShip = () => {};
  if (ship) {
    const src = flip ? flipped(ship) : ship;
    const bb = shipBounds(src, shipTilt);
    const fitW = bw * (popOut ? 1.06 : 0.9), fitH = bh * (popOut ? 0.9 : 0.84);
    const k = Math.min(fitW / (bb.maxX - bb.minX), fitH / (bb.maxY - bb.minY)) * (shipScale || 1);
    const D = src.width * k;
    let sx = cx + offsetX - ((bb.minX + bb.maxX) / 2) * k;
    let sy = cy + offsetY - ((bb.minY + bb.maxY) / 2) * k;
    if (popOut) {
      // keep the whole ship on the card and clear of the stats column
      const L = 10, R = 334, T = 10, B = H - 10;
      if ((bb.maxX - bb.minX) * k <= R - L) sx = Math.min(Math.max(sx, L - bb.minX * k), R - bb.maxX * k);
      if ((bb.maxY - bb.minY) * k <= B - T) sy = Math.min(Math.max(sy, T - bb.minY * k), B - bb.maxY * k);
    }
    drawShip = () => {
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(shipTilt);
      ctx.drawImage(src, -D / 2, -D / 2, D, D);
      ctx.restore();
    };
  }
  const drawFrame = () => {
    poly(ctx, box);
    ctx.lineWidth = 5; ctx.strokeStyle = INK; ctx.lineJoin = 'miter';
    ctx.stroke();
    ctx.lineWidth = 1.5; ctx.strokeStyle = highlight;
    ctx.stroke();
  };
  if (popOut) {
    drawFrame();
    drawShip();
  } else {
    ctx.save(); poly(ctx, box); ctx.clip(); drawShip(); ctx.restore();
    drawFrame();
  }

  // Caption box (tagline) at the bottom-left of the panel
  if (tagline && showTagline) {
    ctx.font = `13px ${BODY_FONT}`;
    const words = tagline.toUpperCase().split(/\s+/);
    const lines = []; let cur = '';
    for (const w of words) { const t = cur ? cur + ' ' + w : w; if (ctx.measureText(t).width > 200 && cur) { lines.push(cur); cur = w; } else cur = t; }
    if (cur) lines.push(cur);
    const shown = lines.slice(0, 3);
    const tw = Math.max(...shown.map((l) => ctx.measureText(l).width)) + 18, th = shown.length * 16 + 10;
    const tx = 30, ty = 360 - th;
    ctx.fillStyle = INK; ctx.fillRect(tx + 3, ty + 3, tw, th);
    ctx.fillStyle = PANEL; ctx.fillRect(tx, ty, tw, th);
    ctx.lineWidth = 2; ctx.strokeStyle = highlight; ctx.strokeRect(tx, ty, tw, th);
    ctx.fillStyle = TEXT; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    shown.forEach((l, i) => ctx.fillText(l, tx + 9, ty + 6 + i * 16));
  }

  // ---------- right side ----------
  const rx = 340, rw = W - rx - 16;

  // Title banner
  const banner = slanted ? [[rx - 6, 18], [W - 10, 12], [W - 14, 64], [rx - 2, 70]] : [[rx - 2, 18], [W - 16, 18], [W - 16, 66], [rx - 2, 66]];
  poly(ctx, banner);
  ctx.fillStyle = INK; ctx.save(); ctx.translate(4, 4); ctx.fill(); ctx.restore();
  poly(ctx, banner);
  ctx.fillStyle = accent; ctx.fill();
  ctx.lineWidth = 3.5; ctx.strokeStyle = INK; ctx.stroke();
  const title = (name || 'UNNAMED').toUpperCase();
  const ts = fitSize(ctx, title, TITLE_FONT, rw - 20, 38, 16);
  ctx.save(); ctx.translate(rx + 8, slanted ? 56 : 42 + ts * 0.36); if (slanted) ctx.rotate(-0.025);
  inkText(ctx, title, 0, 0, { size: ts, fill: '#fff', width: 6, shadow: 0 });
  ctx.restore();
  if (subtitle) {
    ctx.font = `12px ${BODY_FONT}`;
    const sw = ctx.measureText(subtitle.toUpperCase()).width + 16;
    ctx.fillStyle = INK; ctx.fillRect(rx + 2, 74, sw, 19);
    ctx.fillStyle = highlight; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(subtitle.toUpperCase(), rx + 10, 84);
  }

  // Panel helper
  const panel = (x, y, w, h, label) => {
    ctx.fillStyle = INK; ctx.fillRect(x + 4, y + 4, w, h);
    ctx.fillStyle = PANEL; ctx.fillRect(x, y, w, h);
    ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.strokeRect(x, y, w, h);
    ctx.lineWidth = 1.5; ctx.strokeStyle = highlight; ctx.globalAlpha = 0.8;
    ctx.strokeRect(x + 2, y + 2, w - 4, h - 4); ctx.globalAlpha = 1;
    ctx.font = `12px ${BODY_FONT}`;
    const lw = ctx.measureText(label).width + 14;
    ctx.fillStyle = INK; ctx.fillRect(x - 1, y - 8, lw, 17);
    ctx.fillStyle = highlight; ctx.fillRect(x - 3, y - 10, lw, 17);
    ctx.fillStyle = '#04121b'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(label, x + 4, y - 1);
  };

  let y = 112;

  // Production cost
  if (showCost) {
    const resRows = stats ? stats.materials : [];
    // rows of material chips: 2 per row, 3 per row once a ship uses more than 4 materials
    const resCols = resRows.length > 4 ? 3 : 2;
    const resRowCount = Math.ceil(Math.max(resRows.length, 1) / resCols);
    const costH = 42 + (resRowCount - 1) * 20 + 6 + 10;
    panel(rx, y, rw, costH, 'PRODUCTION COST');
    ctx.textBaseline = 'middle';
    ctx.font = `20px ${TITLE_FONT}`; ctx.textAlign = 'left'; ctx.fillStyle = TEXT;
    ctx.fillText(credits ? `¢ ${fmt(credits)}` : '¢ —', rx + 10, y + 20);
    ctx.font = `10px ${BODY_FONT}`; ctx.fillStyle = MUTED; ctx.textAlign = 'right';
    ctx.fillText('CREDITS', rx + rw - 10, y + 20);
    resRows.forEach((m, i) => {
      const col = i % resCols, row = Math.floor(i / resCols);
      const x = rx + 10 + col * ((rw - 8) / resCols), yy = y + 42 + row * 20;
      ctx.fillStyle = m.color; ctx.fillRect(x, yy - 6, 12, 12);
      ctx.lineWidth = 1.5; ctx.strokeStyle = INK; ctx.strokeRect(x, yy - 6, 12, 12);
      const amt = resources?.[m.index];
      ctx.font = `13px ${BODY_FONT}`; ctx.fillStyle = TEXT; ctx.textAlign = 'left';
      ctx.fillText(amt ? fmt(amt) : '—', x + 17, yy + 1);
    });
    y += costH + 22;
  }

  // Key stats (figures and/or rating bars)
  const factKeys = showStats ? facts.filter((k) => FACTS[k]).slice(0, 6) : [];
  if (stats && (factKeys.length || showRatings)) {
    const ksH = H - 16 - y;
    panel(rx, y, rw, ksH, 'KEY STATS');
    const colW = (rw - 16) / 3;
    factKeys.forEach((key, i) => {
      const col = i % 3, row = Math.floor(i / 3);
      const x = rx + 10 + col * colW, fy = y + 17 + row * 33;
      ctx.textBaseline = 'alphabetic';
      ctx.font = `9px ${BODY_FONT}`; ctx.fillStyle = MUTED; ctx.textAlign = 'left';
      ctx.fillText(FACTS[key].label, x, fy);
      const v = FACTS[key].value(stats);
      const vs = fitSize(ctx, v, TITLE_FONT, colW - 6, 16, 9);
      ctx.font = `${vs}px ${TITLE_FONT}`; ctx.fillStyle = FACTS[key].color?.(stats) || TEXT;
      ctx.fillText(v, x, fy + 17);
    });
    if (showRatings) {
      const factRows = Math.ceil(factKeys.length / 3);
      const top = y + (factRows ? 14 + factRows * 33 : 16);
      const rowH = Math.min(22, (y + ksH - 8 - top) / RATINGS.length);
      const barX = rx + 70, valW = 70, barsW = rw - 70 - valW - 10;
      RATINGS.forEach((def, i) => {
        const ry = top + i * rowH;
        const bh = Math.min(11, rowH - 4);
        ctx.textBaseline = 'middle';
        ctx.font = `10px ${BODY_FONT}`; ctx.fillStyle = TEXT; ctx.textAlign = 'left';
        ctx.fillText(def.label, rx + 10, ry + bh / 2);
        const r = stats.ratings[def.key];
        for (let k = 0; k < 5; k++) {
          const pw = barsW / 5 - 3, px = barX + k * (barsW / 5);
          ctx.fillStyle = k < r ? (k >= 3 ? VIOLET : highlight) : '#1e2d44';
          if (slanted) poly(ctx, [[px + 2, ry], [px + pw + 2, ry], [px + pw, ry + bh], [px, ry + bh]]);
          else poly(ctx, [[px, ry], [px + pw, ry], [px + pw, ry + bh], [px, ry + bh]]);
          ctx.fill();
          ctx.lineWidth = 1.2; ctx.strokeStyle = INK; ctx.stroke();
        }
        const v = stats.derived[def.key];
        ctx.font = `9px ${BODY_FONT}`; ctx.fillStyle = MUTED; ctx.textAlign = 'right';
        ctx.fillText(v > 0 ? `${v.toFixed(def.digits)} ${def.unit}` : '—', rx + rw - 8, ry + bh / 2);
      });
    }
  }

  // Outer border
  ctx.lineWidth = 6; ctx.strokeStyle = INK;
  ctx.strokeRect(3, 3, W - 6, H - 6);
  ctx.lineWidth = 1.5; ctx.strokeStyle = '#2b4a5e';
  ctx.strokeRect(7, 7, W - 14, H - 14);
  ctx.restore();
}
