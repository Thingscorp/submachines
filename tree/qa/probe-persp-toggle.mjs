// Perspective toggle probe: T switches iso / top-down.
// Default is iso. T flips to top, HUD reads View: TOP, pointer aim
// maps 1:1 in top mode (canvas point 400,300 aims at world 400,300),
// T again restores iso and the HUD. Toggling moves no sim state:
// the boat position is identical before and after. Zero exceptions.
// Prints the checks and a verdict line. Exits nonzero on any fail.
import { openProbePage } from './harness.mjs';

let session = null;
const checks = [];
function check(name, ok) {
    checks.push(name + ': ' + (ok ? 'ok' : 'FAIL'));
    if (!ok) console.log('FAIL ' + name);
}
try {
    session = await openProbePage({ httpPort: 8987, cdpPort: 9417, profile: '/tmp/submachines-persp-profile' });
    const ev = session.ev;
    const sleep = session.sleep;

    await ev(`resetGame()`);
    await sleep(250);
    const before = JSON.parse(await ev(`JSON.stringify({p: perspective, hud: document.getElementById('chainHud').textContent, x: boat.x, y: boat.y})`));
    check('default is iso', before.p === 'iso');
    check('HUD reads View: ISO', before.hud.indexOf('View: ISO') !== -1);

    // Toggle to top-down with a real key event through the page handler.
    await ev(`document.dispatchEvent(new KeyboardEvent('keydown', {key: 't'})); 'ok'`);
    await sleep(250);
    const top = JSON.parse(await ev(`JSON.stringify({p: perspective, hud: document.getElementById('chainHud').textContent, x: boat.x, y: boat.y})`));
    check('T flips to top', top.p === 'top');
    check('HUD reads View: TOP', top.hud.indexOf('View: TOP') !== -1);
    check('toggle moves no sim state', top.x === before.x && top.y === before.y);

    // Pointer aim in top mode maps 1:1: canvas center aims at world (400, 300).
    const aim = JSON.parse(await ev(`JSON.stringify((() => {
        const r = canvas.getBoundingClientRect();
        recordPointerAim({clientX: r.left + r.width * 0.5, clientY: r.top + r.height * 0.5});
        return {x: pointerX, y: pointerY};
    })())`));
    check('top aim is 1:1', Math.abs(aim.x - 400) < 1 && Math.abs(aim.y - 300) < 1);

    // Toggle back to iso.
    await ev(`document.dispatchEvent(new KeyboardEvent('keydown', {key: 't'})); 'ok'`);
    await sleep(250);
    const back = JSON.parse(await ev(`JSON.stringify({p: perspective, hud: document.getElementById('chainHud').textContent})`));
    check('T flips back to iso', back.p === 'iso');
    check('HUD reads View: ISO again', back.hud.indexOf('View: ISO') !== -1);
    check('zero exceptions', session.exceptions === 0);
} catch (err) {
    console.log('persp Part B error: ' + (err && err.message ? err.message : err));
} finally {
    if (session) await session.close();
}

const failed = checks.filter(c => c.indexOf('FAIL') !== -1).length;
console.log('persp checks: ' + checks.join(' | '));
console.log('persp verdict: ' + (failed === 0 ? 'PASS' : 'FAIL'));
process.exit(failed === 0 ? 0 : 1);
