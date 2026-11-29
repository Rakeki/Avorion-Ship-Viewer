---
name: avorion-ship-design
description: Design, generate, re-tune or fix an Avorion ship (or station) as a plan XML that loads in game, within a credit/resource budget and material tier, using this repo's measured cost, stats, power and crew models and the real game engine to verify. Use when the user asks for a new ship design, a variant, a redesign, or reports an in-game problem with one of the generated ships (over budget, out of power, can't turn, not enough crew quarters, looks wrong).
---

# Avorion ship design

Ships are built in code (`designs/<name>.mjs`), tuned against measured models (`designs/lib/tuner.mjs`), checked
by eye in the viewer, verified in the real game engine (`tools/probe/probe.mjs`), then copied to the game's ships
folder. Everything below was measured from the Avorion 2.5 engine; don't re-derive it.

## Workflow

1. **Pin down the brief.** Budget (credits + each resource), which materials are allowed, role (combat by default),
   and any look the user wants. If the user hasn't said, default to a balanced combat ship and say so.
2. **Write the silhouette** in `designs/<name>.mjs` with `makeBuilder()` from `designs/lib/geometry.mjs`
   (copy the structure of `designs/warden.mjs`). Export `build<Name>(params)` returning blocks, or `null` when the
   params don't fit. Only *hidden internals*, overall scale `s`, armour thickness and pod sizes may be parameters;
   the outline must be fixed so the tuner can't make it ugly.
   Paint accent bands onto the structure with `banded()` and put running lights/windows behind
   `if (p.detail >= 0.5)` with `makeLights()` (both in `designs/lib/skin.mjs`; see the worked examples).
3. **Write the tuner config** `designs/build-<name>.mjs` (copy `designs/build-warden.mjs`): budget, bounds, rules.
   Run `node designs/build-<name>.mjs`. It writes `designs/<Name>.xml` and prints cost, power, crew and motion.
4. **Look at it.** Start the dev server (`preview_start` with config `viewer`, port 5173) and open
   `http://localhost:5173/?ship=/designs/<Name>.xml&views=1`: a four-angle contact sheet (front 3/4, rear 3/4,
   side, top). Fix anything on the "Looks" list below, re-run the tuner, look again. Don't ship without looking.
5. **Verify in the engine:** `node tools/probe/probe.mjs <Name>=designs/<Name>.xml` (~5 s; local-only server,
   own ports and galaxy under `tools/probe/.work`, never the user's saves). Check: cost under every budget line,
   spare power >= 3.5 GW in flight, quarters - crew need >= 30. Report the engine's numbers, not the model's.
   The probe can't tell whether a block/material pair is *buildable*; `unbuildable()` in geometry.mjs (used by the
   tuner) can. Run it on any hand-built design too.
6. **Install.** Copy to `%APPDATA%\Avorion\ships\<Name>.xml`. If the file exists, first check it is still the
   copy you put there (compare with your last version or `git show HEAD:designs/<Name>.xml`); if the user saved
   over it in game, ask before overwriting.
7. **Report** a cost-vs-budget table and the stats (hull, shield, accel, turning, braking, power used/produced/
   spare, crew need/capacity, processing), plus the caveats below that apply. Commit only when asked.

## Game facts (measured; trust these)

**Axes:** +Z forward, +Y up, X sideways. Blocks are boxes `lx..ux`; wedges use `cut` (see geometry.mjs).

**Materials:** 0 Iron, 1 Titanium, 2 Naonite, 3 Trinium, 4 Xanion, 5 Ogonite, 6 Avorion. What the game will build
(from ~120 player/workshop builds and the game's plans; enforced by `MIN_MATERIAL` / `NOT_IN_MATERIAL` in
`designs/lib/geometry.mjs`, and the tuner rejects anything else):
- **Generators need Titanium+.** Shield generator and hyperspace core need **Naonite+**; integrity field, battery and
  glass need **Titanium+**.
- **Armour (8, 104-107) exists only in Iron, Titanium, Trinium and Ogonite**: no Naonite, Xanion or Avorion armour.
- Hull, engine, thruster, directional thruster, gyro, inertia dampener, quarters, cargo, solar, framework and turret
  base all work in **Iron**. No Naonite = no shields.
- A plan file *loads* with impossible block/material pairs, and the probe happily measures them, but the game
  never *builds* them. That's how iron generators produced a ship with only the free 500 MW. When checking which
  materials a block allows, **never count our own designs as evidence** (an earlier scan did, and was wrong).

**Cost** (`src/costs.js`, within 0.02% of the engine): per block, `ceil(rate x box volume)` credits and the same for
resources of the block's own material; sloped shapes are already folded into the id's rate; solar panels also pay
for surface area. Credits are usually the binding limit, not resources. Armour is cheap in credits but heavy.

**Stats** (`src/shipstats.js`, within 0.05%): mass, hull HP, thrust, shield, energy, processing, cargo, braking are
per-m3 rates by block id and material. Engines give 2 MN/m3 in any material (titanium engines are lighter).
Titanium hull is ~40% lighter than iron for ~35% more credits. Turning torque comes only from thrusters
(gyros aren't counted in the engine's stats): omni thrusters (id 7) put out 3e7 N/m3 split across axes by face
area; directional thrusters (13) 1.25e7 N/m3 along their facing; torque = force x lever arm about the centre of
mass, so thrusters belong far from the centre (ends of the hull, nacelles). They work hidden inside the hull.

**Power** — the trap that broke earlier designs:
- At rest (engine-measured): inertia dampeners ~54 MW/m3 (!), hyperspace core 25, shields 19-23, integrity field 9.4,
  gyros ~7.5, quarters 5, thrusters ~4.5, hull 0.5 MW/m3; engines, armour, cargo, batteries need none.
- **In flight engines and thrusters draw ~68.8 / ~68.3 MW per m3** (`FLIGHT_DRAW` in shipstats.js, from the in-game
  Energy screen; not visible on a spawned ship). This dominates: each m3 of engine needs ~0.83 m3 of generator
  (75-94 MW/m3, ~600 credits/m3). Always size power for flight (`energyInFlight`), not rest.
- Every ship gets a free 0.5 GW and 20 GJ battery. **"Produced energy 500 MW" in game means no working generators.**
  Check in this order: (1) are the generators in a material the game builds (Titanium+)? If not, the game skipped
  them when the design was applied; (2) is the ship damaged (generator blocks destroyed)? (3) crew: generators need
  engineers ("Engineers keep the ship running and allow it to have better working engines, energy generators and
  other complex systems"); the user's Crew tab shows required vs assigned. Ask for the Crew tab before blaming crew;
  the probe's spawned ships come crewed and with every block, so they always produce.
- The in-game per-system "Req. energy" for engines/thrusters changes with activity (the same design showed engines
  at 1.06 GW in one screenshot and 207 MW in another), so `FLIGHT_DRAW` is a busy-flight figure, i.e. conservative.
- Keep >= 3.5 GW spare in flight for turrets (the tuner's default).

**Crew:** base capacity 4 + 0.525 per m3 of crew quarters. The hull's own need (engineers + mechanics) is small
(3-7 for ~1000 m3 ships; the probe reports the real figure). Turrets add gunners:
`1 + floor(dps/1400) + min(4, floor(dps/100))` each, so 1-4 per turret in early space. Turret slots come mostly
from Turret Control Subsystem upgrades, not the hull. The tuner keeps 30 berths free for gunners.

## Tuner rules (designs/lib/tuner.mjs `DEFAULT_RULES`)

Score: log(hull + 2 x shield) + speed and turning with diminishing returns past ~10 m/s2 / ~120 deg/s2 + processing +
spare power + braking. Soft minimums: accel 7, turning 60, braking 3, spare power 3.5 GW, gunner berths 30.
Options: `minShieldOfHull` (e.g. 0.2 when shields are available), `minIntegrityFrac` (e.g. 0.015 without shields),
`switches` for on/off params (e.g. a material choice). Under ~100k credits, powered ships land around 600-700 m3,
2.5-4 m/s2; that's the real trade-off, say so rather than hiding it.

## Looks (user feedback; check every view)

Read `visual-guide.md` (next to this file) before writing a silhouette. It is distilled from 27 workshop ships the
user picked as good-looking and covers proportions, what counts as detail, paint ratios, lights, and a build-pass
recipe. The rules below are the user's direct feedback on our own designs.

- Fixed silhouette, systems hidden inside an armour shell; chamfered edges (edge-armour wedges on the shell corners).
- No floating or decorative-only bits (a tail fin above the spine was called "random"); everything attached.
- Nothing bolted on that reads as a box: thrusters go inside the hull or inside the shape of a pod, not as bricks.
- **No pointed fronts** (user, Nov 2026: "a pointy front doesn't look good"). Use a blunt bow: a short taper to a
  flat, chamfered nose face (`bow()` in `makeBuilder()`), not a spear or arrowhead tip. Prongs end blunt too.
- **No surface plating** (user, Nov 2026): "the beauty of a design is the shape and minor details, putting plates
  over everything is not detail." No panels, plates or greebles tiled over the hull, flush or stepped.
- Pods/nacelles: octagonal (`symOct`), not thin rails and not giant boxes. Keep the *actual* width >= ~2 m: pod params
  are multiplied by the scale `s` (~0.75 under 100k credits), so set the bound on param x s, not the param alone.
- Each ship its own palette (Vanguard: steel/gunmetal/orange/cyan; Warden: bone/slate/teal/amber).
- If a silhouette is fundamentally bad, redesign it rather than tuning harder.

## Files

- `designs/lib/geometry.mjs`: `makeBuilder()` (`add`, `sym`, `oct`, `symOct`, `bow`), block ids `B`, material constants,
  wedge orientation, `toXml`, `overlaps`.
- `designs/lib/skin.mjs`: minor details: `bandRanges()` + `banded()` paint accent bands onto structural blocks
  (splitting them along z); `makeLights()` places dashed light rows and light strips, and `apply(blocks)` drops any
  that would overlap the structure.
- `designs/lib/tuner.mjs`: `measure()`, `score()`, `tune()`, `report()`, `writeXml()`. With `detail: true` the wide
  search runs on the structure only (`params.detail = 0`, fast), then the skin is added, the scale shrunk until it
  fits the budget and the internals re-balanced locally. Build functions take a `detail` param for this.
- `designs/warden.mjs` + `build-warden.mjs`, `designs/vanguard.mjs` + `build-vanguard.mjs`: worked examples.
- `tools/probe/probe.mjs`: engine verification (cost, stats, at-rest power, crew, capacity) + modelled flight draw.
- `src/costs.js`, `src/shipstats.js`: the models (also used by the viewer's info card).

## Known gaps

- Flight draw comes from one in-game screenshot (titanium engines and thrusters); other materials and directional
  thrusters/gyros are assumed equal. If the user shows an Energy screen that disagrees, update `FLIGHT_DRAW` in
  `src/shipstats.js` (and the generator script if regenerating it).
- The rate tables were measured with throwaway probe scripts that aren't in the repo. A game update that changes
  balance needs re-measuring: per block id x material at 10x10x10 via `BlockPlan:getMoneyValue/getResourceValue/
  getStats`, energy via ships spawned with `Galaxy():keepOrGetSector(x, y, t, code)` in a *new* sector each run
  (the code only runs when a sector is first created).
- Integrity field protection and turret power draw can't be measured from plans; leave headroom and say so.
