// U4 probe: lay-spring, counted, no browser.
// Loads the real tree/src/game.js at probe runtime and evals it with
// stubbed DOM globals, then drives the real stepSimulation from that
// source (game.js, stepSimulation) on random open lay paths. Nothing
// here is a hand copy of the lay spring, the separation, or the clamp.
// Load-time note: game.js ends in a top-level init() call that starts
// the game loop (loadAssets plus update plus requestAnimationFrame),
// which has no place in a Node probe. The probe replaces that one
// exact trailing line in the loaded text only, never the file, with a
// comment, so loading the source has no side effects beyond creating
// the game state. The lay path itself is untouched verbatim text.
// Deterministic mulberry32 RNG, seed from argv[2] or env SEED,
// default 20261128, seed printed.
// Check 1, the one measured number: 500 random open lay paths, each
// run 600 real sim steps (5 sim seconds at SIM_DT 1/120). A path is
// 4 to 12 buoys on a random walk whose heading stays within 0.8 rad
// of its base heading, gaps 18 to 56px, initial buoy speeds 0 to 2
// (BUOY_MAX_SPEED) in random directions, boat parked far away at
// (60, 60) with zero velocity and zero thrust so no boat collision
// touches the chain. A path is accepted only when its first to last
// distance is over twice the real closingThreshold, so the lay spring
// moving a buoy at most 12px at each end cannot close the chain
// during the run; any case that still closes or tows is counted and
// fails the probe. After every step the offset of every buoy from its
// deployed position is measured. Pass rule: maxOffset at or under
// exactly 12.0px (LAY_MAX_OFFSET) within a 1e-9 floating point
// tolerance, chain open in every case, and maxOffset over 0.5px so
// the pass is not vacuous (the spring must actually move buoys).
// Check 2, clamp exactness: clampBuoyToDeployed called directly on
// buoys pushed to offsets 12.000001, 13, 20, 50, 100, 500px must land
// at exactly 12.0px within 1e-9, buoys at or under 12px must be left
// exactly unchanged, and outward velocity on a clamped buoy must be
// killed to within 1e-12 with the tangential component preserved.
import { readFileSync } from 'node:fs';

const LAY_MAX_OFFSET = 12;
const TOL = 1e-9;
const CASES = 500;
const STEPS = 600;
const MIN_MOVE = 0.5;
const MAX_SPEED = 2;

const seedArg = process.argv[2] !== undefined ? Number(process.argv[2]) : (process.env.SEED !== undefined ? Number(process.env.SEED) : 20261128);
const seed = Number.isFinite(seedArg) ? Math.floor(seedArg) >>> 0 : 20261128;
console.log('U4 seed: ' + seed);

// Load the real geometry module first, the probe-t1.mjs way.
const geoSrc = readFileSync(new URL('../src/geometry.js', import.meta.url), 'utf8');
eval(geoSrc);
const G = globalThis.SubGeo;
if (!G || typeof G.dist !== 'function') {
    console.log('U4 cases: 0/' + CASES + ', maxOffset n/a');
    console.log('U4 verdict: FAIL (real SubGeo missing after load)');
    process.exit(1);
}

// Minimal DOM stubs, enough for the game.js load and sim path only.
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
    console.log('U4 cases: 0/' + CASES + ', maxOffset n/a');
    console.log('U4 verdict: FAIL (expected exactly one top-level init(); call, found ' + initCalls + ')');
    process.exit(1);
}
src = src.replace(/^init\(\);$/m, '// init(); neutralized by the U4 probe: no game loop in Node');
eval(src + '\n;globalThis.__u4 = { boat: boat, Buoy: Buoy, stepSimulation: stepSimulation, clampBuoyToDeployed: clampBuoyToDeployed, closingThreshold: closingThreshold, resetGame: resetGame, SIM_DT: SIM_DT, isOpen: function () { return !chainClosed && !isTowing; } };');

const boat = globalThis.__u4.boat;
const Buoy = globalThis.__u4.Buoy;
const stepSimulation = globalThis.__u4.stepSimulation;
const clampBuoyToDeployed = globalThis.__u4.clampBuoyToDeployed;
const closingThreshold = globalThis.__u4.closingThreshold;
const resetGame = globalThis.__u4.resetGame;
const SIM_DT = globalThis.__u4.SIM_DT;
if (!boat || typeof Buoy !== 'function' || typeof stepSimulation !== 'function' ||
    typeof clampBuoyToDeployed !== 'function' || typeof closingThreshold !== 'function' ||
    typeof resetGame !== 'function' || SIM_DT !== 1 / 120) {
    console.log('U4 cases: 0/' + CASES + ', maxOffset n/a');
    console.log('U4 verdict: FAIL (real stepSimulation, clampBuoyToDeployed, closingThreshold, resetGame, Buoy, or SIM_DT 1/120 missing after load)');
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

function offsetOf(b) {
    return Math.hypot(b.x - b.deployX, b.y - b.deployY);
}

function gapSpread(buoys) {
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 1; i < buoys.length; i++) {
        const g = Math.hypot(buoys[i].x - buoys[i - 1].x, buoys[i].y - buoys[i - 1].y);
        if (g < lo) lo = g;
        if (g > hi) hi = g;
    }
    return hi - lo;
}

// Check 1: random open lay paths through the real stepSimulation.
let maxOffset = 0;
let maxOffsetCase = -1;
let closedCases = 0;
let movedCases = 0;
let spreadBeforeSum = 0;
let spreadAfterSum = 0;
for (let c = 0; c < CASES; c++) {
    // Generate one accepted path: first to last over twice the real
    // closing threshold, so the run cannot close it.
    let buoys = null;
    let accepted = false;
    for (let attempt = 0; attempt < 50 && !accepted; attempt++) {
        const n = 4 + Math.floor(rng() * 9);
        const startX = 250 + rng() * 300;
        const startY = 200 + rng() * 200;
        const base = rng() * 2 * Math.PI;
        const phase = rng() * 2 * Math.PI;
        const cand = [];
        let x = startX;
        let y = startY;
        for (let i = 0; i < n; i++) {
            if (i > 0) {
                const heading = base + 0.8 * Math.sin(phase + i * 0.5);
                const gap = 18 + rng() * 38;
                x += gap * Math.cos(heading);
                y += gap * Math.sin(heading);
            }
            const b = new Buoy(x, y);
            const speed = rng() < 0.1 ? 0 : rng() * MAX_SPEED;
            const dir = rng() * 2 * Math.PI;
            b.vx = speed * Math.cos(dir);
            b.vy = speed * Math.sin(dir);
            cand.push(b);
        }
        const firstLast = Math.hypot(cand[cand.length - 1].x - cand[0].x, cand[cand.length - 1].y - cand[0].y);
        if (firstLast > 2 * closingThreshold(cand)) {
            buoys = cand;
            accepted = true;
        }
    }
    if (!accepted) {
        console.log('U4 cases: ' + c + '/' + CASES + ', maxOffset n/a');
        console.log('U4 verdict: FAIL (no open lay path generated for case ' + c + ')');
        process.exit(1);
    }
    const savedLog = console.log;
    console.log = function () {};
    resetGame();
    console.log = savedLog;
    boat.x = 60;
    boat.y = 60;
    boat.velocityX = 0;
    boat.velocityY = 0;
    boat.angle = 0;
    boat.angularVelocity = 0;
    boat.leftThrust = 0;
    boat.rightThrust = 0;
    boat.buoys = buoys;
    const spreadBefore = gapSpread(buoys);
    let caseMax = 0;
    let stillOpen = true;
    for (let s = 0; s < STEPS; s++) {
        stepSimulation(SIM_DT);
        if (!globalThis.__u4.isOpen()) {
            stillOpen = false;
            break;
        }
        for (let i = 0; i < buoys.length; i++) {
            const off = offsetOf(buoys[i]);
            if (off > caseMax) caseMax = off;
        }
    }
    if (!stillOpen) closedCases++;
    if (caseMax > 1) movedCases++;
    if (caseMax > maxOffset) {
        maxOffset = caseMax;
        maxOffsetCase = c;
    }
    spreadBeforeSum += spreadBefore;
    spreadAfterSum += gapSpread(buoys);
}

const check1Ok = maxOffset <= LAY_MAX_OFFSET + TOL && closedCases === 0 && maxOffset > MIN_MOVE;
console.log('U4 check 1 lay paths: ' + CASES + ' cases, ' + STEPS + ' steps each, maxOffset ' + maxOffset.toFixed(9) + 'px (limit 12.0px, case ' + maxOffsetCase + '), closed or towing cases ' + closedCases + ', cases moved over 1px ' + movedCases + '/' + CASES + ', mean gap spread ' + (spreadBeforeSum / CASES).toFixed(3) + 'px before to ' + (spreadAfterSum / CASES).toFixed(3) + 'px after');

// Check 2: clamp exactness, direct calls on the real function.
let maxClampErr = 0;
let underLimitUnchanged = true;
let outwardKilled = true;
const overOffsets = [12.000001, 13, 20, 50, 100, 500];
for (const off of overOffsets) {
    const b = new Buoy(400, 300);
    const dir = rng() * 2 * Math.PI;
    b.x = 400 + off * Math.cos(dir);
    b.y = 300 + off * Math.sin(dir);
    clampBuoyToDeployed(b);
    const err = Math.abs(offsetOf(b) - LAY_MAX_OFFSET);
    if (err > maxClampErr) maxClampErr = err;
}
const underOffsets = [0, 1, 6, 11.999999, 12];
for (const off of underOffsets) {
    const b = new Buoy(400, 300);
    const dir = rng() * 2 * Math.PI;
    b.x = 400 + off * Math.cos(dir);
    b.y = 300 + off * Math.sin(dir);
    b.vx = 0.3;
    b.vy = -0.2;
    const before = { x: b.x, y: b.y, vx: b.vx, vy: b.vy };
    clampBuoyToDeployed(b);
    if (b.x !== before.x || b.y !== before.y || b.vx !== before.vx || b.vy !== before.vy) underLimitUnchanged = false;
}
{
    const b = new Buoy(400, 300);
    b.x = 420;
    b.y = 300;
    b.vx = 1.5;
    b.vy = 0.7;
    clampBuoyToDeployed(b);
    const outward = b.vx;
    if (Math.abs(outward) > 1e-12 || Math.abs(b.vy - 0.7) > 1e-12 || Math.abs(offsetOf(b) - LAY_MAX_OFFSET) > TOL) outwardKilled = false;
}
const check2Ok = maxClampErr <= TOL && underLimitUnchanged && outwardKilled;
console.log('U4 check 2 clamp exactness: max |offset - 12| ' + maxClampErr.toExponential(3) + 'px over ' + overOffsets.length + ' over-limit offsets, under-limit unchanged exactly: ' + (underLimitUnchanged ? 'yes' : 'NO') + ', outward velocity killed with tangential preserved: ' + (outwardKilled ? 'yes' : 'NO'));

const ok = check1Ok && check2Ok;
console.log('U4 verdict: ' + (ok ? 'PASS' : 'FAIL'));
process.exit(ok ? 0 : 1);
