#!/usr/bin/env node
// Verifies ship plans against the real Avorion engine.
//
//   node tools/probe/probe.mjs Name=path/to/ship.xml [Name2=path2.xml ...] [--json out.json]
//
// It starts a throwaway, local-only AvorionServer (its own galaxy under tools/probe/.work, never your
// save games) with a tiny server-side mod that, for each plan:
//   - asks the engine for BlockPlan cost (getMoneyValue / getResourceValue) and stats (getStats)
//   - spawns the ship in a fresh empty sector and reads what only a live ship knows:
//     energy required/produced (EnergySystem), minimum crew (entity.minCrew) and quarters capacity
//     (entity.maxCrewSize)
// then stops the server and prints a table. Set AVORION_PATH if the game isn't in the default Steam folder.
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { shipStats } from '../../src/shipstats.js';

const here = dirname(fileURLToPath(import.meta.url));
const work = join(here, '.work');
const AVORION = process.env.AVORION_PATH || 'C:/Program Files (x86)/Steam/steamapps/common/Avorion';
const SERVER = join(AVORION, 'bin', process.platform === 'win32' ? 'AvorionServer.exe' : 'AvorionServer');
const PORT = 27150; // own ports, so it never clashes with a real server on 27000

const args = process.argv.slice(2);
const jsonOut = args.includes('--json') ? args[args.indexOf('--json') + 1] : null;
const ships = args.filter((a, i) => a.includes('=') && args[i - 1] !== '--json').map((a) => {
  const k = a.indexOf('=');
  return { name: a.slice(0, k), file: resolve(a.slice(k + 1)) };
});
if (!ships.length) {
  console.error('usage: node tools/probe/probe.mjs Name=ship.xml [Name2=ship2.xml ...] [--json out.json]');
  process.exit(1);
}
if (!existsSync(SERVER)) { console.error('AvorionServer not found at ' + SERVER + ' (set AVORION_PATH)'); process.exit(1); }

// the main hull plan of a file: craft_design files hold turret plans first, the hull plan last
const mainPlan = (xml) => { const e = xml.lastIndexOf('</plan>'); return xml.slice(xml.lastIndexOf('<plan', e), e + 7); };
const plans = ships.map((s) => ({ ...s, xml: mainPlan(readFileSync(s.file, 'utf8')) }));
// Engines and thrusters only draw power while flying, which a freshly spawned ship never does, so the
// in-flight figure adds the model's flight draw (src/shipstats.js FLIGHT_DRAW) to the engine's at-rest figure.
const flightDraw = Object.fromEntries(plans.map((p) => {
  const blocks = [...p.xml.matchAll(/<block ([^>]*)\/>/g)].map((m) => { const o = {}; for (const a of m[1].matchAll(/(\w+)="([^"]*)"/g)) o[a[1]] = a[2];
    return { lx: +o.lx, ly: +o.ly, lz: +o.lz, ux: +o.ux, uy: +o.uy, uz: +o.uz, index: +o.index, material: +o.material, look: +o.look }; });
  return [p.name, shipStats(blocks).energyFlight];
}));
const shipTable = plans.map((p) => `  {"${p.name}", [=====[${p.xml}]=====]},`).join('\n');

// --- code run inside a freshly created sector: spawn each ship and read live-entity figures
const sectorCode = `
local pr_ships = {
${shipTable}
}
function init()
  local x, y = Sector():getCoordinates()
  local faction = Galaxy():getNearestFaction(x, y)
  for i, s in ipairs(pr_ships) do
    local ok, err = pcall(function()
      local plan = LoadPlanFromString(s[2])
      local pos = MatrixLookUpPosition(vec3(0, 0, 1), vec3(0, 1, 0), vec3(i * 1500, 0, 5000))
      local ship = Sector():createShip(faction, s[1], plan, pos)
      local es = EnergySystem(ship)
      local c = ship.minCrew
      print(string.format("PROBE|live|%s|%.6g|%.6g|%d|%d|%d|%d", s[1], es.requiredEnergy, es.productionRate,
        c.size or 0, c.engineers or 0, c.mechanics or 0, ship.maxCrewSize or 0))
    end)
    if not ok then print("PROBE|error|" .. s[1] .. "|" .. tostring(err)) end
  end
  print("PROBE_DONE")
end
`;
const sx = -400 + Math.floor(Math.random() * 800), sy = -490 + Math.floor(Math.random() * 40);
const lua = `
-- Probe (appended to data/scripts/server/server.lua by tools/probe/probe.mjs)
local pr_ships = {
${shipTable}
}
local pr_fields = {"mass","durability","thrust","yaw","pitch","roll","inertiaDampening","energyYield","shield","processingPower","cargoHold"}
local pr_done = false
local function pr_run()
  if pr_done then return end
  pr_done = true
  for _, s in ipairs(pr_ships) do
    local ok, err = pcall(function()
      local plan = LoadPlanFromString(s[2])
      local res = {plan:getResourceValue()}
      local st = plan:getStats()
      local parts = {}
      for i, f in ipairs(pr_fields) do parts[i] = string.format("%.6g", st[f]) end
      print(string.format("PROBE|plan|%s|%.0f|%.0f|%.0f|%.0f|%.0f|%.0f|%.0f|%.0f|%d|%s", s[1], plan:getMoneyValue(),
        res[1] or 0, res[2] or 0, res[3] or 0, res[4] or 0, res[5] or 0, res[6] or 0, res[7] or 0, plan.numBlocks, table.concat(parts, "|")))
    end)
    if not ok then print("PROBE|error|" .. s[1] .. "|" .. tostring(err)) end
  end
  -- a new sector each run: the init() code only runs when a sector is first created
  local ok, err = pcall(function() Galaxy():keepOrGetSector(${sx}, ${sy}, 60, [==========[${sectorCode}]==========]) end)
  if not ok then print("PROBE|error|sector|" .. tostring(err)); print("PROBE_DONE") end
end
local pr_old = onStartUp
function onStartUp(...)
  if pr_old then pr_old(...) end
  pr_run()
end
`;

// --- write mod + galaxy config
const modDir = join(work, 'mods', 'Probe');
mkdirSync(join(modDir, 'data', 'scripts', 'server'), { recursive: true });
writeFileSync(join(modDir, 'data', 'scripts', 'server', 'server.lua'), lua);
writeFileSync(join(modDir, 'modinfo.lua'), `meta = { id = "ShipProbe", name = "ShipProbe", title = "ShipProbe", description = "Avorion Build Viewer probe", authors = {"viewer"}, version = "1.0.0",
  dependencies = { {id = "Avorion", min = "2.0", max = "*"} }, serverSideOnly = true, clientSideOnly = false, saveGameAltering = false, contact = "" }
`);
const galaxy = join(work, 'galaxies', 'probe');
mkdirSync(galaxy, { recursive: true });
writeFileSync(join(galaxy, 'modconfig.lua'), `modLocation = ""\nforceEnabling = false\nmods = {\n    {path = "${modDir.replace(/\\/g, '/')}"},\n}\nallowed = {}\n`);
rmSync(join(galaxy, 'commands.txt'), { force: true });

// --- run the server until the probe reports, then stop it cleanly
const out = [];
const srv = spawn(SERVER, ['--datapath', join(work, 'galaxies'), '--galaxy-name', 'probe', '--port', String(PORT),
  '--query-port', String(PORT + 3), '--steam-query-port', String(PORT + 20), '--steam-master-port', String(PORT + 21),
  '--multiplayer', 'false', '--listed', 'false', '--use-steam-networking', 'false', '--send-crash-reports', 'false'],
  { cwd: AVORION, stdio: ['ignore', 'pipe', 'pipe'] });
srv.stdout.on('data', (d) => out.push(d.toString()));
srv.stderr.on('data', (d) => out.push(d.toString()));
const started = Date.now();
await new Promise((res) => {
  const t = setInterval(() => {
    const text = out.join('');
    if (text.includes('PROBE_DONE') || Date.now() - started > 300000 || srv.exitCode !== null) { clearInterval(t); res(); }
  }, 500);
});
writeFileSync(join(galaxy, 'commands.txt'), '/stop\n');
await new Promise((res) => { const t = setTimeout(() => { try { srv.kill(); } catch {} res(); }, 30000); srv.on('exit', () => { clearTimeout(t); res(); }); });

// --- parse and report
const text = out.join('');
const result = {};
for (const line of text.split(/\r?\n/)) {
  const p = line.split('|');
  if (p[0] !== 'PROBE') continue;
  const r = (result[p[2]] ??= { name: p[2] });
  if (p[1] === 'plan') {
    const n = p.slice(3).map(Number);
    Object.assign(r, { credits: n[0], resources: n.slice(1, 8), blocks: n[8], mass: n[9], hull: n[10], thrust: n[11], yaw: n[12], pitch: n[13], roll: n[14],
      inertiaDampening: n[15], energyYield: n[16], shield: n[17], processing: n[18], cargo: n[19] });
  } else if (p[1] === 'live') {
    const n = p.slice(3).map(Number);
    Object.assign(r, { energyRequired: n[0], energyProduced: n[1], crewMin: n[2], engineers: n[3], mechanics: n[4], crewCapacity: n[5] });
  } else if (p[1] === 'error') r.error = p.slice(3).join('|');
}
if (!text.includes('PROBE_DONE')) console.error('warning: probe did not finish; server output tail:\n' + text.slice(-1500));
const MAT = ['iron', 'titanium', 'naonite', 'trinium', 'xanion', 'ogonite', 'avorion'];
for (const s of ships) {
  const r = result[s.name];
  if (!r) { console.log(`${s.name}: no result`); continue; }
  if (r.error) console.log(`${s.name}: ERROR ${r.error}`);
  const res = (r.resources || []).map((v, i) => (v ? `${v.toLocaleString('en-US')} ${MAT[i]}` : null)).filter(Boolean).join(', ');
  r.energyInFlight = r.energyRequired + (flightDraw[s.name] || 0);
  const spare = (r.energyProduced - r.energyInFlight) / 1e9;
  console.log(`${s.name}`);
  console.log(`  cost     ${r.credits?.toLocaleString('en-US')} credits, ${res}`);
  console.log(`  hull     ${Math.round(r.hull)} HP, shield ${Math.round(r.shield)}, mass ${(r.mass / 1000).toFixed(1)} kt, processing ${Math.round(r.processing)}, cargo ${Math.round(r.cargo)}`);
  console.log(`  motion   accel ${(r.thrust / (r.mass * 1000)).toFixed(2)} m/s2, braking ${(r.inertiaDampening / (r.mass * 1000)).toFixed(2)} m/s2`);
  console.log(`  power    needs ${(r.energyInFlight / 1e9).toFixed(2)} GW in flight (${(r.energyRequired / 1e9).toFixed(2)} at rest, from the engine) of ${(r.energyProduced / 1e9).toFixed(2)} GW, spare ${spare.toFixed(2)} GW${spare < 0 ? '  <-- NOT ENOUGH POWER' : ''}`);
  console.log(`  crew     needs ${r.crewMin} (${r.engineers} engineers, ${r.mechanics} mechanics), quarters hold ${r.crewCapacity}, ${r.crewCapacity - r.crewMin} berths free for gunners${r.crewCapacity < r.crewMin ? '  <-- NOT ENOUGH QUARTERS' : ''}`);
}
if (jsonOut) writeFileSync(jsonOut, JSON.stringify(Object.values(result), null, 2));
