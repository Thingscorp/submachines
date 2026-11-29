// Visual sweep capture: ring scene, both perspectives, both
// widths, plus motion frames and a tow shot. Writes
// qa/shots/sweep-*.png. One-off sweep tooling, not part of
// the gate. Run: node tree/qa/shots-sweep.mjs
import { writeFileSync } from 'node:fs';
import { openProbePage } from './harness.mjs';

const session = await openProbePage({ httpPort: 9007, cdpPort: 9437, profile: '/tmp/submachines-sweep2-profile', windowSize: '1440,900' });
const send = session.send;
const sleep = session.sleep;
async function shot(name) {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(new URL('./shots/' + name, import.meta.url), Buffer.from(r.data, 'base64'));
    console.log('shot saved: ' + name);
}
function key(k) {
    return session.ev(`document.dispatchEvent(new KeyboardEvent('keydown', {key: '${k}'})); 'ok'`);
}
try {
    await session.ev(`resetGame()`);
    await sleep(300);
    // Lay a 12-buoy ring around (400, 300), radius 150, by
    // teleporting the boat and deploying. Boat angle 0 drops a
    // buoy 36px below the boat, so the boat sits 36px above
    // each ring point.
    const ring = await session.ev(`JSON.stringify((() => {
        const cx = 400, cy = 300, r = 150, n = 12;
        for (let i = 0; i < n; i++) {
            const a = (i / n) * Math.PI * 2 - Math.PI / 2;
            boat.angle = 0; boat.velocityX = 0; boat.velocityY = 0;
            boat.x = cx + Math.cos(a) * r;
            boat.y = cy + Math.sin(a) * r - 36;
            boat.deployBuoy();
        }
        boat.x = cx; boat.y = cy; boat.velocityX = 0; boat.velocityY = 0;
        // Bridge buoy: 25px from buoy 0 (at the top of the ring),
        // inside the floor-30 closing threshold, so the ring closes.
        boat.angle = 0;
        boat.x = cx; boat.y = cy - r + 25 - 36;
        boat.deployBuoy();
        boat.x = cx; boat.y = cy;
        return {buoys: boat.buoys.length, closed: chainClosed};
    })())`);
    console.log('ring: ' + ring);
    // Open-chain shot first (orange), before the bridge closes it.
    await sleep(300);
    await shot('sweep-1440-iso-open.png');
    // Ripple shot: deploy one more buoy and catch the ripple ring
    // before its 950ms life ends.
    await session.ev(`boat.angle = 0; boat.x = 400; boat.y = 300; boat.deployBuoy(); 'ok'`);
    await sleep(300);
    await shot('sweep-1440-iso-ripple.png');
    await session.ev(`resetGame(); 'ok'`);
    await sleep(300);
    // Re-lay the ring for the closed shots.
    const ring2 = await session.ev(`JSON.stringify((() => {
        const cx = 400, cy = 300, r = 150, n = 12;
        for (let i = 0; i < n; i++) {
            const a = (i / n) * Math.PI * 2 - Math.PI / 2;
            boat.angle = 0; boat.velocityX = 0; boat.velocityY = 0;
            boat.x = cx + Math.cos(a) * r;
            boat.y = cy + Math.sin(a) * r - 36;
            boat.deployBuoy();
        }
        boat.angle = 0;
        boat.x = cx; boat.y = cy - r + 25 - 36;
        boat.deployBuoy();
        boat.x = cx; boat.y = cy;
        return {buoys: boat.buoys.length, closed: chainClosed};
    })())`);
    console.log('ring2: ' + ring2);
    await sleep(2500);
    const state1 = await session.ev(`JSON.stringify({closed: chainClosed, towing: isTowing, hud: document.getElementById('chainHud').textContent})`);
    console.log('after settle: ' + state1);
    await shot('sweep-1440-iso-ring.png');
    await key('t');
    await sleep(400);
    await shot('sweep-1440-top-ring.png');
    // Cannon aim in both perspectives: aim at the upper-right
    // of the canvas, let the swivel slew, shoot, toggle, shoot.
    await key('t');
    await sleep(300);
    await session.ev(`(() => { const r = canvas.getBoundingClientRect(); recordPointerAim({clientX: r.left + r.width * 0.78, clientY: r.top + r.height * 0.28}); })(); 'ok'`);
    await sleep(700);
    await shot('sweep-1440-iso-aim.png');
    await key('t');
    await sleep(400);
    await session.ev(`(() => { const r = canvas.getBoundingClientRect(); recordPointerAim({clientX: r.left + r.width * 0.78, clientY: r.top + r.height * 0.28}); })(); 'ok'`);
    await sleep(700);
    await shot('sweep-1440-top-aim.png');
    await key('t');
    await sleep(300);

    // 390 width, settled ring, both perspectives, before motion.
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false });
    await sleep(400);
    await shot('sweep-390-iso-ring.png');
    await key('t');
    await sleep(400);
    await shot('sweep-390-top-ring.png');
    await key('t');
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await sleep(400);

    // Motion frames: hold W to drive the boat out of the ring and
    // across the water, wake behind it, buoys bobbing. Three
    // frames 450ms apart. Exit through the ring edge hooks the tow.
    await key('t');
    await sleep(300);
    await session.ev(`boat.angle = 0.6; document.dispatchEvent(new KeyboardEvent('keydown', {key: 'w'})); 'ok'`);
    for (let i = 1; i <= 3; i++) {
        await sleep(450);
        await shot('sweep-1440-iso-motion-' + i + '.png');
    }
    await session.ev(`document.dispatchEvent(new KeyboardEvent('keyup', {key: 'w'})); 'ok'`);
    const state2 = await session.ev(`JSON.stringify({closed: chainClosed, towing: isTowing, x: boat.x, y: boat.y})`);
    console.log('after motion: ' + state2);
    // Tow shot if hooked, else drive on and check again.
    if (!JSON.parse(state2).towing) {
        await session.ev(`document.dispatchEvent(new KeyboardEvent('keydown', {key: 'w'})); 'ok'`);
        await sleep(1200);
        await session.ev(`document.dispatchEvent(new KeyboardEvent('keyup', {key: 'w'})); 'ok'`);
        console.log('after extra drive: ' + await session.ev(`JSON.stringify({towing: isTowing, x: boat.x, y: boat.y})`));
    }
    const state3 = await session.ev(`JSON.stringify({towing: isTowing})`);
    if (JSON.parse(state3).towing) {
        await sleep(500);
        await shot('sweep-1440-iso-tow.png');
    }
} finally {
    await session.close();
}
console.log('sweep shots done, exceptions: ' + session.exceptions);
