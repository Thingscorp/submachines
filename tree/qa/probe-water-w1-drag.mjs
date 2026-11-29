// W1 probe: water drag decay, counted, no browser.
// Loads geometry.js the same way probe-t1.mjs does (readFileSync plus
// eval, globalThis.SubGeo). Deterministic mulberry32 RNG, seed from
// argv[2] or env SEED, default 20261128, seed printed.
// Group 1: dragStep equals v times 0.976 to the power stepScale.
// Group 2: velocityStep with totalPropulsion 0, forward decays by
// 0.976 to the power stepScale, lateral by 0.92 to the power stepScale.
// Group 3: scaleDecay(0.95, stepScale) compounding, the loose-buoy
// rate from game.js (BUOY_WATER_DRAG 0.95, integrateLooseBuoy):
// velocity after N steps equals v0 times 0.95 to the power
// (N times stepScale). One measured number per group: max relative
// error. Pass rule: max relative error 0 within 1e-12 tolerance.
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../src/geometry.js', import.meta.url), 'utf8');
eval(src);

const G = globalThis.SubGeo;
const TOL = 1e-12;
const CASES = 500;
const STEP_SCALES = [0.25, 0.5, 1.0];

const seedArg = process.argv[2] !== undefined ? Number(process.argv[2]) : (process.env.SEED !== undefined ? Number(process.env.SEED) : 20261128);
const seed = Number.isFinite(seedArg) ? Math.floor(seedArg) >>> 0 : 20261128;
console.log('W1 seed: ' + seed);

function mulberry32(a) {
    return function () {
        a |= 0;
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const rng = mulberry32(seed);

function randomSpeed() {
    const r = rng();
    if (r < 0.05) return 0;
    const mag = rng() < 0.1 ? 10000 : (rng() < 0.3 ? 100 : 10);
    return (rng() * 2 - 1) * mag;
}

function randomStepScale() {
    return STEP_SCALES[Math.floor(rng() * STEP_SCALES.length)];
}

function relErr(got, expected) {
    if (expected === 0) return Math.abs(got - expected);
    return Math.abs(got - expected) / Math.abs(expected);
}

if (!G || typeof G.dragStep !== 'function' || typeof G.velocityStep !== 'function' || typeof G.scaleDecay !== 'function') {
    console.log('W1 group 1 dragStep: 0/' + CASES + ' pass, max rel err n/a');
    console.log('W1 group 2 velocityStep: 0/' + CASES + ' pass, max rel err n/a');
    console.log('W1 group 3 buoy compounding: 0/' + CASES + ' pass, max rel err n/a');
    console.log('W1 verdict: FAIL');
    process.exit(1);
}

let pass1 = 0;
let maxErr1 = 0;
for (let i = 0; i < CASES; i++) {
    const v = randomSpeed();
    const stepScale = randomStepScale();
    const got = G.dragStep(v, stepScale);
    const expected = v * Math.pow(0.976, stepScale);
    const err = relErr(got, expected);
    if (err > maxErr1) maxErr1 = err;
    if (err <= TOL) pass1++;
}

let pass2 = 0;
let maxErr2 = 0;
for (let i = 0; i < CASES; i++) {
    const vx = randomSpeed();
    const vy = randomSpeed();
    const angle = (rng() * 2 - 1) * Math.PI;
    const stepScale = randomStepScale();
    const fx = Math.cos(angle - Math.PI / 2);
    const fy = Math.sin(angle - Math.PI / 2);
    // Expected forward and lateral are the components of the same
    // input velocity, so no round-trip through a reconstruction adds
    // error above the tolerance. This still checks the decay rates,
    // the zero-propulsion steady state, and random headings.
    const forward0 = vx * fx + vy * fy;
    const lateral0 = vx * (-fy) + vy * fx;
    const got = G.velocityStep(vx, vy, angle, 0, stepScale);
    const expForward = forward0 * Math.pow(0.976, stepScale);
    const expLateral = lateral0 * Math.pow(0.92, stepScale);
    const errF = relErr(got.forward, expForward);
    const errL = relErr(got.lateral, expLateral);
    const err = Math.max(errF, errL);
    if (err > maxErr2) maxErr2 = err;
    if (err <= TOL) pass2++;
}

let pass3 = 0;
let maxErr3 = 0;
for (let i = 0; i < CASES; i++) {
    const v0 = randomSpeed();
    const stepScale = randomStepScale();
    const n = 1 + Math.floor(rng() * 600);
    let v = v0;
    for (let s = 0; s < n; s++) {
        v *= G.scaleDecay(0.95, stepScale);
    }
    const expected = v0 * Math.pow(0.95, n * stepScale);
    const err = relErr(v, expected);
    if (err > maxErr3) maxErr3 = err;
    if (err <= TOL) pass3++;
}

console.log('W1 group 1 dragStep: ' + pass1 + '/' + CASES + ' pass, max rel err ' + maxErr1.toExponential(3));
console.log('W1 group 2 velocityStep: ' + pass2 + '/' + CASES + ' pass, max rel err ' + maxErr2.toExponential(3));
console.log('W1 group 3 buoy compounding: ' + pass3 + '/' + CASES + ' pass, max rel err ' + maxErr3.toExponential(3));
const maxErr = Math.max(maxErr1, maxErr2, maxErr3);
console.log('W1 overall max rel err ' + maxErr.toExponential(3));
const ok = pass1 === CASES && pass2 === CASES && pass3 === CASES;
console.log('W1 verdict: ' + (ok ? 'PASS' : 'FAIL'));
process.exit(ok ? 0 : 1);
