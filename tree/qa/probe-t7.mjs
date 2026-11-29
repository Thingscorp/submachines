// Probe T7: rope-step. Node only, no browser.
// Builds a closed ring of 10 buoys on a circle of radius 110 around
// (400, 300), displaces buoy 0 radially outward by 15px, then runs
// SubGeo.ropeStep for 600 steps (5 simulated seconds at the 120 Hz
// sim rate; the solver is positional, so each step is one call).
// Pass: ring radius drift under 1 percent and maximum segment length
// error under 1 percent of the mean rest length.
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../src/geometry.js', import.meta.url), 'utf8');
eval(src);

const G = globalThis.SubGeo;
if (!G) {
    console.log('T7 FAIL: SubGeo not defined');
    process.exit(1);
}

const CENTER = { x: 400, y: 300 };
const RADIUS = 110;
const N = 10;
const TAU = 2 * Math.PI;

const ring = [];
for (let i = 0; i < N; i++) {
    const a = (i * TAU) / N;
    ring.push({ x: CENTER.x + RADIUS * Math.cos(a), y: CENTER.y + RADIUS * Math.sin(a) });
}

const restLengths = [];
for (let i = 0; i < N; i++) {
    restLengths.push(G.dist(ring[i], ring[(i + 1) % N]));
}
const originalRadius = G.chainRadius(ring, true);

// Displace buoy 0 radially outward by 15px.
let positions = ring.map((p) => ({ x: p.x, y: p.y }));
{
    const dx = positions[0].x - CENTER.x;
    const dy = positions[0].y - CENTER.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    positions[0] = { x: positions[0].x + (dx / d) * 15, y: positions[0].y + (dy / d) * 15 };
}

for (let step = 0; step < 600; step++) {
    positions = G.ropeStep(positions, restLengths, true, -1, 3);
}

const endRadius = G.chainRadius(positions, true);
const driftPct = Math.abs(endRadius - originalRadius) / originalRadius * 100;

let maxErr = 0;
for (let i = 0; i < N; i++) {
    const d = G.dist(positions[i], positions[(i + 1) % N]);
    maxErr = Math.max(maxErr, Math.abs(d - restLengths[i]));
}
let restSum = 0;
for (let i = 0; i < N; i++) restSum += restLengths[i];
const meanRest = restSum / N;
const maxErrPct = maxErr / meanRest * 100;

console.log(`ring radius: original ${originalRadius.toFixed(3)} px, end ${endRadius.toFixed(3)} px, drift ${driftPct.toFixed(4)} percent (limit under 1 percent)`);
console.log(`max segment error: ${maxErr.toFixed(4)} px, ${maxErrPct.toFixed(4)} percent of mean rest length ${meanRest.toFixed(3)} px (limit under 1 percent)`);
const ok = driftPct < 1 && maxErrPct < 1;
console.log(ok ? 'T7 PASS' : 'T7 FAIL');
process.exit(ok ? 0 : 1);
