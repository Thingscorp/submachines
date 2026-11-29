// T4 probe: drift angle and grip recovery from the pure steps, no
// browser. Loads geometry.js the same way unit.mjs does and composes
// spoolStep, steeringStep, and velocityStep exactly as game.js wires
// them in updateBoat, with the MAX_SPEED 3 clamp applied after each
// velocity step. For each step rate:
// (1) run up with both jet targets 1 until speed reaches 2.97 or 4
// simulated seconds pass.
// (2) full-lock turn for 1.5 simulated seconds, jet targets left 1 and
// right -1; the drift angle each step is the angle between the
// velocity vector and the heading; record the peak over gated steps.
// (3) grip recovery: freeze the angle, set propulsion 0, and record
// the seconds until the lateral component falls under 5 percent of
// its value at the start of this phase.
// Prints one line per rate plus a verdict line, and exits nonzero
// unless peak drift is between 15 and 30 degrees at every rate and
// grip recovery is 0.6s or less at every rate.
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../src/geometry.js', import.meta.url), 'utf8');
eval(src);

const G = globalThis.SubGeo;
if (!G || typeof G.spoolStep !== 'function' ||
    typeof G.steeringStep !== 'function' ||
    typeof G.velocityStep !== 'function') {
    console.log('T4 verdict: FAIL (a pure step function is missing)');
    process.exit(1);
}

const MAX_SPEED = 3;

function clampSpeed(state) {
    const speed = Math.sqrt(state.vx * state.vx + state.vy * state.vy);
    if (speed > MAX_SPEED) {
        const ratio = MAX_SPEED / speed;
        state.vx *= ratio;
        state.vy *= ratio;
    }
    return Math.min(speed, MAX_SPEED);
}

// One updateBoat step of the pure composition: spool both jets toward
// their targets, steer on the pre-step forward component, then step
// the velocity along the new angle with the mean thrust.
function stepBoat(state, leftTarget, rightTarget, stepScale) {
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

let allOk = true;

for (const rate of [60, 120, 240]) {
    const stepScale = 60 / rate;
    const dt = 1 / rate;
    const state = {
        vx: 0, vy: 0, angle: 0, angularVelocity: 0,
        leftThrust: 0, rightThrust: 0
    };

    // (1) Run up.
    let speed = 0;
    const runUpSteps = Math.round(4 * rate);
    for (let i = 0; i < runUpSteps && speed < 2.97; i++) {
        speed = stepBoat(state, 1, 1, stepScale);
    }

    // (2) Full-lock turn.
    // Drift is only defined while the boat is moving at speed; a
    // pivoting boat with near-zero velocity has no drift angle.
    let peakDrift = 0;
    let gatedSteps = 0;
    const turnSteps = Math.round(1.5 * rate);
    for (let i = 0; i < turnSteps; i++) {
        const stepSpeed = stepBoat(state, 1, -1, stepScale);
        if (stepSpeed >= 1.5) {
            gatedSteps++;
            const fx = Math.cos(state.angle - Math.PI / 2);
            const fy = Math.sin(state.angle - Math.PI / 2);
            const cosDrift = (state.vx * fx + state.vy * fy) / stepSpeed;
            const clamped = Math.max(-1, Math.min(1, cosDrift));
            const drift = Math.acos(clamped) * 180 / Math.PI;
            if (drift > peakDrift) peakDrift = drift;
        }
    }

    // (3) Grip recovery with the angle frozen and no propulsion.
    const frozenAngle = state.angle;
    const gfx = Math.cos(frozenAngle - Math.PI / 2);
    const gfy = Math.sin(frozenAngle - Math.PI / 2);
    const lateralStart = state.vx * (-gfy) + state.vy * gfx;
    const lateralTarget = 0.05 * Math.abs(lateralStart);
    let gripSteps = 0;
    let lateral = lateralStart;
    const gripCap = Math.round(10 * rate);
    while (Math.abs(lateral) >= lateralTarget && gripSteps < gripCap) {
        const velocity = G.velocityStep(state.vx, state.vy, frozenAngle, 0, stepScale);
        state.vx = velocity.vx;
        state.vy = velocity.vy;
        clampSpeed(state);
        lateral = velocity.lateral;
        gripSteps++;
    }
    const gripSeconds = gripSteps * dt;

    if (!(peakDrift >= 15 && peakDrift <= 30)) allOk = false;
    if (!(gripSeconds <= 0.6)) allOk = false;

    console.log(
        rate + ' Hz: peak drift ' + peakDrift.toFixed(1) + ' deg, gated steps ' + gatedSteps + ', grip ' + gripSeconds.toFixed(3) + 's'
    );
}

console.log('T4 verdict: ' + (allOk ? 'PASS' : 'FAIL'));
process.exit(allOk ? 0 : 1);
