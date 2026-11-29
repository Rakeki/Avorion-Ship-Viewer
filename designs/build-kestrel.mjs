// Tunes Kestrel (designs/kestrel.mjs) and writes designs/Kestrel.xml.  Usage: node designs/build-kestrel.mjs
import { buildKestrel } from './kestrel.mjs';
import { tune, report, writeXml } from './lib/tuner.mjs';

const result = tune({
  build: buildKestrel,
  // early game: titanium is the scarce resource (generators must be titanium; everything else can be iron)
  budget: { credits: 100000, iron: 19000, titanium: 4500, naonite: 0 },
  bounds: {
    s: [0.7, 1.6], engL: [0.5, 8], genL: [0.3, 14], quartL: [0.5, 8], cargoL: [0, 2], dampL: [1.2, 2.5], intL: [0, 0.6],
    tA: [0.2, 1.5], nw: [2.4, 3.2], thr: [0.8, 3], nEng: [0.5, 5], port: [0.4, 1.6],
  },
  // every titanium unit goes to generators; early turrets are few and small, so 2 GW is kept for them (not 3.5)
  rules: { minSpareGW: 2 },
  detail: true, // surface plating, paint and lights (designs/lib/skin.mjs)
});
writeXml(new URL('./Kestrel.xml', import.meta.url), result.m);
report('Kestrel', result.params, result.m);
