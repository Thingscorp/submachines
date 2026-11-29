// O5 probe: sort reuse baseline and after measurement, plus the
// drawPool identity and draw order checks.
// Browser only, in the established probe style (own static server
// plus CDP, old headless Chrome, proxy env vars unset; ports 9037
// and 9467). Builds one fixed max-load scene through page state:
// boat at (400, 300) and 60 buoys at fixed scattered positions,
// chainClosed false. Times 120 consecutive render() calls in-page
// and prints the average.
// Usage: node probe-o5.mjs [before|after]. The phase picks the
// timing label. In the after phase, Part B also runs: it captures
// the drawPool instance and its entry instances, renders again
// with the boat moved, and asserts the same array and the same
// entry objects are reused; then it records draw calls for a
// known 3-object arrangement (far buoy, boat, near buoy, the
// probe-t11b Part B arrangement) and asserts the drawn order is
// ascending by depthKey.
import { openProbePage } from './harness.mjs';

const phase = process.argv[2] === 'after' ? 'after' : 'before';
const label = phase === 'after' ? 'O5 after render ms' : 'O5 baseline render ms';

let ok = false;
let avgMs = -1;
let partBIdOk = false;
let partBOrderOk = false;
let session = null;
try {
    session = await openProbePage({ httpPort: 9037, cdpPort: 9467, profile: '/tmp/submachines-o5-profile', windowSize: '1440,900' });
    const ev = session.ev;
    const sleep = session.sleep;

    // Fixed max-load scene through page state only: 60 buoys at
    // fixed scattered positions from a deterministic formula, so
    // the sort input is identical on every run.
    await ev(`resetGame()`);
    await sleep(250);
    await ev(`(() => {
        boat.x = 400; boat.y = 300; boat.angle = 0.6;
        boat.velocityX = 0; boat.velocityY = 0; boat.angularVelocity = 0;
        ammo = 9; coverOn = false;
        for (let k = 0; k < 60; k++) {
            boat.buoys.push(new Buoy(60 + ((k * 137) % 680), 60 + ((k * 211) % 480)));
        }
        chainClosed = false;
        return boat.buoys.length;
    })()`);
    await sleep(300);

    const raw = await ev(`JSON.stringify((() => {
        chainClosed = false;
        const t0 = performance.now();
        for (let i = 0; i < 120; i++) render();
        const avg = (performance.now() - t0) / 120;
        return { buoys: boat.buoys.length, closed: chainClosed, avg };
    })())`);
    const info = JSON.parse(raw);
    avgMs = info.avg;
    console.log('O5 scene: buoys = ' + info.buoys + ', chainClosed = ' + info.closed);
    console.log(label + ': ' + avgMs.toFixed(4));

    if (phase === 'after') {
        // Part B identity: park the boat at (20, 20), key 40, the
        // minimum key in the scene (the smallest buoy key is 120),
        // so the boat entry sits at drawPool[0]. Capture the pool
        // array and entry instances, render again with no movement
        // (drawPool[0] must be the identical entry), then move the
        // boat twice inside the low corner (keys 75 and 70, still
        // the minimum), render more frames, and assert the same
        // array instance, the same drawPool[0] entry, and only the
        // captured entry instances are used.
        const rawId = await ev(`JSON.stringify((() => {
            const out = { hasPool: typeof drawPool !== 'undefined' && Array.isArray(drawPool) };
            if (!out.hasPool) return out;
            boat.x = 20; boat.y = 20;
            render(); render();
            window.__poolRef = drawPool;
            window.__poolEntries = drawPool.slice();
            const first0 = drawPool[0];
            out.firstIsBoat = first0.obj === boat;
            render(); render();
            out.sameArrayWarm = drawPool === window.__poolRef;
            out.firstStable = drawPool[0] === first0;
            boat.x = 45; boat.y = 30;
            for (let i = 0; i < 5; i++) render();
            out.firstStableMoved1 = drawPool[0] === first0;
            boat.x = 10; boat.y = 60;
            for (let i = 0; i < 5; i++) render();
            out.firstStableMoved2 = drawPool[0] === first0;
            out.sameArrayMoved = drawPool === window.__poolRef;
            out.poolLen = drawPool.length;
            out.entriesReused = true;
            const count = boat.buoys.length + 1;
            for (let i = 0; i < count; i++) {
                if (!window.__poolEntries.includes(drawPool[i])) out.entriesReused = false;
            }
            return out;
        })())`);
        const idInfo = JSON.parse(rawId);
        partBIdOk = !!idInfo.hasPool && !!idInfo.firstIsBoat && !!idInfo.sameArrayWarm && !!idInfo.firstStable &&
            !!idInfo.firstStableMoved1 && !!idInfo.firstStableMoved2 &&
            !!idInfo.sameArrayMoved && !!idInfo.entriesReused;
        console.log('O5 Part B identity: pool ' + (idInfo.hasPool ? 'present, length ' + idInfo.poolLen : 'MISSING') +
            ', drawPool[0] is boat entry ' + !!idInfo.firstIsBoat +
            ', same array warm ' + !!idInfo.sameArrayWarm + ', drawPool[0] stable ' + !!idInfo.firstStable +
            ', drawPool[0] stable after boat moves ' + !!idInfo.firstStableMoved1 + '/' + !!idInfo.firstStableMoved2 +
            ', same array after boat moves ' + !!idInfo.sameArrayMoved + ', entries reused ' + !!idInfo.entriesReused +
            ': ' + (partBIdOk ? 'PASS' : 'FAIL'));

        // Part B order: the probe-t11b Part B arrangement. Far buoy
        // at (100, 100) key 200, boat at (400, 300) key 700, near
        // buoy at (500, 450) key 950. Wrap the draw methods with
        // recorders that also log the key at draw time, run one
        // render frame, and require far, boat, near with keys
        // ascending.
        await ev(`resetGame()`);
        await sleep(250);
        await ev(`boat.angle=0; boat.velocityX=0; boat.velocityY=0; boat.x=100; boat.y=64; boat.deployBuoy();`);
        await sleep(110);
        await ev(`boat.angle=0; boat.velocityX=0; boat.velocityY=0; boat.x=500; boat.y=414; boat.deployBuoy();`);
        await sleep(110);
        await ev(`boat.angle=0; boat.velocityX=0; boat.velocityY=0; boat.x=400; boat.y=300;`);
        await sleep(110);
        const rawOrder = await ev(`JSON.stringify((() => {
            const boatKey = SubGeo.depthKey(boat.x, boat.y);
            const rec = { labels: [], keys: [] };
            window.__o5rec = rec;
            boat.draw = function () { window.__o5rec.labels.push('boat'); window.__o5rec.keys.push(SubGeo.depthKey(boat.x, boat.y)); };
            for (const b of boat.buoys) {
                const label = SubGeo.depthKey(b.x, b.y) < boatKey ? 'far' : 'near';
                b.draw = function (ctx) { window.__o5rec.labels.push(label); window.__o5rec.keys.push(SubGeo.depthKey(b.x, b.y)); };
            }
            render();
            return rec;
        })())`);
        const rec = JSON.parse(rawOrder);
        let ascending = rec.keys.length === 3;
        for (let i = 1; i < rec.keys.length; i++) if (rec.keys[i] < rec.keys[i - 1]) ascending = false;
        partBOrderOk = rec.labels.length === 3 && rec.labels[0] === 'far' &&
            rec.labels[1] === 'boat' && rec.labels[2] === 'near' && ascending;
        console.log('O5 Part B order: ' + (rec.labels.length ? rec.labels.join(', ') : '(none)') +
            ' with keys ' + rec.keys.map(k => k.toFixed(1)).join(', ') + ': ' + (partBOrderOk ? 'PASS' : 'FAIL'));
    }

    ok = session.exceptions === 0 && info.buoys === 60 && info.closed === false && avgMs > 0 &&
        (phase === 'before' || (partBIdOk && partBOrderOk));
} catch (err) {
    console.log('O5 error: ' + (err && err.message ? err.message : err));
} finally {
    if (session) await session.close();
}

console.log('O5 verdict: ' + (ok ? 'PASS' : 'FAIL'));
process.exit(ok ? 0 : 1);
