// B1 probe: buoy vertical spring (calibrated_spring panel verdict),
// no browser. Loads geometry.js the same way probe-t1.mjs does
// (readFileSync plus eval, globalThis.SubGeo) and tests the real
// SubGeo.verticalSpringStep, a damped vertical spring in sim time
// with mass 1: z'' = -k z - c vz, semi-implicit Euler.
// Rate from the bob the game already shows: omega = 1/550 rad/ms =
// 1.818 rad/s, k = omega^2 = 3.31/s^2, equilibrium at the visual
// waterline, bob period 2*pi*0.55 = 3.456s (3.46s).
// Damping c = 0.6/s, gamma = c/2 = 0.3/s. Damped frequency
// omega_d = sqrt(3.31 - 0.09) = 1.794 rad/s, damped period
// 2*pi/1.794 = 3.50s, 1.2% over 3.46s. Settle envelope
// exp(-gamma t): at 5s exp(-1.5) = 0.223, so 3px falls to 0.67px.
// Bounds: period within 2% needs gamma at or under 0.362, settle
// below 1px in 5s needs gamma over ln(3)/5 = 0.220; gamma 0.3 is
// inside both. Deterministic mulberry32 RNG, seed from argv[2] or
// env SEED, default 20261128, seed printed. 500 random cases per
// group. Pass rule: (a) implied k within 1% of 3.31, (b) damped
// period within 2% of 3.46s from zero crossings, (c) a 3px
// disturbance below 1px within 5s, (d) identical trajectories on
// a re-run from the same seed. Prints one line per group with case
// count and max errors, then a verdict line, exits nonzero on fail.
import { readFileSync } from 'node:fs';

const CASES = 500;
const K = 3.31;
const C = 0.6;
const DT = 1 / 120;
const T_REF = 3.46;

const seedArg = process.argv[2] !== undefined ? Number(process.argv[2]) : (process.env.SEED !== undefined ? Number(process.env.SEED) : 20261128);
const seed = Number.isFinite(seedArg) ? Math.floor(seedArg) >>> 0 : 20261128;
console.log('B1 seed: ' + seed);

const geoSrc = readFileSync(new URL('../src/geometry.js', import.meta.url), 'utf8');
eval(geoSrc);

const G = globalThis.SubGeo;
if (!G || typeof G.verticalSpringStep !== 'function') {
    console.log('B1 verdict: FAIL (SubGeo.verticalSpringStep missing)');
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
let allOk = true;
let globalMinZ0 = Infinity;
let globalMaxZ0 = -Infinity;
let globalMinVz0 = Infinity;
let globalMaxVz0 = -Infinity;

// Group A: spring rate. Random displacements 1 to 5px and random
// initial velocities -5 to 5 px/s. Semi-implicit Euler gives
// vz1 = vz0 + (-k z0 - c vz0) dt, so the implied rate inverts
// exactly from one step. Also a direct check: at 1px with zero
// velocity the acceleration is -k.
{
    let maxRelErr = 0;
    let worstCase = -1;
    let badShape = 0;
    for (let c = 0; c < CASES; c++) {
        const z0 = 1 + rng() * 4;
        const vz0 = (rng() * 2 - 1) * 5;
        if (z0 < globalMinZ0) globalMinZ0 = z0;
        if (z0 > globalMaxZ0) globalMaxZ0 = z0;
        if (vz0 < globalMinVz0) globalMinVz0 = vz0;
        if (vz0 > globalMaxVz0) globalMaxVz0 = vz0;
        const s = G.verticalSpringStep(z0, vz0, K, C, DT);
        if (!Array.isArray(s) || s.length !== 2 || !Number.isFinite(s[0]) || !Number.isFinite(s[1])) {
            badShape++;
            continue;
        }
        const kMeas = (-(s[1] - vz0) / DT - C * vz0) / z0;
        const rel = Math.abs(kMeas - K) / K;
        if (rel > maxRelErr) {
            maxRelErr = rel;
            worstCase = c;
        }
    }
    const one = G.verticalSpringStep(1, 0, K, C, DT);
    const a1 = one[1] / DT;
    const aRel = Math.abs(a1 + K) / K;
    if (aRel > maxRelErr) {
        maxRelErr = aRel;
        worstCase = -2;
    }
    const groupOk = maxRelErr <= 0.01 && badShape === 0;
    if (!groupOk) allOk = false;
    console.log(
        'B1 spring rate: ' + CASES + ' cases, z0 1 to 5px, vz0 -5 to 5 px/s' +
        ', max rel err ' + maxRelErr.toExponential(3) + ' (worst case ' + worstCase + ')' +
        ', accel at 1px ' + a1.toFixed(4) + ' px/s^2 (want -' + K + ')' +
        ', bad shape ' + badShape
    );
}

// Group B: damped period from upward zero crossings, linearly
// interpolated between steps. 12s of sim time per case, same
// random displacements and velocities as group A.
{
    let maxRelErr = 0;
    let minPeriod = Infinity;
    let maxPeriod = -Infinity;
    let intervals = 0;
    let worstCase = -1;
    let shortCases = 0;
    const steps = Math.round(12 / DT);
    for (let c = 0; c < CASES; c++) {
        const z0 = 1 + rng() * 4;
        const vz0 = (rng() * 2 - 1) * 5;
        if (z0 < globalMinZ0) globalMinZ0 = z0;
        if (z0 > globalMaxZ0) globalMaxZ0 = z0;
        if (vz0 < globalMinVz0) globalMinVz0 = vz0;
        if (vz0 > globalMaxVz0) globalMaxVz0 = vz0;
        let z = z0, vz = vz0;
        let prevZ = z, prevT = 0;
        const crossings = [];
        for (let i = 1; i <= steps; i++) {
            const s = G.verticalSpringStep(z, vz, K, C, DT);
            z = s[0];
            vz = s[1];
            const t = i * DT;
            if (prevZ < 0 && z >= 0) {
                crossings.push(prevT + (0 - prevZ) / (z - prevZ) * DT);
            }
            prevZ = z;
            prevT = t;
        }
        if (crossings.length < 2) {
            shortCases++;
            continue;
        }
        for (let i = 1; i < crossings.length; i++) {
            const period = crossings[i] - crossings[i - 1];
            intervals++;
            const rel = Math.abs(period - T_REF) / T_REF;
            if (rel > maxRelErr) {
                maxRelErr = rel;
                worstCase = c;
            }
            if (period < minPeriod) minPeriod = period;
            if (period > maxPeriod) maxPeriod = period;
        }
    }
    const groupOk = maxRelErr <= 0.02 && shortCases === 0 && intervals > 0;
    if (!groupOk) allOk = false;
    console.log(
        'B1 damped period: ' + CASES + ' cases, ' + intervals + ' crossing intervals' +
        ', period ' + minPeriod.toFixed(4) + 's to ' + maxPeriod.toFixed(4) + 's (want ' + T_REF + 's)' +
        ', max rel err ' + (maxRelErr * 100).toFixed(3) + '% (worst case ' + worstCase + ')' +
        ', short cases ' + shortCases
    );
}

// Group C: settle. A 3px displacement (case 0 exactly at rest, the
// rest with a random -1 to 1 px/s initial velocity) must fall below
// 1px within 5s of sim time and stay below it through 6s.
{
    let maxAt5 = 0;
    let maxWindow = 0;
    let worstCase = -1;
    let canonicalAt5 = null;
    const step5 = Math.round(5 / DT);
    const steps = Math.round(6 / DT);
    for (let c = 0; c < CASES; c++) {
        const z0 = 3;
        const vz0 = c === 0 ? 0 : (rng() * 2 - 1) * 1;
        let z = z0, vz = vz0;
        let at5 = null;
        let winMax = 0;
        for (let i = 1; i <= steps; i++) {
            const s = G.verticalSpringStep(z, vz, K, C, DT);
            z = s[0];
            vz = s[1];
            if (i === step5) at5 = Math.abs(z);
            if (i >= step5 && Math.abs(z) > winMax) winMax = Math.abs(z);
        }
        if (c === 0) canonicalAt5 = at5;
        if (at5 > maxAt5) {
            maxAt5 = at5;
            worstCase = c;
        }
        if (winMax > maxWindow) maxWindow = winMax;
    }
    const groupOk = maxAt5 < 1 && maxWindow < 1;
    if (!groupOk) allOk = false;
    console.log(
        'B1 settle: ' + CASES + ' cases, 3px displacement' +
        ', canonical |z| at 5s ' + canonicalAt5.toFixed(4) + 'px' +
        ', max |z| at 5s ' + maxAt5.toFixed(4) + 'px (worst case ' + worstCase + ')' +
        ', max |z| over 5s to 6s ' + maxWindow.toFixed(4) + 'px (limit 1px)'
    );
}

// Group D: determinism in sim time. Same seed and same inputs give
// the identical trajectory: a fresh RNG from the seed regenerates
// the case list, and both runs must match exactly at a mid-run
// sample and at the end.
{
    function runCases(list) {
        const out = [];
        const steps = Math.round(6 / DT);
        for (const cs of list) {
            let z = cs.z0, vz = cs.vz0;
            let mid = null;
            for (let i = 1; i <= steps; i++) {
                const s = G.verticalSpringStep(z, vz, K, C, DT);
                z = s[0];
                vz = s[1];
                if (i === 360) mid = z;
            }
            out.push([mid, z, vz]);
        }
        return out;
    }
    const rngD = mulberry32(seed);
    const casesA = [];
    for (let c = 0; c < CASES; c++) {
        casesA.push({ z0: 1 + rngD() * 4, vz0: (rngD() * 2 - 1) * 5 });
    }
    const first = runCases(casesA);
    const rngD2 = mulberry32(seed);
    const casesB = [];
    for (let c = 0; c < CASES; c++) {
        casesB.push({ z0: 1 + rngD2() * 4, vz0: (rngD2() * 2 - 1) * 5 });
    }
    const second = runCases(casesB);
    let mismatches = 0;
    let inputMismatch = 0;
    for (let c = 0; c < CASES; c++) {
        if (casesA[c].z0 !== casesB[c].z0 || casesA[c].vz0 !== casesB[c].vz0) inputMismatch++;
        if (first[c][0] !== second[c][0] || first[c][1] !== second[c][1] || first[c][2] !== second[c][2]) mismatches++;
    }
    const groupOk = mismatches === 0 && inputMismatch === 0;
    if (!groupOk) allOk = false;
    console.log(
        'B1 determinism: ' + CASES + ' cases, 6s each' +
        ', trajectory mismatches ' + mismatches +
        ', regenerated-input mismatches ' + inputMismatch
    );
}

// Non-vacuous check: displacements must span 1 to 5px and initial
// velocities must reach both signs past 4 px/s.
const zSpan = globalMaxZ0 - globalMinZ0;
const notVacuous = zSpan > 3 && globalMinVz0 < -4 && globalMaxVz0 > 4;
if (!notVacuous) allOk = false;
console.log(
    'B1 coverage: z0 ' + globalMinZ0.toFixed(3) + 'px to ' + globalMaxZ0.toFixed(3) + 'px (span ' + zSpan.toFixed(3) + 'px)' +
    ', vz0 ' + globalMinVz0.toFixed(3) + ' to ' + globalMaxVz0.toFixed(3) + ' px/s'
);

console.log('B1 verdict: ' + (allOk ? 'PASS' : 'FAIL'));
process.exit(allOk ? 0 : 1);
