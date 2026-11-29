// T11c probe: iso render wire.
// Browser only, in the established probe style (own static server
// plus CDP, old headless Chrome, proxy env vars unset; ports 9007
// and 9437). Loads the page, places the boat mid-field with six
// buoys in an open arc south-east of it through page state, checks
// in-page that the boat world position projects inside the canvas
// and that recordPointerAim roundtrips a known world point, then
// captures the window at widths 1440 and 390 into qa/shots/.
// Prints 'T11c verdict: PASS' only if the scene rendered with the
// buoys present and no page exceptions.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { openProbePage } from './harness.mjs';

const __root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

let ok = false;
let session = null;
try {
    session = await openProbePage({ httpPort: 9007, cdpPort: 9437, profile: '/tmp/submachines-t11c-profile', windowSize: '1440,900' });
    const ev = session.ev;
    const sleep = session.sleep;
    const send = session.send;

    // Scene through page state only: boat mid-field at (400, 300),
    // six buoys on an open arc of radius 120 south-east of the boat.
    // Boat angle 0 puts a deployed buoy 36px below the boat (at its
    // stern), the rope.mjs placement pattern.
    await ev(`resetGame()`);
    await sleep(250);
    for (let k = 0; k < 6; k++) {
        const a = (20 + k * 24) * Math.PI / 180;
        const px = 400 + 120 * Math.cos(a), py = 300 + 120 * Math.sin(a);
        await ev(`boat.angle=0; boat.velocityX=0; boat.velocityY=0; boat.x=${px.toFixed(1)}; boat.y=${(py - 36).toFixed(1)}; boat.deployBuoy();`);
        await sleep(110);
    }
    await ev(`boat.angle=0; boat.velocityX=0; boat.velocityY=0; boat.x=400; boat.y=300;`);
    await sleep(600);

    // In-page checks: the boat world position through toIso and the
    // view constants lands inside the canvas, and recordPointerAim
    // fed the client pixel for world point (700, 300) records that
    // world point back.
    const raw = await ev(`JSON.stringify((() => {
        const iso = SubGeo.toIso(boat.x, boat.y);
        const sx = iso.sx * ISO_SCALE + ISO_OFF_X;
        const sy = iso.sy * ISO_SCALE + ISO_OFF_Y;
        const rect = canvas.getBoundingClientRect();
        const tIso = SubGeo.toIso(700, 300);
        const cx = tIso.sx * ISO_SCALE + ISO_OFF_X;
        const cy = tIso.sy * ISO_SCALE + ISO_OFF_Y;
        recordPointerAim({ clientX: rect.left + cx / canvas.width * rect.width, clientY: rect.top + cy / canvas.height * rect.height });
        return { buoys: boat.buoys.length, boatScreen: { x: sx, y: sy },
            aim: { x: pointerX, y: pointerY },
            inside: sx >= 0 && sx <= canvas.width && sy >= 0 && sy <= canvas.height };
    })())`);
    const info = JSON.parse(raw);
    console.log('T11c scene: buoys = ' + info.buoys +
        ', boat screen = (' + info.boatScreen.x.toFixed(1) + ', ' + info.boatScreen.y.toFixed(1) + ') inside = ' + info.inside +
        ', aim roundtrip = (' + info.aim.x.toFixed(2) + ', ' + info.aim.y.toFixed(2) + ') for world (700, 300)');
    const aimOk = Math.abs(info.aim.x - 700) < 0.01 && Math.abs(info.aim.y - 300) < 0.01;

    const shot = async (name) => {
        const r = await send('Page.captureScreenshot', { format: 'png' });
        writeFileSync(resolve(__root, 'qa', 'shots', name), Buffer.from(r.data, 'base64'));
        console.log('T11c shot saved: qa/shots/' + name);
    };
    await shot('iso-1440.png');
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false });
    await sleep(400);
    await shot('iso-390.png');

    ok = session.exceptions === 0 && info.buoys === 6 && info.inside && aimOk;
} catch (err) {
    console.log('T11c error: ' + (err && err.message ? err.message : err));
} finally {
    if (session) await session.close();
}

console.log('T11c verdict: ' + (ok ? 'PASS' : 'FAIL'));
process.exit(ok ? 0 : 1);
