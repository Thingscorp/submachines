// T2 probe: SubGeo.spoolStep spool times, no browser.
// Loads geometry.js the same way unit.mjs does. For each step rate,
// simulates spoolStep from 0 toward 1 and records the time thrust
// first reaches 0.9, then from 1 toward 0 and records the time it
// first falls to 0.1. Prints one line per rate plus a verdict line,
// and exits nonzero unless every time is within 10 percent of its
// target (up 0.35s, down 0.30s).
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../src/geometry.js', import.meta.url), 'utf8');
eval(src);

const G = globalThis.SubGeo;
if (!G || typeof G.spoolStep !== 'function') {
    console.log('T2 verdict: FAIL (SubGeo.spoolStep missing)');
    process.exit(1);
}

const UP_TARGET = 0.35;
const DOWN_TARGET = 0.30;
const TOLERANCE = 0.10;
const MAX_STEPS = 100000;

function timeToReach(from, target, stepScale, dt, crossed) {
    let value = from;
    let steps = 0;
    while (!crossed(value) && steps < MAX_STEPS) {
        value = G.spoolStep(value, target, stepScale);
        steps++;
    }
    return steps * dt;
}

let allOk = true;
for (const rate of [60, 120, 240]) {
    const stepScale = 60 / rate;
    const dt = 1 / rate;
    const upTime = timeToReach(0, 1, stepScale, dt, (v) => v >= 0.9);
    const downTime = timeToReach(1, 0, stepScale, dt, (v) => v <= 0.1);
    const upOk = Math.abs(upTime - UP_TARGET) <= UP_TARGET * TOLERANCE;
    const downOk = Math.abs(downTime - DOWN_TARGET) <= DOWN_TARGET * TOLERANCE;
    if (!upOk || !downOk) allOk = false;
    console.log(
        rate + ' Hz: up ' + upTime.toFixed(3) + 's (target ' + UP_TARGET.toFixed(2) + 's), ' +
        'down ' + downTime.toFixed(3) + 's (target ' + DOWN_TARGET.toFixed(2) + 's)'
    );
}

console.log('T2 verdict: ' + (allOk ? 'PASS' : 'FAIL'));
process.exit(allOk ? 0 : 1);
