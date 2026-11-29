// Probe U13: ring-drift. Page probe, harness.
// A closed ring already sitting on its frozen settle target must not
// move and must not deform: over 600 steps (5 idle sim seconds at
// SIM_DT 1/120) the ring drift is 0.0000% and the max segment error
// is 0.0000%. Drift is the U9 measure (max of center move and
// chainRadius move as a percent of radius). Segment error is new
// here and is what drift alone cannot see: buoys sliding around the
// circle keep the center and the radius but change the segment
// lengths, so each segment is measured in the probe against its own
// starting length with Math.hypot, not the game dist. Each ring is
// a perfect circle (random center, radius, buoy count 6 to 40,
// rotation, seeded), so the thrusters see zero error at the frozen
// target and the only motion possible is drift from a live recompute,
// a solver leak, or a tangential slide. Eight rings per seed.
// Prints one line per ring with its measured numbers, then a verdict
// line, and exits nonzero unless every ring passes.
import { openProbePage } from './harness.mjs';

const seedArg = Number(process.argv[2]);
const SEED = Number.isFinite(seedArg) ? seedArg : 20261128;
const RINGS = 8;
const STEPS = 600; // 5 sim seconds at 120 Hz
const DRIFT_LIMIT_PCT = 0.00005; // prints as 0.0000% at 4 decimals
const SEG_LIMIT_PCT = 0.00005; // prints as 0.0000% at 4 decimals

// mulberry32, seeded and deterministic per seed.
const rng = (() => {
    let a = SEED >>> 0;
    return () => {
        a |= 0; a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
})();

const TAU = 2 * Math.PI;

let session = null;
let allOk = true;
let worstDriftPct = 0;
let worstDriftRing = 0;
let worstSegPct = 0;
let worstSegRing = 0;

try {
    session = await openProbePage({ httpPort: 8994, cdpPort: 9424, profile: '/tmp/submachines-u13-profile' });
    const ev = session.ev;
    const sleep = session.sleep;

    for (let ring = 0; ring < RINGS; ring++) {
        // Random perfect circle, fully on the 800 by 600 canvas with
        // a 20px margin so every buoy stays in bounds for the fit.
        const n = 6 + Math.floor(rng() * 35);
        const R = 60 + rng() * 120;
        const cx = R + 20 + rng() * (800 - 2 * R - 40);
        const cy = R + 20 + rng() * (600 - 2 * R - 40);
        const rot = rng() * TAU;
        const pts = [];
        for (let i = 0; i < n; i++) {
            const a = rot + (i * TAU) / n;
            pts.push({ x: cx + R * Math.cos(a), y: cy + R * Math.sin(a) });
        }

        await session.reset();
        await sleep(150);

        // Pause control, same shape as probe-u9: wrap stepSimulation
        // once, skipping the original while paused. The live frame loop
        // keeps rendering, but the sim only moves on manual steps.
        await ev(`window.__u13OrigStep = window.stepSimulation; window.__u13Paused = false; window.stepSimulation = function (dtSec) { if (window.__u13Paused) return; return window.__u13OrigStep(dtSec); }; 'installed'`);
        await ev(`window.__u13Paused = true; 'paused'`);

        // Place the ring through real Buoy objects, boat parked at the
        // center with zero velocity, chain closed. The boat sits inside
        // the ring, so no hook exit and no buoy collision can fire.
        await ev(`boat.buoys = ${JSON.stringify(pts)}.map((p) => new Buoy(p.x, p.y)); boat.x = ${cx}; boat.y = ${cy}; boat.velocityX = 0; boat.velocityY = 0; boat.angle = 0; boat.leftThrust = 0; boat.rightThrust = 0; chainClosed = true; isTowing = false; lastUnhookTime = 0; 'placed'`);

        const before = JSON.parse(await ev(`JSON.stringify({ c: circleCenter(boat.buoys), r: chainRadius(boat.buoys), n: boat.buoys.length, pos: boat.buoys.map((b) => ({ x: b.x, y: b.y })) })`));
        if (before.n !== n) {
            allOk = false;
            console.log('U13 ring ' + ring + ' setup FAIL: expected ' + n + ' buoys, got ' + before.n);
            continue;
        }

        // Starting segment lengths, measured in the probe with
        // Math.hypot over the read-back positions, in ring order,
        // closing the loop from the last buoy back to the first.
        const startLen = [];
        let startSum = 0;
        for (let i = 0; i < n; i++) {
            const a = before.pos[i];
            const b = before.pos[(i + 1) % n];
            const d = Math.hypot(b.x - a.x, b.y - a.y);
            startLen.push(d);
            startSum += d;
        }
        const meanStartLen = startSum / n;

        await ev(`for (let i = 0; i < ${STEPS}; i++) window.__u13OrigStep(SIM_DT); 'stepped'`);

        const after = JSON.parse(await ev(`JSON.stringify({ c: circleCenter(boat.buoys), r: chainRadius(boat.buoys), pos: boat.buoys.map((b) => ({ x: b.x, y: b.y })), towing: isTowing, closed: chainClosed })`));

        const centerMove = Math.hypot(after.c.x - before.c.x, after.c.y - before.c.y);
        const centerDriftPct = (centerMove / before.r) * 100;
        const radiusDriftPct = (Math.abs(after.r - before.r) / before.r) * 100;
        const driftPct = Math.max(centerDriftPct, radiusDriftPct);

        let maxSegErrPx = -1; // first segment sets it, so a zero-error ring reports segment 0, not -1
        let maxSegIdx = 0;
        for (let i = 0; i < n; i++) {
            const a = after.pos[i];
            const b = after.pos[(i + 1) % n];
            const d = Math.hypot(b.x - a.x, b.y - a.y);
            const e = Math.abs(d - startLen[i]);
            if (e > maxSegErrPx) { maxSegErrPx = e; maxSegIdx = i; }
        }
        const segErrPct = (maxSegErrPx / meanStartLen) * 100;

        const ok = driftPct < DRIFT_LIMIT_PCT &&
            segErrPct < SEG_LIMIT_PCT &&
            after.towing === false && after.closed === true;
        if (!ok) allOk = false;
        if (driftPct > worstDriftPct) { worstDriftPct = driftPct; worstDriftRing = ring; }
        if (segErrPct > worstSegPct) { worstSegPct = segErrPct; worstSegRing = ring; }
        console.log(
            'U13 ring ' + ring + ': n=' + n + ', center=(' + cx.toFixed(1) + ', ' + cy.toFixed(1) + ')' +
            ', radius=' + before.r.toFixed(4) + 'px, center move=' + centerMove.toExponential(3) + 'px' +
            ' (' + centerDriftPct.toFixed(4) + '%), radius move=' + Math.abs(after.r - before.r).toExponential(3) + 'px' +
            ' (' + radiusDriftPct.toFixed(4) + '%), drift=' + driftPct.toFixed(4) + '% (limit 0.0000%)' +
            ', max segment error=' + maxSegErrPx.toExponential(3) + 'px on segment ' + maxSegIdx +
            ' (' + segErrPct.toFixed(4) + '% of mean ' + meanStartLen.toFixed(4) + 'px, limit 0.0000%)' +
            ', towing=' + after.towing + ', closed=' + after.closed +
            ': ' + (ok ? 'PASS' : 'FAIL')
        );

        await ev(`window.__u13Paused = false; 'resumed'`);
    }

    const excOk = session.exceptions === 0;
    if (!excOk) allOk = false;
    console.log('U13 exceptions: ' + session.exceptions + ' (limit 0): ' + (excOk ? 'PASS' : 'FAIL'));
} catch (err) {
    allOk = false;
    console.log('U13 probe error: ' + (err && err.message ? err.message : String(err)));
} finally {
    if (session) await session.close();
}

console.log('U13 verdict: seed=' + SEED + ', rings=' + RINGS + ', steps per ring=' + STEPS +
    ', worst drift=' + worstDriftPct.toFixed(4) + '% on ring ' + worstDriftRing +
    ', worst segment error=' + worstSegPct.toFixed(4) + '% on ring ' + worstSegRing +
    ': ' + (allOk ? 'PASS' : 'FAIL'));
process.exit(allOk ? 0 : 1);
