// T10 gameplay course probe. Probe only, no game code is changed.
// Standalone: node qa/probe-t10.mjs (not part of scripts/check.sh).
// T10c: the course driver lives INSIDE the page. One evaluate at run
// start installs a controller hooked into the stepSimulation wrap;
// after every sim step (120 Hz) the controller reads page state and
// writes the jet sliders, so steering happens per sim step and the
// run time measures the game, not CDP polling latency (the T10b
// driver polled over CDP and its correction rate, hence the course
// time, moved with machine load). The probe side is thin: reset,
// install, poll every 500 ms for the done flag or fail reason (240 s
// wall timeout per run as a hang guard only), print the results.
// Course (phases and thresholds unchanged from T10):
//   A slalom: gates (250,220), (400,380), (550,220), (700,380); a
//     gate counts when the boat comes within 45 px of the waypoint.
//   B R.O.P.E.: lay a ring around (600,290) radius about 115, one
//     buoy roughly every 40 degrees, until chainClosed reads true.
//   C dive and hook: cross the ring interior through the center and
//     out the far side; success when isTowing reads true.
//   D tow gate: while towing, pass within 60 px of (300,290) and
//     move the ring centroid at least 80 px from its hook position.
//   E unhook: Space path; success when isTowing reads false.
// PASS: both runs complete every phase and the two simulated
// course times are within 5 percent. Simulated time is steps times
// SIM_DT (1/120), counted by the same wrap the controller hangs on.
import { openProbePage } from './harness.mjs';

// The in-page course controller, installed by one evaluate per run.
// It wraps stepSimulation once per page (guard __courseStepWrapped,
// original on __courseOrigStep): each call increments __courseSteps,
// runs the original step, then runs the controller for that step.
// The controller is a state machine over modes drive, settle,
// rotate, pause, and done. Steering copies the old CDP driveTo law
// (spin at +-48 past 0.3 rad of heading error, else base 58 far or
// 42 near with a proportional trim clamped to 28), applied per step.
// Deploy and unhook use the game's own Space path: deployBuoy() to
// deploy, and the keydown handler's unhook body while towing.
// Settle and pause lengths mirror the old driver's wall sleeps in
// sim steps (350 ms stop is 42 steps, the tap pause about 26).
const INSTALL = `
window.__courseSteps = 0;
window.__courseResult = null;
if (!window.__courseStepWrapped) {
  const __origStep = window.stepSimulation;
  window.__courseOrigStep = __origStep;
  window.stepSimulation = function (dtSec) {
    window.__courseSteps++;
    const r = __origStep(dtSec);
    if (window.__courseCtl) window.__courseCtl();
    return r;
  };
  window.__courseStepWrapped = true;
}
(function () {
  const wrapA = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const centroid = () => { const b = boat.buoys; if (!b.length) return null; let x = 0, y = 0; for (let i = 0; i < b.length; i++) { x += b[i].x; y += b[i].y; } return { x: x / b.length, y: y / b.length }; };
  const setJets = (l, r) => { leftJet.value = l; rightJet.value = r; };
  const spaceAct = () => {
    if (isTowing) { isTowing = false; towBuoy = null; towLinkLengths = []; lastUnhookTime = simTimeMs; }
    else { boat.deployBuoy(); }
  };
  const GATES = [[250, 220], [400, 380], [550, 220], [700, 380]];
  const C = { x: 600, y: 290 }, R = 115, N = 10, PTS = [];
  for (let k = 0; k < N; k++) { const th = -Math.PI / 2 + k * 2 * Math.PI / N; PTS.push({ x: C.x + R * Math.cos(th), y: C.y + R * Math.sin(th) }); }
  // Generous per phase step budgets, about 3 times the sim seconds
  // the phases took under the CDP driver (A 16, B 73, C 6, D 5, E 1),
  // so a stall fails loudly in page instead of hanging the probe.
  const BUDGET = { A: 5760, B: 26400, C: 5760, D: 5760, E: 3600 };
  const st = {
    phase: 'A', mode: 'drive', phaseStart: 0, legSteps: 0,
    tx: 0, ty: 0, tol: 16, fast: 58, slow: 42, stopAtEnd: true,
    closest: Infinity, next: '', timer: 0, afterTimer: '',
    gateIdx: 0, gateClosest: [], wpIdx: 0, homing: 0, wantA: 0,
    crossings: 0, hookCentroid: null, gatePass: Infinity, drag: 0,
    buoysDeployed: 0, unhookTries: 0, phaseSteps: {}, log: []
  };
  const drive = (tx, ty, tol, next, opts) => {
    opts = opts || {};
    st.mode = 'drive'; st.tx = tx; st.ty = ty; st.tol = tol; st.next = next;
    st.fast = opts.fast !== undefined ? opts.fast : 58;
    st.slow = opts.slow !== undefined ? opts.slow : 42;
    st.stopAtEnd = opts.stopAtEnd !== undefined ? opts.stopAtEnd : true;
    st.closest = Infinity; st.legSteps = 0;
  };
  const settle = (after) => { st.mode = 'settle'; st.timer = 42; st.afterTimer = after; setJets(0, 0); };
  const pause = (steps, after) => { st.mode = 'pause'; st.timer = steps; st.afterTimer = after; setJets(0, 0); };
  const endPhase = (label) => { st.phaseSteps[label] = window.__courseSteps - st.phaseStart; st.phaseStart = window.__courseSteps; };
  const finish = (ok, failReason) => {
    setJets(0, 0);
    window.__courseCtl = null;
    window.__courseResult = {
      ok: ok, fail: failReason || null, totalSteps: window.__courseSteps,
      phaseSteps: st.phaseSteps, gateClosest: st.gateClosest,
      buoysDeployed: st.buoysDeployed, gatePass: st.gatePass === Infinity ? null : +st.gatePass.toFixed(1),
      drag: +st.drag.toFixed(1), crossings: st.crossings,
      hookCentroid: st.hookCentroid, log: st.log
    };
  };
  const fail = (reason) => finish(false, st.phase + ': ' + reason);
  const startB = () => { st.phase = 'B'; st.wpIdx = 0; drive(PTS[0].x, PTS[0].y, 16, 'bDeploy'); };
  const startC = () => { st.phase = 'C'; st.crossings = 1; drive(C.x, C.y, 24, 'cSouth', { stopAtEnd: false }); };
  const startD = () => { st.phase = 'D'; drive(300, 290, 35, 'dWest', { stopAtEnd: false }); };
  const startE = () => { st.phase = 'E'; st.unhookTries = 1; spaceAct(); pause(30, 'eCheck'); };
  const hooked = () => {
    st.hookCentroid = centroid();
    st.log.push('C hooked on crossing ' + st.crossings + ': centroid=(' + st.hookCentroid.x.toFixed(1) + ',' + st.hookCentroid.y.toFixed(1) + ')');
    endPhase('C'); settle('dStart');
  };
  const dEvaluate = () => {
    const c = centroid(); if (c && st.hookCentroid) st.drag = Math.hypot(c.x - st.hookCentroid.x, c.y - st.hookCentroid.y);
    if (st.gatePass <= 60 && st.drag >= 80) { endPhase('D'); settle('eStart'); return true; }
    return false;
  };
  const advance = (tag) => {
    if (tag === 'gateNext') {
      st.gateIdx++;
      if (st.gateIdx < GATES.length) drive(GATES[st.gateIdx][0], GATES[st.gateIdx][1], 28, 'gateArrive');
      else { endPhase('A'); startB(); }
    } else if (tag === 'bDeploy') {
      spaceAct(); pause(20, 'bDeployed');
    } else if (tag === 'bDeployed') {
      if (chainClosed) { st.buoysDeployed = boat.buoys.length; st.log.push('B closed: n=' + st.buoysDeployed); endPhase('B'); startC(); }
      else if (st.wpIdx < N - 1) { st.wpIdx++; drive(PTS[st.wpIdx].x, PTS[st.wpIdx].y, 16, 'bDeploy'); }
      else if (st.wpIdx === N - 1) { st.wpIdx = N; drive(PTS[0].x, PTS[0].y, 16, 'bDeploy'); }
      else startHoming();
    } else if (tag === 'hRotate') {
      st.mode = 'rotate'; st.legSteps = 0;
    } else if (tag === 'hDeploy') {
      spaceAct(); pause(20, 'hDeployed');
    } else if (tag === 'hDeployed') {
      if (chainClosed) { st.buoysDeployed = boat.buoys.length; st.log.push('B closed: n=' + st.buoysDeployed); endPhase('B'); startC(); }
      else if (st.homing < 3) startHoming();
      else fail('not closed after homing, n=' + boat.buoys.length);
    } else if (tag === 'cSouth') {
      drive(C.x, 500, 24, 'cAgain', { stopAtEnd: false, fast: 55, slow: 55 });
    } else if (tag === 'cAgain') {
      if (st.crossings >= 3) { fail('no hook after 3 crossings'); return; }
      st.crossings++; drive(C.x, C.y, 24, 'cSouth', { stopAtEnd: false });
    } else if (tag === 'dStart') {
      startD();
    } else if (tag === 'dWest') {
      if (!dEvaluate()) drive(170, 290, 30, 'dBack', { stopAtEnd: false });
    } else if (tag === 'dBack') {
      if (!dEvaluate()) drive(300, 290, 35, 'dWest', { stopAtEnd: false });
    } else if (tag === 'eStart') {
      startE();
    } else if (tag === 'eCheck') {
      if (!isTowing) { endPhase('E'); finish(true, null); }
      else if (st.unhookTries < 2) { st.unhookTries++; spaceAct(); pause(30, 'eCheck'); }
      else fail('still towing after Space');
    }
  };
  const startHoming = () => {
    st.homing++;
    const b0 = boat.buoys[0];
    if (!b0) { fail('homing with no buoys'); return; }
    let dx = boat.x - b0.x, dy = boat.y - b0.y;
    const dl = Math.hypot(dx, dy);
    if (dl < 1) { dx = Math.cos(boat.angle + Math.PI / 2); dy = Math.sin(boat.angle + Math.PI / 2); } else { dx /= dl; dy /= dl; }
    st.wantA = Math.atan2(-dy, -dx) - Math.PI / 2;
    drive(b0.x + dx * 46, b0.y + dy * 46, 12, 'hRotate');
  };
  const arrive = () => {
    if (st.phase === 'A' && st.next === 'gateArrive') {
      st.gateClosest.push(+st.closest.toFixed(1));
      st.log.push('A gate ' + (st.gateIdx + 1) + ' (' + GATES[st.gateIdx][0] + ',' + GATES[st.gateIdx][1] + '): closest=' + st.closest.toFixed(1));
      if (st.closest > 45) { fail('gate ' + (st.gateIdx + 1) + ' closest ' + st.closest.toFixed(1)); return; }
      settle('gateNext'); return;
    }
    if (st.stopAtEnd) settle(st.next); else advance(st.next);
  };
  drive(GATES[0][0], GATES[0][1], 28, 'gateArrive');
  window.__courseCtl = function () {
    if (window.__courseSteps - st.phaseStart > BUDGET[st.phase]) { fail('phase step budget exceeded'); return; }
    if (st.phase === 'C' && isTowing && st.mode !== 'settle') { hooked(); return; }
    if (st.phase === 'D' && !isTowing) { fail('lost tow'); return; }
    if (st.mode === 'settle' || st.mode === 'pause') {
      setJets(0, 0);
      st.timer--;
      if (st.timer <= 0) advance(st.afterTimer);
      return;
    }
    if (st.mode === 'rotate') {
      st.legSteps++;
      const err = wrapA(st.wantA - boat.angle);
      if (Math.abs(err) < 0.08 || st.legSteps > 960) { settle('hDeploy'); return; }
      if (err > 0) setJets(40, -40); else setJets(-40, 40);
      return;
    }
    // drive mode
    st.legSteps++;
    const dx = st.tx - boat.x, dy = st.ty - boat.y, d = Math.hypot(dx, dy);
    if (d < st.closest) st.closest = d;
    if (st.phase === 'D' && st.closest < st.gatePass) st.gatePass = st.closest;
    if (d < st.tol) { arrive(); return; }
    if (st.legSteps > 5400) {
      // Leg timeout, mirroring the old driver: it stopped the leg
      // and let the phase checks judge the outcome.
      if (st.phase === 'A' && st.next === 'gateArrive') {
        st.gateClosest.push(+st.closest.toFixed(1));
        if (st.closest > 45) { fail('gate ' + (st.gateIdx + 1) + ' closest ' + st.closest.toFixed(1) + ' on leg timeout'); return; }
        settle('gateNext'); return;
      }
      if (st.stopAtEnd) settle(st.next); else advance(st.next);
      return;
    }
    const desired = Math.atan2(dy, dx) + Math.PI / 2;
    const err = wrapA(desired - boat.angle);
    if (Math.abs(err) > 0.3) {
      if (err > 0) setJets(48, -48); else setJets(-48, 48);
    } else {
      const trim = clamp(err * 70, -28, 28);
      const b = d > 90 ? st.fast : st.slow;
      setJets(Math.round(b + trim), Math.round(b - trim));
    }
  };
})();
'installed'`;

const WALL_TIMEOUT_MS = 240000;

let session = null;
const results = [];
try {
    session = await openProbePage({ httpPort: 9057, cdpPort: 9487, profile: '/tmp/submachines-t10-profile' });
    const ev = session.ev;
    const sleep = session.sleep;
    const send = session.send;
    const key = async (type, k, code) => send('Input.dispatchKeyEvent', { type, key: k, code });
    const reset = async () => { await key('keyDown', 'r', 'KeyR'); await sleep(150); await key('keyUp', 'r', 'KeyR'); await sleep(300); };

    async function runCourse(runIdx) {
      await reset();
      const s0 = JSON.parse(await ev(`JSON.stringify({x:boat.x,y:boat.y})`));
      console.log(`run ${runIdx}: start at (${Math.round(s0.x)},${Math.round(s0.y)})`);
      const wall0 = Date.now();
      await ev(INSTALL);
      let res = null;
      while (Date.now() - wall0 < WALL_TIMEOUT_MS) {
        await sleep(500);
        const raw = await ev(`window.__courseResult ? JSON.stringify(window.__courseResult) : null`);
        if (raw) { res = JSON.parse(raw); break; }
      }
      const wallSec = (Date.now() - wall0) / 1000;
      if (!res) return { run: runIdx, ok: false, phase: 'wall', extra: 'wall timeout 240s (hang guard)', totalSec: wallSec };
      const simSec = res.totalSteps * (1 / 120);
      const phaseSimTimes = {};
      for (const k of Object.keys(res.phaseSteps || {})) phaseSimTimes[k] = +(res.phaseSteps[k] * (1 / 120)).toFixed(2);
      for (const line of res.log || []) console.log(`run ${runIdx} ${line}`);
      for (const k of ['A', 'B', 'C', 'D', 'E']) if (phaseSimTimes[k] !== undefined) console.log(`run ${runIdx} phase ${k} sim time: ${phaseSimTimes[k].toFixed(2)}s`);
      if (!res.ok) return { run: runIdx, ok: false, phase: (res.fail || '').split(':')[0], extra: res.fail, totalSec: wallSec, simSec, phaseSimTimes };
      console.log(`run ${runIdx} D pass: gate closest=${res.gatePass} drag=${res.drag}`);
      console.log(`run ${runIdx} E unhooked. wall=${wallSec.toFixed(2)}s sim=${simSec.toFixed(2)}s steps=${res.totalSteps}`);
      console.log(`run ${runIdx} phase sim times: A=${phaseSimTimes.A}s B=${phaseSimTimes.B}s C=${phaseSimTimes.C}s D=${phaseSimTimes.D}s E=${phaseSimTimes.E}s`);
      return { run: runIdx, ok: true, totalSec: wallSec, simSec, steps: res.totalSteps, phaseSimTimes, gateClosest: res.gateClosest, buoysDeployed: res.buoysDeployed, drag: res.drag, gatePass: res.gatePass };
    }

    for (let i = 1; i <= 2; i++) {
      try {
        results.push(await runCourse(i));
      } catch (e) {
        console.log(`run ${i}: error ${e.message}`);
        results.push({ run: i, ok: false, phase: 'error', extra: e.message });
      }
      const r = results[results.length - 1];
      if (r.ok) console.log(`RUN ${i} line: wall=${r.totalSec.toFixed(2)}s sim=${r.simSec.toFixed(2)}s gates=[${r.gateClosest.join(', ')}] buoys=${r.buoysDeployed} towGateClosest=${r.gatePass} drag=${r.drag}px`);
      else console.log(`RUN ${i} line: FAILED at phase ${r.phase}: ${r.extra || ''}`);
    }
} finally {
    if (session) await session.close();
}
const __exc = session ? session.exceptions : 0;
let verdict = false, spreadPct = null;
if (results.length === 2 && results.every(r => r.ok)) {
  const lo = Math.min(results[0].simSec, results[1].simSec);
  const hi = Math.max(results[0].simSec, results[1].simSec);
  spreadPct = (hi - lo) / lo * 100;
  verdict = (hi - lo) / lo <= 0.05;
}
const fmtSim = (r) => typeof r?.simSec === 'number' ? r.simSec.toFixed(2) + 's' : 'n/a';
const fmtWall = (r) => typeof r?.totalSec === 'number' ? r.totalSec.toFixed(2) + 's' : 'n/a';
console.log(`T10 wall times (context only): run1=${fmtWall(results[0])} run2=${fmtWall(results[1])} exceptions=${__exc}`);
console.log(`T10 sim times: run1=${fmtSim(results[0])} run2=${fmtSim(results[1])} spread=${spreadPct === null ? 'n/a' : spreadPct.toFixed(2) + '%'}`);
console.log(verdict ? 'T10 verdict: PASS' : 'T10 verdict: FAIL');
process.exit(verdict ? 0 : 1);
