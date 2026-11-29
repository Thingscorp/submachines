// Probe U12: unhook-immunity. Page probe, harness.
// The 1000ms re-hook immunity must hold both ways on the sim clock:
// an exit crossing inside 1000 sim ms after an unhook must not hook,
// and the first exit crossing after 1000 sim ms must hook. The probe
// drives the real stepSimulation by hand with the frame loop paused,
// so wall time barely moves while sim time advances: if the immunity
// still reads the wall clock, the post-1000ms exit never hooks and
// the case fails. Each case is a fresh random ring (n 6 to 12 buoys,
// radius 80 to 140px, random center and rotation). The boat hooks
// once through a real exit (lastUnhookTime set long past in sim ms),
// unhooks through the real Space keydown path, then re-enters and
// exits once per attempt (2 sim steps per attempt, 16.667 sim ms)
// until it hooks or 100 attempts pass. Measured number per case: the
// sim ms elapsed from the unhook to the first hooking exit. Pass rule:
// that elapsed is over 1000 sim ms and at or under 1034.4 sim ms,
// which is the first attempt grid point at or past 1000 (attempt 60
// at 1000.0 sim ms or attempt 61 at 1016.7 sim ms, depending on float
// accumulation of the 8.333ms steps; the band covers both). Eight
// measured cases per seed. Prints one line per case with its measured
// numbers, then a verdict line, and exits nonzero unless every case
// passes.
import { openProbePage } from './harness.mjs';

const seedArg = Number(process.argv[2]);
const SEED = Number.isFinite(seedArg) ? seedArg : 20261128;
const CASES = 8;
const MAX_ATTEMPTS = 100;
const IMMUNITY_MS = 1000;
const LIMIT_MS = 1034.4; // 1000 plus two attempt grids (2 x 16.667) plus float slack

// mulberry32, seeded and deterministic per seed.
const rng = (() => {
    let a = SEED >>> 0;
    return () => {
        a |= 0; a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
})();

const TAU = 2 * Math.PI;

let session = null;
let allOk = true;
let worstElapsed = 0;
let worstCase = -1;
let measured = 0;

try {
    session = await openProbePage({ httpPort: 8993, cdpPort: 9423, profile: '/tmp/submachines-u12-profile' });
    const ev = session.ev;
    const sleep = session.sleep;

    for (let c = 0; c < CASES; c++) {
        // Random perfect-circle ring, fully on the 800 by 600 canvas
        // with room for the outside point 150px past the ring.
        const n = 6 + Math.floor(rng() * 7);
        const R = 80 + rng() * 60;
        const cx = R + 30 + rng() * (800 - 2 * R - 60);
        const cy = R + 170 + rng() * (600 - 2 * R - 340);
        const rot = rng() * TAU;
        const dy = rng() < 0.5 ? -1 : 1;
        const pts = [];
        for (let i = 0; i < n; i++) {
            const a = rot + (i * TAU) / n;
            pts.push({ x: cx + R * Math.cos(a), y: cy + R * Math.sin(a) });
        }
        const inside = { x: cx, y: cy };
        const outside = { x: cx, y: cy + dy * (R + 150) };

        await session.reset();
        await sleep(150);
        await ev(`window.__u12OrigStep = window.stepSimulation; window.__u12Paused = false; window.stepSimulation = function (dtSec) { if (window.__u12Paused) return; return window.__u12OrigStep(dtSec); }; 'installed'`);
        await ev(`window.__u12Paused = true; 'paused'`);

        const result = JSON.parse(await ev(`JSON.stringify((() => {
            const park = () => { boat.velocityX = 0; boat.velocityY = 0; boat.angle = 0; boat.leftThrust = 0; boat.rightThrust = 0; leftJet.value = 0; rightJet.value = 0; };
            boat.buoys = ${JSON.stringify(pts)}.map((p) => new Buoy(p.x, p.y));
            for (const b of boat.buoys) { b.deployTime = 0; b.vx = 0; b.vy = 0; }
            boat.x = ${inside.x}; boat.y = ${inside.y}; park();
            chainClosed = true; isTowing = false; towBuoy = null; towLinkLengths = [];
            settleCenter = null; boatIsInsideCircle = false; lastUnhookTime = -2000;
            window.__u12OrigStep(SIM_DT);
            const inside0 = boatIsInsideCircle;
            boat.x = ${outside.x}; boat.y = ${outside.y}; park();
            window.__u12OrigStep(SIM_DT);
            const hooked0 = isTowing;
            const wall0 = Date.now();
            document.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true }));
            const unhooked = !isTowing;
            const t0 = lastUnhookTime;
            const sim0 = simTimeMs;
            let firstHookK = null;
            let firstHookElapsed = null;
            for (let k = 1; k <= ${MAX_ATTEMPTS}; k++) {
                boat.x = ${inside.x}; boat.y = ${inside.y}; park();
                window.__u12OrigStep(SIM_DT);
                boat.x = ${outside.x}; boat.y = ${outside.y}; park();
                window.__u12OrigStep(SIM_DT);
                if (isTowing) { firstHookK = k; firstHookElapsed = simTimeMs - t0; break; }
            }
            const wallMs = Date.now() - wall0;
            return { inside0, hooked0, unhooked, t0, sim0, firstHookK, firstHookElapsed, wallMs, towing: isTowing, closed: chainClosed };
        })())`));

        await ev(`window.__u12Paused = false; 'resumed'`);

        measured++;
        const elapsedOk = result.firstHookElapsed !== null && result.firstHookElapsed > IMMUNITY_MS && result.firstHookElapsed <= LIMIT_MS;
        const ok = result.inside0 === true && result.hooked0 === true && result.unhooked === true && elapsedOk && result.closed === true;
        if (!ok) allOk = false;
        if (result.firstHookElapsed !== null && result.firstHookElapsed > worstElapsed) { worstElapsed = result.firstHookElapsed; worstCase = c; }
        console.log(
            'U12 case ' + c + ': n=' + n + ', R=' + R.toFixed(1) + 'px, inside registered=' + result.inside0 +
            ', initial hook=' + result.hooked0 + ', unhooked via Space=' + result.unhooked +
            ', unhook stamp t0=' + result.t0 + ' (sim now ' + result.sim0.toFixed(1) + 'ms)' +
            ', first hooking exit attempt=' + result.firstHookK +
            ', first hook sim elapsed=' + (result.firstHookElapsed === null ? 'none' : result.firstHookElapsed.toFixed(1) + 'ms') +
            ' (rule over 1000ms, at or under ' + LIMIT_MS + 'ms), wall elapsed during attempts=' + result.wallMs + 'ms' +
            ', towing=' + result.towing + ', closed=' + result.closed +
            ': ' + (ok ? 'PASS' : 'FAIL')
        );
    }

    const excOk = session.exceptions === 0;
    if (!excOk) allOk = false;
    console.log('U12 exceptions: ' + session.exceptions + ' (limit 0): ' + (excOk ? 'PASS' : 'FAIL'));
} catch (err) {
    allOk = false;
    console.log('U12 probe error: ' + (err && err.message ? err.message : String(err)));
} finally {
    if (session) await session.close();
}

console.log('U12 verdict: seed=' + SEED + ', cases=' + measured + ', worst first-hook sim elapsed=' + worstElapsed.toFixed(1) + 'ms on case ' + worstCase + ' (rule over 1000ms, at or under ' + LIMIT_MS + 'ms): ' + (allOk ? 'PASS' : 'FAIL'));
process.exit(allOk ? 0 : 1);
