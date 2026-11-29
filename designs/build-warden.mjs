// Tunes Warden (designs/warden.mjs) and writes designs/Warden.xml.  Usage: node designs/build-warden.mjs
import { buildWarden } from './warden.mjs';
import { tune, report, writeXml } from './lib/tuner.mjs';

const result = tune({
  build: buildWarden,
  budget: { credits: 100000, iron: 65000, titanium: 12000, naonite: 0 },
  bounds: {
    s: [0.7, 1.5], engL: [1, 8], genL: [0.3, 14], quartL: [0.5, 6], cargoL: [0, 2], dampL: [0, 2], intL: [0.3, 3],
    tA: [0.2, 2], mw: [1.2, 3], sw: [1.8, 3.2], thr: [1, 4], nEng: [0.5, 4], port: [0.4, 1.8], hullTi: [0, 1],
  },
  // no shields without naonite, so the integrity field is the main damage protection
  rules: { minIntegrityFrac: 0.015 },
});
writeXml(new URL('./Warden.xml', import.meta.url), result.m);
report('Warden', result.params, result.m);
