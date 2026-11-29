// Verlet rope probe for the rope-verlet item.
// Standalone: node qa/rope.mjs (not part of scripts/check.sh).
// Measures, on the live page:
//   1. Criterion 3: deploy a ring, close it, let it settle on its
//      frozen target, park the boat at the ring center (inside, so no
//      hook fires), then measure the ring radius at the start and end
//      of 5 idle seconds. Drift must stay under 5 percent.
//   2. Rope integrity: at the end of the idle window, every closed
//      ring segment must sit close to its frozen rope rest length
//      (ropeLinkLengths), which is what the constraint solver holds.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
const __root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const __env = { ...process.env };
for (const k of Object.keys(__env)) if (/proxy/i.test(k)) delete __env[k];
const __kids = [];
const __spawn = (cmd, args) => { const p = spawn(cmd, args, { env: __env, stdio: 'ignore' }); __kids.push(p); return p; };
__spawn('python3', ['-m', 'http.server', '8967', '--bind', '127.0.0.1', '--directory', __root]);
__spawn('/home/hatch/workspace/tools/chrome-linux64/chrome', ['--headless', '--no-sandbox', '--disable-gpu', '--no-proxy-server', '--remote-debugging-port=9397', '--user-data-dir=/tmp/submachines-rope-profile', 'about:blank']);
process.on('exit', () => { for (const k of __kids) { try { k.kill('SIGKILL'); } catch {} } });
let __exc = 0;
const __wait = async (u, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { const r = await fetch(u); if (r.ok) return true; } catch {} await new Promise(r => setTimeout(r, 300)); } throw new Error('timeout waiting ' + u); };
await __wait('http://127.0.0.1:8967/index.html', 15000);
await __wait('http://127.0.0.1:9397/json/version', 20000);
const base = 'http://127.0.0.1:9397';
const url = 'http://127.0.0.1:8967/index.html';
const put = await fetch(base + '/json/new?' + encodeURIComponent(url), { method: 'PUT' });
const t = await put.json();
const ws = new WebSocket(t.webSocketDebuggerUrl);
let id = 0; const p = new Map();
const send = (m, params = {}) => new Promise(r => { const i = ++id; p.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params })); });
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && p.has(m.id)) { p.get(m.id)(m.result); p.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') { __exc++; console.log('[exception]', (m.params.exceptionDetails.exception?.description || '').slice(0, 200)); } };
await new Promise(r => ws.onopen = r);
await send('Page.enable'); await send('Runtime.enable');
await send('Page.navigate', { url });
const sleep = ms => new Promise(r => setTimeout(r, ms));
await sleep(1500);
const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true }); return r?.result?.value; };
const sample = async () => JSON.parse(await ev(`JSON.stringify((()=>{ const n=boat.buoys.length; let maxErr=0; for(let i=0;i<n;i++){ const d=dist(boat.buoys[i], boat.buoys[(i+1)%n]); if(ropeLinkLengths.length===n) maxErr=Math.max(maxErr, Math.abs(d-ropeLinkLengths[i])); } return {n, closed:chainClosed, towing:isTowing, R:chainRadius(boat.buoys), ctr:circleCenter(boat.buoys), maxLinkErr:maxErr, restCount:ropeLinkLengths.length}; })())`));

// Deploy 10 buoys on a circle of radius 110 around (400, 300), the
// framerate probe pattern: boat angle 0 puts each buoy 36px below the
// boat, and the last point lands close to the first, closing the chain.
await ev(`resetGame()`);
await sleep(250);
const C = { x: 400, y: 300 }, R = 110;
const fracs = [0, 1 / 9, 2 / 9, 3 / 9, 4 / 9, 5 / 9, 6 / 9, 7 / 9, 8 / 9, 0.97];
for (const f of fracs) {
  const a = -Math.PI / 2 + f * 2 * Math.PI;
  const px = C.x + R * Math.cos(a), py = C.y + R * Math.sin(a);
  await ev(`boat.angle=0; boat.velocityX=0; boat.velocityY=0; boat.x=${px.toFixed(1)}; boat.y=${(py - 36).toFixed(1)}; boat.deployBuoy();`);
  await sleep(110);
}
await sleep(2000); // let the closed ring settle on its frozen target
let s = await sample();
console.log(`settled: n=${s.n} closed=${s.closed} towing=${s.towing} R=${s.R.toFixed(2)} restLengths=${s.restCount} maxLinkErr=${s.maxLinkErr.toFixed(3)} px`);
if (!s.closed) {
  console.log('ROPE FAIL: ring did not close');
  process.exit(1);
}

// Park the boat at the ring center: inside the closed chain, so buoy
// collisions are skipped (diving under) and no exit hook can fire.
await ev(`boat.x=${s.ctr.x.toFixed(1)}; boat.y=${s.ctr.y.toFixed(1)}; boat.velocityX=0; boat.velocityY=0; leftJet.value=0; rightJet.value=0;`);
await sleep(300);
const start = await sample();
console.log(`idle start: R=${start.R.toFixed(2)} maxLinkErr=${start.maxLinkErr.toFixed(3)} px`);
await sleep(5000); // the criterion 3 idle window: 5 seconds, no input
const end = await sample();
console.log(`idle end (5s): R=${end.R.toFixed(2)} closed=${end.closed} towing=${end.towing} maxLinkErr=${end.maxLinkErr.toFixed(3)} px`);
const driftPct = Math.abs(end.R - start.R) / start.R * 100;
console.log(`criterion 3: radius ${start.R.toFixed(2)} -> ${end.R.toFixed(2)} px, drift = ${driftPct.toFixed(3)} percent (limit under 5 percent)`);
const ok = end.closed && !end.towing && driftPct < 5 && end.maxLinkErr < 2 && __exc === 0;
console.log(ok ? 'ROPE PASS' : 'ROPE FAIL');
process.exit(ok ? 0 : 1);
