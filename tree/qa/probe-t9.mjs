// T9 probe: frame independence across the T2 to T5 scenarios, no
// browser. Loads geometry.js the same way unit.mjs does and reruns
// the probe-t2 through probe-t5 scenario compositions in one file
// at 60, 120, and 240 Hz. Metrics: spool up time, spool down time,
// steering turn time, steering radius, drift peak (speed gated at
// speed 1.5 or more, as in probe-t4), grip recovery time, 0 to top
// time, coast time, top speed.
// Measurement rule: every threshold crossing time (spool 0.9 and
// 0.1, turn angle PI, grip 5 percent, speed 2.97, coast 0.1) is
// interpolated linearly inside the final step between the previous
// and current values. Drift peak, radius, and top speed are not
// crossings and are reported as sampled, with no interpolation.
// Prints one line per metric with the three rate values and the
// spread in percent, defined as (max - min) / mean times 100, plus
// a verdict line, and exits nonzero unless every metric spread is
// under 2 percent.
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../src/geometry.js', import.meta.url), 'utf8');
eval(src);

const G = globalThis.SubGeo;
if (!G || typeof G.spoolStep !== 'function' ||
    typeof G.steeringStep !== 'function' ||
    typeof G.velocityStep !== 'function' ||
    typeof G.dragStep !== 'function') {
    console.log('T9 verdict: FAIL (a pure step function is missing)');
    process.exit(1);
}

const MAX_SPEED = 3;
const RATES = [60, 120, 240];

// Crossing time inside the final step: steps is the 1 based count
// of steps taken, prev and curr bracket the threshold.
function crossTime(steps, prev, curr, threshold, dt) {
    if (curr === prev) return steps * dt;
    let fraction = (threshold - prev) / (curr - prev);
    if (fraction < 0) fraction = 0;
    if (fraction > 1) fraction = 1;
    return (steps - 1 + fraction) * dt;
}

function spreadPct(values) {
    const min = Math.min(...values);
    const max = Math.max(...values);
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    return mean > 0 && isFinite(mean) ? (max - min) / mean * 100 : Infinity;
}

function clampSpeed(state) {
    const speed = Math.sqrt(state.vx * state.vx + state.vy * state.vy);
    if (speed > MAX_SPEED) {
        const ratio = MAX_SPEED / speed;
        state.vx *= ratio;
        state.vy *= ratio;
    }
    return Math.min(speed, MAX_SPEED);
}

// Full composition from probe-t4: spool both jets, steer on the
// pre-step forward component, then step velocity with mean thrust.
function stepBoatFull(state, leftTarget, rightTarget, stepScale) {
    state.leftThrust = G.spoolStep(state.leftThrust, leftTarget, stepScale);
    state.rightThrust = G.spoolStep(state.rightThrust, rightTarget, stepScale);
    const preFx = Math.cos(state.angle - Math.PI / 2);
    const preFy = Math.sin(state.angle - Math.PI / 2);
    const preForward = state.vx * preFx + state.vy * preFy;
    const diff = state.leftThrust - state.rightThrust;
    const steering = G.steeringStep(state.angularVelocity, state.angle, diff, preForward, stepScale);
    state.angularVelocity = steering.angularVelocity;
    state.angle = steering.angle;
    const totalPropulsion = (state.leftThrust + state.rightThrust) / 2;
    const velocity = G.velocityStep(state.vx, state.vy, state.angle, totalPropulsion, stepScale);
    state.vx = velocity.vx;
    state.vy = velocity.vy;
    return clampSpeed(state);
}

// Straight composition from probe-t5: spool both jets, step the
// velocity with the mean thrust, then clamp the speed.
function stepBoatStraight(state, leftTarget, rightTarget, stepScale) {
    state.leftThrust = G.spoolStep(state.leftThrust, leftTarget, stepScale);
    state.rightThrust = G.spoolStep(state.rightThrust, rightTarget, stepScale);
    const totalPropulsion = (state.leftThrust + state.rightThrust) / 2;
    const velocity = G.velocityStep(state.vx, state.vy, state.angle, totalPropulsion, stepScale);
    state.vx = velocity.vx;
    state.vy = velocity.vy;
    return clampSpeed(state);
}

// T2 scenario: spool from 0 toward 1 to the 0.9 crossing, and from
// 1 toward 0 to the 0.1 crossing.
function spoolTimes(stepScale, dt) {
    const MAX_STEPS = 100000;
    let value = 0;
    let steps = 0;
    let up = Infinity;
    while (steps < MAX_STEPS) {
        const prev = value;
        value = G.spoolStep(value, 1, stepScale);
        steps++;
        if (value >= 0.9) { up = crossTime(steps, prev, value, 0.9, dt); break; }
    }
    value = 1;
    steps = 0;
    let down = Infinity;
    while (steps < MAX_STEPS) {
        const prev = value;
        value = G.spoolStep(value, 0, stepScale);
        steps++;
        if (value <= 0.1) { down = crossTime(steps, prev, value, 0.1, dt); break; }
    }
    return { up, down };
}

// T3 scenario: turn in place to PI with diff 2 and forwardSpeed 0,
// then radius at top speed with diff 1 and forwardSpeed 3 over 3
// simulated seconds, radius sampled as in probe-t3.
function steeringTimes(stepScale, dt, rate) {
    const MAX_STEPS = 1000000;
    let angle = 0;
    let angularVelocity = 0;
    let steps = 0;
    let turn = Infinity;
    while (steps < MAX_STEPS) {
        const prevAngle = angle;
        const r = G.steeringStep(angularVelocity, angle, 2, 0, stepScale);
        angularVelocity = r.angularVelocity;
        angle = r.angle;
        steps++;
        if (angle >= Math.PI) { turn = crossTime(steps, prevAngle, angle, Math.PI, dt); break; }
    }
    angularVelocity = 0;
    angle = 0;
    const radiusSteps = Math.round(3 * rate);
    for (let i = 0; i < radiusSteps; i++) {
        const r = G.steeringStep(angularVelocity, angle, 1, 3, stepScale);
        angularVelocity = r.angularVelocity;
        angle = r.angle;
    }
    const radius = 180 / (angularVelocity * 60);
    return { turn, radius };
}

// T4 scenario: run up to speed 2.97, full lock turn for 1.5
// simulated seconds recording the peak drift over steps at speed
// 1.5 or more, then grip recovery with the angle frozen and no
// propulsion to the 5 percent lateral crossing.
// Drift peaks are compared over the same physical interval
// at every rate, because the speed gate exits at a different
// step at each rate while the heading is still rotating.
function driftAndGrip(stepScale, dt, rate) {
    const state = {
        vx: 0, vy: 0, angle: 0, angularVelocity: 0,
        leftThrust: 0, rightThrust: 0
    };
    let speed = 0;
    const runUpSteps = Math.round(4 * rate);
    for (let i = 0; i < runUpSteps && speed < 2.97; i++) {
        speed = stepBoatFull(state, 1, 1, stepScale);
    }
    const driftSamples = [];
    let gateExitTime = 0;
    const turnSteps = Math.round(1.5 * rate);
    for (let i = 0; i < turnSteps; i++) {
        const stepSpeed = stepBoatFull(state, 1, -1, stepScale);
        const endTime = (i + 1) * dt;
        if (stepSpeed >= 1.5) {
            gateExitTime = endTime;
            const fx = Math.cos(state.angle - Math.PI / 2);
            const fy = Math.sin(state.angle - Math.PI / 2);
            const cosDrift = (state.vx * fx + state.vy * fy) / stepSpeed;
            const clamped = Math.max(-1, Math.min(1, cosDrift));
            const drift = Math.acos(clamped) * 180 / Math.PI;
            driftSamples.push({ endTime, drift });
        }
    }
    const frozenAngle = state.angle;
    const gfx = Math.cos(frozenAngle - Math.PI / 2);
    const gfy = Math.sin(frozenAngle - Math.PI / 2);
    const lateralStart = state.vx * (-gfy) + state.vy * gfx;
    const lateralTarget = 0.05 * Math.abs(lateralStart);
    let gripSteps = 0;
    let lateral = lateralStart;
    let grip = Infinity;
    const gripCap = Math.round(10 * rate);
    while (Math.abs(lateral) >= lateralTarget && gripSteps < gripCap) {
        const prevLateral = lateral;
        const velocity = G.velocityStep(state.vx, state.vy, frozenAngle, 0, stepScale);
        state.vx = velocity.vx;
        state.vy = velocity.vy;
        clampSpeed(state);
        lateral = velocity.lateral;
        gripSteps++;
        if (Math.abs(lateral) < lateralTarget) {
            grip = crossTime(gripSteps, Math.abs(prevLateral), Math.abs(lateral), lateralTarget, dt);
        }
    }
    if (grip === Infinity) grip = gripSteps * dt;
    return { driftSamples, gateExitTime, grip };
}

// T5 scenario: 0 to top over 4 simulated seconds to the 2.97
// crossing with the top speed sampled, then coast with both
// targets 0 to the 0.1 crossing.
function dragTimes(stepScale, dt, rate) {
    const state = {
        vx: 0, vy: 0, angle: 0,
        leftThrust: 0, rightThrust: 0
    };
    let speed = 0;
    let maxSpeed = 0;
    let top = Infinity;
    const runSteps = Math.round(4 * rate);
    for (let i = 0; i < runSteps; i++) {
        const prevSpeed = speed;
        speed = stepBoatStraight(state, 1, 1, stepScale);
        if (speed > maxSpeed) maxSpeed = speed;
        if (top === Infinity && speed >= 2.97) {
            top = crossTime(i + 1, prevSpeed, speed, 2.97, dt);
        }
    }
    const topSpeedMs = maxSpeed * 60 / 50;
    let coastSteps = 0;
    let coast = Infinity;
    const coastCap = Math.round(20 * rate);
    while (speed > 0.1 && coastSteps < coastCap) {
        const prevSpeed = speed;
        speed = stepBoatStraight(state, 0, 0, stepScale);
        coastSteps++;
        if (speed <= 0.1) {
            coast = crossTime(coastSteps, prevSpeed, speed, 0.1, dt);
        }
    }
    if (coast === Infinity) coast = coastSteps * dt;
    return { top, coast, topSpeedMs };
}

const spoolUp = [];
const spoolDown = [];
const turnTimes = [];
const radii = [];
const driftResults = [];
const gripTimes = [];
const topTimes = [];
const coastTimes = [];
const topSpeeds = [];

for (const rate of RATES) {
    const stepScale = 60 / rate;
    const dt = 1 / rate;
    const spool = spoolTimes(stepScale, dt);
    spoolUp.push(spool.up);
    spoolDown.push(spool.down);
    const steering = steeringTimes(stepScale, dt, rate);
    turnTimes.push(steering.turn);
    radii.push(steering.radius);
    const drift = driftAndGrip(stepScale, dt, rate);
    driftResults.push(drift);
    gripTimes.push(drift.grip);
    const drag = dragTimes(stepScale, dt, rate);
    topTimes.push(drag.top);
    coastTimes.push(drag.coast);
    topSpeeds.push(drag.topSpeedMs);
}

let allOk = true;
function report(label, values, format) {
    const spread = spreadPct(values);
    if (!(spread < 2)) allOk = false;
    console.log(
        label + ': ' +
        values.map((v, i) => RATES[i] + ' Hz ' + format(v)).join(', ') +
        ', spread ' + spread.toFixed(2) + '%'
    );
}

const commonWindowEnd = Math.min(...driftResults.map((d) => d.gateExitTime));
const driftPeaks = driftResults.map((d) => {
    let peak = 0;
    for (const sample of d.driftSamples) {
        if (sample.endTime <= commonWindowEnd + 1e-9 && sample.drift > peak) peak = sample.drift;
    }
    return peak;
});

const sec = (v) => v.toFixed(3) + 's';
report('spool up', spoolUp, sec);
report('spool down', spoolDown, sec);
report('steering turn', turnTimes, sec);
report('steering radius', radii, (v) => v.toFixed(1) + 'px');
console.log('drift window end: ' + commonWindowEnd.toFixed(4) + 's');
report('drift peak', driftPeaks, (v) => v.toFixed(1) + ' deg');
report('grip recovery', gripTimes, sec);
report('0 to top', topTimes, sec);
report('coast', coastTimes, sec);
report('top speed', topSpeeds, (v) => v.toFixed(3) + ' m/s');

console.log('T9 verdict: ' + (allOk ? 'PASS' : 'FAIL'));
process.exit(allOk ? 0 : 1);
