// U8 probe: close-detect, randomized layer over the game close rule,
// no browser. The close decision lives in game.js stepSimulation:
// when the chain is open and has more than 2 buoys, the first to last
// gap is compared against closingThreshold (SubGeo.closingThreshold
// with floor 30, BUOY_SPACING 20 times 1.5), and the chain closes
// exactly when the gap is strictly below the threshold.
// Group 1 tests the pure comparison with the real SubGeo functions
// (dist and closingThreshold) against an independent probe measure
// (Math.hypot per segment, summed in reverse buoy order): 500 random
// walk chains, 3 to 40 buoys. Group 2 does the same on 500 near
// closed ring arcs, 6 to 40 buoys, where closes are common. Group 3
// drives the real stepSimulation from the loaded game.js (same load
// pattern as the U4 probe: stubbed DOM globals, the one trailing
// init() call neutralized in the loaded text only, never the file):
// 250 close-expected plus 250 open-expected cases drawn from arcs
// and walks, one sim step each, accepted only when the pre-step gap
// sits clearly on one side of the threshold (under 0.9x for expect
// close, over 1.1x for expect open), so the one lay-spring step
// between placing the chain and the close check cannot flip the
// verdict. The two quotas are filled in turn, so the sample is
// balanced by construction instead of by luck of the draw. Group 4
// hold: 100 open walk chains with gap over 1.5x threshold, 120 sim
// steps each, must stay open and untowed. Group 5 is deterministic
// edge cases for the pure comparison and for the game guard (2 buoys
// never close, exact boundary gaps stay open because the comparison
// is strict). The one measured number is the mismatch count: 0 in
// every group. Deterministic mulberry32 RNG, seed from argv[2] or env
// SEED, default 20261128, seed printed. Naming note: the plan names
// this probe probe-buoy-u8-closedetect.mjs while the brief names it
// probe-buoy-u8-close.mjs; the brief name is used, as in U4 and U7.
import { readFileSync } from 'node:fs';

const CASES = 500;
const FLOOR = 30;
const TAU = 2 * Math.PI;
const MIN_N = 3;
const MAX_N = 40;
const NEAR = 1e-6;
const MARGIN = 0.1;
const GAME_QUOTA = 250;
const HOLD_CASES = 100;
const HOLD_STEPS = 120;
const MAX_DRIFT = 1e-9;

const seedArg = process.argv[2] !== undefined ? Number(process.argv[2]) : (process.env.SEED !== undefined ? Number(process.env.SEED) : 20261128);
const seed = Number.isFinite(seedArg) ? Math.floor(seedArg) >>> 0 : 20261128;
console.log('U8 seed: ' + seed);

// Load the real geometry module first, the probe-t1.mjs way.
const geoSrc = readFileSync(new URL('../src/geometry.js', import.meta.url), 'utf8');
eval(geoSrc);
const G = globalThis.SubGeo;
if (!G || typeof G.dist !== 'function' || typeof G.closingThreshold !== 'function') {
    console.log('U8 verdict: FAIL (SubGeo.dist or SubGeo.closingThreshold missing)');
    process.exit(1);
}

// Minimal DOM stubs, enough for the game.js load and sim path only
// (same shape as the U4 probe).
function makeCtx() {
    return new Proxy({}, {
        get: function () { return function () {}; },
        set: function () { return true; }
    });
}
function makeElement() {
    return {
        addEventListener: function () {},
        getContext: function () { return makeCtx(); },
        width: 800,
        height: 600,
        value: 0,
        innerText: ''
    };
}
globalThis.document = {
    getElementById: function () { return makeElement(); },
    createElement: function () { return makeElement(); },
    addEventListener: function () {}
};

let src = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
const initCalls = (src.match(/^init\(\);$/gm) || []).length;
if (initCalls !== 1) {
    console.log('U8 verdict: FAIL (expected exactly one top-level init(); call, found ' + initCalls + ')');
    process.exit(1);
}
src = src.replace(/^init\(\);$/m, '// init(); neutralized by the U8 probe: no game loop in Node');
eval(src + '\n;globalThis.__u8 = { boat: boat, Buoy: Buoy, stepSimulation: stepSimulation, closingThreshold: closingThreshold, resetGame: resetGame, SIM_DT: SIM_DT, isClosed: function () { return chainClosed; }, isTowing: function () { return isTowing; } };');

const boat = globalThis.__u8.boat;
const Buoy = globalThis.__u8.Buoy;
const stepSimulation = globalThis.__u8.stepSimulation;
const closingThreshold = globalThis.__u8.closingThreshold;
const resetGame = globalThis.__u8.resetGame;
const SIM_DT = globalThis.__u8.SIM_DT;
const isClosed = globalThis.__u8.isClosed;
const isTowing = globalThis.__u8.isTowing;
if (!boat || typeof Buoy !== 'function' || typeof stepSimulation !== 'function' ||
    typeof closingThreshold !== 'function' || typeof resetGame !== 'function' ||
    typeof isClosed !== 'function' || typeof isTowing !== 'function' || SIM_DT !== 1 / 120) {
    console.log('U8 verdict: FAIL (real stepSimulation, closingThreshold, resetGame, Buoy, isClosed, isTowing, or SIM_DT 1/120 missing after load)');
    process.exit(1);
}

// Mute the game console chatter (Game reset, Chain closed) during sim
// steps so the probe output stays one line per group; the muted lines
// are counted, not lost.
const realLog = console.log.bind(console);
let mutedLines = 0;
let muted = false;
console.log = function () {
    if (muted) { mutedLines++; return; }
    realLog.apply(null, arguments);
};
function mute() { muted = true; }
function unmute() { muted = false; }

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

// Independent measures: Math.hypot per segment, not the module's
// sqrt(dx*dx + dy*dy), average summed in reverse buoy order.
function measuredGap(buoys) {
    if (buoys.length < 2) return 0;
    const a = buoys[0];
    const b = buoys[buoys.length - 1];
    return Math.hypot(b.x - a.x, b.y - a.y);
}
function measuredAvgGap(buoys) {
    if (buoys.length < 2) return 0;
    let total = 0;
    for (let i = buoys.length - 1; i >= 1; i--) {
        total += Math.hypot(buoys[i].x - buoys[i - 1].x, buoys[i].y - buoys[i - 1].y);
    }
    return total / (buoys.length - 1);
}
function expectedThreshold(buoys) {
    return Math.max(FLOOR, measuredAvgGap(buoys) * 0.9);
}
function expectedClose(buoys) {
    if (buoys.length < 2) return false;
    return measuredGap(buoys) < expectedThreshold(buoys);
}
// The real comparison, from the real SubGeo functions.
function gameClose(buoys) {
    if (buoys.length < 2) return false;
    return G.dist(buoys[0], buoys[buoys.length - 1]) < G.closingThreshold(buoys, FLOOR);
}

// Random walk chain: segment lengths from dense, mid, and sparse
// regimes, like the U7 probe.
function randomWalk() {
    const n = MIN_N + Math.floor(rng() * (MAX_N - MIN_N + 1));
    const regime = Math.floor(rng() * 3);
    const lo = regime === 0 ? 2 : (regime === 1 ? 20 : 50);
    const hi = regime === 0 ? 20 : (regime === 1 ? 60 : 300);
    const buoys = [{ x: 400, y: 300 }];
    let angle = rng() * TAU;
    for (let i = 1; i < n; i++) {
        const len = lo + rng() * (hi - lo);
        angle += (rng() - 0.5) * Math.PI;
        buoys.push({
            x: buoys[i - 1].x + len * Math.cos(angle),
            y: buoys[i - 1].y + len * Math.sin(angle)
        });
    }
    return buoys;
}

// Near-closed ring arc: points on a circle of radius 60 to 180px
// around (400, 300), spanning all but a small gap angle, with radial
// jitter. The first to last gap is the chord across the missing arc,
// so closes are common here. The radius floor keeps adjacent
// segments at or over 24px, so the game-drive placeable check (no
// pair under 20px) does not reject the dense arcs.
function ringArc() {
    const n = 6 + Math.floor(rng() * 35);
    const cx = 400;
    const cy = 300;
    const gapAngle = 0.05 + rng() * 0.55;
    const span = TAU - gapAngle;
    const rFloor = 24 * (n - 1) / span;
    const R = Math.min(180, Math.max(60, rFloor) + rng() * 30);
    const start = rng() * TAU;
    const buoys = [];
    for (let i = 0; i < n; i++) {
        const a = start + span * i / (n - 1);
        const r = R * (0.95 + rng() * 0.1);
        buoys.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
    }
    return buoys;
}

let allOk = true;
let globalMinN = Infinity;
let globalMaxN = -Infinity;

function runPureGroup(label, makeChain) {
    let mismatches = 0;
    let closes = 0;
    let opens = 0;
    let near = 0;
    let worstCase = -1;
    let worstMargin = Infinity;
    let minN = Infinity;
    let maxN = -Infinity;
    for (let c = 0; c < CASES; c++) {
        const buoys = makeChain();
        const gap = measuredGap(buoys);
        const thr = expectedThreshold(buoys);
        if (Math.abs(gap - thr) < NEAR) { near++; continue; }
        const got = gameClose(buoys);
        const want = expectedClose(buoys);
        if (got !== want) {
            mismatches++;
            if (Math.abs(gap - thr) < worstMargin) { worstMargin = Math.abs(gap - thr); worstCase = c; }
        }
        if (want) closes++; else opens++;
        if (buoys.length < minN) minN = buoys.length;
        if (buoys.length > maxN) maxN = buoys.length;
    }
    if (mismatches !== 0) allOk = false;
    if (closes === 0 || opens === 0) {
        console.log('U8 ' + label + ': one outcome never occurred, closes ' + closes + ', opens ' + opens);
        allOk = false;
    }
    if (minN < globalMinN) globalMinN = minN;
    if (maxN > globalMaxN) globalMaxN = maxN;
    console.log(
        'U8 ' + label + ': ' + CASES + ' cases' +
        ', mismatches ' + mismatches + (worstCase >= 0 ? ' (worst case ' + worstCase + ', margin ' + worstMargin.toExponential(3) + 'px)' : '') +
        ', closes ' + closes + ', opens ' + opens +
        ', near-boundary skipped ' + near +
        ', buoy counts ' + minN + ' to ' + maxN
    );
    return { closes: closes, opens: opens };
}

runPureGroup('random walks', randomWalk);
runPureGroup('ring arcs', ringArc);

// A chain is drivable when every buoy sits inside the play area away
// from the parked boat, and no pair overlaps (separation triggers
// under 16px, so 20px keeps it out of the close decision entirely).
// The first to last pair is exempt from the overlap check on purpose:
// it is the closing pair, so a chain about to close has those two
// buoys close together by design. That is safe here because the
// close check runs before the separation pass in the step, so
// separation cannot affect the decision; it can only move the
// closing pair after the decision, which is why the drift check
// below measures open cases only.
function placeable(pts) {
    for (let i = 0; i < pts.length; i++) {
        if (pts[i].x < 160 || pts[i].x > 640 || pts[i].y < 110 || pts[i].y > 490) return false;
        for (let j = 0; j < i; j++) {
            if (i === pts.length - 1 && j === 0) continue;
            if (Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y) < 20) return false;
        }
    }
    return true;
}

// Place one chain in the real game, run one real sim step, and compare
// the real chainClosed flag against the pre-step decision. Returns
// null when the chain does not sit clearly on one side of the
// threshold, so the caller can draw another chain.
function driveCase(pts) {
    const gap = G.dist(pts[0], pts[pts.length - 1]);
    const thr = G.closingThreshold(pts, FLOOR);
    let expectClose = null;
    if (gap < (1 - MARGIN) * thr) expectClose = true;
    else if (gap > (1 + MARGIN) * thr) expectClose = false;
    else return null;
    mute();
    resetGame();
    boat.x = 60;
    boat.y = 60;
    boat.velocityX = 0;
    boat.velocityY = 0;
    boat.angle = 0;
    boat.buoys = pts.map(function (p) { return new Buoy(p.x, p.y); });
    stepSimulation(SIM_DT);
    const closed = isClosed();
    const towing = isTowing();
    const gapAfter = G.dist(boat.buoys[0], boat.buoys[boat.buoys.length - 1]);
    unmute();
    return {
        expectClose: expectClose,
        closed: closed,
        towing: towing,
        drift: Math.abs(gapAfter - gap)
    };
}

// Group 3: real stepSimulation, one step per case. The loop draws
// arcs and walks in turn until both quotas are filled: 250
// close-expected and 250 open-expected cases, 500 counted total.
// A case counts only when it sits in the margin band on the side
// whose quota is still open; surplus cases on a filled side are
// discarded, not counted.
{
    let mismatches = 0;
    let closeExpected = 0;
    let openExpected = 0;
    let tows = 0;
    let maxDrift = 0;
    let worstCase = -1;
    let counted = 0;
    let tries = 0;
    const families = [ringArc, randomWalk];
    while ((closeExpected < GAME_QUOTA || openExpected < GAME_QUOTA) && tries < 20000) {
        tries++;
        // Alternate by tries, not by counted cases: once one quota is
        // full its cases are discarded without counting, so alternating
        // by counted would stall on one family forever.
        const pts = families[tries % 2]();
        if (!placeable(pts)) continue;
        const r = driveCase(pts);
        if (r === null) continue;
        if (r.expectClose && closeExpected >= GAME_QUOTA) continue;
        if (!r.expectClose && openExpected >= GAME_QUOTA) continue;
        counted++;
        if (r.expectClose) closeExpected++; else openExpected++;
        if (r.closed !== r.expectClose) {
            mismatches++;
            if (worstCase < 0) worstCase = counted;
        }
        if (r.towing) tows++;
        // Drift is measured on open cases only: on a closing case the
        // separation pass may move the closing pair after the decision,
        // which is legitimate and outside this unit.
        if (!r.expectClose && r.drift > maxDrift) maxDrift = r.drift;
    }
    if (closeExpected < GAME_QUOTA || openExpected < GAME_QUOTA) {
        console.log('U8 game drive: quotas unfilled after ' + tries + ' tries, close-expected ' + closeExpected + ', open-expected ' + openExpected);
        allOk = false;
    }
    if (mismatches !== 0) allOk = false;
    if (tows !== 0) {
        console.log('U8 game drive: ' + tows + ' cases towed on the closing step');
        allOk = false;
    }
    if (maxDrift > MAX_DRIFT) {
        console.log('U8 game drive: first-last gap drifted ' + maxDrift.toExponential(3) + 'px in one step, limit ' + MAX_DRIFT.toExponential(3) + 'px');
        allOk = false;
    }
    console.log(
        'U8 game drive: ' + counted + ' cases, one real sim step each' +
        ', mismatches ' + mismatches + (worstCase >= 0 ? ' (first case ' + worstCase + ')' : '') +
        ', close-expected ' + closeExpected + ', open-expected ' + openExpected +
        ', tows on closing step ' + tows +
        ', max first-last gap drift on open cases ' + maxDrift.toExponential(3) + 'px'
    );
}

// Group 4: no false close hold. Open walk chains with gap over 1.5x
// threshold run 120 sim steps (1 sim second) each and must stay open.
{
    let accepted = 0;
    let tries = 0;
    let closes = 0;
    let tows = 0;
    let minRatio = Infinity;
    while (accepted < HOLD_CASES && tries < 5000) {
        tries++;
        const pts = randomWalk();
        if (!placeable(pts)) continue;
        const gap = G.dist(pts[0], pts[pts.length - 1]);
        const thr = G.closingThreshold(pts, FLOOR);
        if (gap <= 1.5 * thr) continue;
        mute();
        resetGame();
        boat.x = 60;
        boat.y = 60;
        boat.velocityX = 0;
        boat.velocityY = 0;
        boat.angle = 0;
        boat.buoys = pts.map(function (p) { return new Buoy(p.x, p.y); });
        for (let s = 0; s < HOLD_STEPS; s++) stepSimulation(SIM_DT);
        const closed = isClosed();
        const towing = isTowing();
        const ratio = G.dist(boat.buoys[0], boat.buoys[boat.buoys.length - 1]) / G.closingThreshold(boat.buoys, FLOOR);
        unmute();
        accepted++;
        if (closed) closes++;
        if (towing) tows++;
        if (ratio < minRatio) minRatio = ratio;
    }
    if (accepted < HOLD_CASES) {
        console.log('U8 hold: accepted only ' + accepted + ' of ' + HOLD_CASES + ' after ' + tries + ' tries');
        allOk = false;
    }
    if (closes !== 0 || tows !== 0) allOk = false;
    console.log(
        'U8 hold: ' + accepted + ' open chains x ' + HOLD_STEPS + ' sim steps' +
        ', false closes ' + closes + ', tows ' + tows +
        ', min final gap to threshold ratio ' + minRatio.toFixed(3)
    );
}

// Group 5: deterministic edge cases, no RNG.
{
    const pureEdges = [
        { label: 'two buoys gap 29', buoys: [{ x: 0, y: 0 }, { x: 29, y: 0 }], want: true },
        { label: 'two buoys gap 30 exact floor boundary', buoys: [{ x: 0, y: 0 }, { x: 30, y: 0 }], want: false },
        { label: 'two buoys gap 100', buoys: [{ x: 0, y: 0 }, { x: 100, y: 0 }], want: false },
        { label: 'three buoys gap 30 exact floor boundary', buoys: [{ x: 0, y: 0 }, { x: 15, y: 0 }, { x: 30, y: 0 }], want: false },
        { label: 'three buoys gap 29', buoys: [{ x: 0, y: 0 }, { x: 15, y: 0 }, { x: 29, y: 0 }], want: true },
        { label: 'scaled exact boundary gap 45 thr 45', buoys: [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 97.5, y: 0 }, { x: 45, y: 0 }], want: false },
        { label: 'scaled just below gap 44 thr 45.3', buoys: [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 97.5, y: 0 }, { x: 44, y: 0 }], want: true },
        { label: 'scaled just above gap 46 thr 44.7', buoys: [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 97.5, y: 0 }, { x: 46, y: 0 }], want: false },
        { label: 'duplicate points', buoys: [{ x: 5, y: 5 }, { x: 5, y: 5 }, { x: 5, y: 5 }], want: true },
        { label: 'uniform gap 20 ten buoys', buoys: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (i) { return { x: i * 20, y: 0 }; }), want: false },
        { label: 'empty', buoys: [], want: false },
        { label: 'one buoy', buoys: [{ x: 0, y: 0 }], want: false },
    ];
    let mismatches = 0;
    for (const e of pureEdges) {
        const got = gameClose(e.buoys);
        const want = expectedClose(e.buoys);
        if (got !== e.want || want !== e.want) {
            console.log('U8 pure edge FAIL: ' + e.label + ' got ' + got + ' independent ' + want + ' want ' + e.want);
            mismatches++;
        }
    }
    // Game guard edges: one real sim step each. The 2-buoy chain
    // satisfies the pure comparison but must stay open because the
    // game only closes chains longer than 2 buoys.
    const gameEdges = [
        { label: 'two buoys gap 5 stays open (guard)', buoys: [{ x: 400, y: 300 }, { x: 405, y: 300 }], wantClosed: false },
        { label: 'three buoys tiny triangle closes', buoys: [{ x: 400, y: 300 }, { x: 405, y: 300 }, { x: 402, y: 304 }], wantClosed: true },
        { label: 'three buoys gap 30 exact boundary stays open', buoys: [{ x: 400, y: 300 }, { x: 415, y: 300 }, { x: 430, y: 300 }], wantClosed: false },
        { label: 'three buoys gap 29 closes', buoys: [{ x: 400, y: 300 }, { x: 415, y: 300 }, { x: 429, y: 300 }], wantClosed: true },
        { label: 'three buoys far apart stays open', buoys: [{ x: 200, y: 150 }, { x: 400, y: 300 }, { x: 600, y: 450 }], wantClosed: false },
        { label: 'one buoy stays open', buoys: [{ x: 400, y: 300 }], wantClosed: false },
        { label: 'zero buoys stays open', buoys: [], wantClosed: false },
    ];
    for (const e of gameEdges) {
        mute();
        resetGame();
        boat.x = 60;
        boat.y = 60;
        boat.velocityX = 0;
        boat.velocityY = 0;
        boat.angle = 0;
        boat.buoys = e.buoys.map(function (p) { return new Buoy(p.x, p.y); });
        stepSimulation(SIM_DT);
        const closed = isClosed();
        unmute();
        if (closed !== e.wantClosed) {
            console.log('U8 game edge FAIL: ' + e.label + ' closed ' + closed + ' want ' + e.wantClosed);
            mismatches++;
        }
    }
    if (mismatches !== 0) allOk = false;
    console.log(
        'U8 edge cases: ' + (pureEdges.length + gameEdges.length) + ' cases' +
        ' (' + pureEdges.length + ' pure, ' + gameEdges.length + ' game guard)' +
        ', mismatches ' + mismatches
    );
}

// Non-vacuous check: both size extremes 3 and 40 buoys must have
// occurred across the random pure groups.
const notVacuous = globalMinN === MIN_N && globalMaxN === MAX_N;
if (!notVacuous) allOk = false;
console.log(
    'U8 coverage: buoy counts ' + globalMinN + ' to ' + globalMaxN +
    ' (need ' + MIN_N + ' to ' + MAX_N + ')' +
    ', game console lines muted ' + mutedLines
);

console.log('U8 verdict: ' + (allOk ? 'PASS' : 'FAIL'));
process.exit(allOk ? 0 : 1);
