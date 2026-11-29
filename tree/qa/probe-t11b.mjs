// T11b probe: iso depth sort.
// Part A (node): counted depthKey value and ordering checks, loads
// geometry.js the same way unit.mjs does.
// Part B (browser): on the live page, place a far buoy near
// (100, 100), a near buoy near (500, 450), and the boat at
// (400, 300), wrap the draw methods with recorders labelled by the
// computed depthKey of the actual positions, run one render frame,
// and read the recorded order. Pass only if it is exactly far,
// boat, near. Prints the Part A case count, the Part B recorded
// order, and a verdict line. Exits nonzero unless both parts pass.
import { readFileSync } from 'node:fs';
import { openProbePage } from './harness.mjs';

// --- Part A ---
const src = readFileSync(new URL('../src/geometry.js', import.meta.url), 'utf8');
eval(src);
const G = globalThis.SubGeo;

let total = 0;
let passed = 0;
function check(name, ok) {
    total++;
    if (ok) {
        passed++;
    } else {
        console.log('FAIL ' + name);
    }
}

if (!G || typeof G.depthKey !== 'function') {
    check('depthKey exists', false);
} else {
    check('depthKey(100, 100) is 200', G.depthKey(100, 100) === 200);
    check('depthKey(400, 300) is 700', G.depthKey(400, 300) === 700);
    check('depthKey(500, 450) is 950', G.depthKey(500, 450) === 950);
    check('depthKey(0, 0) is 0', G.depthKey(0, 0) === 0);
    check('depthKey negatives (-100, -50) is -150', G.depthKey(-100, -50) === -150);
    check('depthKey negatives (-10, 30) is 20', G.depthKey(-10, 30) === 20);
    check('depthKey negatives (10, -30) is -20', G.depthKey(10, -30) === -20);
    const far = G.depthKey(100, 100);
    const boatKey = G.depthKey(400, 300);
    const near = G.depthKey(500, 450);
    check('ordering far < boat < near by key', far < boatKey && boatKey < near);
    const sorted = [
        { label: 'near', key: near },
        { label: 'boat', key: boatKey },
        { label: 'far', key: far }
    ].sort((a, b) => a.key - b.key).map(e => e.label);
    check('sorted order is far, boat, near',
        sorted.length === 3 && sorted[0] === 'far' && sorted[1] === 'boat' && sorted[2] === 'near');
}
const partAOk = passed === total;
console.log('T11b Part A cases: ' + passed + '/' + total + ' pass');

// --- Part B ---
let recorded = [];
let partBOk = false;
let session = null;
try {
    session = await openProbePage({ httpPort: 8987, cdpPort: 9417, profile: '/tmp/submachines-t11b-profile' });
    const ev = session.ev;
    const sleep = session.sleep;

    // Place the buoys with the rope.mjs style: boat angle 0 puts a
    // deployed buoy 36px below the boat (at its stern), so offset
    // the boat 36px above each target buoy spot.
    await ev(`resetGame()`);
    await sleep(250);
    await ev(`boat.angle=0; boat.velocityX=0; boat.velocityY=0; boat.x=100; boat.y=64; boat.deployBuoy();`);
    await sleep(110);
    await ev(`boat.angle=0; boat.velocityX=0; boat.velocityY=0; boat.x=500; boat.y=414; boat.deployBuoy();`);
    await sleep(110);
    // Leave the boat at (400, 300) with zero velocity.
    await ev(`boat.angle=0; boat.velocityX=0; boat.velocityY=0; boat.x=400; boat.y=300;`);
    await sleep(110);

    // Wrap the draw methods with recorders labelled by the computed
    // depthKey of the actual positions, then run one render frame.
    // The whole wrap plus render plus read is one evaluate, so no
    // animation frame can interleave extra records.
    const raw = await ev(`JSON.stringify((() => {
        const info = {
            boatPos: { x: boat.x, y: boat.y },
            boatKey: SubGeo.depthKey(boat.x, boat.y),
            buoys: boat.buoys.map(b => ({ x: b.x, y: b.y, key: SubGeo.depthKey(b.x, b.y) })),
            order: []
        };
        window.__drawOrder = info.order;
        boat.draw = function () { window.__drawOrder.push('boat'); };
        for (const b of boat.buoys) {
            const label = SubGeo.depthKey(b.x, b.y) < info.boatKey ? 'far' : 'near';
            b.draw = function (ctx) { window.__drawOrder.push(label); };
        }
        render();
        return info;
    })())`);
    const info = JSON.parse(raw);
    recorded = info.order;
    console.log('T11b Part B positions: boat (' + info.boatPos.x + ', ' + info.boatPos.y + ') key ' + info.boatKey +
        ', buoys ' + info.buoys.map(b => '(' + b.x.toFixed(1) + ', ' + b.y.toFixed(1) + ') key ' + b.key.toFixed(1)).join(' and '));
    partBOk = session.exceptions === 0 && recorded.length === 3 &&
        recorded[0] === 'far' && recorded[1] === 'boat' && recorded[2] === 'near';
} catch (err) {
    console.log('T11b Part B error: ' + (err && err.message ? err.message : err));
} finally {
    if (session) await session.close();
}

console.log('T11b Part B recorded order: ' + (recorded.length ? recorded.join(', ') : '(none)'));
const ok = partAOk && partBOk;
console.log('T11b verdict: ' + (ok ? 'PASS' : 'FAIL'));
process.exit(ok ? 0 : 1);
