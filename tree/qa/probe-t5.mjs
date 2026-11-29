// T5 probe: 0 to top time, coast stop time, and top speed from the
// pure steps, no browser. Loads geometry.js the same way unit.mjs
// does and composes spoolStep and velocityStep exactly as game.js
// wires them in updateBoat, with the MAX_SPEED 3 clamp applied after
// each velocity step. The boat runs straight ahead (angle 0, both
// jets equal), so steering is not needed. For each step rate:
// (1) 0 to top: both jet targets 1 from rest over 4 simulated
// seconds; record the seconds until the speed first reaches 2.97
// and the maximum speed seen, converted to m/s (speed in px per
// tuned frame times 60, divided by 50 px per meter).
// (2) Coast: from that run's end state, set both targets 0 (thrust
// spools down through spoolStep as in the game) and record the
// seconds until the speed falls to 0.1 or below.
// Prints one line per rate plus a verdict line, and exits nonzero
// unless at every rate the 0 to top time is within 10 percent of
// 1.30s, the coast time is within 10 percent of 2.52s, the top
// speed is within 5 percent of 3.6 m/s, and the spread of the 0 to
// top times and of the coast times across rates is under 2 percent.
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../src/geometry.js', import.meta.url), 'utf8');
eval(src);

const G = globalThis.SubGeo;
if (!G || typeof G.spoolStep !== 'function' ||
    typeof G.velocityStep !== 'function' ||
    typeof G.dragStep !== 'function') {
    console.log('T5 verdict: FAIL (a pure step function is missing)');
    process.exit(1);
}

const MAX_SPEED = 3;
const TOP_EPS = 2.97;
const STOP_SPEED = 0.1;
// Deterministic baseline 1.30s from the pure composition. The
// Phase 2 live wall-clock probe scattered 1.29 to 1.48s across
// runs (final verification entry, commit 15c7001) and read 1.33s
// on the engine run of 2026-11-18, so 1.48 was one noisy sample.
const TOP_TIME_TARGET = 1.30;
const COAST_TIME_TARGET = 2.52;
const TOP_SPEED_TARGET = 3.6;

function clampSpeed(state) {
    const speed = Math.sqrt(state.vx * state.vx + state.vy * state.vy);
    if (speed > MAX_SPEED) {
        const ratio = MAX_SPEED / speed;
        state.vx *= ratio;
        state.vy *= ratio;
    }
    return Math.min(speed, MAX_SPEED);
}

// One updateBoat step of the pure composition for a straight run:
// spool both jets toward their targets, step the velocity with the
// mean thrust, then clamp the speed.
function stepBoat(state, leftTarget, rightTarget, stepScale) {
    state.leftThrust = G.spoolStep(state.leftThrust, leftTarget, stepScale);
    state.rightThrust = G.spoolStep(state.rightThrust, rightTarget, stepScale);
    const totalPropulsion = (state.leftThrust + state.rightThrust) / 2;
    const velocity = G.velocityStep(state.vx, state.vy, state.angle, totalPropulsion, stepScale);
    state.vx = velocity.vx;
    state.vy = velocity.vy;
    return clampSpeed(state);
}

function spreadOf(values) {
    const min = Math.min(...values);
    const max = Math.max(...values);
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    return mean > 0 && isFinite(mean) ? (max - min) / mean : Infinity;
}

let allOk = true;
const topTimes = [];
const coastTimes = [];

for (const rate of [60, 120, 240]) {
    const stepScale = 60 / rate;
    const dt = 1 / rate;
    const state = {
        vx: 0, vy: 0, angle: 0,
        leftThrust: 0, rightThrust: 0
    };

    // (1) 0 to top over 4 simulated seconds.
    let speed = 0;
    let maxSpeed = 0;
    let topSteps = null;
    const runSteps = Math.round(4 * rate);
    for (let i = 0; i < runSteps; i++) {
        speed = stepBoat(state, 1, 1, stepScale);
        if (speed > maxSpeed) maxSpeed = speed;
        if (topSteps === null && speed >= TOP_EPS) topSteps = i + 1;
    }
    const topSeconds = topSteps === null ? Infinity : topSteps * dt;
    const topSpeedMs = maxSpeed * 60 / 50;

    // (2) Coast from the end state with both targets 0.
    let coastSteps = 0;
    const coastCap = Math.round(20 * rate);
    while (speed > STOP_SPEED && coastSteps < coastCap) {
        speed = stepBoat(state, 0, 0, stepScale);
        coastSteps++;
    }
    const coastSeconds = coastSteps * dt;

    topTimes.push(topSeconds);
    coastTimes.push(coastSeconds);

    if (!(Math.abs(topSeconds - TOP_TIME_TARGET) <= TOP_TIME_TARGET * 0.10)) allOk = false;
    if (!(Math.abs(coastSeconds - COAST_TIME_TARGET) <= COAST_TIME_TARGET * 0.10)) allOk = false;
    if (!(Math.abs(topSpeedMs - TOP_SPEED_TARGET) <= TOP_SPEED_TARGET * 0.05)) allOk = false;

    console.log(
        rate + ' Hz: 0 to top ' + topSeconds.toFixed(3) + 's, top speed ' +
        topSpeedMs.toFixed(3) + ' m/s, coast ' + coastSeconds.toFixed(3) + 's'
    );
}

const topSpread = spreadOf(topTimes);
const coastSpread = spreadOf(coastTimes);
if (!(topSpread < 0.02)) allOk = false;
if (!(coastSpread < 0.02)) allOk = false;

console.log(
    'T5 verdict: ' + (allOk ? 'PASS' : 'FAIL') +
    ' (0 to top spread ' + (topSpread * 100).toFixed(2) + '%, coast spread ' +
    (coastSpread * 100).toFixed(2) + '%)'
);
process.exit(allOk ? 0 : 1);
