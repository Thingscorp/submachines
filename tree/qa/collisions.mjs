// Buoy dynamics and collision probe for the buoy-dynamics-collisions item.
// Standalone: node qa/collisions.mjs (not part of scripts/check.sh).
// Measures, on the live page:
//   1. D8 deploy inheritance: a buoy deployed while the boat moves keeps
//      the boat's exact velocity at the moment of deploy.
//   2. Boat-buoy impulse: a boat at speed rams a lone loose buoy; the
//      buoy gains velocity (restitution 0.35, masses boat 4, buoy 1)
//      and the boat loses speed in the same contact. Afterwards the
//      buoy still sits within the 12px open-chain clamp of its deploy
//      position (criterion 2).
//   3. Buoy-buoy soft separation: two loose buoys deployed 10px apart
//      (radii sum 16) ease apart toward touching distance.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
const __root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const __env = { ...process.env };
for (const k of Object.keys(__env)) if (/proxy/i.test(k)) delete __env[k];
const __kids = [];
const __spawn = (cmd, args) => { const p = spawn(cmd, args, { env: __env, stdio: 'ignore' }); __kids.push(p); return p; };
__spawn('python3', ['-m', 'http.server', '8957', '--bind', '127.0.0.1', '--directory', __root]);
__spawn('/home/hatch/workspace/tools/chrome-linux64/chrome', ['--headless', '--no-sandbox', '--disable-gpu', '--no-proxy-server', '--remote-debugging-port=9387', '--user-data-dir=/tmp/submachines-collisions-profile', 'about:blank']);
process.on('exit', () => { for (const k of __kids) { try { k.kill('SIGKILL'); } catch {} } });
let __exc = 0;
const __wait = async (u, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { const r = await fetch(u); if (r.ok) return true; } catch {} await new Promise(r => setTimeout(r, 300)); } throw new Error('timeout waiting ' + u); };
await __wait('http://127.0.0.1:8957/index.html', 15000);
await __wait('http://127.0.0.1:9387/json/version', 20000);
const base = 'http://127.0.0.1:9387';
const url = 'http://127.0.0.1:8957/index.html';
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

// --- 1. D8: deploy inheritance, read synchronously in the deploy call ---
const d8 = JSON.parse(await ev(`JSON.stringify((()=>{ resetGame(); boat.velocityX=1.25; boat.velocityY=-0.75; boat.deployBuoy(); const b=boat.buoys[boat.buoys.length-1]; return {vx:b.vx, vy:b.vy, mass:b.mass}; })())`));
console.log(`deploy inheritance: boat velocity (1.25, -0.75), buoy velocity (${d8.vx}, ${d8.vy}), buoy mass = ${d8.mass}`);
const d8Ok = d8.vx === 1.25 && d8.vy === -0.75 && d8.mass === 1;

// --- 2. Impulse: ram a lone loose buoy ---
await ev(`resetGame(); boat.x=300; boat.y=300; boat.angle=0; boat.velocityX=0; boat.velocityY=0; boat.deployBuoy(); boat.x=100; boat.y=100;`);
await sleep(1150); // outlast the 1s deploy collision immunity, boat parked clear so the buoy starts the ram at its deploy spot
await ev(`boat.x=300; boat.y=250; boat.velocityX=0; boat.velocityY=3; boat.angle=0;`);
const sample = async () => JSON.parse(await ev(`JSON.stringify((()=>{ const b=boat.buoys[0]; return {d:dist(boat,b), bs:Math.hypot(boat.velocityX,boat.velocityY), us:Math.hypot(b.vx,b.vy), off:Math.hypot(b.x-b.deployX,b.y-b.deployY)}; })())`));
let preBoat = null, impactBoat = null, maxBuoy = 0, lastBs = null, impactAt = null;
const hitT0 = Date.now();
while (Date.now() - hitT0 < 1500) {
  const s = await sample();
  if (s.us > maxBuoy) maxBuoy = s.us;
  if (impactAt === null) {
    if (s.us > 0.4) { impactAt = Date.now(); impactBoat = s.bs; preBoat = lastBs; }
    else lastBs = s.bs;
  } else if (Date.now() - impactAt > 250) break;
  await sleep(10);
}
await sleep(900); // let the knocked buoy settle against its clamp
const settled = await sample();
console.log(`impulse hit: boat speed before = ${preBoat === null ? 'n/a' : preBoat.toFixed(3)}, at impact sample = ${impactBoat === null ? 'n/a' : impactBoat.toFixed(3)}, max buoy speed after = ${maxBuoy.toFixed(3)} px/frame, settled buoy offset from deploy = ${settled.off.toFixed(2)} px`);
const hitOk = preBoat !== null && impactBoat !== null && maxBuoy > 0.7 && (preBoat - impactBoat) > 0.15 && settled.off <= 12.01;

// --- 3. Buoy-buoy soft separation for loose buoys ---
const sep0 = JSON.parse(await ev(`JSON.stringify((()=>{ resetGame(); boat.x=400; boat.y=264; boat.angle=0; boat.velocityX=0; boat.velocityY=0; boat.deployBuoy(); boat.x=410; boat.deployBuoy(); const d=dist(boat.buoys[0], boat.buoys[1]); boat.x=100; boat.y=100; return {d}; })())`));
await sleep(700);
const sep1 = JSON.parse(await ev(`JSON.stringify({d:dist(boat.buoys[0], boat.buoys[1])})`));
console.log(`soft separation: loose buoy distance ${sep0.d.toFixed(2)} px -> ${sep1.d.toFixed(2)} px (radii sum 16)`);
const sepOk = sep1.d > sep0.d + 4 && sep1.d >= 14.5;

const ok = d8Ok && hitOk && sepOk && __exc === 0;
console.log(ok ? 'COLLISIONS PASS' : 'COLLISIONS FAIL');
process.exit(ok ? 0 : 1);
