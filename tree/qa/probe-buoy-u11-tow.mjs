// Probe U11: tow-spring. Page probe, harness.
// The live game tows a closed ring through randomized courses and the
// springDisplacement plus linkCorrection composition must hold every
// segment at its hook-time length: max stretch error at or under
// 1.782 percent, the T8 measured bound. Each course is a fresh random
// ring (n 6 to 12 buoys, radius 80 to 140px, random center, rotation,
// hooked buoy) towed by a random tangential-arc course (2 to 3 arcs,
// radius 120 to 200px, sweep 60 to 120 degrees, speed 120 to 240 px/s,
// tangent start heading, fresh heading per try). The boat is driven
// along the course one SIM_DT step at a time through the real
// stepSimulation with the sim paused, so the live tow spring, the
// live rope solve with the hooked buoy as anchor, and the live
// collision and clamp paths all run exactly as in play. Courses whose
// buoys touch a canvas edge are skipped, not counted: edge clamping
// is a canvas bound, not tow stretch. Eight measured courses per seed.
// Prints one line per course with its measured numbers, then a verdict
// line, and exits nonzero unless every course passes.
import { openProbePage } from './harness.mjs';

const seedArg = Number(process.argv[2]);
const SEED = Number.isFinite(seedArg) ? seedArg : 20261128;
const COURSES = 8;
const STRETCH_LIMIT_PCT = 1.782;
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

// One tangential arc appended to pts. s is the turn side: the arc
// center sits at pos + s * R * left(heading), the angle grows as
// a0 + s * len / R, and the exit heading is s * (-sin aEnd, cos aEnd).
// This is the T8 arc construction, verified against T8: start
// (510, 300) heading north, s -1, R 160, sweep 90 degrees ends at
// (350, 140) heading west, and the second arc s +1 ends at (190, -20)
// heading north, with the exact T8 max stretch 1.782 percent.
function appendArc(pts, pos, h, s, R, sweep, ds) {
    const left = { x: -h.y, y: h.x };
    const center = { x: pos.x + s * R * left.x, y: pos.y + s * R * left.y };
    const a0 = Math.atan2(pos.y - center.y, pos.x - center.x);
    const len = R * sweep;
    const steps = Math.floor(len / ds);
    let p = pos;
    for (let k = 1; k <= steps; k++) {
        const ang = a0 + s * (k * ds) / R;
        p = { x: center.x + R * Math.cos(ang), y: center.y + R * Math.sin(ang) };
        pts.push({ x: p.x, y: p.y });
    }
    const aEnd = a0 + s * sweep;
    return { pos: p, h: { x: s * -Math.sin(aEnd), y: s * Math.cos(aEnd) } };
}

// One random tow course: a perfect-circle ring plus a boat path that
// starts at the hooked buoy with a tangent heading, so the boat tows
// away from the ring instead of driving across it. Returns null when
// the course does not fit the canvas or barely moves the boat.
function drawCourse() {
    const n = 6 + Math.floor(rng() * 7);
    const R = 80 + rng() * 60;
    const cx = R + 30 + rng() * (800 - 2 * R - 60);
    const cy = R + 30 + rng() * (600 - 2 * R - 60);
    const rot = rng() * TAU;
    const hookIdx = Math.floor(rng() * n);
    const hookAng = rot + (hookIdx * TAU) / n;
    const start = { x: cx + R * Math.cos(hookAng), y: cy + R * Math.sin(hookAng) };
    const pts = [];
    let speed = 0;
    for (let tries = 0; tries < 50; tries++) {
        const tdir = rng() < 0.5 ? 1 : -1;
        const ha = hookAng + tdir * (Math.PI / 2);
        let h = { x: Math.cos(ha), y: Math.sin(ha) };
        speed = 120 + rng() * 120;
        const ds = speed / 120;
        const arcs = 2 + Math.floor(rng() * 2);
        const trial = [];
        let pos = start;
        for (let a = 0; a < arcs; a++) {
            const arcR = 120 + rng() * 80;
            const sign = rng() < 0.5 ? 1 : -1;
            const sweep = (60 + rng() * 60) * Math.PI / 180;
            const st = appendArc(trial, pos, h, sign, arcR, sweep, ds);
            pos = st.pos;
            h = st.h;
        }
        if (trial.length < 150) continue;
        if (!trial.every((p) => p.x > 40 && p.x < 760 && p.y > 40 && p.y < 560)) continue;
        const net = Math.hypot(trial[trial.length - 1].x - trial[0].x, trial[trial.length - 1].y - trial[0].y);
        if (net < 100) continue;
        pts.push(...trial);
        break;
    }
    if (pts.length === 0) return null;
    const ring = [];
    for (let i = 0; i < n; i++) {
        const a = rot + (i * TAU) / n;
        ring.push({ x: cx + R * Math.cos(a), y: cy + R * Math.sin(a) });
    }
    return { n, R, hookIdx, speed, ring, pts };
}

let session = null;
let allOk = true;
let worstStretch = 0;
let worstCourse = -1;
let measured = 0;

try {
    session = await openProbePage({ httpPort: 8992, cdpPort: 9422, profile: '/tmp/submachines-u11-profile' });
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
            console.log('U11 course ' + course + ' gen FAIL: no fitting course in ' + MAX_ATTEMPTS + ' draws');
            continue;
        }
        await session.reset();
        await sleep(150);
        await ev(`window.__u11OrigStep = window.stepSimulation; window.__u11Paused = false; window.stepSimulation = function (dtSec) { if (window.__u11Paused) return; return window.__u11OrigStep(dtSec); }; 'installed'`);
        await ev(`window.__u11Paused = true; 'paused'`);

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
            let maxStretch = 0; let maxStep = -1; let clipped = false;
            const coursePts = ${JSON.stringify(setup.pts)};
            for (let k = 0; k < coursePts.length; k++) {
                boat.x = coursePts[k].x; boat.y = coursePts[k].y;
                boat.velocityX = 0; boat.velocityY = 0; boat.leftThrust = 0; boat.rightThrust = 0; boat.angle = 0;
                window.__u11OrigStep(SIM_DT);
                for (let i = 0; i < boat.buoys.length; i++) {
                    if (boat.buoys[i].x <= 0 || boat.buoys[i].x >= 800 || boat.buoys[i].y <= 0 || boat.buoys[i].y >= 600) clipped = true;
                    const d = Math.hypot(boat.buoys[i].x - boat.buoys[(i + 1) % boat.buoys.length].x, boat.buoys[i].y - boat.buoys[(i + 1) % boat.buoys.length].y);
                    const e = Math.abs(d - towLinkLengths[i]) / towLinkLengths[i] * 100;
                    if (e > maxStretch) { maxStretch = e; maxStep = k; }
                }
            }
            const endCx = boat.buoys.reduce((s, b) => s + b.x, 0) / boat.buoys.length;
            const endCy = boat.buoys.reduce((s, b) => s + b.y, 0) / boat.buoys.length;
            return { maxStretch, maxStep, drag: Math.hypot(endCx - startCx, endCy - startCy), steps: coursePts.length, towing: isTowing, closed: chainClosed, clipped };
        })())`));

        await ev(`window.__u11Paused = false; 'resumed'`);

        if (result.clipped) {
            console.log('U11 course ' + course + ': n=' + setup.n + ', R=' + setup.R.toFixed(1) + 'px, speed=' + setup.speed.toFixed(1) + 'px/s, SKIPPED (a buoy touched a canvas edge, max stretch ' + result.maxStretch.toFixed(3) + '% not counted)');
            continue;
        }
        measured++;
        const ok = result.maxStretch <= STRETCH_LIMIT_PCT && result.towing === true && result.closed === true;
        if (!ok) allOk = false;
        if (result.maxStretch > worstStretch) { worstStretch = result.maxStretch; worstCourse = course; }
        console.log(
            'U11 course ' + course + ': n=' + setup.n + ', R=' + setup.R.toFixed(1) + 'px, hook=' + setup.hookIdx +
            ', speed=' + setup.speed.toFixed(1) + 'px/s, steps=' + result.steps +
            ', max stretch=' + result.maxStretch.toFixed(3) + '% at step ' + result.maxStep +
            ' (limit ' + STRETCH_LIMIT_PCT + '%), drag=' + result.drag.toFixed(1) + 'px' +
            ', towing=' + result.towing + ', closed=' + result.closed +
            ': ' + (ok ? 'PASS' : 'FAIL')
        );
    }

    if (measured < COURSES) {
        allOk = false;
        console.log('U11 measured courses: ' + measured + ' (need ' + COURSES + '): FAIL');
    }
    const excOk = session.exceptions === 0;
    if (!excOk) allOk = false;
    console.log('U11 exceptions: ' + session.exceptions + ' (limit 0): ' + (excOk ? 'PASS' : 'FAIL'));
} catch (err) {
    allOk = false;
    console.log('U11 probe error: ' + (err && err.message ? err.message : String(err)));
} finally {
    if (session) await session.close();
}

console.log('U11 verdict: seed=' + SEED + ', courses=' + measured + ', worst stretch=' + worstStretch.toFixed(3) + '% on course ' + worstCourse + ' (limit ' + STRETCH_LIMIT_PCT + '%): ' + (allOk ? 'PASS' : 'FAIL'));
process.exit(allOk ? 0 : 1);
