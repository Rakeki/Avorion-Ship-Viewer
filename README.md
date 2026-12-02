# Avorion Build Viewer

View Avorion ships and stations outside the game in a cel-shaded, inked comic style, and export a looping 360° turntable GIF with a transparent background.

**Live:** https://rakeki.github.io/Avorion-Ship-Viewer/

Open (or drag in) a build file:

- Saved ships: `%APPDATA%\Avorion\ships\*.xml`
- Workshop builds: `Steam\steamapps\workshop\content\445220\<id>\design.xml` or `plan.xml`

Files are read in your browser only; nothing is uploaded.

## Run locally

```
npm install
npm run dev
```

Then open http://localhost:5173. `npm run build` produces the static site in `dist/`. Pushes to `main` deploy to GitHub Pages through `.github/workflows/pages.yml`.

## Info card

The **Info card** panel exports a 630×389 PNG: the ship bursting out of a comic panel on the left, and
production cost, key stats (slots, mass, hull, shield, energy used / produced, spare power) and
speed/turning/braking/power/armour ratings on the right. Spare power turns red when a ship needs more than it makes.
Slots is the ship's subsystem socket count, worked out from its processing power with thresholds measured in the
engine (5 from 800, 6 from 2000, 7 from ~3165, 8 from 5000, ...), and the lowest Building Knowledge that can build
it (Iron 4, Titanium 5, Naonite 6, Trinium 8, Xanion 10, Ogonite 12, Avorion 15).

Options are grouped in the panel: **Ship** (camera angle and tilt, size, diagonal, position, flip, break out of
the frame or stay inside it), **Look** (starburst/nebula/plain backdrop, accent/highlight/background colours,
halftone, optional slanted panels) and **Sections** (show or hide cost, figures, ratings and tagline, and pick
up to 6 figures from slots, length, size, mass, volume, blocks, hull, shield, energy, spare power, output, thrust, cargo,
processing and battery).

Production cost is calculated in the browser by `src/costs.js`. The per-block rates were measured from the
game engine (`BlockPlan:getMoneyValue()` / `getResourceValue()` on Avorion 2.5) and match the engine's totals
to within 0.02% on the ships tested. Each block costs a rate per m³ of its box for its block type and
material, rounded up per block; solar panels also charge for surface area. A game update that changes
prices would need the rates re-measured.

Ship stats come from `src/shipstats.js`, measured the same way from `BlockPlan:getStats()`. Mass, hull,
thrust, shield, energy, battery, processing and braking are per-m³ rates by block type and material (cargo
bays use `(x-0.5)(y-0.5)(z-0.5)`, solar energy uses surface area). Turning torque comes from thrusters:
omni thrusters split 3×10⁷ N/m³ across axes by face area, directional thrusters push 1.25×10⁷ N/m³ along
their facing, each times its lever arm about the centre of mass. Gyros aren't counted, as in the engine's
stats. Energy use is per-m³ by block type and material, measured on ships spawned in a sector
(`EnergySystem.requiredEnergy`): inertia dampeners are by far the hungriest (~54 MW/m³), then hyperspace cores,
shields, integrity fields, gyros, quarters and thrusters; engines, armour and cargo need none. Everything matches
the engine within 0.05% on the ships tested. Ratings are log-scale (each bar doubles the value):
speed = thrust/mass, turning = torque/inertia (weaker of yaw and pitch), braking = dampening/mass, power = spare energy per kt,
armour = (hull + shield) per m³.

## Balance frames

The **Balance frames** panel turns a ship's framework blocks into the systems that balance it best: engines,
thrusters, directional thrusters, inertia dampeners, generators, armour, and integrity field or shield generators.
Directional thrusters push 2.5× harder than thrusters but along one axis only (measured in the engine), so it faces
each one sideways (to yaw) or up/down (to pitch). It aims every rating
bar at 3, and it keeps the ship buildable and safe:

- braking at least 12 m/s² and at least 1.5× the acceleration
- spare power above zero with every engine and thruster running
- protection: every block inside an integrity field (fields reach about 9.25× a generator's half-size on each
  axis), or, from Naonite on, shields worth a set share of the hull (30%, or 50% from Trinium)
- processing power under the slot limit of the chosen Building Knowledge (Iron 4 slots, Titanium 5, Naonite 6,
  Trinium 8, Xanion 10), using only materials that knowledge builds and that the game allows for each block

Tick **Also rebalance existing system blocks** to re-tune a finished ship rather than fill an unfinished frame.
It runs in a background worker (Quick 5 s, Normal 15 s, Thorough 45 s), using the same engine-measured stats as the
card, updated one block at a time. **Download .xml** writes the new block types and materials into your original
file, with nothing else changed; **Revert** puts the loaded ship back.

**Lower every block to this Knowledge** (ticked by default) rebuilds a ship for an earlier Building Knowledge before
balancing: every block above the chosen tier (or in a material the game doesn't build it in) moves to the best
material that tier builds for it, for example Trinium armour to Titanium and Naonite hull to Titanium. Blocks the tier
can't build at all change too: shield generators, hyperspace cores and (at Iron) generators, batteries and integrity
field generators become framework, and glow and glass become hull of the same shape. The balancer then refills that
framework, so a Titanium ship gets integrity fields where its shields were. Untick it to balance without touching
the rest of the ship; the result then counts the blocks the tier can't build.

## Notes

- Block shapes and look/up orientations follow the open-source
  [avorion-ship-converter](https://gitlab.com/niklashh/avorion-ship-converter). Unknown block types render as cubes.
- Turrets in workshop `design.xml` files are not drawn, only the hull plan.
- Overlapping/stacked blocks are drawn without flicker: where faces share a plane, the smaller block wins.
- If a build looks mirrored compared to the game, tick **Mirror**.
