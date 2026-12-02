import * as THREE from 'three';
import { shapeFor, kindFor, rotationFor, trianglesFor } from './shapes.js';

// Parse an Avorion ship/station XML (saved ship plan, or workshop design.xml / plan.xml).
export function parsePlan(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  const err = doc.querySelector('parsererror');
  if (err) throw new Error('Not valid XML: ' + err.textContent.slice(0, 200));

  const plans = [...doc.getElementsByTagName('plan')];
  if (!plans.length) throw new Error('No <plan> found in this file.');
  const plan = pickPlan(plans);

  const blocks = [];
  for (const b of plan.getElementsByTagName('block')) {
    const g = (k) => parseFloat(b.getAttribute(k));
    blocks.push({
      lx: g('lx'), ly: g('ly'), lz: g('lz'),
      ux: g('ux'), uy: g('uy'), uz: g('uz'),
      index: parseInt(b.getAttribute('index'), 10) || 0,
      material: parseInt(b.getAttribute('material'), 10) || 0,
      look: b.getAttribute('look') ?? '1',
      up: b.getAttribute('up') ?? '3',
      color: parseColor(b.getAttribute('color')),
    });
  }
  if (!blocks.length) throw new Error('The plan in this file has no blocks.');
  return blocks;
}

// The ship's own plan: the biggest one that isn't a turret design.
function pickPlan(plans) {
  const inTurret = (el) => {
    for (let p = el.parentElement; p; p = p.parentElement) if (p.tagName === 'turretDesign') return true;
    return false;
  };
  const count = (el) => el.getElementsByTagName('block').length;
  const pick = (list) => list.reduce((best, p) => (count(p) > count(best) ? p : best), list[0]);
  const shipPlans = plans.filter((p) => !inTurret(p) && count(p) > 0);
  return shipPlans.length ? pick(shipPlans) : pick(plans);
}

// Write block changes ([{ i, index, material, look?, up? }], i = position in parsePlan's list) back into the original XML text,
// leaving everything else (colours, tree, turret designs, other attributes) as it was.
export function applyBlockChanges(text, changes) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  const blocks = pickPlan([...doc.getElementsByTagName('plan')]).getElementsByTagName('block');
  for (const c of changes) {
    blocks[c.i].setAttribute('index', String(c.index));
    blocks[c.i].setAttribute('material', String(c.material));
    if (c.look !== undefined) { blocks[c.i].setAttribute('look', String(c.look)); blocks[c.i].setAttribute('up', String(c.up)); }
  }
  // keep the file's own declaration line (some browsers' serializers add one, some don't)
  const decl = text.match(/^\s*<\?xml[^>]*\?>\s*/)?.[0] ?? '';
  return decl + new XMLSerializer().serializeToString(doc).replace(/^\s*<\?xml[^>]*\?>\s*/, '');
}

function parseColor(s) {
  if (!s) return [0.75, 0.75, 0.75];
  const hex = s.replace(/^#/, '').padStart(8, 'f');
  const n = parseInt(hex.slice(-6), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

const KIND_CODE = { solid: 0, glow: 1, glass: 2, holo: 3 };

// Build one merged, flat-shaded BufferGeometry for all blocks.
export function buildGeometry(blocks, { mirror = false } = {}) {
  let triCount = 0;
  for (const b of blocks) triCount += trianglesFor(shapeFor(b.index)).length / 3;

  const pos = new Float32Array(triCount * 9);
  const nor = new Float32Array(triCount * 9);
  const col = new Float32Array(triCount * 9);
  const ids = new Float32Array(triCount * 3);
  const kinds = new Float32Array(triCount * 3);

  const planes = new Float32Array(triCount * 12);

  // Many builds stack blocks inside each other, so faces from different blocks often lie in exactly
  // the same plane. Draw smaller blocks first; together with the exact per-plane depth written in the
  // shader, coplanar faces then resolve the same way every frame instead of flickering.
  const order = blocks.map((b, i) => i);
  const volume = (b) => (b.ux - b.lx) * (b.uy - b.ly) * (b.uz - b.lz);
  order.sort((a, c) => volume(blocks[a]) - volume(blocks[c]) || a - c);

  let v = 0;
  const p = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  const sx = mirror ? -1 : 1;
  // Exact block-corner coordinates (no lx + t*size rounding), so shared planes get identical numbers.
  const at = (lo, hi, t) => (t <= 0 ? lo : t >= 1 ? hi : lo + t * (hi - lo));
  const q6 = (x) => Math.round(x * 1e6) / 1e6;
  const q5 = (x) => Math.round(x * 1e5) / 1e5;
  for (const bi of order) {
    const b = blocks[bi];
    const tris = trianglesFor(shapeFor(b.index));
    const R = rotationFor(b.look, b.up);
    const id = hash(bi);
    const kind = KIND_CODE[kindFor(b.index)];
    for (let t = 0; t < tris.length; t += 3) {
      for (let k = 0; k < 3; k++) {
        const q = tris[t + k];
        const x = q[0] - 0.5, y = q[1] - 0.5, z = q[2] - 0.5;
        p[k][0] = at(b.lx, b.ux, R[0] * x + R[1] * y + R[2] * z + 0.5) * sx;
        p[k][1] = at(b.ly, b.uy, R[3] * x + R[4] * y + R[5] * z + 0.5);
        p[k][2] = at(b.lz, b.uz, R[6] * x + R[7] * y + R[8] * z + 0.5);
      }
      if (mirror) { const tmp = p[1]; p[1] = p[2]; p[2] = tmp; }
      // face normal from transformed triangle
      const ax = p[1][0] - p[0][0], ay = p[1][1] - p[0][1], az = p[1][2] - p[0][2];
      const bx = p[2][0] - p[0][0], by = p[2][1] - p[0][1], bz = p[2][2] - p[0][2];
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      const len = Math.hypot(nx, ny, nz);
      if (len < 1e-12) { p[0] = [0,0,0]; p[1] = [0,0,0]; p[2] = [0,0,0]; continue; }
      nx = q6(nx / len); ny = q6(ny / len); nz = q6(nz / len);
      const pd = q5(nx * p[0][0] + ny * p[0][1] + nz * p[0][2]); // plane: n·p = pd
      for (let k = 0; k < 3; k++) {
        pos.set(p[k], v * 3);
        nor[v * 3] = nx; nor[v * 3 + 1] = ny; nor[v * 3 + 2] = nz;
        planes[v * 4] = nx; planes[v * 4 + 1] = ny; planes[v * 4 + 2] = nz; planes[v * 4 + 3] = pd;
        col.set(b.color, v * 3);
        ids[v] = id;
        kinds[v] = kind;
        v++;
      }
      p[0] = [0,0,0]; p[1] = [0,0,0]; p[2] = [0,0,0];
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos.subarray(0, v * 3), 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor.subarray(0, v * 3), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col.subarray(0, v * 3), 3));
  geo.setAttribute('aId', new THREE.BufferAttribute(ids.subarray(0, v), 1));
  geo.setAttribute('aKind', new THREE.BufferAttribute(kinds.subarray(0, v), 1));
  geo.setAttribute('aPlane', new THREE.BufferAttribute(planes.subarray(0, v * 4), 4));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function hash(i) {
  let x = (i + 1) * 2654435761;
  x = Math.imul(x ^ (x >>> 16), 2246822507);
  x = Math.imul(x ^ (x >>> 13), 3266489909);
  x ^= x >>> 16;
  // 1021 distinct ids, spaced wide enough to survive a half-float render target; never 0 (0 = background)
  return ((x >>> 0) % 1021) / 1024 + 1 / 2048;
}
