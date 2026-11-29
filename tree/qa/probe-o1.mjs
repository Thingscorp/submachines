// Probe O1: flat-data.
// Part A (node, loads geometry.js like unit.mjs): SubGeo.ropeStepArrays
// must match SubGeo.ropeStep over at least 200 randomized cases
// (random rings, random displacements, anchor and no anchor, open
// and closed), and the same out buffer instance must come back from
// 1000 calls. Prints the max position diff.
// Part B (browser, mirrors qa/rope.mjs CDP setup, old headless
// Chrome, proxy env vars unset, ports 8997 and 9427): one evaluate
// script on the live page returns JSON booleans proving the wake
// store, the ripple store, and the bearings array keep their array
// instances through play, spawns, expiries, resets, and firing, and
// that a bearing slot object is reused after a despawn.
// Exit nonzero unless the Part A diff is within 1e-9 and every
// Part B boolean is true.
import { readFileSync } from 'node:fs';
import { openProbePage } from './harness.mjs';

// --- Part A ---
const src = readFileSync(new URL('../src/geometry.js', import.meta.url), 'utf8');
eval(src);
const G = globalThis.SubGeo;
if (!G || typeof G.ropeStepArrays !== 'function') {
    console.log('O1 Part A FAIL: SubGeo.ropeStepArrays not defined');
    process.exit(1);
}

// Deterministic RNG (mulberry32) so the randomized cases repeat.
let rngState = 123456789;
function rnd() {
    rngState |= 0;
    rngState = (rngState + 0x6D2B79F5) | 0;
    let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const CASES = 240;
let maxDiff = 0;
for (let c = 0; c < CASES; c++) {
    const n = 2 + Math.floor(rnd() * 11); // 2 to 12 points
    const closed = rnd() < 0.5;
    const cx = (rnd() - 0.5) * 600;
    const cy = (rnd() - 0.5) * 600;
    const radius = 20 + rnd() * 180;
    const points = [];
    for (let i = 0; i < n; i++) {
        const a = (i / n) * 2 * Math.PI + rnd() * 0.3;
        points.push({
            x: cx + radius * Math.cos(a) + (rnd() - 0.5) * 30,
            y: cy + radius * Math.sin(a) + (rnd() - 0.5) * 30
        });
    }
    const linkCount = closed ? n : n - 1;
    const restLengths = [];
    for (let i = 0; i < linkCount; i++) restLengths.push(5 + rnd() * 115);
    const anchorIndex = rnd() < 0.5 ? -1 : Math.floor(rnd() * n);
    const iterations = 1 + Math.floor(rnd() * 5);
    const expected = G.ropeStep(points, restLengths, closed, anchorIndex, iterations);
    const xy = new Float64Array(n * 2);
    for (let i = 0; i < n; i++) {
        xy[i * 2] = points[i].x;
        xy[i * 2 + 1] = points[i].y;
    }
    const out = new Float64Array(n * 2);
    const ret = G.ropeStepArrays(xy, n, restLengths, closed, anchorIndex, iterations, out);
    if (ret !== out) {
        console.log('O1 Part A FAIL: ropeStepArrays did not return the out instance in case ' + c);
        process.exit(1);
    }
    for (let i = 0; i < n; i++) {
        maxDiff = Math.max(maxDiff, Math.abs(out[i * 2] - expected[i].x), Math.abs(out[i * 2 + 1] - expected[i].y));
    }
}
console.log('O1 Part A cases: ' + CASES + ' randomized, max position diff: ' + maxDiff.toExponential(3));

// The same out buffer instance must be returned across 1000 calls.
{
    const n = 6;
    const xy = new Float64Array(n * 2);
    for (let i = 0; i < n; i++) {
        xy[i * 2] = i * 37.5;
        xy[i * 2 + 1] = (i % 3) * 21.25;
    }
    const out = new Float64Array(n * 2);
    let same = 0;
    for (let k = 0; k < 1000; k++) {
        const restLengths = [];
        for (let i = 0; i < n; i++) restLengths.push(20 + (k % 50));
        if (G.ropeStepArrays(xy, n, restLengths, true, k % 3 === 0 ? 0 : -1, 3, out) === out) same++;
    }
    console.log('O1 Part A buffer identity: ' + same + '/1000 calls returned the same out instance');
    if (same !== 1000) {
        console.log('O1 Part A FAIL: out buffer identity');
        process.exit(1);
    }
}
const partAOk = maxDiff <= 1e-9;
console.log('O1 Part A: ' + (partAOk ? 'PASS' : 'FAIL') + ' (diff limit 1e-9)');

// --- Part B ---
let booleans = null;
let session = null;
try {
    session = await openProbePage({ httpPort: 8997, cdpPort: 9427, profile: '/tmp/submachines-o1-profile' });
    const ev = session.ev;
    const sleep = session.sleep;

    const raw = await ev(`JSON.stringify((() => {
        const r = {};
        const wakeStore = wakeTrail;
        const wx = wakeTrail.x, wy = wakeTrail.y, wb = wakeTrail.born, wsp = wakeTrail.speed, wa = wakeTrail.angle;
        r.wakeFieldsAreFloat64 = [wx, wy, wb, wsp, wa].every(a => a instanceof Float64Array);
        boat.angle = Math.PI / 2;
        boat.velocityX = 2.5;
        boat.velocityY = 0;
        for (let f = 0; f < 6; f++) {
            for (let s = 0; s < 8; s++) stepSimulation(SIM_DT);
            render();
        }
        r.wakeCountAfterPlay = wakeTrail.count;
        r.wakeGrewDuringPlay = wakeTrail.count > 0;
        r.wakeSameInstanceAfterPlay = wakeTrail === wakeStore && wakeTrail.x === wx && wakeTrail.y === wy && wakeTrail.born === wb && wakeTrail.speed === wsp && wakeTrail.angle === wa;
        boat.x = 80;
        boat.y = 80;
        render();
        r.wakeCountAfterTeleport = wakeTrail.count;
        r.wakeSameInstanceAfterTeleport = wakeTrail === wakeStore && wakeTrail.x === wx;
        const ripStore = rippleRings;
        const rx = rippleRings.x, ry = rippleRings.y, rb = rippleRings.born, rm = rippleRings.maxR, rrgb = rippleRings.rgb;
        r.rippleFieldsOk = [rx, ry, rb, rm].every(a => a instanceof Float64Array) && Array.isArray(rrgb);
        const ripBefore = rippleRings.count;
        spawnRipple(200, 200, 36, '225, 245, 255');
        spawnRipple(250, 220, 46, '225, 245, 255');
        spawnRipple(300, 240, 58, '255, 214, 90');
        r.rippleCountAfterSpawn = rippleRings.count;
        r.rippleSpawnedThree = rippleRings.count === ripBefore + 3;
        rippleRings.born[ripBefore] = simTimeMs - 10000;
        drawRipples();
        r.rippleCountAfterExpiry = rippleRings.count;
        r.rippleExpiredOne = rippleRings.count === ripBefore + 2;
        r.rippleSameInstances = rippleRings === ripStore && rippleRings.x === rx && rippleRings.y === ry && rippleRings.born === rb && rippleRings.maxR === rm && rippleRings.rgb === rrgb;
        const bearingsArr = bearings;
        resetGame();
        r.bearingsSameAfterReset = bearings === bearingsArr && bearings.length === 0;
        fireCannon();
        r.bearingsSameAfterFire = bearings === bearingsArr && bearings.length === 1;
        const slot0 = bearings.length ? bearings[0] : null;
        r.firstBearingVx = slot0 ? slot0.vx : null;
        if (slot0) slot0.traveled = 10000;
        updateBearings(1);
        r.bearingsDespawned = bearings.length === 0 && bearings === bearingsArr;
        fireCannon();
        r.bearingSlotReused = bearings.length === 1 && bearings[0] === slot0;
        r.bearingsSameAtEnd = bearings === bearingsArr;
        return r;
    })())`);
    booleans = JSON.parse(raw);
    console.log('O1 Part B JSON: ' + raw);
} catch (err) {
    console.log('O1 Part B error: ' + (err && err.message ? err.message : err));
} finally {
    if (session) await session.close();
}

const __exc = session ? session.exceptions : 0;
const boolKeys = booleans ? Object.keys(booleans).filter(k => typeof booleans[k] === 'boolean') : [];
const partBOk = !!booleans && __exc === 0 && boolKeys.length > 0 && boolKeys.every(k => booleans[k] === true);
console.log('O1 Part B booleans: ' + (booleans ? boolKeys.filter(k => booleans[k]).length + '/' + boolKeys.length + ' true' : 'none returned') + ', exceptions: ' + __exc);
console.log('O1 Part B: ' + (partBOk ? 'PASS' : 'FAIL'));
const ok = partAOk && partBOk;
console.log('O1 verdict: ' + (ok ? 'PASS' : 'FAIL'));
process.exit(ok ? 0 : 1);
