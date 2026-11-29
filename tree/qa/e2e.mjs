import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
const __root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const __env = { ...process.env };
for (const k of Object.keys(__env)) if (/proxy/i.test(k)) delete __env[k];
const __kids = [];
const __spawn = (cmd, args) => { const p = spawn(cmd, args, { env: __env, stdio: 'ignore' }); __kids.push(p); return p; };
__spawn('python3', ['-m', 'http.server', '8917', '--bind', '127.0.0.1', '--directory', __root]);
__spawn('/home/hatch/workspace/tools/chrome-linux64/chrome', ['--headless', '--no-sandbox', '--disable-gpu', '--no-proxy-server', '--remote-debugging-port=9347', '--user-data-dir=/tmp/submachines-gate-profile', 'about:blank']);
process.on('exit', () => { for (const k of __kids) { try { k.kill('SIGKILL'); } catch {} } });
let __exc = 0;
const __wait = async (u, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { const r = await fetch(u); if (r.ok) return true; } catch {} await new Promise(r => setTimeout(r, 300)); } throw new Error('timeout waiting ' + u); };
await __wait('http://127.0.0.1:8917/index.html', 15000);
await __wait('http://127.0.0.1:9347/json/version', 20000);
const base='http://127.0.0.1:9347';
const url='http://127.0.0.1:8917/index.html';

const put=await fetch(base+'/json/new?'+encodeURIComponent(url),{method:'PUT'});
const t=await put.json();
const ws=new WebSocket(t.webSocketDebuggerUrl);
let id=0; const p=new Map();
const send=(m,params={})=>new Promise(r=>{const i=++id;p.set(i,r);ws.send(JSON.stringify({id:i,method:m,params}));});
ws.onmessage=e=>{const m=JSON.parse(e.data); if(m.id&&p.has(m.id)){p.get(m.id)(m.result);p.delete(m.id);}
  if(m.method==='Runtime.exceptionThrown'){ __exc++; console.log('[exception]', (m.params.exceptionDetails.exception?.description||'').slice(0,200)); }};
await new Promise(r=>ws.onopen=r);
await send('Page.enable'); await send('Runtime.enable');
await send('Page.navigate',{url});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
await sleep(1500);
const ev=async(expr)=>{ const r=await send('Runtime.evaluate',{expression:expr,returnByValue:true}); return r?.result?.value; };
const S=async()=>JSON.parse(await ev(`JSON.stringify({x:boat.x,y:boat.y,a:boat.angle,n:boat.buoys.length,closed:chainClosed,towing:isTowing,b0:boat.buoys.length?{x:boat.buoys[0].x,y:boat.buoys[0].y}:null,fl:boat.buoys.length>1?dist(boat.buoys[0],boat.buoys[boat.buoys.length-1]):null,ctr:boat.buoys.length?circleCenter(boat.buoys):null,R:boat.buoys.length?chainRadius(boat.buoys):0})`));
const L=async()=>JSON.parse(await ev(`JSON.stringify(boat.buoys.map(b=>({x:b.x,y:b.y,dx:b.deployX,dy:b.deployY})))`));
const setJets=async(l,r)=>ev(`leftJet.value=${l}; rightJet.value=${r}; document.getElementById('leftJetValue').innerText=${l}; document.getElementById('rightJetValue').innerText=${r};`);
const stop=async()=>{ await setJets(0,0); await sleep(350); }; // let velocity decay
const key=async(type,k,code)=>send('Input.dispatchKeyEvent',{type,key:k,code});
const tapSpace=async()=>{ await key('keyDown',' ','Space'); await sleep(70); await key('keyUp',' ','Space'); await sleep(150); };
const wrap=a=>{ while(a>Math.PI)a-=2*Math.PI; while(a<-Math.PI)a+=2*Math.PI; return a; };
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));

async function gotoPoint(tx,ty,tol=16,timeout=30000){
  const t0=Date.now();
  while(Date.now()-t0<timeout){
    const s=await S();
    const dx=tx-s.x, dy=ty-s.y, d=Math.hypot(dx,dy);
    if(d<tol){ await stop(); return true; }
    const desired=Math.atan2(dy,dx)+Math.PI/2;
    const err=wrap(desired-s.a);
    if(Math.abs(err)>0.3){
      const sp=err>0?{l:48,r:-48}:{l:-48,r:48};
      await setJets(sp.l,sp.r);
    } else {
      const trim=clamp(err*70,-28,28);
      const base=d>90?58:42;
      await setJets(Math.round(base+trim), Math.round(base-trim));
    }
    await sleep(90);
  }
  await stop(); return false;
}

await key('keyDown','r','KeyR'); await sleep(150); await key('keyUp','r','KeyR'); await sleep(300);
let s=await S(); console.log('start', Math.round(s.x), Math.round(s.y));
// polygon waypoints on a circle R=120 around (400,300), starting at top
const C={x:400,y:300}, R=120, N=10, pts=[];
for(let k=0;k<N;k++){ const th=-Math.PI/2 + k*2*Math.PI/N; pts.push({x:C.x+R*Math.cos(th), y:C.y+R*Math.sin(th)}); }
await gotoPoint(pts[0].x, pts[0].y);
await tapSpace();
s=await S(); console.log('buoy0 at', JSON.stringify(s.b0));
for(let k=1;k<N;k++){
  await gotoPoint(pts[k].x, pts[k].y);
  await tapSpace();
  s=await S();
  console.log(`wp ${k}: boat=(${Math.round(s.x)},${Math.round(s.y)}) n=${s.n} first-last=${s.fl?.toFixed(0)} closed=${s.closed}`);
  if(s.closed) break;
}
s=await S();
if(!s.closed){
  // return to start waypoint and deploy
  await gotoPoint(pts[0].x, pts[0].y);
  await tapSpace();
  s=await S(); console.log('return-deploy: n=', s.n, 'first-last=', s.fl?.toFixed(0), 'closed=', s.closed);
}
if(!s.closed){
  // Precision homing: put the stern (deploy point) on buoy 0. The boat
  // center target sits 46px from buoy 0 along the boat's own side (the
  // collision rest distance, in open water, nothing to ram through),
  // then the boat rotates in place with differential thrust until its
  // stern faces buoy 0, and deploys: the buoy lands about 10px from
  // buoy 0, well inside the closing threshold, from any approach side.
  for(let h=0;h<3 && !s.closed;h++){
    let dx=s.x-s.b0.x, dy=s.y-s.b0.y;
    const dl=Math.hypot(dx,dy);
    if(dl<1){ dx=Math.cos(s.a+Math.PI/2); dy=Math.sin(s.a+Math.PI/2); } else { dx/=dl; dy/=dl; }
    await gotoPoint(s.b0.x+dx*46, s.b0.y+dy*46, 12);
    const wantA=Math.atan2(-dy,-dx)-Math.PI/2; // stern direction is angle + PI/2; aim it at buoy 0
    const t0r=Date.now();
    while(Date.now()-t0r<8000){
      const ss=await S(); const err=wrap(wantA-ss.a);
      if(Math.abs(err)<0.08) break;
      if(err>0) await setJets(40,-40); else await setJets(-40,40);
      await sleep(90);
    }
    await stop();
    await tapSpace();
    s=await S(); console.log(`precision ${h}: first-last=${s.fl?.toFixed(0)} closed=${s.closed}`);
  }
}
console.log('CLOSED =', s.closed, 'n =', s.n, 'R =', s.R.toFixed(1));
let towing=false, drag=null;
if(s.closed){
  // Drive straight out of the ring: the target sits 420px from the ring
  // center along the boat's outward direction (its heading if it sits at
  // the center), so the drive crosses the ring wherever inside the boat
  // starts. Scaling the boat's center offset by 3 used to keep the
  // target inside the ring when the boat started near the center.
  const odx=s.x-s.ctr.x, ody=s.y-s.ctr.y, od=Math.hypot(odx,ody);
  const ux=od>1?odx/od:Math.cos(s.a-Math.PI/2), uy=od>1?ody/od:Math.sin(s.a-Math.PI/2);
  const out={x:s.ctr.x+ux*420, y:s.ctr.y+uy*420};
  const t0=Date.now();
  // drive outward, sampling for towing
  const drive=setInterval(async()=>{}, 1e9); clearInterval(drive);
  let reached=false;
  const poll=setInterval(()=>{}, 1e9); clearInterval(poll);
  // manual loop with goto-like control toward outside point
  const T=Date.now();
  while(Date.now()-T<20000 && !towing){
    s=await S(); if(s.towing){ towing=true; break; }
    const dx=out.x-s.x, dy=out.y-s.y, d=Math.hypot(dx,dy);
    if(d<20) break;
    const desired=Math.atan2(dy,dx)+Math.PI/2, err=wrap(desired-s.a);
    if(Math.abs(err)>0.3){ const sp=err>0?{l:48,r:-48}:{l:-48,r:48}; await setJets(sp.l,sp.r); }
    else { const trim=clamp(err*70,-28,28); await setJets(Math.round(55+trim), Math.round(55-trim)); }
    await sleep(90);
  }
  await stop();
  console.log('TOWING =', towing);
}
if(towing){
  const c0=(await S()).ctr;
  const tgt={x:c0.x, y:c0.y+190};
  await gotoPoint(tgt.x, Math.min(560,tgt.y), 20);
  const c1=(await S()).ctr;
  drag=Math.hypot(c1.x-c0.x, c1.y-c0.y);
  console.log('TOW DRAG =', drag.toFixed(1), 'px');
}
await tapSpace();
s=await S();
console.log('AFTER SPACE: towing =', s.towing, 'closed =', s.closed);
const __verdict = {closed:s.closed, towingSeen:towing, dragPx:drag?+drag.toFixed(1):null, unhooked:towing?!s.towing:null, exceptions:__exc};
console.log('VERDICT', JSON.stringify(__verdict));
// --- during-lay-organization: fresh reset, deploy 5 buoys in a line with
// uneven gaps, idle 3s, check the open-chain contract ---
await key('keyDown','r','KeyR'); await sleep(150); await key('keyUp','r','KeyR'); await sleep(300);
await ev(`boat.angle=0`);
const layPts=[[200,300],[240,300],[330,300],[340,300],[420,300]]; // buoy gaps at stern: 40,90,10,80
for(const p of layPts){
  await ev(`boat.x=${p[0]}; boat.y=${p[1]}; boat.velocityX=0; boat.velocityY=0`);
  await tapSpace();
}
const gapSpread=bs=>{ const g=[]; for(let i=1;i<bs.length;i++) g.push(Math.hypot(bs[i].x-bs[i-1].x, bs[i].y-bs[i-1].y)); return Math.max(...g)-Math.min(...g); };
const maxOffset=bs=>Math.max(...bs.map(b=>Math.hypot(b.x-b.dx, b.y-b.dy)));
let lb=await L();
const spread0=gapSpread(lb);
console.log('lay: deployed spread =', spread0.toFixed(1));
await sleep(3000);
lb=await L();
const spread1=gapSpread(lb), off=maxOffset(lb);
console.log('lay: idle spread =', spread1.toFixed(1), 'maxOffset =', off.toFixed(1));
const __layOk = lb.length===5 && off<=12.01 && spread1<spread0;
console.log(__layOk ? 'LAY PASS' : 'LAY FAIL');
// --- cannon-fire: fresh reset, press F, ammo drops by 1, bearing in flight ---
await key('keyDown','r','KeyR'); await sleep(150); await key('keyUp','r','KeyR'); await sleep(300);
const ammoBefore = await ev(`ammo`);
const bearingsBefore = await ev(`bearings.length`);
await key('keyDown','f','KeyF'); await sleep(80); await key('keyUp','f','KeyF'); await sleep(200);
const ammoAfter = await ev(`ammo`);
const inFlight = await ev(`bearings.length`);
console.log('cannon: ammo', ammoBefore, '->', ammoAfter, 'inFlight =', inFlight);
const __cannonOk = ammoBefore === 12 && ammoAfter === ammoBefore - 1 && inFlight === bearingsBefore + 1;
console.log(__cannonOk ? 'CANNON PASS' : 'CANNON FAIL');
// --- cannon-swivel: fresh reset, cannon rests at the boat heading until
// the pointer first moves, then slews smoothly (no snap) toward the
// pointer, and F fires a bearing along the cannon angle, not the heading.
// Boat sits at (400,300) with angle 0 after reset; the aim point
// (700,300) is due east of it, so the target cannon angle is PI/2 while
// the boat heading stays 0: a bearing fired along the cannon must fly
// east (vx about 7, vy about 0), where the old heading shot flew north.
await key('keyDown','r','KeyR'); await sleep(150); await key('keyUp','r','KeyR'); await sleep(300);
const swivelStart = JSON.parse(await ev(`JSON.stringify({cannon:cannonAngle,boatAngle:boat.angle,active:pointerAimActive})`));
const canvasRect = JSON.parse(await ev(`JSON.stringify(canvas.getBoundingClientRect())`));
const aimMouse = async (cx, cy) => {
  // Arguments are world coords; under the iso view the mouse goes
  // to the canvas pixel that maps to that world point.
  const iso = {sx: cx - cy, sy: (cx + cy) / 2};
  const canvasX = iso.sx * (4 / 7) + 2400 / 7;
  const canvasY = iso.sy * (4 / 7) + 100;
  const px = canvasRect.left + (canvasX / 800) * canvasRect.width;
  const py = canvasRect.top + (canvasY / 600) * canvasRect.height;
  await send('Input.dispatchMouseEvent', {type:'mouseMoved', x:px, y:py, button:'none'});
};
await aimMouse(700, 300);
await sleep(50);
const swivelMid = await ev(`cannonAngle`);
await sleep(700);
const swivelSettled = JSON.parse(await ev(`JSON.stringify({cannon:cannonAngle,target:cannonTargetAngle,active:pointerAimActive,boatAngle:boat.angle})`));
const swivelAmmoBefore = await ev(`ammo`);
await key('keyDown','f','KeyF'); await sleep(80); await key('keyUp','f','KeyF'); await sleep(150);
const swivelAmmoAfter = await ev(`ammo`);
const swivelShot = JSON.parse(await ev(`JSON.stringify(bearings.length?{vx:bearings[0].vx,vy:bearings[0].vy}:null)`));
console.log('swivel: start =', JSON.stringify(swivelStart), 'mid =', swivelMid?.toFixed(3), 'settled =', JSON.stringify(swivelSettled), 'shot =', JSON.stringify(swivelShot), 'ammo', swivelAmmoBefore, '->', swivelAmmoAfter);
const __swivelOk = swivelStart.active === false && Math.abs(swivelStart.cannon - swivelStart.boatAngle) < 0.001
  && swivelMid > 0.05 && Math.abs(swivelMid - Math.PI / 2) > 0.05
  && swivelSettled.active === true && Math.abs(swivelSettled.cannon - Math.PI / 2) < 0.06 && Math.abs(swivelSettled.target - Math.PI / 2) < 0.06
  && swivelAmmoAfter === swivelAmmoBefore - 1 && swivelShot && Math.abs(swivelShot.vx - 7) < 0.4 && Math.abs(swivelShot.vy) < 0.4;
console.log(__swivelOk ? 'SWIVEL PASS' : 'SWIVEL FAIL');
// --- cannon-refill: fresh reset, fire 3 (ammo 12 -> 9), stop the boat,
// press C, wait for 3 loads at 150ms each, expect ammo back to 12 and the
// hatch auto-closed ---
await key('keyDown','r','KeyR'); await sleep(150); await key('keyUp','r','KeyR'); await sleep(300);
for(let i=0;i<3;i++){
  await key('keyDown','f','KeyF'); await sleep(80); await key('keyUp','f','KeyF'); await sleep(120);
}
const ammoFired = await ev(`ammo`);
console.log('refill: after 3 shots ammo =', ammoFired);
await stop(); // jets already 0, lets any drift settle below the stop threshold
const hatchBefore = await ev(`JSON.stringify({open:hatchOpen,slide:hatchSlide})`);
await key('keyDown','c','KeyC'); await sleep(80); await key('keyUp','c','KeyC'); await sleep(200);
const hatchOpenNow = await ev(`JSON.stringify({open:hatchOpen,slide:hatchSlide})`);
await sleep(1200); // 3 loads need 450ms at 150ms each; generous margin
const ammoRefilled = await ev(`ammo`);
const hatchAfter = await ev(`JSON.stringify({open:hatchOpen,slide:hatchSlide})`);
console.log('refill: ammo', ammoFired, '->', ammoRefilled, 'hatch before/while/after =', hatchBefore, hatchOpenNow, hatchAfter);
const __refillOk = ammoFired === 9 && ammoRefilled === 12 && JSON.parse(hatchAfter).open === false;
console.log(__refillOk ? 'REFILL PASS' : 'REFILL FAIL');
const __ok = __verdict.closed && __verdict.towingSeen && __verdict.dragPx > 50 && __verdict.unhooked === true && __verdict.exceptions === 0 && __layOk && __cannonOk && __swivelOk && __refillOk;
console.log(__ok ? 'E2E PASS' : 'E2E FAIL');
process.exit(__ok ? 0 : 1);
