// Probe T8: tow-spring. Two parts.
//
// Part A (node, no browser): a closed ring of 10 buoys on radius 110
// around (400, 300), rest lengths the closed segment lengths, hooked
// buoy index 0 as the rope anchor. The boat starts at the hooked buoy
// and follows a two-turn tow path at 180 px/s: arc 1 turns left 90
// degrees on a circle of radius 160, arc 2 turns right 90 degrees on
// a circle of radius 160, the arcs joined tangentially (total path
// about 500px). Steps run at 120 Hz (stepScale 0.5): each step moves
// the boat along the path, pulls the hooked buoy toward the boat with
// SubGeo.springDisplacement at SubGeo.scaleStiffness(0.3, 0.5), then
// runs SubGeo.ropeStep(positions, restLengths, true, 0, 3) and writes
// the positions back, exactly the composition game.js stepSimulation
// uses for the tow (TOW_SPRING_STIFFNESS 0.3, ROPE_ITERATIONS 3).
// Pass: maximum segment stretch error under 10 percent and the ring
// centroid drag over 50px.
//
// Part B (browser, mirrors qa/rope.mjs): deploy and close a ring on
// the live page, then prove the re-hook rule functionally. An exit
// crossing with lastUnhookTime set to now must not hook within about
// 300ms of steps; the same exit with lastUnhookTime 2000ms in the
// past must hook. Pass: first reading isTowing false, second true.
//
// The probe prints a final verdict line and exits nonzero unless
// Part A and Part B both pass.
import { readFileSync } from 'node:fs';
import { openProbePage } from './harness.mjs';

// ----------------------------------------------------------------
// Part A
// ----------------------------------------------------------------
const src = readFileSync(new URL('../src/geometry.js', import.meta.url), 'utf8');
eval(src);

const G = globalThis.SubGeo;
let partAOk = false;

if (!G || typeof G.springDisplacement !== 'function' ||
    typeof G.scaleStiffness !== 'function' || typeof G.ropeStep !== 'function') {
    console.log('Part A FAIL: SubGeo tow functions missing');
} else {
    const CENTER = { x: 400, y: 300 };
    const RADIUS = 110;
    const N = 10;
    const TAU = 2 * Math.PI;

    let positions = [];
    for (let i = 0; i < N; i++) {
        const a = (i * TAU) / N;
        positions.push({ x: CENTER.x + RADIUS * Math.cos(a), y: CENTER.y + RADIUS * Math.sin(a) });
    }
    const restLengths = [];
    for (let i = 0; i < N; i++) {
        restLengths.push(G.dist(positions[i], positions[(i + 1) % N]));
    }
    const centroid = (pts) => {
        let sx = 0, sy = 0;
        for (const p of pts) { sx += p.x; sy += p.y; }
        return { x: sx / pts.length, y: sy / pts.length };
    };
    const startCentroid = centroid(positions);

    // Tow path, built from two circle arcs joined tangentially.
    // The boat starts at the hooked buoy (510, 300) heading north.
    // Arc 1 turns left: its center sits 160px to the left of the
    // heading, at (350, 300), and the boat sweeps from angle 0 to
    // angle -PI/2 around it, ending at (350, 140) heading west.
    // Arc 2 turns right: its center sits 160px to the right of the
    // west heading, at (350, -20), and the boat sweeps from angle
    // PI/2 to angle PI around it, starting with the same west heading
    // arc 1 ended with, so the join is tangential. Each arc is
    // 160 * PI/2 = 251.3px, so the whole path is about 503px.
    const ARC_R = 160;
    const ARC_LEN = ARC_R * Math.PI / 2;
    const TOTAL_LEN = 2 * ARC_LEN;
    const pointAt = (s) => {
        if (s <= ARC_LEN) {
            const th = -s / ARC_R;
            return { x: 350 + ARC_R * Math.cos(th), y: 300 + ARC_R * Math.sin(th) };
        }
        const th = Math.PI / 2 + (s - ARC_LEN) / ARC_R;
        return { x: 350 + ARC_R * Math.cos(th), y: -20 + ARC_R * Math.sin(th) };
    };

    const SPEED = 180; // px per second along the path
    const STEP_DT = 1 / 120; // 120 Hz sim step, as in game.js SIM_DT
    const STEP_SCALE = 0.5; // SIM_DT * 60, as in game.js
    const STEP_DIST = SPEED * STEP_DT;
    const stepStiffness = G.scaleStiffness(0.3, STEP_SCALE);

    let boat = { x: positions[0].x, y: positions[0].y };
    let maxStretchPct = 0;
    const steps = Math.floor(TOTAL_LEN / STEP_DIST);
    for (let k = 1; k <= steps; k++) {
        boat = pointAt(k * STEP_DIST);
        const step = G.springDisplacement(positions[0], boat, stepStiffness);
        positions[0] = { x: positions[0].x + step.x, y: positions[0].y + step.y };
        positions = G.ropeStep(positions, restLengths, true, 0, 3);
        for (let i = 0; i < N; i++) {
            const d = G.dist(positions[i], positions[(i + 1) % N]);
            const errPct = Math.abs(d - restLengths[i]) / restLengths[i] * 100;
            if (errPct > maxStretchPct) maxStretchPct = errPct;
        }
    }
    const endCentroid = centroid(positions);
    const drag = Math.hypot(endCentroid.x - startCentroid.x, endCentroid.y - startCentroid.y);

    console.log(`Part A: towed the ring through two turns, ${steps} steps at 120 Hz, path ${TOTAL_LEN.toFixed(1)} px at ${SPEED} px/s`);
    console.log(`Part A: max segment stretch error = ${maxStretchPct.toFixed(3)} percent (limit under 10 percent)`);
    console.log(`Part A: ring centroid drag = ${drag.toFixed(1)} px (limit over 50 px)`);
    partAOk = maxStretchPct < 10 && drag > 50;
    console.log(partAOk ? 'Part A PASS' : 'Part A FAIL');
}

// ----------------------------------------------------------------
// Part B
// ----------------------------------------------------------------
let partBOk = false;
let session = null;
try {
    session = await openProbePage({ httpPort: 8977, cdpPort: 9407, profile: '/tmp/submachines-t8-profile' });
    const ev = session.ev;
    const sleep = session.sleep;
    const sample = async () => JSON.parse(await ev(`JSON.stringify((()=>{ const n=boat.buoys.length; return {n, closed:chainClosed, towing:isTowing, ctr:circleCenter(boat.buoys)}; })())`));

    // Set up a closed ring the way rope.mjs does: deploy at circle
    // points until chainClosed is true.
    await ev(`resetGame()`);
    await sleep(250);
    const C = { x: 400, y: 300 }, R = 110;
    const fracs = [0, 1 / 9, 2 / 9, 3 / 9, 4 / 9, 5 / 9, 6 / 9, 7 / 9, 8 / 9, 0.97];
    for (const f of fracs) {
        const a = -Math.PI / 2 + f * 2 * Math.PI;
        const px = C.x + R * Math.cos(a), py = C.y + R * Math.sin(a);
        await ev(`boat.angle=0; boat.velocityX=0; boat.velocityY=0; boat.x=${px.toFixed(1)}; boat.y=${(py - 36).toFixed(1)}; boat.deployBuoy();`);
        await sleep(110);
    }
    await sleep(2000); // let the closed ring settle on its frozen target
    const s = await sample();
    console.log(`Part B: settled ring: n=${s.n} closed=${s.closed} towing=${s.towing} ctr=(${s.ctr.x.toFixed(1)}, ${s.ctr.y.toFixed(1)})`);
    if (!s.closed) throw new Error('ring did not close');

    const placeBoat = async (x, y) => {
        await ev(`boat.x=${x.toFixed(1)}; boat.y=${y.toFixed(1)}; boat.velocityX=0; boat.velocityY=0; leftJet.value=0; rightJet.value=0;`);
    };
    const insidePt = { x: s.ctr.x, y: s.ctr.y };
    const outsidePt = { x: s.ctr.x, y: s.ctr.y - 220 };

    // Exit crossing inside the 1000ms re-hook pause: no hook.
    await placeBoat(insidePt.x, insidePt.y);
    await sleep(300); // steps run, the inside state registers
    const inside1 = await ev(`boatIsInsideCircle`);
    await ev(`lastUnhookTime = simTimeMs`);
    await placeBoat(outsidePt.x, outsidePt.y);
    await sleep(300); // steps run, about 300ms, still inside the pause
    const towingRecent = await ev(`isTowing`);
    console.log(`Part B: inside registered = ${inside1}, isTowing after exit with lastUnhookTime just set = ${towingRecent} (must be false)`);

    // Same exit crossing with the pause long past: the hook fires.
    await placeBoat(insidePt.x, insidePt.y);
    await sleep(300); // steps run, the inside state registers again
    const inside2 = await ev(`boatIsInsideCircle`);
    await ev(`lastUnhookTime = simTimeMs - 2000`);
    await placeBoat(outsidePt.x, outsidePt.y);
    await sleep(300); // steps run, the exit crossing hooks
    const towingOld = await ev(`isTowing`);
    console.log(`Part B: inside registered = ${inside2}, isTowing after exit with lastUnhookTime 2000ms ago = ${towingOld} (must be true)`);

    partBOk = inside1 === true && towingRecent === false &&
        inside2 === true && towingOld === true && session.exceptions === 0;
    console.log(partBOk ? 'Part B PASS' : 'Part B FAIL');
} catch (err) {
    console.log('Part B FAIL: ' + (err && err.message ? err.message : String(err)));
    partBOk = false;
} finally {
    if (session) await session.close();
}

const ok = partAOk && partBOk;
console.log('T8 verdict: ' + (ok ? 'PASS' : 'FAIL'));
process.exit(ok ? 0 : 1);
