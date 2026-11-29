// Fast inner loop for the submachines station: every Node-only
// probe, back-to-back in one command, one line each, timed.
// Unix shape: this tool only runs and times; each probe keeps
// its own verdict rule and exit code. Browser probes are not
// here; they belong to the outer gate (scripts/check.sh) until
// they are converted to the shared warm Chrome harness.
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const qa = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'tree', 'qa');

const probes = [
    'unit.mjs',
    'probe-t1.mjs', 'probe-t2.mjs', 'probe-t3.mjs', 'probe-t4.mjs',
    'probe-t5.mjs', 'probe-t6.mjs', 'probe-t7.mjs', 'probe-t9.mjs',
    'probe-t11a.mjs', 'probe-buoy-u15-skirt.mjs',
];

let failed = 0;
const suiteStart = Date.now();
for (const name of probes) {
    const t0 = Date.now();
    const r = spawnSync('node', [name], { cwd: qa, encoding: 'utf8', timeout: 120000 });
    const ms = Date.now() - t0;
    const lines = (r.stdout || '').trim().split('\n').filter(Boolean);
    const verdict = lines.length ? lines[lines.length - 1].slice(0, 110) : '(no output)';
    const ok = r.status === 0;
    if (!ok) failed++;
    console.log((ok ? 'PASS ' : 'FAIL ') + name.padEnd(16) + String(ms).padStart(6) + 'ms  ' + verdict);
    if (!ok && r.stderr) console.log('  stderr: ' + r.stderr.trim().split('\n').slice(-2).join(' | ').slice(0, 200));
}
console.log('TOTAL ' + (Date.now() - suiteStart) + 'ms, ' + (probes.length - failed) + '/' + probes.length + ' pass');
process.exit(failed ? 1 : 0);
