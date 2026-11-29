// Perspective screenshots: iso and top-down at 1440 and 390.
// One-off verification shots for the T toggle, not part of the
// gate. Writes qa/shots/persp-1440-iso.png, persp-1440-top.png,
// persp-390-iso.png, persp-390-top.png.
import { writeFileSync } from 'node:fs';
import { openProbePage } from './harness.mjs';

const session = await openProbePage({ httpPort: 9007, cdpPort: 9437, profile: '/tmp/submachines-persp-shot-profile', windowSize: '1440,900' });
const send = session.send;
const sleep = session.sleep;
async function shot(name) {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(new URL('./shots/' + name, import.meta.url), Buffer.from(r.data, 'base64'));
    console.log('shot saved: ' + name);
}
try {
    await session.ev(`resetGame()`);
    await sleep(600);
    await shot('persp-1440-iso.png');
    await session.ev(`document.dispatchEvent(new KeyboardEvent('keydown', {key: 't'})); 'ok'`);
    await sleep(400);
    await shot('persp-1440-top.png');
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false });
    await sleep(400);
    await shot('persp-390-top.png');
    await session.ev(`document.dispatchEvent(new KeyboardEvent('keydown', {key: 't'})); 'ok'`);
    await sleep(400);
    await shot('persp-390-iso.png');
} finally {
    await session.close();
}
console.log('persp shots done');
