// O3 probe: static layer cache baseline and after measurement.
// Browser only, in the established probe style (own static server
// plus CDP, old headless Chrome, proxy env vars unset; ports 9027
// and 9457). Builds one fixed scene through page state: boat at
// (400, 300) with angle 0.6, ammo 9, cover off, and 24 buoys in an
// open ring arc around (520, 380) with chainClosed false. Waits
// 300ms, saves a full-window screenshot at 1440 width, then times
// 120 consecutive render() calls in-page and prints the average.
// Usage: node probe-o3.mjs [before|after]. The phase picks the
// screenshot name (o2-before.png or o2-after.png) and the label
// printed for the render average.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { openProbePage } from './harness.mjs';

const __root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const phase = process.argv[2] === 'after' ? 'after' : 'before';
const shotName = phase === 'after' ? 'o3-after.png' : 'o3-before.png';
const label = phase === 'after' ? 'O3 after render ms' : 'O3 baseline render ms';

let ok = false;
let avgMs = -1;
let session = null;
try {
    session = await openProbePage({ httpPort: 9027, cdpPort: 9457, profile: '/tmp/submachines-o3-profile', windowSize: '1440,900' });
    const ev = session.ev;
    const sleep = session.sleep;
    const send = session.send;

    // Fixed scene through page state only. The buoys span a 300
    // degree arc, so the first and last buoys stay far apart and
    // the chain stays open (chainClosed false) as the brief fixes.
    await ev(`resetGame()`);
    await sleep(250);
    await ev(`(() => {
        boat.x = 400; boat.y = 300; boat.angle = 0.6;
        boat.velocityX = 0; boat.velocityY = 0; boat.angularVelocity = 0;
        ammo = 9; coverOn = false;
        for (let k = 0; k < 24; k++) {
            const a = (k * 300 / 23) * Math.PI / 180;
            boat.buoys.push(new Buoy(520 + 110 * Math.cos(a), 380 + 110 * Math.sin(a)));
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
    console.log('O3 scene: buoys = ' + info.buoys + ', chainClosed = ' + info.closed);
    console.log(label + ': ' + avgMs.toFixed(4));

    const r = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(resolve(__root, 'qa', 'shots', shotName), Buffer.from(r.data, 'base64'));
    console.log('O3 shot saved: qa/shots/' + shotName);

    ok = session.exceptions === 0 && info.buoys === 24 && info.closed === false && avgMs > 0;
} catch (err) {
    console.log('O3 error: ' + (err && err.message ? err.message : err));
} finally {
    if (session) await session.close();
}

console.log('O3 verdict: ' + (ok ? 'PASS' : 'FAIL'));
process.exit(ok ? 0 : 1);
