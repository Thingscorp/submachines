// Frame-rate independence probe for the fixed timestep simulation.
// Standalone: node qa/framerate.mjs (not part of scripts/check.sh).
// Runs the same scripted play (deploy a ring, close it, dive inside,
// drive out to hook, tow for a fixed wall time) at two throttled render
// frame rates and compares the tow drag distance. With the SIM_DT
// accumulator the simulated seconds are the same at both rates, so the
// drag distances must agree within 10 percent.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
const __root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const __env = { ...process.env };
for (const k of Object.keys(__env)) if (/proxy/i.test(k)) delete __env[k];
const __kids = [];
const __spawn = (cmd, args) => { const p = spawn(cmd, args, { env: __env, stdio: 'ignore' }); __kids.push(p); return p; };
__spawn('python3', ['-m', 'http.server', '8927', '--bind', '127.0.0.1', '--directory', __root]);
__spawn('/home/hatch/workspace/tools/chrome-linux64/chrome', ['--headless', '--no-sandbox', '--disable-gpu', '--no-proxy-server', '--remote-debugging-port=9357', '--user-data-dir=/tmp/submachines-framerate-profile', 'about:blank']);
process.on('exit', () => { for (const k of __kids) { try { k.kill('SIGKILL'); } catch {} } });
let __exc = 0;
const __wait = async (u, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { const r = await fetch(u); if (r.ok) return true; } catch {} await new Promise(r => setTimeout(r, 300)); } throw new Error('timeout waiting ' + u); };
await __wait('http://127.0.0.1:8927/index.html', 15000);
await __wait('http://127.0.0.1:9357/json/version', 20000);
const base = 'http://127.0.0.1:9357';
const url = 'http://127.0.0.1:8927/index.html';
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Throttle wrapper installed before the page loads: the game's
// requestAnimationFrame callback fires once per `skip` native frames,
// so skip 2 renders at about half the native rate and skip 6 at about
// a sixth, while the simulation is fed real elapsed time either way.
function throttleSource(skip) {
    return `(function(){
  var orig = window.requestAnimationFrame.bind(window);
  var skip = ${skip};
  var pending = null;
  var count = 0;
  window.requestAnimationFrame = function(cb){
    pending = cb;
    if (count !== 0) return;
    count = 1;
    var tick = function(){
      if (!pending) { count = 0; return; }
      if (count >= skip) {
        var f = pending; pending = null; count = 0;
        f(performance.now());
      } else {
        count++;
        orig(tick);
      }
    };
    orig(tick);
  };
})();`;
}

async function runScenario(skip) {
    const put = await fetch(base + '/json/new?' + encodeURIComponent('about:blank'), { method: 'PUT' });
    const t = await put.json();
    const ws = new WebSocket(t.webSocketDebuggerUrl);
    let id = 0; const p = new Map();
    const send = (m, params = {}) => new Promise(r => { const i = ++id; p.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params })); });
    ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && p.has(m.id)) { p.get(m.id)(m.result); p.delete(m.id); }
        if (m.method === 'Runtime.exceptionThrown') { __exc++; console.log('[exception]', (m.params.exceptionDetails.exception?.description || '').slice(0, 200)); } };
    await new Promise(r => ws.onopen = r);
    await send('Page.enable'); await send('Runtime.enable');
    await send('Page.addScriptToEvaluateOnNewDocument', { source: throttleSource(skip) });
    await send('Page.navigate', { url });
    await sleep(1500);
    const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true }); return r?.result?.value; };
    const S = async () => JSON.parse(await ev(`JSON.stringify({x:boat.x,y:boat.y,n:boat.buoys.length,closed:chainClosed,towing:isTowing,ctr:boat.buoys.length?circleCenter(boat.buoys):null})`));
    const setJets = async (l, r) => ev(`leftJet.value=${l}; rightJet.value=${r};`);

    await ev(`resetGame()`);
    await sleep(250);

    // Deploy 10 buoys on a circle of radius 110 around (400, 300). The
    // boat angle is 0, so a buoy lands 36px below the boat position.
    // The last point sits close to the first, which closes the chain.
    const C = { x: 400, y: 300 }, R = 110;
    const fracs = [0, 1 / 9, 2 / 9, 3 / 9, 4 / 9, 5 / 9, 6 / 9, 7 / 9, 8 / 9, 0.97];
    for (const f of fracs) {
        const a = -Math.PI / 2 + f * 2 * Math.PI;
        const px = C.x + R * Math.cos(a), py = C.y + R * Math.sin(a);
        await ev(`boat.angle=0; boat.velocityX=0; boat.velocityY=0; boat.x=${px.toFixed(1)}; boat.y=${(py - 36).toFixed(1)}; boat.deployBuoy();`);
        await sleep(110);
    }
    await sleep(400);
    let s = await S();
    console.log(`skip=${skip}: deployed n=${s.n} closed=${s.closed}`);
    if (!s.closed) { ws.close(); return { skip, closed: false, towing: false, drag: null }; }

    await sleep(800); // let the closed ring settle on its frozen target
    s = await S();
    const c0 = s.ctr;

    // Dive: place the boat at the ring center, heading down, and let the
    // sim register it as inside the closed chain.
    await ev(`boat.x=${c0.x.toFixed(1)}; boat.y=${c0.y.toFixed(1)}; boat.velocityX=0; boat.velocityY=0; boat.angle=Math.PI;`);
    await setJets(0, 0);
    await sleep(350);

    // Drive straight out and keep driving for a fixed wall time of 3s:
    // the hook engages on exit and the tow drags the ring for the rest.
    await setJets(85, 85);
    const driveStart = Date.now();
    let towing = false;
    while (Date.now() - driveStart < 3000) {
        s = await S();
        if (s.towing) towing = true;
        await sleep(90);
    }
    await setJets(0, 0);
    s = await S();
    if (s.towing) towing = true;
    const c1 = s.ctr;
    const drag = Math.hypot(c1.x - c0.x, c1.y - c0.y);
    console.log(`skip=${skip}: towing=${towing} center (${c0.x.toFixed(1)},${c0.y.toFixed(1)}) -> (${c1.x.toFixed(1)},${c1.y.toFixed(1)}) tow drag = ${drag.toFixed(1)} px`);
    ws.close();
    return { skip, closed: true, towing, drag };
}

const runA = await runScenario(2); // about half the native frame rate
const runB = await runScenario(6); // about a sixth of the native frame rate

let ok = false;
if (runA.drag !== null && runB.drag !== null && runA.towing && runB.towing) {
    const mean = (runA.drag + runB.drag) / 2;
    const deltaPct = Math.abs(runA.drag - runB.drag) / mean * 100;
    console.log(`tow drag: skip=2 ${runA.drag.toFixed(1)} px, skip=6 ${runB.drag.toFixed(1)} px, delta = ${deltaPct.toFixed(2)} percent (tolerance under 10 percent)`);
    ok = deltaPct < 10 && __exc === 0;
    console.log(ok ? 'FRAMERATE PASS' : 'FRAMERATE FAIL');
} else {
    console.log('FRAMERATE FAIL: a scenario did not close and tow');
}
process.exit(ok ? 0 : 1);
