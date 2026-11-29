// U3 probe: buoy-collision, randomized layer over probe-t6, no browser.
// Loads geometry.js the same way probe-t1.mjs does (readFileSync plus
// eval, globalThis.SubGeo) and tests the real SubGeo.collisionImpulse
// with restitution 0.35, the settled contract. Probe-t6 covers head-on
// x-axis collisions at 3 fixed speeds only. U3 randomizes over the same
// function: random contact angles, random speeds, masses 1 vs 4 in both
// orders (boat mass 4 hitting buoy mass 1, and buoy mass 1 hitting boat
// mass 4), plus buoy-buoy mass 1 vs 1 as a control.
// Deterministic mulberry32 RNG, seed from argv[2] or env SEED, default
// 20261128, seed printed. 500 random cases per mass pairing (1500 total).
// Per case: a at the origin, b at a random angle and a contact distance
// (1 to 46px, the game.js contact distance from probe-t6). Velocities are
// built in the normal/tangential basis so the case class is exact:
// closing cases have relative velocity along the normal negative, so the
// impulse fires; separating cases have it positive or exactly zero, so
// the function must return the velocities unchanged.
// Per case two numbers are measured: total momentum before vs after
// (vector, both axes), as a relative error against the sum of the
// momentum magnitudes, and for closing cases the restitution ratio
// (normal relative velocity after divided by minus normal relative
// velocity before) against 0.35. Cases are classed by the measured
// normal relative velocity, because that is what the function itself
// branches on: rvn >= 0 must return the velocities unchanged, rvn < 0
// must fire the impulse. The probe recomputes the normal from the
// positions exactly the way collisionImpulse does (dx over the
// sqrt length), so the probe's rvn matches the function's branch
// decision bit for bit; using cos and sin directly disagreed by
// about 1e-16 on near-zero cases. An intended exact-zero separating case
// reconstructs through cos and sin, so its measured rvn lands at
// about 1e-16 either side of zero; cases with |rvn| under 1e-9 are
// therefore classed degenerate and checked only for momentum and for
// a velocity change no bigger than 1e-9, which is the impulse size a
// rvn that small can produce. Pass rule: momentum error 0 within
// 1e-9 relative, restitution exactly 0.35 within 1e-9 absolute,
// separating cases unchanged exactly. Prints one line per mass pairing
// with case count and both max errors, then a verdict line, and exits
// nonzero unless every case passes.
import { readFileSync } from 'node:fs';

const RESTITUTION = 0.35;
const CASES = 500;
const MOMENTUM_TOL = 1e-9;
const RESTITUTION_TOL = 1e-9;
const DEGENERATE_RVN = 1e-9;
const DEGENERATE_CHANGE_TOL = 1e-9;
const CONTACT_DISTANCE = 46;
const MAX_SPEED = 3;

const seedArg = process.argv[2] !== undefined ? Number(process.argv[2]) : (process.env.SEED !== undefined ? Number(process.env.SEED) : 20261128);
const seed = Number.isFinite(seedArg) ? Math.floor(seedArg) >>> 0 : 20261128;
console.log('U3 seed: ' + seed);

const geoSrc = readFileSync(new URL('../src/geometry.js', import.meta.url), 'utf8');
eval(geoSrc);

const G = globalThis.SubGeo;
if (!G || typeof G.collisionImpulse !== 'function') {
    console.log('U3 verdict: FAIL (SubGeo.collisionImpulse missing)');
    process.exit(1);
}

function mulberry32(a) {
    return function () {
        a |= 0;
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const rng = mulberry32(seed);

const PAIRINGS = [
    { label: 'boat-buoy (mass 4 vs 1)', massA: 4, massB: 1 },
    { label: 'buoy-boat (mass 1 vs 4)', massA: 1, massB: 4 },
    { label: 'buoy-buoy (mass 1 vs 1)', massA: 1, massB: 1 },
];

let allOk = true;

for (const pairing of PAIRINGS) {
    let maxMomentumRelErr = 0;
    let maxRestitutionErr = 0;
    let closingCount = 0;
    let separatingCount = 0;
    let degenerateCount = 0;
    let separatingUnchanged = true;
    let degenerateOk = true;
    for (let i = 0; i < CASES; i++) {
        const angle = rng() * 2 * Math.PI;
        const nx = Math.cos(angle);
        const ny = Math.sin(angle);
        const tx = -ny;
        const ty = nx;
        const dist = 1 + rng() * (CONTACT_DISTANCE - 1);
        const a = { x: 0, y: 0, vx: 0, vy: 0, mass: pairing.massA };
        const b = { x: dist * nx, y: dist * ny, vx: 0, vy: 0, mass: pairing.massB };
        // Normal components: vnB minus vnA is the closing sign. Tangential
        // components are random and must survive the impulse unchanged.
        const vnA = (rng() * 2 - 1) * MAX_SPEED;
        const vtA = (rng() * 2 - 1) * MAX_SPEED;
        const vtB = (rng() * 2 - 1) * MAX_SPEED;
        const separating = rng() < 0.25;
        let vnB;
        if (separating) {
            // Positive gap, or exactly zero one time in ten.
            vnB = rng() < 0.1 ? vnA : vnA + rng() * MAX_SPEED;
        } else {
            // Negative gap, bounded away from zero.
            vnB = vnA - (0.1 + rng() * MAX_SPEED);
        }
        a.vx = vnA * nx + vtA * tx;
        a.vy = vnA * ny + vtA * ty;
        b.vx = vnB * nx + vtB * tx;
        b.vy = vnB * ny + vtB * ty;
        const fdx = b.x - a.x;
        const fdy = b.y - a.y;
        const fd = Math.sqrt(fdx * fdx + fdy * fdy);
        const fnx = fdx / fd;
        const fny = fdy / fd;
        const rvnBefore = (b.vx - a.vx) * fnx + (b.vy - a.vy) * fny;
        const pxBefore = pairing.massA * a.vx + pairing.massB * b.vx;
        const pyBefore = pairing.massA * a.vy + pairing.massB * b.vy;
        const scale = pairing.massA * Math.hypot(a.vx, a.vy) + pairing.massB * Math.hypot(b.vx, b.vy);
        const hit = G.collisionImpulse(a, b, RESTITUTION);
        const pxAfter = pairing.massA * hit.a.vx + pairing.massB * hit.b.vx;
        const pyAfter = pairing.massA * hit.a.vy + pairing.massB * hit.b.vy;
        const momentumDiff = Math.hypot(pxAfter - pxBefore, pyAfter - pyBefore);
        const momentumRelErr = scale > 0 ? momentumDiff / scale : momentumDiff;
        if (momentumRelErr > maxMomentumRelErr) maxMomentumRelErr = momentumRelErr;
        if (rvnBefore >= 0) {
            separatingCount++;
            if (hit.a.vx !== a.vx || hit.a.vy !== a.vy || hit.b.vx !== b.vx || hit.b.vy !== b.vy) {
                separatingUnchanged = false;
            }
        } else if (rvnBefore < -DEGENERATE_RVN) {
            closingCount++;
            const rvnAfter = (hit.b.vx - hit.a.vx) * fnx + (hit.b.vy - hit.a.vy) * fny;
            const ratio = rvnAfter / (-rvnBefore);
            const restitutionErr = Math.abs(ratio - RESTITUTION);
            if (restitutionErr > maxRestitutionErr) maxRestitutionErr = restitutionErr;
        } else {
            degenerateCount++;
            const change = Math.max(
                Math.abs(hit.a.vx - a.vx), Math.abs(hit.a.vy - a.vy),
                Math.abs(hit.b.vx - b.vx), Math.abs(hit.b.vy - b.vy)
            );
            if (change > DEGENERATE_CHANGE_TOL) degenerateOk = false;
        }
    }
    const pairingOk = maxMomentumRelErr <= MOMENTUM_TOL && maxRestitutionErr <= RESTITUTION_TOL && separatingUnchanged && degenerateOk;
    if (!pairingOk) allOk = false;
    console.log(
        'U3 ' + pairing.label + ': ' + CASES + ' cases (' + closingCount + ' closing, ' + separatingCount + ' separating, ' + degenerateCount + ' degenerate)' +
        ', max momentum rel err ' + maxMomentumRelErr.toExponential(3) +
        ', max restitution abs err ' + maxRestitutionErr.toExponential(3) +
        ', separating unchanged: ' + (separatingUnchanged ? 'yes' : 'NO') +
        ', degenerate within 1e-9: ' + (degenerateOk ? 'yes' : 'NO')
    );
}

console.log('U3 verdict: ' + (allOk ? 'PASS' : 'FAIL'));
process.exit(allOk ? 0 : 1);
