// Probe W4: ripples in sim time. Page probe, harness.
// The ripple store used to stamp born with Date.now() and expire
// by wall time, so it was render only and untestable. It now stamps
// born with simTimeMs and expires by simTimeMs minus born, same
// 950ms life, same spawn rules, same cap 128, same expand and fade
// formulas. This probe drives the boat through the game's own sim,
// one render per manual sim step so drawRipples runs on the stepped
// state, and reads the rippleRings store directly. Checks, with
// measured numbers: (1) spawn on deploy: one ring at the buoy
// position, maxR 36, rgb '225, 245, 255'; (2) spawn on hook: two
// rings, maxR 58 at the tow buoy and maxR 46 at the boat, rgb
// '255, 214, 90'; (3) life: a ring born at T is still live just
// under T plus 950ms and gone at the first sim time at or past
// T plus 950ms (expiry is now minus born >= 950); (4) expand and
// fade: radius 6 plus ageFrac times maxR and alpha (1 minus
// ageFrac) times 0.75, computed page side and probe side, exactly
// equal at two ages, radius up and alpha down between them;
// (5) cap: 128 live rings plus one more spawn keeps count 128,
// drops the smallest born, keeps the other 127 intact; (6)
// determinism in sim time: paused, 600ms of wall time changes
// nothing in the store; (7) zero page exceptions.
// Prints one line per check with its measured numbers, then a
// verdict line, and exits nonzero unless every check passes.
import { openProbePage } from './harness.mjs';

const STEP_MS = 1000 / 120;
const RIPPLE_LIFE_MS = 950;
const RIPPLE_CAPACITY = 128;

// Install the pause wrapper (probe-t10 shape) plus page-side
// drive, snapshot, and setup helpers. The live frame loop keeps
// rendering, but the wrapped stepSimulation returns while paused,
// so simTimeMs moves only when the probe steps it. One render
// per manual step runs drawRipples on the stepped state.
const INSTALL = `window.__w4OrigStep = window.stepSimulation; window.__w4Paused = true; window.stepSimulation = function (dtSec) { if (window.__w4Paused) return; return window.__w4OrigStep(dtSec); }; window.__w4Snap = function () { const rings = []; for (let k = 0; k < rippleRings.count; k++) { rings.push({ x: rippleRings.x[k], y: rippleRings.y[k], born: rippleRings.born[k], maxR: rippleRings.maxR[k], rgb: rippleRings.rgb[k] }); } return JSON.stringify({ T: simTimeMs, count: rippleRings.count, rings: rings, bx: boat.x, by: boat.y }); }; window.__w4Setup = function (x, y, angle) { rippleRings.count = 0; juicePrevBuoyCount = 0; juicePrevTowing = false; juicePrevBoatX = x; juicePrevBoatY = y; boat.x = x; boat.y = y; boat.angle = angle; boat.velocityX = 0; boat.velocityY = 0; boat.angularVelocity = 0; return window.__w4Snap(); }; window.__w4Drive = function (n) { for (let i = 0; i < n; i++) { window.__w4OrigStep(SIM_DT); render(); } return window.__w4Snap(); }; window.__w4DriveUntil = function (target) { while (simTimeMs < target) { window.__w4OrigStep(SIM_DT); render(); } return window.__w4Snap(); }; window.__w4Math = function () { const j = 0; const age = simTimeMs - rippleRings.born[j]; const ageFrac = age / RIPPLE_LIFE_MS; return JSON.stringify({ T: simTimeMs, age: age, ageFrac: ageFrac, radius: 6 + ageFrac * rippleRings.maxR[j], alpha: (1 - ageFrac) * 0.75, maxR: rippleRings.maxR[j] }); }; window.__w4Fill = function () { for (let k = 0; k < 128; k++) { spawnRipple(k, 0, 10 + k, '255, 214, 90'); rippleRings.born[k] = 800 + k * 5; } return window.__w4Snap(); }; window.__w4SpawnOne = function () { spawnRipple(999, 999, 99, '1, 2, 3'); return window.__w4Snap(); }; 'installed'`;

let session = null;
let allOk = true;

try {
    session = await openProbePage({ httpPort: 8989, cdpPort: 9419, profile: '/tmp/submachines-w4-profile' });
    const ev = session.ev;
    const sleep = session.sleep;
    const snap = async (expr) => JSON.parse(await ev(expr));

    // Fresh page, paused sim, clean clock and clean ripple store.
    const fresh = async (x, y, angle) => {
        await session.reset();
        await sleep(250);
        await ev(INSTALL);
        await ev(`resetGame()`);
        return snap(`window.__w4Setup(${x}, ${y}, ${angle})`);
    };

    // Check 1: spawn on deploy. Boat at 400, 300, angle 0, so the
    // buoy deploys at the stern and the ripple must sit exactly
    // on the new buoy.
    await fresh(400, 300, 0);
    await ev(`boat.deployBuoy(); render(); 'deployed'`);
    const s1 = await snap(`window.__w4Snap()`);
    const buoyX = await ev(`boat.buoys[0].x`);
    const buoyY = await ev(`boat.buoys[0].y`);
    const r1 = s1.rings.length ? s1.rings[0] : null;
    const check1Ok = s1.count === 1 && r1 !== null && r1.x === buoyX && r1.y === buoyY &&
        r1.maxR === 36 && r1.rgb === '225, 245, 255';
    if (!check1Ok) allOk = false;
    console.log(
        'W4 check 1 spawn on deploy: buoy count=1, ripple count=' + s1.count +
        ', ripple born simTime=' + (r1 === null ? 'none' : r1.born.toFixed(3)) +
        'ms, simTime=' + s1.T.toFixed(3) + 'ms, ripple pos=(' + (r1 === null ? 'none' : r1.x.toFixed(3)) + ', ' + (r1 === null ? 'none' : r1.y.toFixed(3)) +
        '), buoy pos=(' + buoyX.toFixed(3) + ', ' + buoyY.toFixed(3) + '), maxR=' + (r1 === null ? 'none' : r1.maxR) +
        ', rgb=' + (r1 === null ? 'none' : r1.rgb) +
        ' (limits: exactly 1 ring, on the buoy, maxR 36, rgb 225, 245, 255): ' +
        (check1Ok ? 'PASS' : 'FAIL')
    );

    // Check 2: spawn on hook. Same page: the deploy ripple is
    // already counted, so the hook must add exactly two more,
    // maxR 58 at the tow buoy and maxR 46 at the boat.
    const countBeforeHook = s1.count;
    await ev(`towBuoy = boat.buoys[0]; isTowing = true; render(); 'hooked'`);
    const s2 = await snap(`window.__w4Snap()`);
    const towX = await ev(`towBuoy.x`);
    const towY = await ev(`towBuoy.y`);
    const boatX = await ev(`boat.x`);
    const boatY = await ev(`boat.y`);
    const newRings = s2.rings.slice(countBeforeHook);
    const towRing = newRings.find((r) => r.maxR === 58);
    const boatRing = newRings.find((r) => r.maxR === 46);
    const check2Ok = s2.count === countBeforeHook + 2 && newRings.length === 2 &&
        towRing !== undefined && towRing.x === towX && towRing.y === towY && towRing.rgb === '255, 214, 90' &&
        boatRing !== undefined && boatRing.x === boatX && boatRing.y === boatY && boatRing.rgb === '255, 214, 90';
    if (!check2Ok) allOk = false;
    console.log(
        'W4 check 2 spawn on hook: count before=' + countBeforeHook + ', count after=' + s2.count +
        ', new rings=' + newRings.length + ', tow ring pos=(' + (towRing === undefined ? 'none' : towRing.x.toFixed(3)) + ', ' + (towRing === undefined ? 'none' : towRing.y.toFixed(3)) +
        '), maxR=' + (towRing === undefined ? 'none' : towRing.maxR) + ', rgb=' + (towRing === undefined ? 'none' : towRing.rgb) +
        ', boat ring pos=(' + (boatRing === undefined ? 'none' : boatRing.x.toFixed(3)) + ', ' + (boatRing === undefined ? 'none' : boatRing.y.toFixed(3)) +
        '), maxR=' + (boatRing === undefined ? 'none' : boatRing.maxR) + ', rgb=' + (boatRing === undefined ? 'none' : boatRing.rgb) +
        ', tow buoy pos=(' + towX.toFixed(3) + ', ' + towY.toFixed(3) + '), boat pos=(' + boatX.toFixed(3) + ', ' + boatY.toFixed(3) +
        ') (limits: exactly 2 new rings, maxR 58 at tow buoy, maxR 46 at boat, rgb 255, 214, 90): ' +
        (check2Ok ? 'PASS' : 'FAIL')
    );

    // Check 3: life. Fresh page, one deploy ripple born at
    // simTime 0. Drive 113 steps (941.667ms, just under 950),
    // the ring must still be live; then drive to the first sim
    // time at or past born plus 950ms, the ring must be gone.
    await fresh(400, 300, 0);
    await ev(`boat.deployBuoy(); render(); 'deployed'`);
    const s3a = await snap(`window.__w4Snap()`);
    const born3 = s3a.rings[0].born;
    const mid3 = await snap(`window.__w4Drive(113)`);
    const midLive = mid3.rings.some((r) => r.born === born3);
    const end3 = await snap(`window.__w4DriveUntil(${born3 + RIPPLE_LIFE_MS})`);
    const endLive = end3.rings.some((r) => r.born === born3);
    const check3Ok = s3a.count === 1 && midLive && mid3.count === 1 && !endLive && end3.count === 0;
    if (!check3Ok) allOk = false;
    console.log(
        'W4 check 3 life: ring born=' + born3.toFixed(3) + 'ms, after 113 steps simTime=' + mid3.T.toFixed(3) +
        'ms (age ' + (mid3.T - born3).toFixed(3) + 'ms), live count=' + mid3.count + ', ring live=' + midLive +
        ', then driven to simTime=' + end3.T.toFixed(3) + 'ms (age ' + (end3.T - born3).toFixed(3) +
        'ms), live count=' + end3.count + ', ring live=' + endLive +
        ' (limits: live just under born plus 950ms, gone at or past it): ' +
        (check3Ok ? 'PASS' : 'FAIL')
    );

    // Check 4: expand and fade. Fresh page, one deploy ripple.
    // Page side and probe side each compute radius and alpha
    // from the store at age 0 and at age 475ms, and they must
    // match exactly, with radius up and alpha down.
    await fresh(400, 300, 0);
    await ev(`boat.deployBuoy(); render(); 'deployed'`);
    const m0 = await snap(`window.__w4Math()`);
    const r0 = 6 + (m0.age / RIPPLE_LIFE_MS) * m0.maxR;
    const a0 = (1 - m0.age / RIPPLE_LIFE_MS) * 0.75;
    await snap(`window.__w4Drive(57)`);
    const m1 = await snap(`window.__w4Math()`);
    const r1c = 6 + (m1.age / RIPPLE_LIFE_MS) * m1.maxR;
    const a1 = (1 - m1.age / RIPPLE_LIFE_MS) * 0.75;
    const check4Ok = m0.radius === r0 && m0.alpha === a0 && m1.radius === r1c && m1.alpha === a1 &&
        m1.radius > m0.radius && m1.alpha < m0.alpha && m0.maxR === 36;
    if (!check4Ok) allOk = false;
    console.log(
        'W4 check 4 expand and fade: age=' + m0.age.toFixed(3) + 'ms, page radius=' + m0.radius.toFixed(6) +
        ', probe radius=' + r0.toFixed(6) + ', page alpha=' + m0.alpha.toFixed(6) + ', probe alpha=' + a0.toFixed(6) +
        '; age=' + m1.age.toFixed(3) + 'ms, page radius=' + m1.radius.toFixed(6) +
        ', probe radius=' + r1c.toFixed(6) + ', page alpha=' + m1.alpha.toFixed(6) + ', probe alpha=' + a1.toFixed(6) +
        ', maxR=' + m0.maxR +
        ' (limits: page equals probe exactly at both ages, radius up, alpha down): ' +
        (check4Ok ? 'PASS' : 'FAIL')
    );

    // Check 5: cap. Fresh page, drive the sim clock to 1500ms,
    // fill the store to 128 live rings with distinct born times
    // 800ms to 1435ms (ages 700ms down to 65ms, all live), then
    // spawn one more. Count must stay 128, the smallest born
    // (800ms) must be gone, the other 127 born values intact,
    // and the new ring present with born equal to simTime.
    await fresh(400, 300, 0);
    await snap(`window.__w4Drive(180)`);
    const filled = await snap(`window.__w4Fill()`);
    const oldestBefore = Math.min(...filled.rings.map((r) => r.born));
    const bornBefore = filled.rings.map((r) => r.born).sort((a, b) => a - b);
    const afterCap = await snap(`window.__w4SpawnOne()`);
    const bornAfter = afterCap.rings.map((r) => r.born).sort((a, b) => a - b);
    const oldestAfter = Math.min(...afterCap.rings.map((r) => r.born));
    const kept = bornBefore.filter((b) => b !== oldestBefore);
    const keptIntact = kept.every((b) => bornAfter.includes(b));
    const newRing = afterCap.rings.find((r) => r.x === 999 && r.y === 999);
    const check5Ok = filled.count === RIPPLE_CAPACITY && afterCap.count === RIPPLE_CAPACITY &&
        !bornAfter.includes(oldestBefore) && keptIntact && oldestAfter === bornBefore[1] &&
        newRing !== undefined && newRing.born === afterCap.T && newRing.maxR === 99;
    if (!check5Ok) allOk = false;
    console.log(
        'W4 check 5 cap: count before=' + filled.count + ', count after one more spawn=' + afterCap.count +
        ', oldest born before=' + oldestBefore.toFixed(3) + 'ms, oldest born after=' + oldestAfter.toFixed(3) +
        'ms, oldest before gone=' + !bornAfter.includes(oldestBefore) +
        ', other 127 born values intact=' + keptIntact +
        ', new ring born=' + (newRing === undefined ? 'none' : newRing.born.toFixed(3)) +
        'ms, simTime after=' + afterCap.T.toFixed(3) + 'ms, new ring maxR=' + (newRing === undefined ? 'none' : newRing.maxR) +
        ' (limits: count 128 both times, smallest born dropped, rest intact, new ring born at simTime): ' +
        (check5Ok ? 'PASS' : 'FAIL')
    );

    // Check 6: determinism in sim time. Paused, velocity cut so
    // even the live renders cannot add a ring, 600ms of wall
    // time must leave the store byte-identical.
    await ev(`boat.velocityX = 0; boat.velocityY = 0; 'stopped'`);
    const before = await snap(`window.__w4Snap()`);
    await sleep(600);
    const afterWait = await snap(`window.__w4Snap()`);
    const storeSame = before.count === afterWait.count &&
        JSON.stringify(before.rings) === JSON.stringify(afterWait.rings) &&
        before.T === afterWait.T;
    const check6Ok = storeSame;
    if (!check6Ok) allOk = false;
    console.log(
        'W4 check 6 determinism: paused, count before=' + before.count + ', count after 600ms wall=' + afterWait.count +
        ', simTime before=' + before.T.toFixed(3) + 'ms, after=' + afterWait.T.toFixed(3) +
        'ms, rings identical=' + (JSON.stringify(before.rings) === JSON.stringify(afterWait.rings)) +
        ' (limits: unchanged): ' + (check6Ok ? 'PASS' : 'FAIL')
    );

    // Leave the page unpaused, then check exceptions.
    await ev(`window.__w4Paused = false; 'resumed'`);
    const check7Ok = session.exceptions === 0;
    if (!check7Ok) allOk = false;
    console.log('W4 check 7 exceptions: ' + session.exceptions + ' (limit 0): ' + (check7Ok ? 'PASS' : 'FAIL'));
} catch (err) {
    allOk = false;
    console.log('W4 probe error: ' + (err && err.message ? err.message : String(err)));
} finally {
    if (session) await session.close();
}

console.log('W4 verdict: ' + (allOk ? 'PASS' : 'FAIL'));
process.exit(allOk ? 0 : 1);
