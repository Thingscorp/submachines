// Probe U9: settle-frozen. Page probe, harness.
// A closed ring already sitting on its frozen settle target must not
// move: after settle starts, the ring center and radius are unchanged
// over 5 idle sim seconds (600 steps at SIM_DT 1/120), drift 0.0000%.
// The settle contract under test is the freeze in stepSimulation:
// settleCenter and settleRadius are captured once when settling
// starts and never recomputed, and the rope solver holds the frozen
// segment lengths, so the ring cannot feed back on itself and
// balloon. The frozen radius is the mean buoy distance from the
// frozen center, the circle the ring actually forms: perimeter
// over 2pi is always smaller than that circle for a polygon and
// dragged a settled ring inward (U9 measured 0.003% before the
// fix). Each ring is a perfect circle (random center, radius,
// buoy count 6 to 40, rotation, seeded), so the thrusters see zero
// error at the frozen target and the only motion possible is drift
// from a live recompute or a solver leak. Eight rings per seed.
// Prints one line per ring with its measured numbers, then a verdict
// line, and exits nonzero unless every ring passes.
import { openProbePage } from './harness.mjs';

const seedArg = Number(process.argv[2]);
const SEED = Number.isFinite(seedArg) ? seedArg : 20261128;
const RINGS = 8;
const STEPS = 600; // 5 sim seconds at 120 Hz
const DRIFT_LIMIT_PCT = 0.00005; // prints as 0.0000% at 4 decimals
const FREEZE_TOL_PX = 1e-9;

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
let worstRing = -1;

try {
    session = await openProbePage({ httpPort: 8990, cdpPort: 9420, profile: '/tmp/submachines-u9-profile' });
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

        // Pause control, same shape as probe-w2: wrap stepSimulation
        // once, skipping the original while paused. The live frame loop
        // keeps rendering, but the sim only moves on manual steps.
        await ev(`window.__u9OrigStep = window.stepSimulation; window.__u9Paused = false; window.stepSimulation = function (dtSec) { if (window.__u9Paused) return; return window.__u9OrigStep(dtSec); }; 'installed'`);
        await ev(`window.__u9Paused = true; 'paused'`);

        // Place the ring through real Buoy objects, boat parked at the
        // center with zero velocity, chain closed. The boat sits inside
        // the ring, so no hook exit and no buoy collision can fire.
        await ev(`boat.buoys = ${JSON.stringify(pts)}.map((p) => new Buoy(p.x, p.y)); boat.x = ${cx}; boat.y = ${cy}; boat.velocityX = 0; boat.velocityY = 0; boat.angle = 0; boat.leftThrust = 0; boat.rightThrust = 0; chainClosed = true; isTowing = false; lastUnhookTime = 0; 'placed'`);

        const before = JSON.parse(await ev(`JSON.stringify({ c: circleCenter(boat.buoys), r: chainRadius(boat.buoys), n: boat.buoys.length })`));
        if (before.n !== n) {
            allOk = false;
            console.log('U9 ring ' + ring + ' setup FAIL: expected ' + n + ' buoys, got ' + before.n);
            continue;
        }

        await ev(`for (let i = 0; i < ${STEPS}; i++) window.__u9OrigStep(SIM_DT); 'stepped'`);

        const after = JSON.parse(await ev(`JSON.stringify({ c: circleCenter(boat.buoys), r: chainRadius(boat.buoys), sc: settleCenter, sr: settleRadius, towing: isTowing, closed: chainClosed })`));

        const centerMove = Math.hypot(after.c.x - before.c.x, after.c.y - before.c.y);
        const centerDriftPct = (centerMove / before.r) * 100;
        const radiusDriftPct = (Math.abs(after.r - before.r) / before.r) * 100;
        const driftPct = Math.max(centerDriftPct, radiusDriftPct);
        // Frozen target check, against an independent Node measure:
        // the frozen center is the baseline fitted center, and the
        // frozen radius is the mean buoy distance from it (the circle
        // the ring actually forms), not the perimeter over 2pi.
        let meanR = 0;
        for (const p of pts) meanR += Math.hypot(p.x - before.c.x, p.y - before.c.y);
        meanR /= pts.length;
        const freezeCenterErr = after.sc ? Math.hypot(after.sc.x - before.c.x, after.sc.y - before.c.y) : Infinity;
        const freezeRadiusErr = after.sc ? Math.abs(after.sr - meanR) : Infinity;
        const ok = driftPct < DRIFT_LIMIT_PCT &&
            freezeCenterErr <= FREEZE_TOL_PX && freezeRadiusErr <= FREEZE_TOL_PX &&
            after.towing === false && after.closed === true;
        if (!ok) allOk = false;
        if (driftPct > worstDriftPct) { worstDriftPct = driftPct; worstRing = ring; }
        console.log(
            'U9 ring ' + ring + ': n=' + n + ', center=(' + cx.toFixed(1) + ', ' + cy.toFixed(1) + ')' +
            ', radius=' + before.r.toFixed(4) + 'px, center move=' + centerMove.toExponential(3) + 'px' +
            ' (' + centerDriftPct.toFixed(4) + '%), radius move=' + Math.abs(after.r - before.r).toExponential(3) + 'px' +
            ' (' + radiusDriftPct.toFixed(4) + '%), drift=' + driftPct.toFixed(4) + '% (limit 0.0000%)' +
            ', frozen target err center=' + freezeCenterErr.toExponential(3) + 'px radius=' + freezeRadiusErr.toExponential(3) + 'px' +
            ' (limit 1e-9px), towing=' + after.towing + ', closed=' + after.closed +
            ': ' + (ok ? 'PASS' : 'FAIL')
        );

        await ev(`window.__u9Paused = false; 'resumed'`);
    }

    const excOk = session.exceptions === 0;
    if (!excOk) allOk = false;
    console.log('U9 exceptions: ' + session.exceptions + ' (limit 0): ' + (excOk ? 'PASS' : 'FAIL'));
} catch (err) {
    allOk = false;
    console.log('U9 probe error: ' + (err && err.message ? err.message : String(err)));
} finally {
    if (session) await session.close();
}

console.log('U9 verdict: seed=' + SEED + ', rings=' + RINGS + ', steps per ring=' + STEPS +
    ', worst drift=' + worstDriftPct.toFixed(4) + '% on ring ' + worstRing + ': ' + (allOk ? 'PASS' : 'FAIL'));
process.exit(allOk ? 0 : 1);
