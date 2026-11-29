// Boat dynamics probe for the boat-dynamics item.
// Standalone: node qa/dynamics.mjs (not part of scripts/check.sh).
// Measures, on the live page, with sliders as the only input:
//   1. time from rest to top speed at full thrust (target about 1.2s)
//   2. time to coast from top speed to a stop with jets off (target
//      about 2.5s; a stop is speed at or below 0.1 px per tuned frame,
//      about 3 percent of top speed)
//   3. no instant direction reversal: after reversing both jets from
//      full ahead to full astern, the forward velocity component is
//      still positive 0.25s later and crosses zero measurably late
//   4. differential thrust turns the boat at low speed: opposite jets
//      rotate the boat in place with almost no forward motion
// Top speed is the page MAX_SPEED (3 px per tuned frame); reaching it
// means speed at or above 99 percent of it.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
const __root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const __env = { ...process.env };
for (const k of Object.keys(__env)) if (/proxy/i.test(k)) delete __env[k];
const __kids = [];
const __spawn = (cmd, args) => { const p = spawn(cmd, args, { env: __env, stdio: 'ignore' }); __kids.push(p); return p; };
__spawn('python3', ['-m', 'http.server', '8937', '--bind', '127.0.0.1', '--directory', __root]);
__spawn('/home/hatch/workspace/tools/chrome-linux64/chrome', ['--headless', '--no-sandbox', '--disable-gpu', '--no-proxy-server', '--remote-debugging-port=9367', '--user-data-dir=/tmp/submachines-dynamics-profile', 'about:blank']);
process.on('exit', () => { for (const k of __kids) { try { k.kill('SIGKILL'); } catch {} } });
let __exc = 0;
const __wait = async (u, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { const r = await fetch(u); if (r.ok) return true; } catch {} await new Promise(r => setTimeout(r, 300)); } throw new Error('timeout waiting ' + u); };
await __wait('http://127.0.0.1:8937/index.html', 15000);
await __wait('http://127.0.0.1:9367/json/version', 20000);
const base = 'http://127.0.0.1:9367';
const url = 'http://127.0.0.1:8937/index.html';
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
const sample = async () => JSON.parse(await ev(`JSON.stringify((()=>{ const fx=Math.cos(boat.angle-Math.PI/2), fy=Math.sin(boat.angle-Math.PI/2); const fwd=boat.velocityX*fx+boat.velocityY*fy; const lat=boat.velocityX*(-fy)+boat.velocityY*fx; return {speed:Math.hypot(boat.velocityX,boat.velocityY), fwd, lat, av:boat.angularVelocity, lt:boat.leftThrust, rt:boat.rightThrust, x:boat.x, y:boat.y, a:boat.angle}; })())`));
const setJets = async (l, r) => ev(`leftJet.value=${l}; rightJet.value=${r};`);
const TOP = await ev(`MAX_SPEED`);
const TOP_EPS = TOP * 0.99;
const STOP_SPEED = 0.1;

// Poll until cond(sample) holds; returns seconds since t0, or null.
async function waitFor(t0, cond, timeoutMs) {
  while (Date.now() - t0 < timeoutMs) {
    const s = await sample();
    if (cond(s)) return { secs: (Date.now() - t0) / 1000, s };
    await sleep(20);
  }
  return null;
}

async function resetAt(x, y) {
  await ev(`resetGame()`);
  await ev(`boat.x=${x}; boat.y=${y}; boat.angle=0; boat.velocityX=0; boat.velocityY=0;`);
  await setJets(0, 0);
  await sleep(300);
}

// Phase 1 and 2: spool up to top speed, then coast to a stop.
await resetAt(400, 520);
let t0 = Date.now();
await setJets(100, 100);
await sleep(250);
const spoolSample = await sample(); // thrust still ramping 0.25s in: spool evidence
const up = await waitFor(t0, s => s.speed >= TOP_EPS, 5000);
console.log(`top speed target = ${TOP.toFixed(2)} px/frame, spool: leftThrust at 0.25s = ${spoolSample.lt.toFixed(3)} (slider 1.0)`);
console.log(up ? `0 to top speed: ${up.secs.toFixed(2)}s (peak speed ${up.s.speed.toFixed(3)})` : '0 to top speed: TIMEOUT');
let coast = null;
if (up) {
  t0 = Date.now();
  await setJets(0, 0);
  coast = await waitFor(t0, s => s.speed <= STOP_SPEED, 7000);
  console.log(coast ? `coast top to stop (<= ${STOP_SPEED}): ${coast.secs.toFixed(2)}s` : 'coast: TIMEOUT');
}

// Phase 3: reversal. Back up to top speed on the same run, then full astern.
let rev = null, revEarly = null;
if (coast) {
  await setJets(100, 100);
  const up2 = await waitFor(Date.now(), s => s.speed >= TOP_EPS, 5000);
  if (up2) {
    t0 = Date.now();
    await setJets(-100, -100);
    await sleep(250);
    revEarly = await sample();
    rev = await waitFor(t0, s => s.fwd <= 0, 5000);
    console.log(`reversal: forward speed at 0.25s after full astern = ${revEarly.fwd.toFixed(3)} (still ahead), zero crossing at ${rev ? rev.secs.toFixed(2) + 's' : 'TIMEOUT'}`);
  }
}

// Phase 4: differential thrust at low speed turns the boat in place.
await resetAt(400, 300);
await setJets(60, -60);
await sleep(1000);
const turn = await sample();
await setJets(0, 0);
console.log(`differential turn: angle change in 1.0s = ${turn.a.toFixed(3)} rad at speed ${turn.speed.toFixed(3)}, angularVelocity = ${turn.av.toFixed(4)}`);

// Phase 5 (informational): lateral drift while turning at speed.
await resetAt(400, 520);
await setJets(100, 100);
await waitFor(Date.now(), s => s.speed >= TOP_EPS, 5000);
await setJets(100, 0);
let maxLat = 0;
const driftT0 = Date.now();
while (Date.now() - driftT0 < 900) {
  const s = await sample();
  if (Math.abs(s.lat) > maxLat) maxLat = Math.abs(s.lat);
  await sleep(30);
}
await setJets(0, 0);
console.log(`lateral drift while turning at speed: max lateral speed = ${maxLat.toFixed(3)} px/frame`);

const ok = up && up.secs >= 0.9 && up.secs <= 1.5 &&
  coast && coast.secs >= 2.0 && coast.secs <= 3.0 &&
  rev && rev.secs >= 0.3 && revEarly && revEarly.fwd > 0.5 &&
  Math.abs(turn.a) > 0.5 && turn.speed < 0.75 &&
  __exc === 0;
console.log(ok ? 'DYNAMICS PASS' : 'DYNAMICS FAIL');
process.exit(ok ? 0 : 1);
