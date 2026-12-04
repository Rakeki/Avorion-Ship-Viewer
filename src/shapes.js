// Block shapes and orientations for Avorion block plans.
// Shape-by-index and look/up rotation tables follow the open-source
// avorion-ship-converter (MIT/Apache): https://gitlab.com/niklashh/avorion-ship-converter

const V = (x, y, z) => [x, y, z];

// Unit-cube local geometry: points + faces (faces may be quads; all shapes are convex).
export const SHAPES = {
  cube: {
    points: [V(0,0,0),V(1,0,0),V(1,1,0),V(0,1,0),V(0,0,1),V(1,0,1),V(1,1,1),V(0,1,1)],
    faces: [[0,1,2,3],[4,5,6,7],[0,1,5,4],[3,2,6,7],[0,3,7,4],[1,2,6,5]],
  },
  edge: {
    points: [V(0,0,0),V(1,0,0),V(1,0,1),V(0,0,1),V(0,1,1),V(1,1,1)],
    faces: [[0,1,2,3],[5,4,3,2],[0,4,5,1],[0,3,4],[5,2,1]],
  },
  corner: {
    points: [V(0,0,1),V(1,0,0),V(1,0,1),V(1,1,1)],
    faces: [[0,2,1],[0,3,2],[1,2,3],[0,1,3]],
  },
  innerCorner: {
    points: [V(1,0,1),V(0,0,1),V(1,0,0),V(0,0,0),V(1,1,1),V(0,1,1),V(1,1,0)],
    faces: [[0,2,3,1],[0,4,6,2],[0,1,5,4],[3,2,6],[4,5,6],[1,3,5],[3,6,5]],
  },
  outerCorner: {
    points: [V(0,0,1),V(1,0,0),V(1,0,1),V(1,1,1),V(0,0,0)],
    faces: [[0,2,1,4],[0,3,2],[1,2,3],[1,3,4],[0,4,3]],
  },
  twisted1: {
    points: [V(0,0,1),V(1,0,0),V(1,1,0),V(0,0,0)],
    faces: [[0,2,1],[0,3,2],[0,1,3],[1,2,3]],
  },
  twisted2: {
    points: [V(0,0,1),V(1,0,1),V(1,1,1),V(0,0,0)],
    faces: [[0,2,1],[0,3,2],[0,1,3],[1,2,3]],
  },
  flatCorner: {
    points: [V(0,0,1),V(1,0,0),V(1,0,1),V(0,1,1),V(1,1,0)],
    faces: [[0,2,1],[0,3,2],[1,2,4],[2,3,4],[0,1,4,3]],
  },
};

const SHAPE_BY_INDEX = {};
const assign = (shape, ids) => ids.forEach((i) => (SHAPE_BY_INDEX[i] = shape));
assign('edge',        [21, 100, 104, 151, 171, 185, 191, 511]);
assign('corner',      [101, 105, 152, 172, 186, 182, 512]);
assign('innerCorner', [102, 106, 153, 173, 187, 183, 513]);
assign('outerCorner', [103, 107, 154, 174, 188, 184, 514]);
assign('twisted1',    [108]);
assign('twisted2',    [109]);
assign('flatCorner',  [112]);
// Newer families, worked out from per-id volumes measured on a local game server: armour, smart, glow and glass
// twisted/flat corners, and the patterned hull/armour families that repeat cube, edge, corner 1-3 and then
// the three twisted/flat corners (order below).
assign('twisted1',    [110, 118, 155, 175]);
assign('twisted2',    [111, 119, 156, 176]);
assign('flatCorner',  [113, 120, 157, 177]);
assign('edge',        [114]);
assign('corner',      [115, 192]);
assign('innerCorner', [116, 193]);
assign('outerCorner', [117, 194]);
for (const f of [122, 210, 220, 230, 240, 250, 260, 270, 280, 290, 300, 310]) {
  assign('edge', [f + 1]); assign('corner', [f + 2]); assign('innerCorner', [f + 3]); assign('outerCorner', [f + 4]);
  // Checked by ray-casting single blocks in the engine (PlanBspTree.intersectRay, all 24 orientations):
  // the 122 family runs flat, twisted 1, twisted 2; the 210-310 families run twisted 1, twisted 2, flat.
  const order = f === 122 ? ['flatCorner', 'twisted1', 'twisted2'] : ['twisted1', 'twisted2', 'flatCorner'];
  order.forEach((shape, k) => assign(shape, [f + 5 + k]));
}

export function shapeFor(index) {
  return SHAPE_BY_INDEX[index] || 'cube';
}

// Visual category: 'glow' (emissive), 'glass', 'holo', or 'solid'.
export function kindFor(index) {
  if (index >= 150 && index <= 157) return 'glow';
  if (index >= 170 && index <= 177) return 'glass';
  if ((index >= 190 && index <= 194) || (index >= 182 && index <= 184)) return 'holo';
  if (index === 61) return 'glow'; // light
  return 'solid';
}

// (look, up) -> Euler degrees [x, y, z], applied X first, then Y, then Z.
const LOOK_UP = {
  '0,2': [0, 90, 180],   '0,3': [-90, -90, 90], '0,4': [-90, 0, 90],  '0,5': [90, 0, -90],
  '1,2': [0, -90, 180],  '1,3': [0, 90, 0],     '1,4': [90, 180, 90], '1,5': [90, 0, 90],
  '2,0': [0, -90, 90],   '2,1': [0, 90, -90],   '2,4': [-90, 0, 180], '2,5': [90, 0, 0],
  '3,0': [-90, 90, 0],   '3,1': [0, -90, -90],  '3,4': [-90, 0, 0],   '3,5': [90, 0, 180],
  '4,0': [0, 180, 90],   '4,1': [0, 180, -90],  '4,2': [0, 180, 180], '4,3': [180, 0, 180],
  '5,0': [0, 0, 90],     '5,1': [0, 0, -90],    '5,2': [180, 180, 0], '5,3': [0, 0, 0],
};

const matCache = new Map();
// Returns a 3x3 rotation matrix (row-major array of 9) for R = Rz * Ry * Rx.
export function rotationFor(look, up) {
  const key = `${look},${up}`;
  let m = matCache.get(key);
  if (m) return m;
  const e = LOOK_UP[key] || [0, 0, 0];
  const [ax, ay, az] = e.map((d) => (d * Math.PI) / 180);
  const cx = Math.cos(ax), sx = Math.sin(ax);
  const cy = Math.cos(ay), sy = Math.sin(ay);
  const cz = Math.cos(az), sz = Math.sin(az);
  const Rx = [1,0,0, 0,cx,-sx, 0,sx,cx];
  const Ry = [cy,0,sy, 0,1,0, -sy,0,cy];
  const Rz = [cz,-sz,0, sz,cz,0, 0,0,1];
  m = mul3(Rz, mul3(Ry, Rx)).map((v) => Math.round(v * 1e6) / 1e6);
  matCache.set(key, m);
  return m;
}

function mul3(a, b) {
  const r = new Array(9);
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++)
      r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
  return r;
}

// Precompute outward-oriented triangles for each shape (unit cube space).
const TRIS = {};
for (const [name, s] of Object.entries(SHAPES)) {
  const c = [0, 0, 0];
  s.points.forEach((p) => { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; });
  c.forEach((_, i) => (c[i] /= s.points.length));
  const tris = [];
  for (const f of s.faces) {
    for (let k = 1; k < f.length - 1; k++) {
      let a = s.points[f[0]], b = s.points[f[k]], d = s.points[f[k + 1]];
      const n = cross(sub(b, a), sub(d, a));
      if (dot(n, sub(a, c)) < 0) [b, d] = [d, b];
      tris.push(a, b, d);
    }
  }
  TRIS[name] = tris;
}
export function trianglesFor(shape) { return TRIS[shape]; }

function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function cross(a, b) { return [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]]; }
function dot(a, b) { return a[0]*b[0] + a[1]*b[1] + a[2]*b[2]; }
