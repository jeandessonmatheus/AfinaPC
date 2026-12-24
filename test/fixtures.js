'use strict';
// Script com os dados do backend simulado. Catálogo, apps e placas vêm do próprio código, então nunca ficam velhos.
const T = require('../src/tweaks');
const tweaks = T.C.map(({ id, pages, level, group, tags, name, desc, warn, reboot, lap }) => ({ id, pages, level, group, tags, name, desc, warn, reboot, lap }));
const cfg = {"theme":"roxo","effects":true,"restorePoint":true,"closeToTray":true,"autoUpdate":true,"startWithWindows":false,"games":[],"gameSettings":{},"lastClean":null,"lastBoost":null,"seenTour":true,"overlay":{"enabled":false,"key":"F7","pos":"tl","format":"v","opacity":70,"size":100,"metrics":{"fps":true,"frametime":true,"low":true,"cpu":true,"cpuT":true,"cpuMhz":false,"gpu":true,"gpuT":true,"gpuMhz":false,"gpuW":false,"vram":false,"ram":true}}};
const set = (k, v) => `window.${k}=${JSON.stringify(v)};\n`;
module.exports = set('__TWEAKS__', tweaks) + set('__cfg', cfg) + set('__apps', require('../data/apps.json')) + set('__gpus', require('../data/gpus.json'));
