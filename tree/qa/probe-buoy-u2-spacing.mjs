// U2 probe: deploy-spacing, counted, no browser.
// Loads the real tree/src/game.js at probe runtime and evals it with
// stubbed DOM globals, then calls the real boat.deployBuoy from that
// source (game.js, around line 871) and the real boat motion step
// updateBoat (around line 1345), which itself drives the real
// SubGeo.velocityStep from src/geometry.js (around line 330) with
// zero propulsion, so the boat coasts on the real water drag. The
// geometry module is loaded first the same way probe-t1.mjs does
// (readFileSync plus eval, globalThis.SubGeo). Nothing here is a hand
// copy of deployBuoy or of the velocity step. Sailing uses the real
// updateBoat with stepScale SIM_STEP_SCALE (0.5, one SIM_DT step),
// left and right jets at 0, so steering stays 0, heading stays
// constant, velocity stays purely forward, and every per-step
// displacement is collinear along the heading. The stern offset is
// therefore constant, so the gap between the two deployed buoys
// must equal the sailed path distance exactly. Buoys are never
// integrated here: the probe measures deploy positions only, so
// the first buoy stays where deployBuoy put it while the boat sails.
// Load-time note: game.js ends in a top-level init() call that starts
// the game loop (loadAssets plus update plus requestAnimationFrame),
// which has no place in a Node probe. The probe replaces that one
// exact trailing line in the loaded text only, never the file, with a
// comment, so loading the source has no side effects beyond creating
// the game state. The deploy and motion paths themselves are untouched
// verbatim text.
// Deterministic mulberry32 RNG, seed from argv[2] or env SEED,
// default 20261128, seed printed.
// 500 random cases: random heading 0 to 2pi held constant per segment,
// random speed 0 to MAX_SPEED 3 (exact zero and exact 3 included),
// random segment length 1 to 240 sim steps. Per case: deploy at the
// start, sail the segment with the real updateBoat, deploy at the end,
// measure the gap between the two buoys and the sailed path distance
// (sum of the boat per-step displacements). One measured number: max
// absolute error across all cases, pass rule exactly 0 within a 1e-9
// floating point tolerance.
import { readFileSync } from 'node:fs';

const TOL = 1e-9;
const CASES = 500;
const MAX_SPEED = 3;

const seedArg = process.argv[2] !== undefined ? Number(process.argv[2]) : (process.env.SEED !== undefined ? Number(process.env.SEED) : 20261128);
const seed = Number.isFinite(seedArg) ? Math.floor(seedArg) >>> 0 : 20261128;
console.log('U2 seed: ' + seed);

// Load the real geometry module first, the probe-t1.mjs way.
const geoSrc = readFileSync(new URL('../src/geometry.js', import.meta.url), 'utf8');
eval(geoSrc);
const G = globalThis.SubGeo;
if (!G || typeof G.velocityStep !== 'function') {
    console.log('U2 cases: 0/' + CASES + ', max err n/a');
    console.log('U2 verdict: FAIL (real SubGeo.velocityStep missing after load)');
    process.exit(1);
}

// Minimal DOM stubs, enough for the game.js load and deploy path only.
function makeCtx() {
    return new Proxy({}, {
        get: function () { return function () {}; },
        set: function () { return true; }
    });
}
function makeElement() {
    return {
        addEventListener: function () {},
        getContext: function () { return makeCtx(); },
        width: 800,
        height: 600,
        value: 0,
        innerText: ''
    };
}
globalThis.document = {
    getElementById: function () { return makeElement(); },
    createElement: function () { return makeElement(); },
    addEventListener: function () {}
};

let src = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
const initCalls = (src.match(/^init\(\);$/gm) || []).length;
if (initCalls !== 1) {
    console.log('U2 cases: 0/' + CASES + ', max err n/a');
    console.log('U2 verdict: FAIL (expected exactly one top-level init(); call, found ' + initCalls + ')');
    process.exit(1);
}
src = src.replace(/^init\(\);$/m, '// init(); neutralized by the U2 probe: no game loop in Node');
eval(src + '\n;globalThis.__u2 = { boat: boat, updateBoat: updateBoat, stepScale: SIM_STEP_SCALE };');

const boat = globalThis.__u2.boat;
const updateBoat = globalThis.__u2.updateBoat;
const stepScale = globalThis.__u2.stepScale;
if (!boat || typeof boat.deployBuoy !== 'function' || typeof updateBoat !== 'function' || stepScale !== 0.5) {
    console.log('U2 cases: 0/' + CASES + ', max err n/a');
    console.log('U2 verdict: FAIL (real boat.deployBuoy, updateBoat, or SIM_STEP_SCALE 0.5 missing after load)');
    process.exit(1);
}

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
    if (r < 0.10) return MAX_SPEED;
    return rng() * MAX_SPEED;
}

let maxErr = 0;
for (let i = 0; i < CASES; i++) {
    const heading = rng() * 2 * Math.PI;
    const speed = randomSpeed();
    const steps = 1 + Math.floor(rng() * 240);
    // Start at the canvas center (800x600). The longest possible sailed
    // path is under 130px (speed 3 coasting on drag), so the boat never
    // reaches a canvas bound and the clamp in updateBoat never fires.
    boat.x = 400;
    boat.y = 300;
    boat.angle = heading;
    boat.angularVelocity = 0;
    boat.leftThrust = 0;
    boat.rightThrust = 0;
    boat.velocityX = speed * Math.cos(heading - Math.PI / 2);
    boat.velocityY = speed * Math.sin(heading - Math.PI / 2);
    boat.buoys = [];
    boat.deployBuoy();
    const first = boat.buoys[boat.buoys.length - 1];
    const firstX = first.x;
    const firstY = first.y;
    let sailed = 0;
    for (let s = 0; s < steps; s++) {
        const prevX = boat.x;
        const prevY = boat.y;
        updateBoat(stepScale);
        sailed += Math.hypot(boat.x - prevX, boat.y - prevY);
    }
    boat.deployBuoy();
    const last = boat.buoys[boat.buoys.length - 1];
    const gap = Math.hypot(last.x - firstX, last.y - firstY);
    const err = Math.abs(gap - sailed);
    if (err > maxErr) maxErr = err;
}

console.log('U2 cases: ' + CASES + '/' + CASES + ', max err ' + maxErr.toExponential(3));
const ok = maxErr <= TOL;
console.log('U2 verdict: ' + (ok ? 'PASS' : 'FAIL'));
process.exit(ok ? 0 : 1);
