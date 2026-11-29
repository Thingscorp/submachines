// Sweep focused capture: open chain (orange) only. Lays 12
// buoys with no bridge, so the chain stays open. Writes
// qa/shots/sweep-1440-iso-open-chain.png and
// sweep-1440-top-open-chain.png.
import { writeFileSync } from 'node:fs';
import { openProbePage } from './harness.mjs';

const session = await openProbePage({ httpPort: 9007, cdpPort: 9437, profile: '/tmp/submachines-sweep-open-profile', windowSize: '1440,900' });
const send = session.send;
const sleep = session.sleep;
async function shot(name) {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(new URL('./shots/' + name, import.meta.url), Buffer.from(r.data, 'base64'));
    console.log('shot saved: ' + name);
}
try {
    await session.ev(`resetGame()`);
    await sleep(300);
    const ring = await session.ev(`JSON.stringify((() => {
        const cx = 400, cy = 300, r = 150, n = 12;
        for (let i = 0; i < n; i++) {
            const a = (i / n) * Math.PI * 2 - Math.PI / 2;
            boat.angle = 0; boat.velocityX = 0; boat.velocityY = 0;
            boat.x = cx + Math.cos(a) * r;
            boat.y = cy + Math.sin(a) * r - 36;
            boat.deployBuoy();
        }
        boat.x = cx; boat.y = cy;
        return {buoys: boat.buoys.length, closed: chainClosed};
    })())`);
    console.log('open chain: ' + ring);
    await sleep(1500);
    await shot('sweep-1440-iso-open-chain.png');
    await session.ev(`document.dispatchEvent(new KeyboardEvent('keydown', {key: 't'})); 'ok'`);
    await sleep(400);
    await shot('sweep-1440-top-open-chain.png');
} finally {
    await session.close();
}
console.log('open-chain shots done, exceptions: ' + session.exceptions);
