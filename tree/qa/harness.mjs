// Shared browser harness for the qa probes.
//
// Starts the static server and Chrome once, then hands out page
// sessions on that one warm browser, so probes stop paying a cold
// start each. A session is a plain object: ev evaluates an
// expression on the page, sleep waits, reset returns the page to a
// fresh game, close closes only that tab. The harness handle owns
// the two child processes and kill stops both.
//
// openProbePage is the entry point converted probes use: when the
// SUBMACHINES_HARNESS env var names an already running browser
// ("<cdpPort>:<httpPort>") the session borrows it and close kills
// nothing shared; without the env var the session owns a private
// harness and close kills it too.
//
// startHarness also accepts opts.windowSize (for example '1440,900'), passed to Chrome as --window-size.
//
// Importing this module has no side effects: nothing spawns until
// startHarness or openProbePage is called.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const CHROME = '/home/hatch/workspace/tools/chrome-linux64/chrome';
const DEFAULT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_PROFILE = '/tmp/submachines-gate-profile';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const cleanEnv = () => {
    const env = { ...process.env };
    for (const k of Object.keys(env)) if (/proxy/i.test(k)) delete env[k];
    return env;
};

const waitFor = async (u, ms) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
        try { const r = await fetch(u); if (r.ok) return true; } catch {}
        await sleep(300);
    }
    throw new Error('timeout waiting ' + u);
};

export async function startHarness(opts = {}) {
    const httpPort = opts.httpPort ?? 8917;
    const cdpPort = opts.cdpPort ?? 9347;
    const profile = opts.profile ?? DEFAULT_PROFILE;
    const root = opts.root ?? DEFAULT_ROOT;
    const windowSize = opts.windowSize;
    const url = `http://127.0.0.1:${httpPort}/index.html`;
    const env = cleanEnv();
    const kids = [];
    const spawnKid = (cmd, args) => {
        const p = spawn(cmd, args, { env, stdio: 'ignore' });
        kids.push(p);
        return p;
    };
    const server = spawnKid('python3', ['-m', 'http.server', String(httpPort), '--bind', '127.0.0.1', '--directory', root]);
    const chrome = spawnKid(CHROME, ['--headless', '--no-sandbox', '--disable-gpu', '--no-proxy-server', `--remote-debugging-port=${cdpPort}`, `--user-data-dir=${profile}`, ...(windowSize ? [`--window-size=${windowSize}`] : []), 'about:blank']);
    const handle = {
        httpPort,
        cdpPort,
        profile,
        root,
        url,
        kids,
        server,
        chrome,
        children: kids,
        kill() {
            for (const k of kids) { try { k.kill('SIGKILL'); } catch {} }
        },
    };
    process.on('exit', () => handle.kill());
    try {
        await waitFor(url, 15000);
        await waitFor(`http://127.0.0.1:${cdpPort}/json/version`, 20000);
    } catch (err) {
        handle.kill();
        throw err;
    }
    return handle;
}

// Build one page session on a Chrome that is already running.
// tab is a /json entry: { id, webSocketDebuggerUrl }.
async function makeSession({ cdpPort, url, tab }) {
    const session = {
        exceptions: 0,
        owned: undefined,
        tabId: tab.id,
        cdpPort,
        url,
    };
    const ws = new WebSocket(tab.webSocketDebuggerUrl);
    let id = 0;
    const pending = new Map();
    // A send resolves only when Chrome answers. If Chrome dies
    // mid-probe the socket closes and the pending promise must
    // reject instead of hanging the probe forever: run D1 hung
    // 11+ minutes in U13 ring 6 on a dead CDP connection (no
    // listener on 9424, no Chrome left). The 120s cap also
    // bounds a single starved evaluate under load.
    const send = (m, params = {}) => new Promise((resolve, reject) => {
        const i = ++id;
        const timer = setTimeout(() => { pending.delete(i); reject(new Error('CDP timeout: ' + m)); }, 120000);
        pending.set(i, { resolve: (v) => { clearTimeout(timer); resolve(v); }, reject: (e) => { clearTimeout(timer); reject(e); } });
        ws.send(JSON.stringify({ id: i, method: m, params }));
    });
    ws.onmessage = (e) => {
        const m = JSON.parse(e.data);
        if (m.id && pending.has(m.id)) { pending.get(m.id).resolve(m.result); pending.delete(m.id); }
        if (m.method === 'Runtime.exceptionThrown') { session.exceptions++; }
    };
    ws.onclose = () => {
        for (const [, p] of pending) p.reject(new Error('CDP closed'));
        pending.clear();
    };
    await new Promise((r) => { ws.onopen = r; });
    await send('Page.enable');
    await send('Runtime.enable');

    const ev = async (expr) => {
        const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
        return r?.result?.value;
    };
    session.ev = ev;
    session.sleep = sleep;
    session.send = send;
    session.ws = ws;

    session.reset = async () => {
        await send('Page.navigate', { url });
        const t0 = Date.now();
        let ready = false;
        while (Date.now() - t0 < 10000) {
            try { if (await ev(`typeof resetGame === 'function'`)) { ready = true; break; } } catch {}
            await sleep(300);
        }
        if (!ready) throw new Error('timeout waiting for resetGame on ' + url);
        await ev(`resetGame()`);
        await ev(`if (typeof lastUnhookTime !== 'undefined') { lastUnhookTime = 0; }`);
        await ev(`if (typeof ammo !== 'undefined') { ammo = (typeof CANNON_FULL_AMMO !== 'undefined') ? CANNON_FULL_AMMO : 12; }`);
    };

    session.close = async () => {
        try { ws.close(); } catch {}
        if (tab.id) {
            try { await fetch(`http://127.0.0.1:${cdpPort}/json/close/${tab.id}`); } catch {}
        }
        if (session.owned && session.harness) session.harness.kill();
    };

    await send('Page.navigate', { url });
    await sleep(1500);
    return session;
}

export async function connectPage(handle) {
    const base = `http://127.0.0.1:${handle.cdpPort}`;
    const put = await fetch(base + '/json/new?' + encodeURIComponent(handle.url), { method: 'PUT' });
    const tab = await put.json();
    return makeSession({ cdpPort: handle.cdpPort, url: handle.url, tab });
}

export async function openProbePage(legacyOpts = {}) {
    const shared = process.env.SUBMACHINES_HARNESS;
    if (shared) {
        const [cdpRaw, httpRaw] = String(shared).split(':');
        const cdpPort = Number(cdpRaw);
        const httpPort = Number(httpRaw);
        const url = `http://127.0.0.1:${httpPort}/index.html`;
        const base = `http://127.0.0.1:${cdpPort}`;
        const put = await fetch(base + '/json/new?' + encodeURIComponent(url), { method: 'PUT' });
        const tab = await put.json();
        const session = await makeSession({ cdpPort, url, tab });
        session.owned = false;
        return session;
    }
    const handle = await startHarness(legacyOpts);
    const session = await connectPage(handle);
    session.owned = true;
    session.harness = handle;
    return session;
}
