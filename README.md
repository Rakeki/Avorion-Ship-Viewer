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

## Example designs

Copy any of the XML files in `designs/` into `%APPDATA%\Avorion\ships` to load them in game.

- **Iron Hornet** (`build-ironhornet.mjs`): an early iron/titanium frigate, hand-placed.
- **Vanguard** (`vanguard.mjs` + `build-vanguard.mjs`): an Iron/Titanium/Naonite shielded frigate.
- **Warden** (`warden.mjs` + `build-warden.mjs`): an Iron/Titanium armoured gunship (no Naonite, so no shields).
- **Kestrel** (`kestrel.mjs` + `build-kestrel.mjs`): an early-game Iron/Titanium light frigate (100k credits, 19k
  iron, 4.5k titanium); titanium only where the game requires it (generators, canopy).

Vanguard and Warden have a fixed silhouette; their `build-*.mjs` tuner searches the hidden internals, scale and
armour against the cost and stats models below, within a budget (100k credits, 65k iron, 12k titanium, and 4k
or 0 naonite), keeping at least 3.5 GW of spare power for turrets.

```
node designs/build-warden.mjs
```

All three have blunt bows, one accent colour in bands painted onto the hull, and a few running lights and
windows (no surface plating), following a visual guide distilled from workshop ships (`.claude/skills/avorion-ship-design/visual-guide.md`).
Shared helpers live in `designs/lib/` (`geometry.mjs` for block placement, `skin.mjs` for paint bands and lights,
`tuner.mjs` for the search). To check a
design in the real game engine (cost, stats, power at rest plus modelled flight draw, crew need and quarters):

```
node tools/probe/probe.mjs Warden=designs/Warden.xml
```

It runs a local-only Avorion server with its own throwaway galaxy under `tools/probe/.work`. Preview any design with
`http://localhost:5173/?ship=/designs/Warden.xml&views=1` (four-angle contact sheet). The whole process, and every
game fact it relies on, is written up as a Claude Code skill in `.claude/skills/avorion-ship-design/SKILL.md`.

## Info card

The **Info card** panel exports a 630×389 PNG: the ship bursting out of a comic panel on the left, and
production cost, key stats (length, mass, hull, shield, energy used / produced, spare power) and
speed/turning/braking/power/armour ratings on the right. Spare power turns red when a ship needs more than it makes.

Options are grouped in the panel: **Ship** (camera angle and tilt, size, diagonal, position, flip, break out of
the frame or stay inside it), **Look** (starburst/nebula/plain backdrop, accent/highlight/background colours,
halftone, optional slanted panels) and **Sections** (show or hide cost, figures, ratings and tagline, and pick
up to 6 figures from length, size, mass, volume, blocks, hull, shield, energy, spare power, output, thrust, cargo,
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
speed = thrust/mass, turning = torque/inertia, braking = dampening/mass, power = spare energy per kt,
armour = (hull + shield) per m³.

## Notes

- Block shapes and look/up orientations follow the open-source
  [avorion-ship-converter](https://gitlab.com/niklashh/avorion-ship-converter). Unknown block types render as cubes.
- Turrets in workshop `design.xml` files are not drawn, only the hull plan.
- Overlapping/stacked blocks are drawn without flicker: where faces share a plane, the smaller block wins.
- If a build looks mirrored compared to the game, tick **Mirror**.
