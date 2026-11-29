// P1 probe: double-sided propulsion, sign split, no browser. Loads
// geometry.js the same way probe-buoy-u5-radius.mjs does (readFileSync
// plus eval, globalThis.SubGeo) and tests the real SubGeo.splitThrusters
// against an independent cap-and-split computed in the probe.
// Deterministic mulberry32 RNG, seed from argv[2] or env SEED, default
// 20261128, seed printed. 500 random thrust vectors (random direction,
// magnitude 0 to 3x the 0.5 cap) plus deterministic edge cases (exactly
// at the cap, exactly 0, ty == 0, pure vertical, just over the cap).
// Pass rule: (a) top + bottom equals the capped thrust within 1e-9 in
// both components; (b) each side at or under the cap; (c) exactly one
// side nonzero except the zero vector; (d) the firing side matches
// sign(ty), ty == 0 going to the top side. Prints case counts and max
// errors, then a verdict line, exits nonzero on fail.
import { readFileSync } from 'node:fs';

const CASES = 500;
const CAP = 0.5;
const TOL = 1e-9;

const seedArg = process.argv[2] !== undefined ? Number(process.argv[2]) : (process.env.SEED !== undefined ? Number(process.env.SEED) : 20261128);
const seed = Number.isFinite(seedArg) ? Math.floor(seedArg) >>> 0 : 20261128;
console.log('P1 seed: ' + seed);

const geoSrc = readFileSync(new URL('../src/geometry.js', import.meta.url), 'utf8');
eval(geoSrc);

const G = globalThis.SubGeo;
if (!G || typeof G.splitThrusters !== 'function') {
    console.log('P1 verdict: FAIL (SubGeo.splitThrusters missing)');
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

// Independent cap: scale the vector to the cap when over it, else keep.
function capped(tx, ty) {
    const m = Math.hypot(tx, ty);
    if (m > CAP) return [tx * CAP / m, ty * CAP / m];
    return [tx, ty];
}

let allOk = true;
let maxSumErr = 0;
let maxCapOver = 0;
let topCount = 0;
let bottomCount = 0;
let zeroCount = 0;
let cappedCount = 0;
let maxRandomMag = 0;

function check(tx, ty) {
    const mag = Math.hypot(tx, ty);
    if (mag > maxRandomMag) maxRandomMag = mag;
    if (mag > CAP) cappedCount++;
    const exp = capped(tx, ty);
    const r = G.splitThrusters(tx, ty, CAP);
    const sx = r.top[0] + r.bottom[0];
    const sy = r.top[1] + r.bottom[1];
    const sumErr = Math.max(Math.abs(sx - exp[0]), Math.abs(sy - exp[1]));
    if (sumErr > maxSumErr) maxSumErr = sumErr;
    const topMag = Math.hypot(r.top[0], r.top[1]);
    const botMag = Math.hypot(r.bottom[0], r.bottom[1]);
    const capOver = Math.max(topMag - CAP, botMag - CAP);
    if (capOver > maxCapOver) maxCapOver = capOver;
    const topZero = r.top[0] === 0 && r.top[1] === 0;
    const botZero = r.bottom[0] === 0 && r.bottom[1] === 0;
    const isZero = tx === 0 && ty === 0;
    let ok = true;
    if (sumErr > TOL) ok = false;
    if (topMag > CAP + TOL || botMag > CAP + TOL) ok = false;
    if (isZero) {
        zeroCount++;
        if (!topZero || !botZero) ok = false;
    } else {
        if (topZero === botZero) ok = false;
        if (exp[1] > 0) { topCount++; if (botZero === false || topZero) ok = false; }
        else if (exp[1] < 0) { bottomCount++; if (topZero === false || botZero) ok = false; }
        else { topCount++; if (botZero === false || topZero) ok = false; }
    }
    if (!ok) {
        allOk = false;
        console.log('P1 case FAIL tx=' + tx + ' ty=' + ty + ' top=[' + r.top + '] bottom=[' + r.bottom + '] sumErr=' + sumErr);
    }
}

// 500 random vectors: random direction, magnitude 0 to 3x the cap.
for (let i = 0; i < CASES; i++) {
    const ang = rng() * 2 * Math.PI;
    const mag = rng() * 3 * CAP;
    check(Math.cos(ang) * mag, Math.sin(ang) * mag);
}

// Deterministic edge cases: exactly at the cap, exactly 0, ty == 0,
// pure vertical, just over the cap, tiny magnitudes.
const edges = [
    [0, 0], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5],
    [0.3, 0.4], [-0.3, -0.4], [0.3000001, 0.4], [1, 0], [-2, 0],
    [0, 1], [0, -1.5], [1, 1], [-1, -1], [1.5, 0], [0.1, 0.002],
    [0.1, -0.002], [1e-9, 1e-9], [0, 1e-9], [0, -1e-9],
];
for (const e of edges) check(e[0], e[1]);

// The lay-spring call site passes cap Infinity, so the shift is never
// capped there (today it has no force cap, only the downstream velocity
// clamp). The split must still return the vector whole on one side.
let infOk = true;
for (const e of [[1.2, 0.3], [-0.8, -0.9], [0.4, 0], [0, 0]]) {
    const r = G.splitThrusters(e[0], e[1], Infinity);
    const sx = r.top[0] + r.bottom[0];
    const sy = r.top[1] + r.bottom[1];
    const topZero = r.top[0] === 0 && r.top[1] === 0;
    const botZero = r.bottom[0] === 0 && r.bottom[1] === 0;
    if (sx !== e[0] || sy !== e[1]) infOk = false;
    if (e[0] === 0 && e[1] === 0) { if (!topZero || !botZero) infOk = false; }
    else if (topZero === botZero) infOk = false;
}
if (!infOk) allOk = false;

// The pass is not vacuous: both sides must fire, the cap must bind,
// and the random magnitudes must span past the cap.
if (topCount === 0 || bottomCount === 0 || cappedCount === 0 || maxRandomMag <= CAP) allOk = false;

console.log('P1 cases: random=' + CASES + ' edge=' + edges.length + ' top=' + topCount + ' bottom=' + bottomCount + ' zero=' + zeroCount + ' capped=' + cappedCount);
console.log('P1 max sum err: ' + maxSumErr + ' max cap over: ' + maxCapOver + ' max random mag: ' + maxRandomMag + ' inf-cap ok: ' + infOk);
if (allOk && maxSumErr <= TOL && maxCapOver <= TOL) {
    console.log('P1 verdict: PASS');
} else {
    console.log('P1 verdict: FAIL');
    process.exit(1);
}
