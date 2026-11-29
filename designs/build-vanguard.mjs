// Tunes Vanguard (designs/vanguard.mjs) and writes designs/Vanguard.xml.  Usage: node designs/build-vanguard.mjs
import { buildVanguard } from './vanguard.mjs';
import { tune, report, writeXml } from './lib/tuner.mjs';

const result = tune({
  build: buildVanguard,
  budget: { credits: 100000, iron: 65000, titanium: 12000, naonite: 4000 },
  bounds: {
    s: [0.7, 1.5], engL: [1, 8], genL: [0.3, 14], quartL: [0.5, 6], cargoL: [0, 2], dampL: [0, 2], intL: [0, 2],
    shieldL: [0, 3], tA: [0.2, 2], tN: [0.4, 2.5], nw: [2.2, 2.8], thr: [1, 4], nEng: [0.5, 4], hullTi: [0, 1], noseNao: [0, 1], port: [0.4, 1.8],
  },
  switches: ['noseNao'],
  rules: { minShieldOfHull: 0.2 },
});
writeXml(new URL('./Vanguard.xml', import.meta.url), result.m);
report('Vanguard', result.params, result.m);
