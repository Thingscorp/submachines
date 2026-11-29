// U1 probe: deploy-inherit, counted, no browser.
// Loads the real tree/src/game.js at probe runtime and evals it with
// stubbed DOM globals, then calls the real boat.deployBuoy from that
// source (game.js, around line 858) and the real Buoy constructor
// (line 110). Nothing here is a hand copy of deployBuoy.
// Load-time note: game.js ends in a top-level init() call that starts
// the game loop (loadAssets plus update plus requestAnimationFrame),
// which has no place in a Node probe. The probe replaces that one
// exact trailing line in the loaded text only, never the file, with a
// comment, so loading the source has no side effects beyond creating
// the game state. The deploy path itself is untouched verbatim text.
// Deterministic mulberry32 RNG, seed from argv[2] or env SEED,
// default 20261128, seed printed.
// 500 random cases: random boat speeds on both axes (negative, zero,
// and up to MAX_SPEED 3 from game.js) and random headings 0 to 2pi.
// One measured number: max absolute difference between deployed buoy
// velocity and boat velocity across all cases, pass rule exactly 0
// within a 1e-12 floating point tolerance. Also asserts the deployed
// buoy position is at the stern (boat position plus height/2 along
// angle + PI/2) within 1e-9, and prints that max error too.
import { readFileSync } from 'node:fs';

const TOL_VEL = 1e-12;
const TOL_POS = 1e-9;
const CASES = 500;
const MAX_SPEED = 3;

const seedArg = process.argv[2] !== undefined ? Number(process.argv[2]) : (process.env.SEED !== undefined ? Number(process.env.SEED) : 20261128);
const seed = Number.isFinite(seedArg) ? Math.floor(seedArg) >>> 0 : 20261128;
console.log('U1 seed: ' + seed);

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
    console.log('U1 cases: 0/' + CASES + ', max vel err n/a, max pos err n/a');
    console.log('U1 verdict: FAIL (expected exactly one top-level init(); call, found ' + initCalls + ')');
    process.exit(1);
}
src = src.replace(/^init\(\);$/m, '// init(); neutralized by the U1 probe: no game loop in Node');
eval(src + '\n;globalThis.__u1 = { boat: boat, Buoy: Buoy };');

const boat = globalThis.__u1.boat;
if (!boat || typeof boat.deployBuoy !== 'function' || typeof globalThis.__u1.Buoy !== 'function') {
    console.log('U1 cases: 0/' + CASES + ', max vel err n/a, max pos err n/a');
    console.log('U1 verdict: FAIL (real boat.deployBuoy or Buoy missing after load)');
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
    if (r < 0.10) return rng() < 0.5 ? -MAX_SPEED : MAX_SPEED;
    return (rng() * 2 - 1) * MAX_SPEED;
}

let maxVelErr = 0;
let maxPosErr = 0;
for (let i = 0; i < CASES; i++) {
    boat.x = 50 + rng() * 700;
    boat.y = 50 + rng() * 500;
    boat.angle = rng() * 2 * Math.PI;
    boat.velocityX = randomSpeed();
    boat.velocityY = randomSpeed();
    boat.buoys = [];
    boat.deployBuoy();
    const buoy = boat.buoys[boat.buoys.length - 1];
    const velErr = Math.max(Math.abs(buoy.vx - boat.velocityX), Math.abs(buoy.vy - boat.velocityY));
    if (velErr > maxVelErr) maxVelErr = velErr;
    const expX = boat.x + (boat.height / 2) * Math.cos(boat.angle + Math.PI / 2);
    const expY = boat.y + (boat.height / 2) * Math.sin(boat.angle + Math.PI / 2);
    const posErr = Math.max(Math.abs(buoy.x - expX), Math.abs(buoy.y - expY));
    if (posErr > maxPosErr) maxPosErr = posErr;
}

console.log('U1 cases: ' + CASES + '/' + CASES + ', max vel err ' + maxVelErr.toExponential(3) + ', max pos err ' + maxPosErr.toExponential(3));
const ok = maxVelErr <= TOL_VEL && maxPosErr <= TOL_POS;
console.log('U1 verdict: ' + (ok ? 'PASS' : 'FAIL'));
process.exit(ok ? 0 : 1);
