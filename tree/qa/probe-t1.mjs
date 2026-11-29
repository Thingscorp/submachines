// T1 probe: SubGeo.inputTargets cases, counted, no browser.
// Loads geometry.js the same way unit.mjs does. Prints the pass count
// and percent, and exits nonzero unless 100 percent of cases pass.
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../src/geometry.js', import.meta.url), 'utf8');
eval(src);

const G = globalThis.SubGeo;
if (!G || typeof G.inputTargets !== 'function') {
    console.log('T1 cases: 0/1 pass, 0 percent');
    process.exit(1);
}

const NO_KEYS = { w: false, a: false, s: false, d: false };

const cases = [
    { name: 'no keys', keys: NO_KEYS, sliders: { left: 10, right: -20 }, stepScale: 1, expected: { leftTarget: 10, rightTarget: -20 } },
    { name: 'w', keys: { w: true, a: false, s: false, d: false }, sliders: { left: 0, right: 0 }, stepScale: 1, expected: { leftTarget: 3, rightTarget: 3 } },
    { name: 's', keys: { w: false, a: false, s: true, d: false }, sliders: { left: 0, right: 0 }, stepScale: 1, expected: { leftTarget: -3, rightTarget: -3 } },
    { name: 'a', keys: { w: false, a: true, s: false, d: false }, sliders: { left: 0, right: 0 }, stepScale: 1, expected: { leftTarget: -3, rightTarget: 3 } },
    { name: 'd', keys: { w: false, a: false, s: false, d: true }, sliders: { left: 0, right: 0 }, stepScale: 1, expected: { leftTarget: 3, rightTarget: -3 } },
    { name: 'w+s cancel', keys: { w: true, a: false, s: true, d: false }, sliders: { left: 0, right: 0 }, stepScale: 1, expected: { leftTarget: 0, rightTarget: 0 } },
    { name: 'a+d cancel', keys: { w: false, a: true, s: false, d: true }, sliders: { left: 0, right: 0 }, stepScale: 1, expected: { leftTarget: 0, rightTarget: 0 } },
    { name: 'w+a combo', keys: { w: true, a: true, s: false, d: false }, sliders: { left: 0, right: 0 }, stepScale: 1, expected: { leftTarget: 0, rightTarget: 6 } },
    { name: 'clamp at 100', keys: { w: true, a: false, s: false, d: false }, sliders: { left: 99, right: 100 }, stepScale: 1, expected: { leftTarget: 100, rightTarget: 100 } },
    { name: 'clamp at -100', keys: { w: false, a: false, s: true, d: false }, sliders: { left: -99, right: -100 }, stepScale: 1, expected: { leftTarget: -100, rightTarget: -100 } },
    { name: 'stepScale 0.5 halves', keys: { w: true, a: false, s: false, d: false }, sliders: { left: 0, right: 0 }, stepScale: 0.5, expected: { leftTarget: 1.5, rightTarget: 1.5 } },
    { name: 'NaN treated as 0', keys: NO_KEYS, sliders: { left: NaN, right: NaN }, stepScale: 1, expected: { leftTarget: 0, rightTarget: 0 } },
];

let passed = 0;
for (const c of cases) {
    const got = G.inputTargets(c.keys, c.sliders, c.stepScale);
    const ok = got.leftTarget === c.expected.leftTarget && got.rightTarget === c.expected.rightTarget;
    if (ok) {
        passed++;
    } else {
        console.log('FAIL ' + c.name + ': got ' + JSON.stringify(got) + ', expected ' + JSON.stringify(c.expected));
    }
}

const percent = Math.round((passed / cases.length) * 100);
console.log('T1 cases: ' + passed + '/' + cases.length + ' pass, ' + percent + ' percent');
process.exit(passed === cases.length ? 0 : 1);
