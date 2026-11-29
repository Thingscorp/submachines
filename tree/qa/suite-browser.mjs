// Browser suite for the submachines station: every converted
// browser probe except t10 and o6, back-to-back in one command, one
// line each, timed, all sharing the one warm Chrome from the
// harness. Probe t10 (the full gameplay course, about 103s of
// real-time play) is outer cadence by owner order 2026-11-28, and
// probe-o6 (the render frame budget) is outer cadence by panel
// verdict 2026-11-28 (q_20261128_submachines_o6_signal, outer
// mean 0.518 over per_rep_sampling 0.448): its wall-clock render
// number moves with shared-cell load faster than any load sample
// can classify, so it runs once per outer pass, not every cycle.
// SUBMACHINES_T10=only runs t10 alone (scripts/tight-outer.sh),
// SUBMACHINES_T10=include restores the old full list.
// Unix shape: this tool only starts the shared harness, runs
// and times; each probe keeps its own verdict rule and exit
// code. The shared Chrome starts at 1440,900 so probe-t11c's
// iso-1440 screenshot is true 1440 wide in suite mode.
import { spawnSync } from 'node:child_process';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness } from './harness.mjs';

const qa = dirname(fileURLToPath(import.meta.url));

const everyCycle = [
    ['probe-t8.mjs', []],
    ['probe-o1.mjs', []],
    ['probe-o5.mjs', ['after']],
    ['probe-o2.mjs', []],
    ['probe-o2.mjs', ['after']],
    ['probe-o3.mjs', []],
    ['probe-o3.mjs', ['after']],
    ['probe-t11b.mjs', []],
    ['probe-t11c.mjs', []],
    ['probe-persp-toggle.mjs', []],
];
const outer = [['probe-t10.mjs', []]];
const mode = process.env.SUBMACHINES_T10 || 'exclude';
const probes = mode === 'only' ? outer
    : mode === 'include' ? [...everyCycle, ...outer]
    : everyCycle;

const childEnv = () => {
    const env = { ...process.env };
    for (const k of Object.keys(env)) if (/proxy/i.test(k)) delete env[k];
    env.SUBMACHINES_HARNESS = '9347:8917';
    return env;
};

let failed = 0;
const suiteStart = Date.now();
let harness = null;
try {
    harness = await startHarness({ windowSize: '1440,900' });
    const env = childEnv();
    for (const [name, args] of probes) {
        const label = args.length ? name + ' ' + args.join(' ') : name;
        const t0 = Date.now();
        const r = spawnSync('node', [name, ...args], { cwd: qa, env, encoding: 'utf8', timeout: 300000 });
        const ms = Date.now() - t0;
        const lines = (r.stdout || '').trim().split('\n').filter(Boolean);
        let verdict = lines.length ? lines[lines.length - 1].slice(0, 110) : '(no output)';
        const ok = r.status === 0;
        if (!ok) failed++;
        console.log((ok ? 'PASS ' : 'FAIL ') + label.padEnd(22) + String(ms).padStart(6) + 'ms  ' + verdict);
        if (!ok && r.stderr) console.log('  stderr: ' + r.stderr.trim().split('\n').slice(-2).join(' | ').slice(0, 200));
    }
} finally {
    if (harness) harness.kill();
}
console.log('TOTAL ' + (Date.now() - suiteStart) + 'ms, ' + (probes.length - failed) + '/' + probes.length + ' pass');
process.exit(failed ? 1 : 0);
