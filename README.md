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

## Example design

`designs/build-ironhornet.mjs` generates **Iron Hornet**, an early-game iron/titanium frigate (`designs/IronHornet.xml`). Copy the XML into `%APPDATA%\Avorion\ships` to load it in game.

```
node designs/build-ironhornet.mjs
```

## Notes

- Block shapes and look/up orientations follow the open-source
  [avorion-ship-converter](https://gitlab.com/niklashh/avorion-ship-converter). Unknown block types render as cubes.
- Turrets in workshop `design.xml` files are not drawn, only the hull plan.
- Overlapping/stacked blocks are drawn without flicker: where faces share a plane, the smaller block wins.
- If a build looks mirrored compared to the game, tick **Mirror**.
