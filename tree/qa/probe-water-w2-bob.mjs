// Probe W2: bob in sim time. Page probe, harness.
// The bob used to read Date.now() in Buoy.draw, so it was render
// only and untestable. It now reads simTimeMs, advanced by SIM_DT
// per stepSimulation step, with the identical formula
// sin(simTimeMs / 550 + bobPhase) * 3, amplitude 3, divisor 550,
// phase spread 2.1 per buoy. This probe deploys 4 buoys through
// the game's own deploy path and checks, with measured numbers:
// (1) each buoy's drawn bob offset equals the formula at the read
// sim time within 1e-9, read off the real draw calls, not pixels;
// (2) buoys are out of phase and the spread matches the 2.1 step;
// (3) the bob is deterministic in sim time, not wall time: paused
// (no steps advancing) it is unchanged over 600ms of wall time,
// then 120 fixed sim steps move it exactly as the formula predicts;
// (4) zero page exceptions.
// Prints one line per check with its measured numbers, then a
// verdict line, and exits nonzero unless every check passes.
import { openProbePage } from './harness.mjs';

const TOL_OFFSET = 1e-9;
const TOL_PHASE = 1e-9;
const TOL_TIME_MS = 1e-6;
const STEPS_ADVANCE = 120;
const ADVANCE_MS = STEPS_ADVANCE * (1 / 120) * 1000;

// One synchronous page read: pause the sim, read simTimeMs and
// every bobPhase, then render once with CanvasRenderingContext2D
// translate spied on, collecting the bob translates (translate
// (0, y) with |y| at most 3 on the main ctx). Buoys draw in depth
// order, not deploy order, so the probe compares sorted offsets.
// The render runs inside one evaluate, so no frame can interleave
// and move simTimeMs mid read.
const SNAP = `JSON.stringify((() => {
    window.__bobPaused = true;
    const T = simTimeMs;
    const phases = boat.buoys.map((b) => b.bobPhase);
    const offsets = [];
    const proto = CanvasRenderingContext2D.prototype;
    const orig = proto.translate;
    proto.translate = function (x, y) {
        if (this === ctx && x === 0 && y >= -3 && y <= 3) offsets.push(y);
        return orig.call(this, x, y);
    };
    try { render(); } finally { proto.translate = orig; }
    return { T, phases, offsets };
})())`;

const expectedOffset = (T, phase) => Math.sin(T / 550 + phase) * 3;

let session = null;
let allOk = true;
const fail = (label) => { allOk = false; console.log(label); };

try {
    session = await openProbePage({ httpPort: 8987, cdpPort: 9417, profile: '/tmp/submachines-w2-profile' });
    const ev = session.ev;
    const sleep = session.sleep;

    await session.reset();
    await sleep(250);

    // Deploy 4 buoys through the game's own deploy path, one at
    // each cardinal point of a circle around (400, 300), so the
    // buoys land apart. deployBuoy drops the buoy 36px astern of
    // the boat, so the boat is placed 36px short of each point.
    const C = { x: 400, y: 300 };
    const R = 110;
    const angles = [-Math.PI / 2, 0, Math.PI / 2, Math.PI];
    for (const a of angles) {
        const px = C.x + R * Math.cos(a);
        const py = C.y + R * Math.sin(a);
        await ev(`boat.angle=0; boat.velocityX=0; boat.velocityY=0; boat.x=${px.toFixed(1)}; boat.y=${(py - 36).toFixed(1)}; boat.deployBuoy();`);
        await sleep(110);
    }
    const n = await ev(`boat.buoys.length`);
    console.log('W2 setup: deployed buoys = ' + n);
    if (n !== 4) { fail('W2 setup FAIL: expected 4 buoys, got ' + n); }

    // Pause control, same shape as probe-t10: wrap stepSimulation
    // once, skipping the original while paused. The live frame loop
    // keeps rendering, so a paused sim still draws, but simTimeMs
    // cannot move. Manual steps call the saved original directly.
    await ev(`window.__bobOrigStep = window.stepSimulation; window.__bobPaused = false; window.stepSimulation = function (dtSec) { if (window.__bobPaused) return; return window.__bobOrigStep(dtSec); }; 'installed'`);

    // Check 1: drawn offset equals the formula at the read sim time.
    const snap1 = JSON.parse(await ev(SNAP));
    const expected1 = snap1.phases.map((p) => expectedOffset(snap1.T, p));
    const drawn1 = [...snap1.offsets].sort((a, b) => a - b);
    const expSorted1 = [...expected1].sort((a, b) => a - b);
    let maxDiff1 = 0;
    if (drawn1.length !== expSorted1.length) {
        maxDiff1 = Infinity;
    } else {
        for (let i = 0; i < drawn1.length; i++) {
            maxDiff1 = Math.max(maxDiff1, Math.abs(drawn1[i] - expSorted1[i]));
        }
    }
    const check1Ok = n === 4 && maxDiff1 <= TOL_OFFSET;
    if (!check1Ok) allOk = false;
    console.log(
        'W2 check 1 formula: T=' + snap1.T.toFixed(3) + 'ms, buoys=' + snap1.phases.length +
        ', drawn offsets=[' + drawn1.map((v) => v.toFixed(6)).join(', ') + ']' +
        ', expected=[' + expSorted1.map((v) => v.toFixed(6)).join(', ') + ']' +
        ', max abs diff=' + (maxDiff1 === Infinity ? 'count mismatch' : maxDiff1.toExponential(3)) +
        ' (limit 1e-9): ' + (check1Ok ? 'PASS' : 'FAIL')
    );

    // Check 2: out of phase, spread matches the 2.1 phase step.
    const phaseSteps = [];
    for (let i = 1; i < snap1.phases.length; i++) phaseSteps.push(snap1.phases[i] - snap1.phases[i - 1]);
    const maxPhaseStepErr = Math.max(...phaseSteps.map((s) => Math.abs(s - 2.1)));
    const spread = Math.max(...drawn1) - Math.min(...drawn1);
    const predSpread = Math.max(...expSorted1) - Math.min(...expSorted1);
    const spreadErr = Math.abs(spread - predSpread);
    const check2Ok = maxPhaseStepErr <= TOL_PHASE && spreadErr <= TOL_OFFSET && spread > 1;
    if (!check2Ok) allOk = false;
    console.log(
        'W2 check 2 phase spread: phases=[' + snap1.phases.map((v) => v.toFixed(3)).join(', ') + ']' +
        ', phase steps=[' + phaseSteps.map((v) => v.toFixed(6)).join(', ') + ']' +
        ', max step err vs 2.1=' + maxPhaseStepErr.toExponential(3) +
        ', offset spread=' + spread.toFixed(6) + 'px, predicted=' + predSpread.toFixed(6) +
        'px, spread err=' + spreadErr.toExponential(3) + ' (limits 1e-9, spread over 1px): ' +
        (check2Ok ? 'PASS' : 'FAIL')
    );

    // Check 3: deterministic in sim time, not wall time. Paused,
    // 600ms of wall time must move nothing; then 120 fixed sim
    // steps (exactly 1000 sim ms) must move the offset exactly as
    // the formula predicts at the new sim time.
    const tBefore = await ev(`simTimeMs`);
    await sleep(600);
    const tAfterWait = await ev(`simTimeMs`);
    const waitDelta = tAfterWait - tBefore;
    const offBefore = expectedOffset(tBefore, snap1.phases[0]);
    const offAfterWait = expectedOffset(tAfterWait, snap1.phases[0]);
    await ev(`for (let i = 0; i < ${STEPS_ADVANCE}; i++) window.__bobOrigStep(SIM_DT); 'advanced'`);
    const snap2 = JSON.parse(await ev(SNAP));
    const tAfterSteps = snap2.T;
    const stepDelta = tAfterSteps - tAfterWait;
    const stepDeltaErr = Math.abs(stepDelta - ADVANCE_MS);
    const expected2 = snap2.phases.map((p) => expectedOffset(snap2.T, p));
    const drawn2 = [...snap2.offsets].sort((a, b) => a - b);
    const expSorted2 = [...expected2].sort((a, b) => a - b);
    let maxDiff2 = 0;
    if (drawn2.length !== expSorted2.length) {
        maxDiff2 = Infinity;
    } else {
        for (let i = 0; i < drawn2.length; i++) {
            maxDiff2 = Math.max(maxDiff2, Math.abs(drawn2[i] - expSorted2[i]));
        }
    }
    const check3Ok = waitDelta === 0 && offAfterWait === offBefore &&
        stepDeltaErr <= TOL_TIME_MS && maxDiff2 <= TOL_OFFSET;
    if (!check3Ok) allOk = false;
    console.log(
        'W2 check 3 determinism: paused T before wait=' + tBefore.toFixed(3) + 'ms' +
        ', T after 600ms wall=' + tAfterWait.toFixed(3) + 'ms, wait delta=' + waitDelta.toFixed(6) +
        'ms, buoy0 offset before=' + offBefore.toFixed(6) + ', after wait=' + offAfterWait.toFixed(6) +
        '; advanced ' + STEPS_ADVANCE + ' sim steps, T=' + tAfterSteps.toFixed(3) + 'ms' +
        ', step delta=' + stepDelta.toFixed(6) + 'ms (expected ' + ADVANCE_MS.toFixed(3) +
        'ms, err ' + stepDeltaErr.toExponential(3) + '), drawn vs formula max abs diff=' +
        (maxDiff2 === Infinity ? 'count mismatch' : maxDiff2.toExponential(3)) +
        ' (limits: wait delta 0, step err 1e-6ms, offset 1e-9): ' + (check3Ok ? 'PASS' : 'FAIL')
    );

    // Leave the page unpaused, then check exceptions.
    await ev(`window.__bobPaused = false; 'resumed'`);
    const check4Ok = session.exceptions === 0;
    if (!check4Ok) allOk = false;
    console.log('W2 check 4 exceptions: ' + session.exceptions + ' (limit 0): ' + (check4Ok ? 'PASS' : 'FAIL'));
} catch (err) {
    allOk = false;
    console.log('W2 probe error: ' + (err && err.message ? err.message : String(err)));
} finally {
    if (session) await session.close();
}

console.log('W2 verdict: ' + (allOk ? 'PASS' : 'FAIL'));
process.exit(allOk ? 0 : 1);
