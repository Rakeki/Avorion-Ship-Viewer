import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { parsePlan, buildGeometry, applyBlockChanges } from './plan.js';
import { StyledRenderer } from './renderer.js';
import { exportTurntableGif } from './gif.js';
import { CARD_W, CARD_H, FACTS, DEFAULT_FACTS, RATINGS, socketsFor, computeStats, renderShipStill, drawCard } from './card.js';
import { planCost } from './costs.js';

const $ = (id) => document.getElementById(id);
const canvas = $('view');
const styled = new StyledRenderer(canvas);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 1000);
camera.position.set(30, 20, 30);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;

let mesh = null;
let blocks = null;
let fileName = 'ship';
let sourceText = null;      // the loaded file, for writing balanced blocks back into it
let originalBlocks = null;  // as loaded, for Revert
let spinning = false;
let spinAngle = 0;

// ---------- settings -> uniforms ----------
function hexToVec(hex) {
  const n = parseInt(hex.slice(1), 16);
  return new THREE.Vector3(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}
function applySettings() {
  const cu = styled.compositeMaterial.uniforms;
  const gu = styled.gbufferMaterial.uniforms;
  cu.thickness.value = +$('thickness').value;
  cu.hatching.value = +$('hatching').value;
  cu.panelLines.value = +$('panelLines').value;
  cu.grain.value = +$('grain').value;
  cu.inkColor.value.copy(hexToVec($('inkColor').value));
  cu.bgAlpha.value = 0; // ship is drawn over the space backdrop in the app and over transparency in GIFs
  gu.saturation.value = +$('saturation').value;
  cu.glow.value = +$('glow').value;
  styled.glowSize = +$('glowSize').value;
  $('glowOut').textContent = (+$('glow').value).toFixed(2) + '×';
  $('glowSizeOut').textContent = $('glowSize').value + 'px';
  const a = (+$('lightAngle').value * Math.PI) / 180;
  gu.lightDir.value.set(Math.sin(a) * 0.62, 0.72, Math.cos(a) * 0.62).normalize();
  $('thicknessOut').textContent = (+$('thickness').value).toFixed(1) + 'px';
  $('gifSecondsOut').textContent = $('gifSeconds').value + 's';
  $('gifTiltOut').textContent = $('gifTilt').value + '°';
  $('gifZoomOut').textContent = (+$('gifZoom').value).toFixed(2) + '×';
}
document.querySelectorAll('#panel input, #panel select').forEach((el) => {
  if (el.id === 'file') return;
  el.addEventListener('input', () => {
    if (el.id === 'mirror' && blocks) rebuild();
    applySettings();
  });
});
applySettings();

// ---------- loading ----------
function setInfo(text) { $('info').textContent = text; }

async function loadFile(file) {
  try {
    setInfo('Loading ' + file.name + '…');
    const text = await file.text();
    blocks = parsePlan(text);
    sourceText = text;
    originalBlocks = blocks;
    balanceOnLoad();
    fileName = file.name.replace(/\.xml$/i, '');
    // Workshop files are all called design.xml / plan.xml: use the folder id if the browser gives us a path.
    if (/^(design|plan)$/i.test(fileName) && file.webkitRelativePath) {
      fileName = file.webkitRelativePath.split('/').slice(-2, -1)[0] || fileName;
    }
    $('exportName').value = /^(design|plan)$/i.test(fileName) ? 'workshop-ship' : fileName;
    rebuild();
    frameCamera();
    $('empty').style.display = 'none';
    $('exportGif').disabled = false;
    cardOnLoad();
  } catch (e) {
    console.error(e);
    setInfo('Could not load ' + file.name + ':\n' + e.message);
  }
}

function rebuild() {
  if (mesh) { scene.remove(mesh); mesh.geometry.dispose(); }
  const geo = buildGeometry(blocks, { mirror: $('mirror').checked });
  mesh = new THREE.Mesh(geo, styled.gbufferMaterial);
  scene.add(mesh);
  const bb = geo.boundingBox;
  const s = new THREE.Vector3(); bb.getSize(s);
  setInfo(`${fileName}\n${blocks.length.toLocaleString()} blocks\n` +
    `${s.x.toFixed(1)} × ${s.y.toFixed(1)} × ${s.z.toFixed(1)} m`);
}

function frameCamera() {
  const sph = mesh.geometry.boundingSphere;
  const aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight);
  const halfV = THREE.MathUtils.degToRad(camera.fov / 2);
  const fit = Math.atan(Math.min(Math.tan(halfV), Math.tan(halfV) * aspect)); // fit the narrower side
  const dist = sph.radius / Math.sin(fit) * 1.05;
  const tilt = THREE.MathUtils.degToRad(+$('gifTilt').value);
  const a = THREE.MathUtils.degToRad(35);
  controls.target.copy(sph.center);
  camera.position.set(
    sph.center.x + dist * Math.cos(tilt) * Math.sin(a),
    sph.center.y + dist * Math.sin(tilt),
    sph.center.z + dist * Math.cos(tilt) * Math.cos(a),
  );
  camera.near = Math.max(dist / 200, 0.01);
  camera.far = dist * 6;
  camera.updateProjectionMatrix();
  controls.update();
}

$('file').addEventListener('change', (e) => e.target.files[0] && loadFile(e.target.files[0]));
let dragDepth = 0;
window.addEventListener('dragenter', (e) => { e.preventDefault(); dragDepth++; document.body.classList.add('dragging'); });
window.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; document.body.classList.remove('dragging'); } });
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault(); dragDepth = 0; document.body.classList.remove('dragging');
  const f = e.dataTransfer.files[0];
  if (f) loadFile(f);
});

// ---------- preview spin (same camera path as the GIF) ----------
$('previewSpin').addEventListener('click', () => {
  if (!mesh) return;
  spinning = !spinning;
  $('previewSpin').textContent = spinning ? 'Stop spin' : 'Preview spin';
  controls.enabled = !spinning;
  if (!spinning) frameCamera();
});
canvas.addEventListener('pointerdown', () => { if (spinning) $('previewSpin').click(); });

function turntableCamera(cam, angle, aspect = 1) {
  const sph = mesh.geometry.boundingSphere;
  const tilt = THREE.MathUtils.degToRad(+$('gifTilt').value);
  const zoom = +$('gifZoom').value;
  const halfFov = THREE.MathUtils.degToRad(cam.fov / 2);
  const fit = Math.min(Math.tan(halfFov), Math.tan(halfFov) * aspect);
  const dist = (sph.radius / Math.sin(Math.atan(fit))) * 1.02 / zoom;
  cam.position.set(
    sph.center.x + dist * Math.cos(tilt) * Math.sin(angle),
    sph.center.y + dist * Math.sin(tilt),
    sph.center.z + dist * Math.cos(tilt) * Math.cos(angle),
  );
  cam.lookAt(sph.center);
  cam.near = Math.max(dist - sph.radius * 1.5, dist / 200, 0.01);
  cam.far = dist + sph.radius * 1.5;
  cam.updateProjectionMatrix();
}

// ---------- space backdrop (app only; GIFs are transparent) ----------
function paintSpace() {
  const stage = $('stage');
  const w = stage.clientWidth, h = stage.clientHeight;
  if (!w || !h) return;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  let seed = 1337;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.fillStyle = '#03060b';
  g.fillRect(0, 0, w, h);
  // nebula clouds
  const nebula = [[0.72, 0.28, 'rgba(50,110,170,0.30)'], [0.18, 0.78, 'rgba(120,50,140,0.22)'], [0.45, 0.55, 'rgba(30,80,120,0.16)'], [0.9, 0.85, 'rgba(160,80,40,0.12)']];
  for (const [x, y, col] of nebula) {
    const r = Math.max(w, h) * (0.35 + rnd() * 0.25);
    const grad = g.createRadialGradient(x * w, y * h, 0, x * w, y * h, r);
    grad.addColorStop(0, col);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
  }
  // stars
  const count = Math.floor((w * h) / 900);
  for (let i = 0; i < count; i++) {
    const x = rnd() * w, y = rnd() * h, m = rnd();
    const size = m > 0.985 ? 1.6 : m > 0.9 ? 1.1 : 0.6;
    const tint = rnd();
    g.fillStyle = tint > 0.85 ? `rgba(255,220,180,${0.4 + m * 0.6})` : tint > 0.7 ? `rgba(180,220,255,${0.4 + m * 0.6})` : `rgba(255,255,255,${0.25 + m * 0.6})`;
    g.beginPath(); g.arc(x, y, size, 0, Math.PI * 2); g.fill();
    if (m > 0.993) { // a few bright stars with glow
      const glow = g.createRadialGradient(x, y, 0, x, y, 6);
      glow.addColorStop(0, 'rgba(200,230,255,0.5)'); glow.addColorStop(1, 'rgba(200,230,255,0)');
      g.fillStyle = glow; g.fillRect(x - 6, y - 6, 12, 12);
    }
  }
  stage.style.background = `url(${c.toDataURL()}) center / cover no-repeat, #03060b`;
}
paintSpace();
let spaceTimer;
window.addEventListener('resize', () => { clearTimeout(spaceTimer); spaceTimer = setTimeout(paintSpace, 200); });

// ---------- render loop ----------
let last = performance.now();
function frame(now) {
  const dt = (now - last) / 1000; last = now;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const pr = Math.min(window.devicePixelRatio || 1, 2);
  const W = Math.floor(w * pr), H = Math.floor(h * pr);
  if (canvas.width !== W || canvas.height !== H) styled.renderer.setPixelRatio(pr), styled.renderer.setSize(w, h, false);
  camera.aspect = w / h;
  if (mesh) {
    if (spinning) {
      spinAngle += (dt / +$('gifSeconds').value) * Math.PI * 2;
      turntableCamera(camera, spinAngle + THREE.MathUtils.degToRad(35), w / h);
    } else {
      camera.updateProjectionMatrix();
      controls.update();
    }
    styled.render(scene, camera, styled.renderer.domElement.width, styled.renderer.domElement.height, null, pr);
  } else {
    styled.renderer.setRenderTarget(null);
    styled.renderer.clear();
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------- GIF export ----------
$('exportGif').addEventListener('click', async () => {
  if (!mesh) return;
  const btn = $('exportGif');
  const bar = $('progress');
  btn.disabled = true;
  bar.hidden = false;
  const setP = (p, label) => { bar.firstElementChild.style.width = (p * 100).toFixed(1) + '%'; btn.textContent = label; };
  try {
    const bytes = await exportTurntableGif({
      styled, scene,
      size: +$('gifSize').value,
      frames: +$('gifFrames').value,
      seconds: +$('gifSeconds').value,
      transparent: true,
      placeCamera: (cam, angle) => turntableCamera(cam, angle + THREE.MathUtils.degToRad(35), 1),
      onProgress: setP,
    });
    const url = URL.createObjectURL(new Blob([bytes], { type: 'image/gif' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = ($('exportName').value.trim().replace(/[\\/:*?"<>|]+/g, '_') || 'ship') + '-360.gif';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  } catch (e) {
    console.error(e);
    alert('GIF export failed: ' + e.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Export 360° GIF';
    bar.hidden = true;
  }
});

// ---------- balance frames ----------
let balChanges = [];        // changes applied to the loaded file so far
let balWorker = null;
const TIER_NAMES = ['Iron', 'Titanium', 'Naonite', 'Trinium', 'Xanion', 'Ogonite', 'Avorion'];
function balanceProtect() {
  const p = $('balProtect').value;
  return p === 'auto' ? (+$('balTier').value >= 2 ? 'shield' : 'integrity') : p;
}
function balanceControls() {
  $('balShieldWrap').style.visibility = balanceProtect() === 'shield' ? 'visible' : 'hidden';
  // Trinium and up: shields come first (half the hull) unless picked otherwise
  if (!$('balShield').dataset.touched) $('balShield').value = +$('balTier').value >= 3 ? '0.5' : '0.3';
}
['balTier', 'balProtect'].forEach((id) => $(id).addEventListener('change', balanceControls));
$('balShield').addEventListener('change', () => { $('balShield').dataset.touched = '1'; });
balanceControls();
function balanceOnLoad() {
  balChanges = [];
  balSuffix = 'balanced';
  $('balRun').disabled = false;
  $('balDownload').disabled = true;
  $('balRevert').disabled = true;
  $('balResult').hidden = true;
}
function showBalance(r) {
  const row = (label, a, b, digits, unit = '') => {
    const cls = b > a * 1.001 ? 'up' : b < a * 0.999 ? 'down' : '';
    return `<tr><th>${label}</th><td>${a.toFixed(digits)}</td><td>→</td><td class="${cls}">${b.toFixed(digits)}${unit}</td></tr>`;
  };
  const bars = (s) => RATINGS.map((x) => (s[x.key] <= 0 ? 0 : Math.max(1, Math.min(5, 1 + Math.floor(Math.log2(s[x.key] / x.base)))))).join('');
  const a = r.before, b = r.after, sockets = socketsFor(b.processing), maxSockets = [4, 5, 6, 8, 10, 12, 15][r.tier];
  const notes = [];
  if (r.lowered) notes.push(`<p>${r.lowered} blocks moved to ${TIER_NAMES[r.tier]} or below` +
    (r.toFrame ? ` · ${r.toFrame} it can't build became framework` : '') + '</p>');
  if (r.above) notes.push(`<p class="bad">${r.above} blocks ${TIER_NAMES[r.tier]} can't build are left as they were. Tick "Lower every block to this Knowledge" to move them down.</p>`);
  notes.push(`<p>Bars ${bars(a)} → ${bars(b)} · ${r.changes.length} blocks changed · ${r.slots} slots</p>`);
  notes.push(`<p class="${sockets > maxSockets ? 'bad' : ''}">Slots ${sockets} (${TIER_NAMES[r.tier]} allows ${maxSockets}) · processing ${Math.round(b.processing)}</p>`);
  if (r.tooBig) notes.push(`<p class="bad">Too big for ${TIER_NAMES[r.tier]}: the blocks it can't change already need ${socketsFor(r.fixedProc)} slots, so it balanced without the slot limit</p>`);
  if (r.protect === 'integrity') notes.push(`<p class="${b.uncovered ? 'bad' : ''}">${b.uncovered ? b.uncovered + ' blocks outside integrity fields' : 'Every block inside an integrity field'}</p>`);
  else notes.push(`<p class="${b.shieldShare < r.shieldShare ? 'bad' : ''}">Shields ${Math.round(100 * b.shieldShare)}% of hull (aim ${Math.round(100 * r.shieldShare)}%)</p>`);
  if (b.spare <= 0) notes.push('<p class="bad">Not enough power to run every engine and thruster</p>');
  const brakeAim = Math.max(12, 1.5 * b.acceleration);
  if (b.braking < brakeAim * 0.995) notes.push(`<p class="bad">Braking ${b.braking.toFixed(1)} m/s² is short of ${brakeAim.toFixed(1)} (12, and 1.5 × speed). ` +
    `This figure comes only from inertia dampeners; thrusters add brake thrust on top but don't raise it. ${$('balSystems').checked ? 'Not enough slots to fit more dampeners.' : 'Tick "Also rebalance existing system blocks" so it can turn more blocks into dampeners.'}</p>`);
  if (!r.slots && !r.lowered) notes.push('<p class="bad">No framework blocks to balance. Tick "Also rebalance existing system blocks" to re-tune a finished ship.</p>');
  $('balResult').innerHTML = '<table>' +
    row('Speed', a.acceleration, b.acceleration, 1, ' m/s²') + row('Turning', a.turning, b.turning, 0, ' °/s²') +
    row('Braking', a.braking, b.braking, 1, ' m/s²') + row('Power', a.powerDensity, b.powerDensity, 2, ' GW/kt') +
    row('Armour', a.toughness, b.toughness, 1, ' HP/m³') + '</table>' + notes.join('');
  $('balResult').hidden = false;
}
let balSuffix = 'balanced';
$('balRun').addEventListener('click', () => {
  if (!blocks) return;
  if (balWorker) { balWorker.terminate(); balWorker = null; }
  const btn = $('balRun'), bar = $('balProgress');
  btn.disabled = true; btn.textContent = 'Balancing…'; bar.hidden = false;
  bar.firstElementChild.style.width = '0%';
  balWorker = new Worker(new URL('./balance.worker.js', import.meta.url), { type: 'module' });
  const done = () => { btn.disabled = false; btn.textContent = 'Balance'; bar.hidden = true; balWorker?.terminate(); balWorker = null; };
  balWorker.onmessage = (e) => {
    if (e.data.progress !== undefined) { bar.firstElementChild.style.width = (e.data.progress * 100).toFixed(1) + '%'; return; }
    if (e.data.error) { done(); alert('Balancing failed: ' + e.data.error); return; }
    const r = e.data.result;
    blocks = blocks.map((b) => ({ ...b }));
    for (const c of r.changes) { Object.assign(blocks[c.i], { index: c.index, material: c.material }); if (c.look) Object.assign(blocks[c.i], { look: c.look, up: c.up }); }
    // keep one entry per block, latest wins, so repeated runs write the final state
    const byBlock = new Map(balChanges.map((c) => [c.i, c]));
    for (const c of r.changes) byBlock.set(c.i, c);
    balChanges = [...byBlock.values()];
    rebuild();
    cardOnLoad();
    showBalance(r);
    if (r.lowered) balSuffix = 'lowtech';
    $('balDownload').disabled = !balChanges.length;
    $('balRevert').disabled = !balChanges.length;
    done();
  };
  balWorker.onerror = (e) => {
    done();
    // a worker that fails to load has no message: usually the site was updated since this page was opened, and the
    // old build's worker file is gone
    if (e.message) alert('Balancing failed: ' + e.message);
    else if (confirm("Couldn't load the balancer. The site was probably updated since this page was opened. Reload now? (Download any changes first.)")) location.reload();
  };
  balWorker.postMessage({
    blocks: blocks.map(({ lx, ly, lz, ux, uy, uz, index, material, look, up }) => ({ lx, ly, lz, ux, uy, uz, index, material, look, up })),
    options: { tier: +$('balTier').value, effort: +$('balEffort').value, protect: balanceProtect(), shieldShare: +$('balShield').value,
      systems: $('balSystems').checked, lower: $('balLower').checked },
  });
});
$('balRevert').addEventListener('click', () => {
  blocks = originalBlocks;
  balChanges = [];
  balSuffix = 'balanced';
  rebuild(); cardOnLoad();
  $('balResult').hidden = true; $('balDownload').disabled = true; $('balRevert').disabled = true;
});
$('balDownload').addEventListener('click', () => {
  const xml = applyBlockChanges(sourceText, balChanges);
  const url = URL.createObjectURL(new Blob([xml], { type: 'application/xml' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = (fileName.replace(/[\/:*?"<>|]+/g, '_') || 'ship') + '-' + balSuffix + '.xml';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
});

// handy for debugging
window.__viewer = { loadText: (t, name = 'ship') => loadFile(new File([t], name + '.xml')), styled, scene, camera, get mesh() { return mesh; } };

// ---------- comic info card ----------
let cardStats = null;
const numberOf = (s) => { const n = parseFloat(String(s).replace(/[^\d.]/g, '')); return Number.isFinite(n) ? n : 0; };

// Which key-stat figures to show: one checkbox per figure, defaults ticked
$('cardFacts').innerHTML = Object.entries(FACTS).map(([key, f]) =>
  `<label class="check"><input type="checkbox" data-fact="${key}" ${DEFAULT_FACTS.includes(key) ? 'checked' : ''} /> ${f.label[0] + f.label.slice(1).toLowerCase()}</label>`).join('');
$('cardFacts').addEventListener('change', (e) => {
  // keep at most 6 ticked: untick the one just ticked if over the limit
  const ticked = [...$('cardFacts').querySelectorAll('input:checked')];
  if (ticked.length > 6 && e.target.checked) e.target.checked = false;
  scheduleCard();
});

function cardOnLoad() {
  cardStats = computeStats(blocks);
  const cost = planCost(blocks);
  const fmtN = (n) => Math.round(n).toLocaleString('en-US');
  $('cardCredits').value = fmtN(cost.credits);
  $('cardName').value = /^(design|plan)$/i.test(fileName) ? '' : fileName.replace(/[-_]+/g, ' ');
  // one resource field per material the ship is built from
  $('cardRes').innerHTML = cardStats.materials.map((m) =>
    `<label><span class="chip" style="background:${m.color}"></span>${m.name}
      <input type="text" inputmode="numeric" data-mat="${m.index}" value="${fmtN(cost.resources[m.index])}" /></label>`).join('');
  $('cardRes').querySelectorAll('input').forEach((el) => el.addEventListener('input', scheduleCard));
  $('cardPreview').disabled = false;
  $('cardExport').disabled = false;
  scheduleCard();
}

function cardData() {
  const resources = {};
  $('cardRes').querySelectorAll('input').forEach((el) => { resources[el.dataset.mat] = numberOf(el.value); });
  return {
    stats: cardStats,
    name: $('cardName').value.trim(),
    subtitle: $('cardSubtitle').value.trim(),
    tagline: $('cardTagline').value.trim(),
    credits: numberOf($('cardCredits').value),
    resources,
    accent: $('cardAccent').value,
    highlight: $('cardHighlight').value,
    cardBg: $('cardBg').value,
    shipScale: +$('cardZoom').value,
    shipTilt: THREE.MathUtils.degToRad(+$('cardDiag').value),
    offsetX: +$('cardOffX').value,
    offsetY: +$('cardOffY').value,
    flip: $('cardFlip').checked,
    popOut: $('cardPopOut').checked,
    backdrop: $('cardBackdrop').value,
    halftone: $('cardHalftone').checked,
    slanted: $('cardSlanted').checked,
    show: {
      cost: $('cardShowCost').checked,
      stats: $('cardShowStats').checked,
      ratings: $('cardShowRatings').checked,
      tagline: $('cardShowTagline').checked,
    },
    facts: [...$('cardFacts').querySelectorAll('input:checked')].map((el) => el.dataset.fact),
  };
}

function cardCamera(cam) {
  const sph = mesh.geometry.boundingSphere;
  const tilt = THREE.MathUtils.degToRad(+$('cardTilt').value);
  const angle = THREE.MathUtils.degToRad(+$('cardAngle').value);
  const halfFov = THREE.MathUtils.degToRad(cam.fov / 2);
  const dist = sph.radius / Math.sin(halfFov); // framing only; on-card size is fitted from the ship's outline
  cam.position.set(
    sph.center.x + dist * Math.cos(tilt) * Math.sin(angle),
    sph.center.y + dist * Math.sin(tilt),
    sph.center.z + dist * Math.cos(tilt) * Math.cos(angle),
  );
  cam.lookAt(sph.center);
  cam.near = Math.max(dist - sph.radius * 1.5, dist / 200, 0.01);
  cam.far = dist + sph.radius * 1.5;
  cam.updateProjectionMatrix();
}

// Render the card at `scale` × 630×389 into the given canvas.
function paintCard(target, scale) {
  if (!mesh) return;
  target.width = CARD_W * scale;
  target.height = CARD_H * scale;
  const ctx = target.getContext('2d');
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.imageSmoothingQuality = 'high';
  const ship = renderShipStill(styled, scene, cardCamera, Math.round(420 * scale), 2);
  drawCard(ctx, { ...cardData(), ship });
}

let cardTimer = 0;
function scheduleCard() {
  if ($('cardOverlay').hidden || !mesh) return;
  clearTimeout(cardTimer);
  cardTimer = setTimeout(() => paintCard($('cardCanvas'), 2), 60);
}

const cardOutputs = {
  cardAngle: (v) => v + '°', cardTilt: (v) => v + '°', cardZoom: (v) => (+v).toFixed(2) + '×',
  cardDiag: (v) => v + '°', cardOffX: (v) => (v > 0 ? '+' : '') + v, cardOffY: (v) => (v > 0 ? '+' : '') + v,
};
function updateCardOutputs() { for (const [id, f] of Object.entries(cardOutputs)) $(id + 'Out').textContent = f($(id).value); }
updateCardOutputs();
// any change in the panel (card options, ink, glow, …) refreshes the open preview
document.querySelectorAll('#panel input, #panel select').forEach((el) => {
  el.addEventListener('input', () => { updateCardOutputs(); scheduleCard(); });
  el.addEventListener('change', scheduleCard);
});

$('cardPreview').addEventListener('click', () => {
  const ov = $('cardOverlay');
  ov.hidden = !ov.hidden;
  $('cardPreview').textContent = ov.hidden ? 'Preview card' : 'Close preview';
  scheduleCard();
});
$('cardOverlay').addEventListener('click', (e) => { if (e.target === $('cardOverlay')) $('cardPreview').click(); });

$('cardExport').addEventListener('click', () => {
  const out = document.createElement('canvas');
  paintCard(out, 1); // exactly 630 × 389
  out.toBlob((blob) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const base = ($('cardName').value.trim() || $('exportName').value.trim() || 'ship').replace(/[\/:*?"<>|]+/g, '_');
    a.download = `${base}-card.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }, 'image/png');
});

// ---------- design preview links ----------
// ?ship=/path/to/ship.xml loads a plan served by this site (same-origin .xml paths only);
// add &views=1 for a four-angle contact sheet (front 3/4, rear 3/4, side, top) to check a design's shape.
async function showViews() {
  for (let i = 0; i < 40 && !styled.gbuffer; i++) await new Promise((r) => setTimeout(r, 50));
  const S = 480, sph = mesh.geometry.boundingSphere;
  const rt = new THREE.WebGLRenderTarget(S, S, { type: THREE.UnsignedByteType });
  const cam = new THREE.PerspectiveCamera(35, 1, 0.1, 1000);
  const sheet = document.createElement('canvas');
  sheet.width = sheet.height = S * 2;
  const g = sheet.getContext('2d');
  g.fillStyle = '#0a1220'; g.fillRect(0, 0, S * 2, S * 2);
  const views = [[38, 24, 'front 3/4'], [150, 28, 'rear 3/4'], [-90, 4, 'side'], [180, 75, 'top']];
  views.forEach(([a, t, label], i) => {
    const ang = THREE.MathUtils.degToRad(a), tilt = THREE.MathUtils.degToRad(t);
    const d = (sph.radius / Math.sin(THREE.MathUtils.degToRad(17.5))) * 0.95;
    cam.position.set(sph.center.x + d * Math.cos(tilt) * Math.sin(ang), sph.center.y + d * Math.sin(tilt), sph.center.z + d * Math.cos(tilt) * Math.cos(ang));
    cam.lookAt(sph.center); cam.near = d / 200; cam.far = d * 4; cam.updateProjectionMatrix();
    styled.render(scene, cam, S, S, rt, 1);
    const buf = new Uint8Array(S * S * 4);
    styled.renderer.readRenderTargetPixels(rt, 0, 0, S, S, buf);
    const img = g.createImageData(S, S);
    for (let y = 0; y < S; y++) img.data.set(buf.subarray((S - 1 - y) * S * 4, (S - y) * S * 4), y * S * 4);
    const c = document.createElement('canvas'); c.width = c.height = S; c.getContext('2d').putImageData(img, 0, 0);
    g.drawImage(c, (i % 2) * S, Math.floor(i / 2) * S);
    g.fillStyle = '#7f9bb0'; g.font = '14px sans-serif'; g.fillText(label, (i % 2) * S + 10, Math.floor(i / 2) * S + 22);
  });
  rt.dispose(); styled.renderer.setRenderTarget(null);
  sheet.id = 'viewSheet';
  sheet.title = 'Click to close';
  Object.assign(sheet.style, { position: 'fixed', inset: '0', margin: 'auto', maxWidth: '96vw', maxHeight: '96vh', zIndex: 20, cursor: 'pointer', boxShadow: '0 0 0 1px #2b4a5e' });
  sheet.addEventListener('click', () => sheet.remove());
  document.getElementById('viewSheet')?.remove();
  document.body.appendChild(sheet);
}
{
  const qs = new URLSearchParams(location.search);
  const path = qs.get('ship');
  if (path && /^\/[\w\-./]+\.xml$/i.test(path) && !path.includes('..')) {
    fetch(path).then((r) => r.text()).then((t) => loadFile(new File([t], path.split('/').pop())))
      .then(() => { if (qs.get('views')) showViews(); });
  }
}
