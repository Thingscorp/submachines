// Probe U14: tow-drag. Page probe, harness.
// The live game tows a closed ring through random waypoint loops and
// the ring centroid must move: towed centroid drag over 50px per
// course. Each course is a fresh random ring (n 6 to 12 buoys, radius
// 80 to 140px, random center, rotation, hooked buoy) towed by a
// random waypoint loop (4 to 6 waypoints, random positions inside the
// canvas, speed 120 to 240 px/s, boat driven from the hooked buoy
// through the waypoints and back toward the start). The boat is driven
// along the loop one SIM_DT step at a time through the real
// stepSimulation with the sim paused, so the live tow spring, the
// live rope solve with the hooked buoy as anchor, and the live
// collision and clamp paths all run exactly as in play. Courses whose
// buoys touch a canvas edge are skipped, not counted: edge clamping
// is a canvas bound, not tow drag. Eight measured courses per seed.
// The measured number is the MAX centroid displacement from the hook
// position during the course, not the end displacement: a loop returns
// to its start, so a ring towed 184px out and back would read 16px
// net and falsely fail (measured on seed 20261128, courses 2 and 6,
// before this fix). End drag is still printed as context.
// Prints one line per course with its measured numbers, then a verdict
// line, and exits nonzero unless every course passes.
import { openProbePage } from './harness.mjs';

const seedArg = Number(process.argv[2]);
const SEED = Number.isFinite(seedArg) ? seedArg : 20261128;
const COURSES = 8;
const DRAG_LIMIT_PX = 50;
const MAX_ATTEMPTS = 24;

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

// One random tow course: a perfect-circle ring plus a boat path that
// starts at the hooked buoy, visits the waypoints in order, and
// returns to the start, interpolated at ds per step. Returns null
// when the course does not fit the canvas or barely moves the boat.
function drawCourse() {
    const n = 6 + Math.floor(rng() * 7);
    const R = 80 + rng() * 60;
    const cx = R + 30 + rng() * (800 - 2 * R - 60);
    const cy = R + 30 + rng() * (600 - 2 * R - 60);
    const rot = rng() * TAU;
    const hookIdx = Math.floor(rng() * n);
    const hookAng = rot + (hookIdx * TAU) / n;
    const start = { x: cx + R * Math.cos(hookAng), y: cy + R * Math.sin(hookAng) };
    const speed = 120 + rng() * 120;
    const ds = speed / 120;
    const nw = 4 + Math.floor(rng() * 3);
    const wps = [];
    for (let i = 0; i < nw; i++) {
        wps.push({ x: 60 + rng() * 680, y: 60 + rng() * 480 });
    }
    // Path: start, then each waypoint, then back to start. Reject a
    // leg that is too short to move the boat, and a loop whose total
    // length is under 400px, so a passing drag is real towing, not
    // the ring settling in place.
    const nodes = [start, ...wps, start];
    const pts = [];
    let total = 0;
    for (let i = 0; i < nodes.length - 1; i++) {
        const a = nodes[i], b = nodes[i + 1];
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        if (len < 60) return null;
        total += len;
        const steps = Math.max(1, Math.floor(len / ds));
        for (let k = 1; k <= steps; k++) {
            const t = k / steps;
            pts.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
        }
    }
    if (total < 400) return null;
    if (!pts.every((p) => p.x > 40 && p.x < 760 && p.y > 40 && p.y < 560)) return null;
    const ring = [];
    for (let i = 0; i < n; i++) {
        const a = rot + (i * TAU) / n;
        ring.push({ x: cx + R * Math.cos(a), y: cy + R * Math.sin(a) });
    }
    return { n, R, hookIdx, speed, nw, ring, pts, total };
}

let session = null;
let allOk = true;
let worstDrag = Infinity;
let worstCourse = -1;
let measured = 0;

try {
    session = await openProbePage({ httpPort: 8993, cdpPort: 9423, profile: '/tmp/submachines-u14-profile' });
    const ev = session.ev;
    const sleep = session.sleep;

    for (let course = 0; measured < COURSES && course < MAX_ATTEMPTS; course++) {
        let setup = null;
        let attempts = 0;
        while (!setup && attempts < MAX_ATTEMPTS) {
            attempts++;
            setup = drawCourse();
        }
        if (!setup) {
            allOk = false;
            console.log('U14 course ' + course + ' gen FAIL: no fitting course in ' + MAX_ATTEMPTS + ' draws');
            continue;
        }
        await session.reset();
        await sleep(150);
        await ev(`window.__u14OrigStep = window.stepSimulation; window.__u14Paused = false; window.stepSimulation = function (dtSec) { if (window.__u14Paused) return; return window.__u14OrigStep(dtSec); }; 'installed'`);
        await ev(`window.__u14Paused = true; 'paused'`);

        const result = JSON.parse(await ev(`JSON.stringify((() => {
            boat.buoys = ${JSON.stringify(setup.ring)}.map((p) => new Buoy(p.x, p.y));
            for (const b of boat.buoys) { b.deployTime = 0; b.vx = 0; b.vy = 0; }
            const hook = boat.buoys[${setup.hookIdx}];
            boat.x = hook.x; boat.y = hook.y; boat.velocityX = 0; boat.velocityY = 0; boat.angle = 0;
            boat.leftThrust = 0; boat.rightThrust = 0;
            chainClosed = true; isTowing = true; towBuoy = hook;
            towLinkLengths = [];
            for (let i = 0; i < boat.buoys.length; i++) towLinkLengths.push(Math.hypot(boat.buoys[i].x - boat.buoys[(i + 1) % boat.buoys.length].x, boat.buoys[i].y - boat.buoys[(i + 1) % boat.buoys.length].y));
            settleCenter = null; boatIsInsideCircle = false; lastUnhookTime = 0;
            leftJet.value = 0; rightJet.value = 0;
            const startCx = boat.buoys.reduce((s, b) => s + b.x, 0) / boat.buoys.length;
            const startCy = boat.buoys.reduce((s, b) => s + b.y, 0) / boat.buoys.length;
            let clipped = false; let maxDrag = 0;
            const coursePts = ${JSON.stringify(setup.pts)};
            for (let k = 0; k < coursePts.length; k++) {
                boat.x = coursePts[k].x; boat.y = coursePts[k].y;
                boat.velocityX = 0; boat.velocityY = 0; boat.leftThrust = 0; boat.rightThrust = 0; boat.angle = 0;
                window.__u14OrigStep(SIM_DT);
                const ccx = boat.buoys.reduce((s, b) => s + b.x, 0) / boat.buoys.length;
                const ccy = boat.buoys.reduce((s, b) => s + b.y, 0) / boat.buoys.length;
                const dd = Math.hypot(ccx - startCx, ccy - startCy);
                if (dd > maxDrag) maxDrag = dd;
                for (let i = 0; i < boat.buoys.length; i++) {
                    if (boat.buoys[i].x <= 0 || boat.buoys[i].x >= 800 || boat.buoys[i].y <= 0 || boat.buoys[i].y >= 600) clipped = true;
                }
            }
            const endCx = boat.buoys.reduce((s, b) => s + b.x, 0) / boat.buoys.length;
            const endCy = boat.buoys.reduce((s, b) => s + b.y, 0) / boat.buoys.length;
            return { drag: Math.hypot(endCx - startCx, endCy - startCy), maxDrag, steps: coursePts.length, towing: isTowing, closed: chainClosed, clipped };
        })())`));

        await ev(`window.__u14Paused = false; 'resumed'`);

        if (result.clipped) {
            console.log('U14 course ' + course + ': n=' + setup.n + ', R=' + setup.R.toFixed(1) + 'px, speed=' + setup.speed.toFixed(1) + 'px/s, SKIPPED (a buoy touched a canvas edge, drag ' + result.drag.toFixed(1) + 'px not counted)');
            continue;
        }
        measured++;
        const ok = result.maxDrag > DRAG_LIMIT_PX && result.towing === true && result.closed === true;
        if (!ok) allOk = false;
        if (result.maxDrag < worstDrag) { worstDrag = result.maxDrag; worstCourse = course; }
        console.log(
            'U14 course ' + course + ': n=' + setup.n + ', R=' + setup.R.toFixed(1) + 'px, hook=' + setup.hookIdx +
            ', waypoints=' + setup.nw + ', speed=' + setup.speed.toFixed(1) + 'px/s, steps=' + result.steps +
            ', path=' + setup.total.toFixed(1) + 'px, maxDrag=' + result.maxDrag.toFixed(1) + 'px' +
            ' (limit over ' + DRAG_LIMIT_PX + 'px), endDrag=' + result.drag.toFixed(1) + 'px' +
            ', towing=' + result.towing + ', closed=' + result.closed +
            ': ' + (ok ? 'PASS' : 'FAIL')
        );
    }

    if (measured < COURSES) {
        allOk = false;
        console.log('U14 measured courses: ' + measured + ' (need ' + COURSES + '): FAIL');
    }
    const excOk = session.exceptions === 0;
    if (!excOk) allOk = false;
    console.log('U14 exceptions: ' + session.exceptions + ' (limit 0): ' + (excOk ? 'PASS' : 'FAIL'));
} catch (err) {
    allOk = false;
    console.log('U14 probe error: ' + (err && err.message ? err.message : String(err)));
} finally {
    if (session) await session.close();
}

console.log('U14 verdict: seed=' + SEED + ', courses=' + measured + ', worst maxDrag=' + (worstDrag === Infinity ? 'n/a' : worstDrag.toFixed(1) + 'px') + ' on course ' + worstCourse + ' (limit over ' + DRAG_LIMIT_PX + 'px): ' + (allOk ? 'PASS' : 'FAIL'));
process.exit(allOk ? 0 : 1);
