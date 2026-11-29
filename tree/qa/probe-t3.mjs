// T3 probe: SubGeo.steeringStep turn in place and turn radius, no browser.
// Loads geometry.js the same way unit.mjs does. For each step rate:
// (1) turn in place: diff 2, forwardSpeed 0, step until angle reaches PI.
// (2) turn radius at top speed: diff 1, forwardSpeed 3, step 3 simulated
// seconds, radius = 180 / (angularVelocity * 60), since angularVelocity
// is per tuned frame and top speed is 3 px per tuned frame (180 px/s).
// Prints one line per rate plus a verdict line, and exits nonzero unless
// turn time is 0.9s or less at every rate, radius is between 120 and
// 200 px at every rate, and the radius spread across rates is within
// 2 percent.
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../src/geometry.js', import.meta.url), 'utf8');
eval(src);

const G = globalThis.SubGeo;
if (!G || typeof G.steeringStep !== 'function') {
    console.log('T3 verdict: FAIL (SubGeo.steeringStep missing)');
    process.exit(1);
}

const MAX_STEPS = 1000000;
let allOk = true;
const radii = [];

for (const rate of [60, 120, 240]) {
    const stepScale = 60 / rate;
    const dt = 1 / rate;

    let angle = 0;
    let angularVelocity = 0;
    let steps = 0;
    while (angle < Math.PI && steps < MAX_STEPS) {
        const r = G.steeringStep(angularVelocity, angle, 2, 0, stepScale);
        angularVelocity = r.angularVelocity;
        angle = r.angle;
        steps++;
    }
    const turnSeconds = steps * dt;

    angularVelocity = 0;
    angle = 0;
    const radiusSteps = Math.round(3 * rate);
    for (let i = 0; i < radiusSteps; i++) {
        const r = G.steeringStep(angularVelocity, angle, 1, 3, stepScale);
        angularVelocity = r.angularVelocity;
        angle = r.angle;
    }
    const radius = 180 / (angularVelocity * 60);
    radii.push(radius);

    if (!(turnSeconds <= 0.9)) allOk = false;
    if (!(radius >= 120 && radius <= 200)) allOk = false;

    console.log(
        rate + ' Hz: turn ' + turnSeconds.toFixed(3) + 's, radius ' + radius.toFixed(1) + 'px'
    );
}

const minRadius = Math.min(...radii);
const maxRadius = Math.max(...radii);
const meanRadius = radii.reduce((a, b) => a + b, 0) / radii.length;
const spread = meanRadius > 0 ? (maxRadius - minRadius) / meanRadius : Infinity;
if (!(spread <= 0.02)) allOk = false;

console.log('T3 verdict: ' + (allOk ? 'PASS' : 'FAIL') + ' (radius spread ' + (spread * 100).toFixed(2) + '%)');
process.exit(allOk ? 0 : 1);
