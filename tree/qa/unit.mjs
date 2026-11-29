// Unit tests for src/geometry.js. Plain node asserts, no dependencies.
// geometry.js attaches to window in a browser and to globalThis in node,
// so load it by evaluating the source and read root.SubGeo back.
import { readFileSync } from 'node:fs';
import assert from 'node:assert';

const src = readFileSync(new URL('../src/geometry.js', import.meta.url), 'utf8');
eval(src);

const G = globalThis.SubGeo;
assert(G, 'window.SubGeo must be defined');

const TAU = 2 * Math.PI;
const BOUNDS = { width: 800, height: 600 };

// --- dist ---
assert.strictEqual(G.dist({ x: 0, y: 0 }, { x: 3, y: 4 }), 5);
assert.strictEqual(G.dist({ x: 1, y: 1 }, { x: 1, y: 1 }), 0);
assert(Math.abs(G.dist({ x: -2, y: -1 }, { x: 2, y: 2 }) - 5) < 1e-12);

// --- circleCenter ---
// Regular ring of 8 buoys around (400, 300): centroid is the ring center.
const ring = [];
for (let i = 0; i < 8; i++) {
    const a = (i * TAU) / 8;
    ring.push({ x: 400 + 100 * Math.cos(a), y: 300 + 100 * Math.sin(a) });
}
const ctr = G.circleCenter(ring, BOUNDS);
assert(Math.abs(ctr.x - 400) < 1e-9, 'ring centroid x');
assert(Math.abs(ctr.y - 300) < 1e-9, 'ring centroid y');

// Empty list falls back to the bounds center.
assert.deepStrictEqual(G.circleCenter([], BOUNDS), { x: 400, y: 300 });

// Off-screen buoys are excluded.
assert.deepStrictEqual(
    G.circleCenter([{ x: -10, y: -10 }, { x: 100, y: 100 }, { x: 900, y: 700 }], BOUNDS),
    { x: 100, y: 100 }
);

// All buoys off screen falls back to the bounds center.
assert.deepStrictEqual(G.circleCenter([{ x: -10, y: -10 }], BOUNDS), { x: 400, y: 300 });

// --- chainRadius ---
// Square chain: 3 open segments of 100, closing segment of 100.
const square = [
    { x: 100, y: 100 },
    { x: 200, y: 100 },
    { x: 200, y: 200 },
    { x: 100, y: 200 },
];
assert(Math.abs(G.chainRadius(square, false) - 300 / TAU) < 1e-9, 'open square perimeter');
assert(Math.abs(G.chainRadius(square, true) - 400 / TAU) < 1e-9, 'closed square perimeter');

// Regular hexagon ring, side 100: closed perimeter 600.
const hexagon = [];
for (let i = 0; i < 6; i++) {
    const a = (i * TAU) / 6;
    hexagon.push({ x: 100 * Math.cos(a), y: 100 * Math.sin(a) });
}
assert(Math.abs(G.chainRadius(hexagon, true) - 600 / TAU) < 1e-6, 'regular polygon ring radius');

// Fewer than 2 buoys gives 0.
assert.strictEqual(G.chainRadius([{ x: 0, y: 0 }], true), 0);
assert.strictEqual(G.chainRadius([], false), 0);

// --- closingThreshold ---
// Dense chain: gap 5 < floor 30, the floor wins.
assert.strictEqual(G.closingThreshold([{ x: 0, y: 0 }, { x: 3, y: 4 }], 30), 30);
// Sparse chain: average gap 100, 100 * 0.9 = 90 scales past the floor.
assert.strictEqual(
    G.closingThreshold([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 200, y: 0 }], 30),
    90
);
// Fewer than 2 buoys returns the floor.
assert.strictEqual(G.closingThreshold([{ x: 0, y: 0 }], 30), 30);
assert.strictEqual(G.closingThreshold([], 30), 30);

// --- isInsideChain ---
// Point inside the square chain.
assert.strictEqual(G.isInsideChain({ x: 150, y: 150 }, square), true);
// Point outside the square chain.
assert.strictEqual(G.isInsideChain({ x: 500, y: 500 }, square), false);
// On the ring (39px from a buoy, outside the polygon): margin counts as inside.
assert.strictEqual(G.isInsideChain({ x: 100, y: 61 }, square), true);
// Far outside and past the margin: outside.
assert.strictEqual(G.isInsideChain({ x: 100, y: 40 }, square), false);
// Empty chain: ray cast over nothing is outside.
assert.strictEqual(G.isInsideChain({ x: 150, y: 150 }, []), false);

// --- springDisplacement ---
// A 0.3 spring closes 30 percent of the gap in one step.
assert.deepStrictEqual(
    G.springDisplacement({ x: 0, y: 0 }, { x: 100, y: 50 }, 0.3),
    { x: 30, y: 15 }
);
// Zero stiffness or zero gap means no pull.
assert.deepStrictEqual(G.springDisplacement({ x: 5, y: 5 }, { x: 9, y: 9 }, 0), { x: 0, y: 0 });
assert.deepStrictEqual(G.springDisplacement({ x: 5, y: 5 }, { x: 5, y: 5 }, 0.3), { x: 0, y: 0 });
// Full stiffness closes the whole gap in one step.
assert.deepStrictEqual(
    G.springDisplacement({ x: 0, y: 0 }, { x: 7, y: -3 }, 1),
    { x: 7, y: -3 }
);
// A target behind the point pulls in the negative direction.
assert.deepStrictEqual(
    G.springDisplacement({ x: 10, y: 10 }, { x: 0, y: 0 }, 0.5),
    { x: -5, y: -5 }
);
// The tow step share: scaleStiffness(0.3, 0.5) applied to a gap closes
// exactly that share of it (the T8 tow composition at 120 Hz).
{
    const share = G.scaleStiffness(0.3, 0.5);
    const step = G.springDisplacement({ x: 0, y: 0 }, { x: 100, y: 0 }, share);
    assert(Math.abs(step.x - 100 * (1 - Math.sqrt(0.7))) < 1e-9, 'tow step share closes the scaled share');
    assert.strictEqual(step.y, 0);
}

// --- linkCorrection ---
// Stretched link (200 vs rest 100): each end moves 50 toward the other.
assert.deepStrictEqual(
    G.linkCorrection({ x: 0, y: 0 }, { x: 200, y: 0 }, 100),
    { a: { x: 50, y: 0 }, b: { x: -50, y: 0 } }
);
// Compressed link (50 vs rest 100): each end moves 25 away from the other.
assert.deepStrictEqual(
    G.linkCorrection({ x: 0, y: 0 }, { x: 50, y: 0 }, 100),
    { a: { x: -25, y: 0 }, b: { x: 25, y: 0 } }
);
// At rest length, or coincident, no correction.
assert.deepStrictEqual(
    G.linkCorrection({ x: 0, y: 0 }, { x: 100, y: 0 }, 100),
    { a: { x: 0, y: 0 }, b: { x: 0, y: 0 } }
);
assert.deepStrictEqual(
    G.linkCorrection({ x: 3, y: 3 }, { x: 3, y: 3 }, 100),
    { a: { x: 0, y: 0 }, b: { x: 0, y: 0 } }
);

// --- collisionImpulse ---
// Head on: boat (mass 4) at speed 2 hits a stationary buoy (mass 1),
// restitution 0.35. Impulse 2.16: boat keeps 1.46, buoy leaves at 2.16,
// momentum 8 in and 8 out, relative speed out is 0.35 of in.
{
    const hit = G.collisionImpulse(
        { x: 0, y: 0, vx: 2, vy: 0, mass: 4 },
        { x: 10, y: 0, vx: 0, vy: 0, mass: 1 },
        0.35
    );
    assert(Math.abs(hit.a.vx - 1.46) < 1e-12, 'head-on boat vx');
    assert(Math.abs(hit.b.vx - 2.16) < 1e-12, 'head-on buoy vx');
    assert.strictEqual(hit.a.vy, 0);
    assert.strictEqual(hit.b.vy, 0);
    assert(Math.abs(4 * hit.a.vx + 1 * hit.b.vx - 8) < 1e-12, 'head-on momentum');
    assert(Math.abs((hit.b.vx - hit.a.vx) - 0.35 * 2) < 1e-12, 'head-on restitution');
}
// Separating bodies keep their velocities.
assert.deepStrictEqual(
    G.collisionImpulse(
        { x: 0, y: 0, vx: -1, vy: 0, mass: 4 },
        { x: 10, y: 0, vx: 1, vy: 0, mass: 1 },
        0.35
    ),
    { a: { vx: -1, vy: 0 }, b: { vx: 1, vy: 0 } }
);
// Glancing hit: only the normal (x) component exchanges; the tangential
// (y) component of each body is untouched.
{
    const glance = G.collisionImpulse(
        { x: 0, y: 0, vx: 2, vy: 3, mass: 4 },
        { x: 10, y: 0, vx: 0, vy: -1, mass: 1 },
        0.35
    );
    assert(Math.abs(glance.a.vx - 1.46) < 1e-12, 'glance boat vx');
    assert(Math.abs(glance.b.vx - 2.16) < 1e-12, 'glance buoy vx');
    assert.strictEqual(glance.a.vy, 3);
    assert.strictEqual(glance.b.vy, -1);
}
// Equal masses, restitution 1: velocities swap along the normal.
assert.deepStrictEqual(
    G.collisionImpulse(
        { x: 0, y: 0, vx: 1, vy: 0, mass: 1 },
        { x: 5, y: 0, vx: 0, vy: 0, mass: 1 },
        1
    ),
    { a: { vx: 0, vy: 0 }, b: { vx: 1, vy: 0 } }
);
// Coincident bodies have no normal: velocities unchanged.
assert.deepStrictEqual(
    G.collisionImpulse(
        { x: 3, y: 3, vx: 1, vy: 2, mass: 1 },
        { x: 3, y: 3, vx: -1, vy: 0, mass: 1 },
        0.35
    ),
    { a: { vx: 1, vy: 2 }, b: { vx: -1, vy: 0 } }
);

// Boat to buoy at the probe speeds (T6): momentum is conserved and
// the restitution ratio is exactly 0.35 at each speed. The boat
// keeps 0.73 of its speed and the buoy leaves at 1.08 times it.
for (const s of [0.5, 1.5, 3.0]) {
    const hit = G.collisionImpulse(
        { x: 0, y: 0, vx: s, vy: 0, mass: 4 },
        { x: 40, y: 0, vx: 0, vy: 0, mass: 1 },
        0.35
    );
    assert(Math.abs(hit.a.vx - 0.73 * s) < 1e-12, 'boat-buoy boat vx at speed ' + s);
    assert(Math.abs(hit.b.vx - 1.08 * s) < 1e-12, 'boat-buoy buoy vx at speed ' + s);
    assert(Math.abs(4 * hit.a.vx + 1 * hit.b.vx - 4 * s) < 1e-12, 'boat-buoy momentum at speed ' + s);
    assert(Math.abs((hit.b.vx - hit.a.vx) / s - 0.35) < 1e-12, 'boat-buoy restitution ratio at speed ' + s);
}
// Buoy to buoy, equal masses, restitution 0.35: the moving buoy
// keeps (1 - 0.35) / 2 of its speed and the resting buoy leaves
// with (1 + 0.35) / 2, momentum is conserved, and the restitution
// ratio is exactly 0.35.
for (const s of [0.5, 1.5, 3.0]) {
    const hit = G.collisionImpulse(
        { x: 0, y: 0, vx: s, vy: 0, mass: 1 },
        { x: 40, y: 0, vx: 0, vy: 0, mass: 1 },
        0.35
    );
    assert(Math.abs(hit.a.vx - 0.325 * s) < 1e-12, 'buoy-buoy first vx at speed ' + s);
    assert(Math.abs(hit.b.vx - 0.675 * s) < 1e-12, 'buoy-buoy second vx at speed ' + s);
    assert(Math.abs(hit.a.vx + hit.b.vx - s) < 1e-12, 'buoy-buoy momentum at speed ' + s);
    assert(Math.abs((hit.b.vx - hit.a.vx) / s - 0.35) < 1e-12, 'buoy-buoy restitution ratio at speed ' + s);
}

// --- scaleDecay ---
// One full reference step leaves the factor unchanged; no step, no decay.
assert.strictEqual(G.scaleDecay(0.98, 1), 0.98);
assert.strictEqual(G.scaleDecay(0.98, 0), 1);
// A half step (120Hz) is the square root; two half steps compound back.
assert(Math.abs(G.scaleDecay(0.95, 0.5) - Math.sqrt(0.95)) < 1e-12, 'half step decay');
assert(Math.abs(G.scaleDecay(0.9, 0.5) * G.scaleDecay(0.9, 0.5) - 0.9) < 1e-12, 'half steps compound');

// --- scaleStiffness ---
// One full reference step closes the tuned share; no step closes nothing.
assert(Math.abs(G.scaleStiffness(0.3, 1) - 0.3) < 1e-12, 'full step stiffness');
assert.strictEqual(G.scaleStiffness(0.3, 0), 0);
assert.strictEqual(G.scaleStiffness(0, 0.5), 0);
assert.strictEqual(G.scaleStiffness(1, 0.5), 1);
// A half step closes 1 - sqrt(0.7) of the gap; two half steps close 0.3.
const halfK = G.scaleStiffness(0.3, 0.5);
assert(Math.abs(halfK - (1 - Math.sqrt(0.7))) < 1e-12, 'half step stiffness');
assert(Math.abs((1 - halfK) * (1 - halfK) - 0.7) < 1e-12, 'half stiffness steps compound');
// A double step (scale 2) closes 1 - 0.7 squared of the gap.
assert(Math.abs(G.scaleStiffness(0.3, 2) - (1 - 0.7 * 0.7)) < 1e-12, 'double step stiffness');
// Another stiffness at a half step: 0.5 leaves sqrt(0.5) unclosed.
assert(Math.abs(G.scaleStiffness(0.5, 0.5) - (1 - Math.sqrt(0.5))) < 1e-12, 'half step stiffness at 0.5');

// --- inputTargets ---
// No keys: sliders pass through unchanged.
assert.deepStrictEqual(
    G.inputTargets({ w: false, a: false, s: false, d: false }, { left: 10, right: -20 }, 1),
    { leftTarget: 10, rightTarget: -20 }
);
// W raises both jets by 3 * stepScale.
assert.deepStrictEqual(
    G.inputTargets({ w: true, a: false, s: false, d: false }, { left: 0, right: 0 }, 1),
    { leftTarget: 3, rightTarget: 3 }
);
// S lowers both jets.
assert.deepStrictEqual(
    G.inputTargets({ w: false, a: false, s: true, d: false }, { left: 0, right: 0 }, 1),
    { leftTarget: -3, rightTarget: -3 }
);
// A lowers the left jet and raises the right jet.
assert.deepStrictEqual(
    G.inputTargets({ w: false, a: true, s: false, d: false }, { left: 0, right: 0 }, 1),
    { leftTarget: -3, rightTarget: 3 }
);
// D raises the left jet and lowers the right jet.
assert.deepStrictEqual(
    G.inputTargets({ w: false, a: false, s: false, d: true }, { left: 0, right: 0 }, 1),
    { leftTarget: 3, rightTarget: -3 }
);
// Opposing keys cancel: w then s, and a then d, in that order.
assert.deepStrictEqual(
    G.inputTargets({ w: true, a: false, s: true, d: false }, { left: 0, right: 0 }, 1),
    { leftTarget: 0, rightTarget: 0 }
);
assert.deepStrictEqual(
    G.inputTargets({ w: false, a: true, s: false, d: true }, { left: 0, right: 0 }, 1),
    { leftTarget: 0, rightTarget: 0 }
);
// W plus A combo: both rise, then left falls back and right rises again.
assert.deepStrictEqual(
    G.inputTargets({ w: true, a: true, s: false, d: false }, { left: 0, right: 0 }, 1),
    { leftTarget: 0, rightTarget: 6 }
);
// Clamping at 100 and at -100.
assert.deepStrictEqual(
    G.inputTargets({ w: true, a: false, s: false, d: false }, { left: 99, right: 100 }, 1),
    { leftTarget: 100, rightTarget: 100 }
);
assert.deepStrictEqual(
    G.inputTargets({ w: false, a: false, s: true, d: false }, { left: -99, right: -100 }, 1),
    { leftTarget: -100, rightTarget: -100 }
);
// Step scale 0.5 halves the adjustment.
assert.deepStrictEqual(
    G.inputTargets({ w: true, a: false, s: false, d: false }, { left: 0, right: 0 }, 0.5),
    { leftTarget: 1.5, rightTarget: 1.5 }
);
// NaN slider inputs are treated as 0.
assert.deepStrictEqual(
    G.inputTargets({ w: false, a: false, s: false, d: false }, { left: NaN, right: NaN }, 1),
    { leftTarget: 0, rightTarget: 0 }
);

// --- spoolStep ---
// One full step from 0 toward 1 closes the up share (0.104) of the gap.
assert(Math.abs(G.spoolStep(0, 1, 1) - 0.104) < 1e-12, 'spool up share');
// One full step from 1 toward 0 closes the down share (0.12) of the gap.
assert(Math.abs(G.spoolStep(1, 0, 1) - 0.88) < 1e-12, 'spool down share');
// Already at target stays, at any step scale.
assert.strictEqual(G.spoolStep(0.5, 0.5, 1), 0.5);
assert.strictEqual(G.spoolStep(1, 1, 0.5), 1);
assert.strictEqual(G.spoolStep(0, 0, 1), 0);
assert.strictEqual(G.spoolStep(-0.25, -0.25, 2), -0.25);
// Negative thrust is symmetric: -1 toward 0 uses the down share,
// 0 toward -1 uses the up share.
assert(Math.abs(G.spoolStep(-1, 0, 1) - (-0.88)) < 1e-12, 'negative spool down share');
assert(Math.abs(G.spoolStep(0, -1, 1) - (-0.104)) < 1e-12, 'negative spool up share');
// Growing in magnitude toward a same-sign target uses up, shrinking
// toward a same-sign target uses down.
assert(Math.abs(G.spoolStep(0.5, 1, 1) - (0.5 + 0.5 * 0.104)) < 1e-12, 'same sign growing uses up');
assert(Math.abs(G.spoolStep(-0.5, -1, 1) - (-0.5 - 0.5 * 0.104)) < 1e-12, 'negative growing uses up');
assert(Math.abs(G.spoolStep(1, 0.5, 1) - (1 - 0.5 * 0.12)) < 1e-12, 'same sign shrinking uses down');
// Step scale 0.5 compounds the share as 1 - (1 - s) to the power 0.5.
assert(Math.abs(G.spoolStep(0, 1, 0.5) - (1 - Math.pow(1 - 0.104, 0.5))) < 1e-12, 'half step up share compounds');
assert(Math.abs(G.spoolStep(1, 0, 0.5) - Math.pow(1 - 0.12, 0.5)) < 1e-12, 'half step down share compounds');
// Step scale 0 moves nothing.
assert.strictEqual(G.spoolStep(0, 1, 0), 0);
assert.strictEqual(G.spoolStep(1, 0, 0), 1);

// --- steeringStep ---
// Zero diff decays angular velocity by the damping share and advances angle.
{
    const r = G.steeringStep(0.05, 0, 0, 0, 1);
    assert(Math.abs(r.angularVelocity - 0.05 * 0.85) < 1e-12, 'zero diff decays by damping');
    assert(Math.abs(r.angle - 0.05 * 0.85) < 1e-12, 'zero diff advances angle by decayed velocity');
}
// Positive diff accelerates rotation.
{
    const r = G.steeringStep(0, 0, 1, 0, 1);
    assert(Math.abs(r.angularVelocity - 0.008 * 0.85) < 1e-12, 'positive diff accelerates');
    assert(Math.abs(r.angle - 0.008 * 0.85) < 1e-12, 'positive diff advances angle');
    const rn = G.steeringStep(0, 0, -1, 0, 1);
    assert(rn.angularVelocity < 0 && rn.angle < 0, 'negative diff rotates the other way');
}
// Clamp at the max.
{
    const r = G.steeringStep(0.069, 0, 2, 0, 1);
    assert.strictEqual(r.angularVelocity, 0.07, 'clamp at max angular speed');
    assert.strictEqual(r.angle, 0.07, 'clamped step advances angle by max');
    const rn = G.steeringStep(-0.069, 0, -2, 0, 1);
    assert.strictEqual(rn.angularVelocity, -0.07, 'clamp at negative max angular speed');
}
// steerEffect reduces acceleration at forwardSpeed 3 versus 0.
{
    const atRest = G.steeringStep(0, 0, 1, 0, 1);
    const atSpeed = G.steeringStep(0, 0, 1, 3, 1);
    assert(atSpeed.angularVelocity < atRest.angularVelocity, 'steer effect reduces acceleration at speed');
    const expected = 0.008 * (1 / (1 + 3 * 0.45)) * 0.85;
    assert(Math.abs(atSpeed.angularVelocity - expected) < 1e-12, 'steer effect value at speed 3');
}
// Step scale 0 leaves values unchanged.
assert.deepStrictEqual(
    G.steeringStep(0.03, 1.2, 2, 3, 0),
    { angularVelocity: 0.03, angle: 1.2 }
);
// Two half steps land on the same angular velocity as one full step.
{
    const full = G.steeringStep(0.01, 0, 1, 0, 1);
    const half1 = G.steeringStep(0.01, 0, 1, 0, 0.5);
    const half2 = G.steeringStep(half1.angularVelocity, half1.angle, 1, 0, 0.5);
    assert(Math.abs(half2.angularVelocity - full.angularVelocity) < 1e-12, 'half steps compound to the full step velocity');
}

// --- dragStep ---
// One tuned step multiplies the forward speed by exactly 0.976.
assert(Math.abs(G.dragStep(2, 1) - 2 * 0.976) < 1e-12, 'one tuned step drag');
assert(Math.abs(G.dragStep(1, 1) - 0.976) < 1e-12, 'one tuned step unit drag');
// Step scale 0.5 multiplies by 0.976 to the power 0.5.
assert(Math.abs(G.dragStep(2, 0.5) - 2 * Math.pow(0.976, 0.5)) < 1e-12, 'half step drag');
// Step scale 0 leaves the value unchanged.
assert.strictEqual(G.dragStep(2.5, 0), 2.5);
assert.strictEqual(G.dragStep(-2.5, 0), -2.5);
assert.strictEqual(G.dragStep(0, 1), 0);
// Negative forward decays toward zero symmetrically.
assert(Math.abs(G.dragStep(-2, 1) - (-2 * 0.976)) < 1e-12, 'negative forward drag');
assert(Math.abs(G.dragStep(-2, 1)) < 2, 'negative forward moves toward zero');
// Two half steps equal one full step within 1e-12.
assert(Math.abs(G.dragStep(G.dragStep(3, 0.5), 0.5) - G.dragStep(3, 1)) < 1e-12, 'two half drag steps equal one full step');
assert(Math.abs(G.dragStep(G.dragStep(-3, 0.5), 0.5) - G.dragStep(-3, 1)) < 1e-12, 'two half drag steps equal one full step, negative');

// --- velocityStep ---
// Straight ahead thrust at angle 0 (heading is -y): full propulsion for
// one tuned step adds 0.09 forward, then the 0.976 drag applies, and
// no lateral component appears.
{
    const r = G.velocityStep(0, 0, 0, 1, 1);
    assert(Math.abs(r.forward - 0.09 * 0.976) < 1e-12, 'straight thrust forward');
    assert(Math.abs(r.lateral) < 1e-12, 'straight thrust has no lateral');
    assert(Math.abs(r.vx) < 1e-9, 'straight thrust vx stays on heading');
    assert(Math.abs(r.vy - (-0.09 * 0.976)) < 1e-12, 'straight thrust vy along heading');
}
// Pure lateral velocity at angle 0 (lateral axis is +x) decays by the
// 0.92 grip share; a forward component in the same step decays by
// 0.976. Input (1, -2) is lateral 1 and forward 2 along that heading.
{
    const r = G.velocityStep(1, -2, 0, 0, 1);
    assert(Math.abs(r.lateral - 0.92) < 1e-12, 'lateral decays by 0.92');
    assert(Math.abs(r.forward - 2 * 0.976) < 1e-12, 'forward decays by 0.976');
    assert(Math.abs(r.vx - 0.92) < 1e-9, 'lateral recomposes to vx');
    assert(Math.abs(r.vy - (-2 * 0.976)) < 1e-9, 'forward recomposes to vy');
}
// Zero propulsion coasts forward down by the water resistance only.
{
    const r = G.velocityStep(0, -2, 0, 0, 1);
    assert(Math.abs(r.forward - 2 * 0.976) < 1e-12, 'coast forward decays');
    assert(r.forward < 2, 'coast forward is slower than the input');
    assert(Math.abs(r.lateral) < 1e-12, 'coast has no lateral');
}
// Angle PI/2 heading maps the axes: forward is +x and lateral is +y,
// so an east velocity is pure forward and a south velocity is pure
// lateral.
{
    const east = G.velocityStep(2, 0, Math.PI / 2, 0, 1);
    assert(Math.abs(east.forward - 2 * 0.976) < 1e-12, 'angle PI/2 east is forward');
    assert(Math.abs(east.lateral) < 1e-12, 'angle PI/2 east has no lateral');
    assert(Math.abs(east.vx - 2 * 0.976) < 1e-12, 'angle PI/2 east vx');
    assert(Math.abs(east.vy) < 1e-12, 'angle PI/2 east vy');
    const south = G.velocityStep(0, 1, Math.PI / 2, 0, 1);
    assert(Math.abs(south.forward) < 1e-12, 'angle PI/2 south has no forward');
    assert(Math.abs(south.lateral - 0.92) < 1e-12, 'angle PI/2 south is lateral');
    assert(Math.abs(south.vx) < 1e-12, 'angle PI/2 south vx');
    assert(Math.abs(south.vy - 0.92) < 1e-12, 'angle PI/2 south vy');
}
// Step scale 0 returns the input unchanged, components included.
{
    const r = G.velocityStep(1.3, -2.1, 0.7, 1, 0);
    assert(Math.abs(r.vx - 1.3) < 1e-12, 'step scale 0 keeps vx');
    assert(Math.abs(r.vy - (-2.1)) < 1e-12, 'step scale 0 keeps vy');
    const fx = Math.cos(0.7 - Math.PI / 2);
    const fy = Math.sin(0.7 - Math.PI / 2);
    assert(Math.abs(r.forward - (1.3 * fx + (-2.1) * fy)) < 1e-12, 'step scale 0 forward is the input split');
    assert(Math.abs(r.lateral - (1.3 * (-fy) + (-2.1) * fx)) < 1e-12, 'step scale 0 lateral is the input split');
}
// Two half steps equal one full step within 1e-9 for a thrust case:
// the exact form compounds, so splitting the step does not drift.
{
    const full = G.velocityStep(0, 0, 0, 1, 1);
    const half1 = G.velocityStep(0, 0, 0, 1, 0.5);
    const half2 = G.velocityStep(half1.vx, half1.vy, 0, 1, 0.5);
    assert(Math.abs(half2.forward - full.forward) < 1e-9, 'thrust two half steps equal one full step forward');
    assert(Math.abs(half2.vx - full.vx) < 1e-9, 'thrust two half steps equal one full step vx');
    assert(Math.abs(half2.vy - full.vy) < 1e-9, 'thrust two half steps equal one full step vy');
}
// Two half steps equal one full step within 1e-9 for a coast case,
// starting from a moving boat with a lateral component.
{
    const full = G.velocityStep(1, -2, 0, 0, 1);
    const half1 = G.velocityStep(1, -2, 0, 0, 0.5);
    const half2 = G.velocityStep(half1.vx, half1.vy, 0, 0, 0.5);
    assert(Math.abs(half2.forward - full.forward) < 1e-9, 'coast two half steps equal one full step forward');
    assert(Math.abs(half2.lateral - full.lateral) < 1e-9, 'coast two half steps equal one full step lateral');
    assert(Math.abs(half2.vx - full.vx) < 1e-9, 'coast two half steps equal one full step vx');
    assert(Math.abs(half2.vy - full.vy) < 1e-9, 'coast two half steps equal one full step vy');
}
// At totalPropulsion 0 the forward result equals dragStep exactly,
// at full and fractional step scales.
{
    const cases = [
        { vx: 0, vy: -2, angle: 0, scale: 1 },
        { vx: 0, vy: -2, angle: 0, scale: 0.5 },
        { vx: 1, vy: -2, angle: 0, scale: 0.5 },
        { vx: 2, vy: 0, angle: Math.PI / 2, scale: 0.25 }
    ];
    for (const c of cases) {
        const fx = Math.cos(c.angle - Math.PI / 2);
        const fy = Math.sin(c.angle - Math.PI / 2);
        const forwardIn = c.vx * fx + c.vy * fy;
        const r = G.velocityStep(c.vx, c.vy, c.angle, 0, c.scale);
        assert.strictEqual(r.forward, G.dragStep(forwardIn, c.scale), 'zero propulsion forward equals dragStep exactly');
    }
}

// --- ropeStep ---
// Two-point stretched link, no anchor, one pass: both points move
// halfway toward the rest length (200 to 100, each end moves 50).
assert.deepStrictEqual(
    G.ropeStep([{ x: 0, y: 0 }, { x: 200, y: 0 }], [100], false, -1, 1),
    [{ x: 50, y: 0 }, { x: 150, y: 0 }]
);
// With an anchor at index 0 the anchor point does not move and the
// partner takes the full correction.
assert.deepStrictEqual(
    G.ropeStep([{ x: 0, y: 0 }, { x: 200, y: 0 }], [100], false, 0, 1),
    [{ x: 0, y: 0 }, { x: 100, y: 0 }]
);
// A closed square ring already at its rest lengths is unchanged.
assert.deepStrictEqual(
    G.ropeStep(square, [100, 100, 100, 100], true, -1, 3),
    square
);
// Mismatched rest lengths return an unchanged copy.
assert.deepStrictEqual(
    G.ropeStep([{ x: 0, y: 0 }, { x: 200, y: 0 }], [100, 100], false, -1, 1),
    [{ x: 0, y: 0 }, { x: 200, y: 0 }]
);
// The input array and its points are not mutated, and the result is
// a new array of new points.
{
    const input = [{ x: 0, y: 0 }, { x: 200, y: 0 }];
    const out = G.ropeStep(input, [100], false, -1, 1);
    assert.deepStrictEqual(input, [{ x: 0, y: 0 }, { x: 200, y: 0 }], 'ropeStep does not mutate its input');
    assert.notStrictEqual(out, input, 'ropeStep returns a new array');
    assert.notStrictEqual(out[0], input[0], 'ropeStep returns new points');
    assert.notStrictEqual(out[1], input[1], 'ropeStep returns new points');
}
// An open chain uses n - 1 links: three points take two rest lengths,
// corrected in link order in one pass.
assert.deepStrictEqual(
    G.ropeStep([{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 400, y: 0 }], [100, 100], false, -1, 1),
    [{ x: 50, y: 0 }, { x: 225, y: 0 }, { x: 325, y: 0 }]
);

// --- ropeStepArrays ---
// Flat-array twin of ropeStep: positions as interleaved x, y in a
// Float64Array, result written into the out array passed in.
function xyOf(points) {
    const xy = new Float64Array(points.length * 2);
    for (let i = 0; i < points.length; i++) {
        xy[i * 2] = points[i].x;
        xy[i * 2 + 1] = points[i].y;
    }
    return xy;
}
function assertArraysMatch(points, out, label) {
    assert.strictEqual(out.length, points.length * 2, label + ': length');
    for (let i = 0; i < points.length; i++) {
        assert(Math.abs(out[i * 2] - points[i].x) < 1e-12, label + ': x of point ' + i);
        assert(Math.abs(out[i * 2 + 1] - points[i].y) < 1e-12, label + ': y of point ' + i);
    }
}
// Stretched two-point case matches ropeStep, and out is the same
// Float64Array instance passed in.
{
    const input = [{ x: 0, y: 0 }, { x: 200, y: 0 }];
    const expected = G.ropeStep(input, [100], false, -1, 1);
    const out = new Float64Array(4);
    const ret = G.ropeStepArrays(xyOf(input), 2, [100], false, -1, 1, out);
    assert.strictEqual(ret, out, 'ropeStepArrays returns the out instance passed in');
    assert(ret instanceof Float64Array, 'ropeStepArrays returns a Float64Array');
    assertArraysMatch(expected, out, 'ropeStepArrays stretched two-point');
    assert.deepStrictEqual(out, new Float64Array([50, 0, 150, 0]), 'ropeStepArrays stretched values');
}
// Anchored case matches ropeStep: the anchor holds, its partner
// takes the full correction.
{
    const input = [{ x: 0, y: 0 }, { x: 200, y: 0 }];
    const expected = G.ropeStep(input, [100], false, 0, 1);
    const out = new Float64Array(4);
    G.ropeStepArrays(xyOf(input), 2, [100], false, 0, 1, out);
    assertArraysMatch(expected, out, 'ropeStepArrays anchored');
    assert.deepStrictEqual(out, new Float64Array([0, 0, 100, 0]), 'ropeStepArrays anchored values');
}
// Closed ring case matches ropeStep over several iterations, from a
// displaced start so the passes actually move points.
{
    const input = square.map(p => ({ x: p.x, y: p.y }));
    input[1] = { x: 260, y: 80 };
    const rest = [100, 100, 100, 100];
    const expected = G.ropeStep(input, rest, true, -1, 3);
    const out = new Float64Array(8);
    const ret = G.ropeStepArrays(xyOf(input), 4, rest, true, -1, 3, out);
    assert.strictEqual(ret, out, 'ropeStepArrays closed ring returns the out instance');
    assertArraysMatch(expected, out, 'ropeStepArrays closed ring');
}
// Guard cases return a plain copy of the input in out: n under 2,
// and a rest length count that does not match the link count. The
// input array itself is never mutated.
{
    const xy1 = new Float64Array([5, 7]);
    const out1 = new Float64Array(2);
    assert.strictEqual(G.ropeStepArrays(xy1, 1, [], true, -1, 3, out1), out1);
    assert.deepStrictEqual(out1, new Float64Array([5, 7]), 'ropeStepArrays n under 2 copies the input');
    const xy2 = xyOf([{ x: 0, y: 0 }, { x: 200, y: 0 }]);
    const xy2Before = new Float64Array(xy2);
    const out2 = new Float64Array(4);
    assert.strictEqual(G.ropeStepArrays(xy2, 2, [100, 100], false, -1, 1, out2), out2);
    assert.deepStrictEqual(out2, xy2Before, 'ropeStepArrays mismatched rest lengths copy the input');
    assert.deepStrictEqual(xy2, xy2Before, 'ropeStepArrays does not mutate its input');
}

// --- toIso and fromIso ---
// Origin maps to origin both ways.
assert.deepStrictEqual(G.toIso(0, 0), { sx: 0, sy: 0 });
assert.deepStrictEqual(G.fromIso(0, 0), { x: 0, y: 0 });
// Axis cases: (1, 0) maps to (1, 0.5), (0, 1) maps to (-1, 0.5),
// (1, 1) maps to (0, 1).
assert.deepStrictEqual(G.toIso(1, 0), { sx: 1, sy: 0.5 });
assert.deepStrictEqual(G.toIso(0, 1), { sx: -1, sy: 0.5 });
assert.deepStrictEqual(G.toIso(1, 1), { sx: 0, sy: 1 });
assert.deepStrictEqual(G.fromIso(1, 0.5), { x: 1, y: 0 });
assert.deepStrictEqual(G.fromIso(-1, 0.5), { x: 0, y: 1 });
assert.deepStrictEqual(G.fromIso(0, 1), { x: 1, y: 1 });
// The unit square diamond is 2:1: width from (0, 1).sx to (1, 0).sx
// is 2, height from origin sy to (1, 1).sy is 1.
{
    const width = G.toIso(1, 0).sx - G.toIso(0, 1).sx;
    const height = G.toIso(1, 1).sy - G.toIso(0, 0).sy;
    assert.strictEqual(width, 2, 'unit square diamond width is 2');
    assert.strictEqual(height, 1, 'unit square diamond height is 1');
    assert.strictEqual(width / height, 2, 'unit square diamond is 2:1');
}
// Roundtrip fromIso(toIso(p)) returns p within 1e-9, including
// negatives and fractions.
{
    const points = [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 0, y: 1 },
        { x: 1, y: 1 },
        { x: -1, y: -1 },
        { x: -800, y: 800 },
        { x: 800, y: -800 },
        { x: 0.5, y: 0.25 },
        { x: -123.456, y: 789.012 },
        { x: 37.5, y: -37.5 },
        { x: -0.75, y: 1000.125 }
    ];
    for (const p of points) {
        const s = G.toIso(p.x, p.y);
        const back = G.fromIso(s.sx, s.sy);
        assert(Math.abs(back.x - p.x) < 1e-9, 'toIso roundtrip x for ' + JSON.stringify(p));
        assert(Math.abs(back.y - p.y) < 1e-9, 'toIso roundtrip y for ' + JSON.stringify(p));
    }
}
// Roundtrip the other way: toIso(fromIso(s)) returns s within 1e-9.
{
    const points = [
        { sx: 0, sy: 0 },
        { sx: 1, sy: 0.5 },
        { sx: -1, sy: 0.5 },
        { sx: 0, sy: 1 },
        { sx: -1600, sy: 0 },
        { sx: 1600, sy: 0 },
        { sx: 0.25, sy: -0.125 },
        { sx: -912.468, sy: 332.778 },
        { sx: 75, sy: 0 },
        { sx: -0.5, sy: 499.6875 }
    ];
    for (const s of points) {
        const p = G.fromIso(s.sx, s.sy);
        const back = G.toIso(p.x, p.y);
        assert(Math.abs(back.sx - s.sx) < 1e-9, 'fromIso roundtrip sx for ' + JSON.stringify(s));
        assert(Math.abs(back.sy - s.sy) < 1e-9, 'fromIso roundtrip sy for ' + JSON.stringify(s));
    }
}

// --- depthKey ---
// Plain x + y: the iso depth key used for painter order.
assert.strictEqual(G.depthKey(100, 100), 200);
assert.strictEqual(G.depthKey(400, 300), 700);
assert.strictEqual(G.depthKey(500, 450), 950);
assert.strictEqual(G.depthKey(0, 0), 0);
// Negatives work.
assert.strictEqual(G.depthKey(-100, -50), -150);
assert.strictEqual(G.depthKey(-10, 30), 20);
assert.strictEqual(G.depthKey(10, -30), -20);
// Ordering: far buoy (100, 100), then boat (400, 300), then near
// buoy (500, 450) holds by ascending key.
{
    const far = G.depthKey(100, 100);
    const boatKey = G.depthKey(400, 300);
    const near = G.depthKey(500, 450);
    assert(far < boatKey && boatKey < near, 'depthKey ordering far, boat, near');
    const sorted = [
        { label: 'near', key: near },
        { label: 'boat', key: boatKey },
        { label: 'far', key: far }
    ].sort((a, b) => a.key - b.key).map(e => e.label);
    assert.deepStrictEqual(sorted, ['far', 'boat', 'near']);
}

console.log('unit: all asserts passed');
