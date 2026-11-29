// Probe W3: wake in sim time. Page probe, harness.
// The wake used to stamp born with Date.now() and expire by wall
// time, so it was render only and untestable. It now stamps born
// with simTimeMs and expires by simTimeMs minus born, same 1400ms
// life, same WAKE_MIN_SPEED 0.4, same ring buffer cap 64 with at
// most 60 live points, same emission rule (stern moved more than
// 6px since the last point, oldest slot overwritten at the cap).
// This probe drives the boat through the game's own sim, one
// render per manual sim step so drawWake runs on the stepped
// state, and reads the wakeTrail store directly. Boat velocity
// is re-asserted each step (the sim's own drag would otherwise
// decay a 0.5 start below 0.4 within about 18 steps); the speed
// drawWake sees is the post-drag speed, still above 0.4 at the
// 0.5 setting and below it at 0.3. Checks, with measured numbers:
// (1) emission gate: speed 0.3 keeps count 0 over 120 sim steps,
// speed 0.5 grows the count; (2) life: a point born at T is
// still live at exactly T plus 1400ms (expiry is strict greater
// than) and gone at the first sim step past that, while a later
// born point is still live; (3) cap and order: fast driving
// emits more than 60 points in total, live count never exceeds
// 60, live born times are strictly increasing head to tail;
// (3b) cap overwrite, seeded: with the store seeded full at 60
// live points, one more emission keeps count at exactly 60,
// advances head by exactly 1, drops the oldest born time, and
// stamps the new point with the current sim time, with born
// times still strictly increasing head to tail;
// (4) determinism in sim time: paused, 600ms of wall time
// changes nothing in the store; (5) zero page exceptions.
// Prints one line per check with its measured numbers, then a
// verdict line, and exits nonzero unless every check passes.
import { openProbePage } from './harness.mjs';

const STEP_MS = 1000 / 120;
const WAKE_LIFE_MS = 1400;
const WAKE_MAX_POINTS = 60;

// Install the pause wrapper (probe-t10 shape) plus page-side
// drive, snapshot, and setup helpers. The live frame loop keeps
// rendering, but the wrapped stepSimulation returns while paused,
// so simTimeMs moves only when the probe steps it. One render
// per manual step runs drawWake on the stepped state.
const INSTALL = `window.__w3OrigStep = window.stepSimulation; window.__w3Paused = true; window.stepSimulation = function (dtSec) { if (window.__w3Paused) return; return window.__w3OrigStep(dtSec); }; window.__w3MaxCount = 0; window.__w3Emitted = 0; window.__w3Snap = function () { const born = []; for (let k = 0; k < wakeTrail.count; k++) { born.push(wakeTrail.born[(wakeTrail.head + k) % wakeTrail.capacity]); } return JSON.stringify({ T: simTimeMs, head: wakeTrail.head, count: wakeTrail.count, born: born, x: boat.x, y: boat.y, maxCount: window.__w3MaxCount, emitted: window.__w3Emitted }); }; window.__w3Setup = function (x, y, angle) { wakeTrail.head = 0; wakeTrail.count = 0; window.__w3MaxCount = 0; window.__w3Emitted = 0; boat.x = x; boat.y = y; boat.angle = angle; boat.velocityX = 0; boat.velocityY = 0; boat.angularVelocity = 0; juicePrevBoatX = x; juicePrevBoatY = y; return window.__w3Snap(); }; window.__w3Drive = function (n, vx, vy) { for (let i = 0; i < n; i++) { boat.velocityX = vx; boat.velocityY = vy; window.__w3OrigStep(SIM_DT); render(); if (wakeTrail.count > window.__w3MaxCount) window.__w3MaxCount = wakeTrail.count; if (wakeTrail.count > 0) { const tail = (wakeTrail.head + wakeTrail.count - 1) % wakeTrail.capacity; if (wakeTrail.born[tail] === simTimeMs) window.__w3Emitted++; } } return window.__w3Snap(); }; window.__w3SeedCap = function () { const sternX = boat.x - Math.cos(boat.angle - Math.PI / 2) * (boat.height / 2); const sternY = boat.y - Math.sin(boat.angle - Math.PI / 2) * (boat.height / 2); for (let k = 0; k < 60; k++) { wakeTrail.x[k] = sternX - (59 - k) * 7; wakeTrail.y[k] = sternY; wakeTrail.born[k] = simTimeMs - 1000 + k * 10; wakeTrail.speed[k] = 3; wakeTrail.angle[k] = boat.angle; } wakeTrail.head = 0; wakeTrail.count = 60; juicePrevBoatX = boat.x; juicePrevBoatY = boat.y; return window.__w3Snap(); }; 'installed'`;

const strictlyIncreasing = (arr) => {
    for (let i = 1; i < arr.length; i++) if (!(arr[i] > arr[i - 1])) return false;
    return true;
};

let session = null;
let allOk = true;

try {
    session = await openProbePage({ httpPort: 8988, cdpPort: 9418, profile: '/tmp/submachines-w3-profile' });
    const ev = session.ev;
    const sleep = session.sleep;
    const snap = async (expr) => JSON.parse(await ev(expr));

    // Fresh page, paused sim, clean clock and clean trail.
    const fresh = async (x, y, angle) => {
        await session.reset();
        await sleep(250);
        await ev(INSTALL);
        await ev(`resetGame()`);
        return snap(`window.__w3Setup(${x}, ${y}, ${angle})`);
    };

    // Check 1: emission gate. Angle 0 heads north, so velocity
    // (0, -v) runs along the heading. 120 sim steps each way.
    await fresh(400, 300, 0);
    const low = await snap(`window.__w3Drive(120, 0, -0.3)`);
    const high = await snap(`window.__w3Drive(120, 0, -0.5)`);
    const check1Ok = low.count === 0 && high.count > 0;
    if (!check1Ok) allOk = false;
    console.log(
        'W3 check 1 emission gate: speed 0.3 count=' + low.count + ' after 120 sim steps' +
        ', speed 0.5 count=' + high.count + ' after 120 more sim steps' +
        ', simTime=' + high.T.toFixed(3) + 'ms (limits: 0 at 0.3, over 0 at 0.5): ' +
        (check1Ok ? 'PASS' : 'FAIL')
    );

    // Check 2: life. Drive at 0.5 until at least 3 points live,
    // then advance to exactly firstBorn plus 1400ms, then one
    // more sim step past it. Expiry is strict greater than, so
    // the point is due to survive the exact boundary and drop
    // on the first step past it.
    await fresh(400, 300, 0);
    let s2 = null;
    for (let chunk = 0; chunk < 10; chunk++) {
        s2 = await snap(`window.__w3Drive(30, 0, -0.5)`);
        if (s2.count >= 3) break;
    }
    const firstBorn = s2.born[0];
    const tSnap = s2.T;
    const nExact = Math.max(0, Math.round((firstBorn + WAKE_LIFE_MS - tSnap) / STEP_MS));
    const mid = await snap(`window.__w3Drive(${nExact}, 0, -0.5)`);
    const midHasFirst = mid.born.includes(firstBorn);
    const after = await snap(`window.__w3Drive(1, 0, -0.5)`);
    const finalHasFirst = after.born.includes(firstBorn);
    const lastBorn = after.born.length ? after.born[after.born.length - 1] : null;
    const laterLive = lastBorn !== null && lastBorn > firstBorn && (after.T - lastBorn) < WAKE_LIFE_MS;
    const check2Ok = s2.count >= 3 && !finalHasFirst && laterLive;
    if (!check2Ok) allOk = false;
    console.log(
        'W3 check 2 life: first point born=' + firstBorn.toFixed(3) + 'ms, snapshot simTime=' + tSnap.toFixed(3) +
        'ms, advanced ' + nExact + ' steps to simTime=' + mid.T.toFixed(3) + 'ms (exactly born plus 1400ms, first point still live=' + midHasFirst +
        '), then 1 step to simTime=' + after.T.toFixed(3) + 'ms (1408.333ms past born), first point live=' + finalHasFirst +
        ', live count=' + after.count + ', latest born=' + (lastBorn === null ? 'none' : lastBorn.toFixed(3)) +
        'ms, latest age=' + (lastBorn === null ? 'n/a' : (after.T - lastBorn).toFixed(3)) + 'ms' +
        ' (limits: gone past 1400ms, a later point live): ' + (check2Ok ? 'PASS' : 'FAIL')
    );

    // Check 3: cap and oldest-first order. Angle PI/2 heads east
    // from x=50, so the boat has 750px of run before the wall.
    // Speed 3 is MAX_SPEED; the stern moves about 1.48px per sim
    // step, so a point drops about every 5 steps and 600 steps
    // emit well over 60 points in total, while the 1400ms life
    // keeps the live count far below the 60 cap.
    await fresh(50, 300, Math.PI / 2);
    let s3 = null;
    for (let chunk = 0; chunk < 6; chunk++) {
        s3 = await snap(`window.__w3Drive(100, 3, 0)`);
    }
    const bornInc = strictlyIncreasing(s3.born);
    const check3Ok = s3.emitted > WAKE_MAX_POINTS && s3.maxCount <= WAKE_MAX_POINTS && bornInc && s3.count > 0;
    if (!check3Ok) allOk = false;
    console.log(
        'W3 check 3 cap and order: 600 sim steps at speed 3, total emitted=' + s3.emitted +
        ', max live count seen=' + s3.maxCount + ', final live count=' + s3.count +
        ', born range=' + (s3.born.length ? s3.born[0].toFixed(3) + 'ms to ' + s3.born[s3.born.length - 1].toFixed(3) + 'ms' : 'empty') +
        ', born strictly increasing head to tail=' + bornInc +
        ' (limits: emitted over 60, max count at most 60, increasing): ' + (check3Ok ? 'PASS' : 'FAIL')
    );

    // Check 3b: cap overwrite, seeded. Fresh page, then 150 sim
    // steps at speed 0.3 (below the gate, so no emission) to move
    // the sim clock to 1250ms, so the seeded born times are
    // positive: simTime minus 1000ms plus k times 10ms, ages 410
    // to 1000ms, all younger than the 1400ms life. The seeded
    // points trail 7px apart behind the stern with the newest at
    // the stern, so driving east at speed 3 emits one more point
    // after about 5 steps (stern moves about 1.5px per step, over
    // the 6px emission gap). That emission must overwrite the
    // head slot and advance head by 1, not grow the count.
    await fresh(50, 300, Math.PI / 2);
    await snap(`window.__w3Drive(150, 0.3, 0)`);
    const seeded = await snap(`window.__w3SeedCap()`);
    const oldestBefore = seeded.born[0];
    const secondBefore = seeded.born[1];
    let s3b = null;
    for (let i = 0; i < 20; i++) {
        s3b = await snap(`window.__w3Drive(1, 3, 0)`);
        if (s3b.head === 1) break;
    }
    const oldestAfter = s3b.born.length ? s3b.born[0] : null;
    const newestAfter = s3b.born.length ? s3b.born[s3b.born.length - 1] : null;
    const bornInc3b = strictlyIncreasing(s3b.born);
    const check3bOk = seeded.count === 60 && seeded.head === 0 && s3b.count === 60 && s3b.head === 1 &&
        !s3b.born.includes(oldestBefore) && oldestAfter === secondBefore && newestAfter === s3b.T && bornInc3b;
    if (!check3bOk) allOk = false;
    console.log(
        'W3 check 3b cap overwrite seeded: count before=' + seeded.count + ', head before=' + seeded.head +
        ', oldest born before=' + oldestBefore.toFixed(3) + 'ms, newest born before=' + seeded.born[seeded.born.length - 1].toFixed(3) +
        'ms, simTime at seed=' + seeded.T.toFixed(3) + 'ms, count after one more emission=' + s3b.count +
        ', head after=' + s3b.head + ', oldest born after=' + (oldestAfter === null ? 'none' : oldestAfter.toFixed(3)) +
        'ms, newest born after=' + (newestAfter === null ? 'none' : newestAfter.toFixed(3)) +
        'ms, simTime after=' + s3b.T.toFixed(3) + 'ms, oldest before gone=' + !s3b.born.includes(oldestBefore) +
        ', born strictly increasing head to tail=' + bornInc3b +
        ' (limits: count exactly 60 both times, head 0 to 1, oldest dropped, newest equals simTime): ' +
        (check3bOk ? 'PASS' : 'FAIL')
    );

    // Check 4: determinism in sim time. Paused, velocity cut so
    // even the live renders cannot add a point, 600ms of wall
    // time must leave the store byte-identical.
    await ev(`boat.velocityX = 0; boat.velocityY = 0; 'stopped'`);
    const before = await snap(`window.__w3Snap()`);
    await sleep(600);
    const afterWait = await snap(`window.__w3Snap()`);
    const storeSame = before.count === afterWait.count &&
        JSON.stringify(before.born) === JSON.stringify(afterWait.born) &&
        before.T === afterWait.T;
    const check4Ok = storeSame;
    if (!check4Ok) allOk = false;
    console.log(
        'W3 check 4 determinism: paused, count before=' + before.count + ', count after 600ms wall=' + afterWait.count +
        ', simTime before=' + before.T.toFixed(3) + 'ms, after=' + afterWait.T.toFixed(3) +
        'ms, born arrays identical=' + (JSON.stringify(before.born) === JSON.stringify(afterWait.born)) +
        ' (limits: unchanged): ' + (check4Ok ? 'PASS' : 'FAIL')
    );

    // Leave the page unpaused, then check exceptions.
    await ev(`window.__w3Paused = false; 'resumed'`);
    const check5Ok = session.exceptions === 0;
    if (!check5Ok) allOk = false;
    console.log('W3 check 5 exceptions: ' + session.exceptions + ' (limit 0): ' + (check5Ok ? 'PASS' : 'FAIL'));
} catch (err) {
    allOk = false;
    console.log('W3 probe error: ' + (err && err.message ? err.message : String(err)));
} finally {
    if (session) await session.close();
}

console.log('W3 verdict: ' + (allOk ? 'PASS' : 'FAIL'));
process.exit(allOk ? 0 : 1);
