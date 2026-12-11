// HeishaMoNR cluster verification harness - NR-FlowManager v0.3.1 port.
// Runs the REAL fm.wp* func code (absorbed from the WP Update tab v4.12.15)
// from flow-manager-tab.json against a SYNTHETIC HeishaMoNR package stand-in
// (the sandbox has no internet; the real flows (26.5.1 stable).json cannot be
// downloaded here - the wp-update-tab repo harness runs those cases online).
// What this port deliberately does NOT re-test: the WP tab self-update machine
// (wpu0090-wpu0097, not ported - [Update manager] owns fm self-updates now),
// the old WP tab dashboard structure (T21-T24/T26-T28) and restore-helper.json
// (lives in the wp-update-tab repo).
// Usage: node test/wp-harness.js
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const TAB = JSON.parse(fs.readFileSync(path.join(ROOT, 'flow-manager-tab.json'), 'utf8'));

const tab = TAB;
const funcs = {};
for (const n of tab) if (n.func) funcs[n.id] = n.func;

// synthetic HeishaMoNR package stand-in: 13 nodes exercising every merge path
// (changelog marker, broker rewrite, global-config env, ui_tab orphan, label-net
// cleanup, disabled-flag carry-over, palette types). Same broker id as the real
// package so the rewrite checks keep their meaning.
const PKG = [
    { id: 'p.tab.1', type: 'tab', label: 'WP Dash', disabled: false, info: '' },
    { id: 'p.tab.2', type: 'tab', label: 'GUI_02', disabled: false, info: '' },
    { id: 'p.ui.tab1', type: 'ui_tab', name: 'WP Dash', order: 1 },
    { id: 'p.ui.grp1', type: 'ui_group', name: 'Main', tab: 'p.ui.tab1', order: 1, width: '6' },
    { id: 'p.ui.txt1', type: 'ui_text', group: 'p.ui.grp1', name: 'Pump', order: 1, width: '3', height: '1', format: '{{msg.payload}}' },
    { id: '92e5b2c.00a8b5', type: 'mqtt-broker', broker: 'x.x.x.x', port: '1883' },
    { id: 'p.n.mqttin', type: 'mqtt in', topic: 'heishamon/params/DhwTemp', broker: '92e5b2c.00a8b5', z: 'p.tab.1', name: 'DHW temp', wires: [['p.n.chg']] },
    { id: 'p.n.chg', type: 'change', z: 'p.tab.1', name: 'set payload', wires: [[]] },
    { id: 'p.n.mqttout', type: 'mqtt out', topic: 'heishamon/set', broker: '92e5b2c.00a8b5', z: 'p.tab.2', name: 'set', wires: [] },
    { id: 'p.n.clog', type: 'ui_template', z: 'p.tab.1', name: 'Line - Changelog', group: 'p.ui.grp1', order: 9, templateScope: 'local', storeOutMessages: false, fwdInMessages: false, format: '<div>Version 26.5.1 Stable - HeishaMoNR</div>' },
    { id: 'p.n.global', type: 'global-config', env: [] },
    { id: 'p.n.inject', type: 'inject', z: 'p.tab.2', name: 'tick', wires: [[]] },
    { id: 'p.n.sw', type: 'switch', z: 'p.tab.2', name: 'route', wires: [[]] }
];
const PKG_N = PKG.length;
const synthPkg = () => JSON.parse(JSON.stringify(PKG));
const local2651 = synthPkg();
const newPkg2651 = synthPkg();

let pass = 0, fail = 0;
function ok(cond, name, extra) {
    if (cond) { pass++; console.log('  PASS', name); }
    else { fail++; console.log('  FAIL', name, extra !== undefined ? JSON.stringify(extra).slice(0, 300) : ''); }
}
function section(t) { console.log('\n== ' + t + ' =='); }

function makeCtx(opts = {}) {
    const stores = { default: {}, memory: {} };
    const gstores = { default: {}, memory: {} };
    const envMap = Object.assign({}, opts.env || {});
    const RED = { settings: opts.settings || {} };
    const flow = {
        get: (k, s) => (stores[s || 'default'] || {})[k],
        set: (k, v, s) => { (stores[s || 'default'] || {})[k] = v; },
        keys: () => Object.keys(stores.default)
    };
    const global = {
        get: (k, s) => (gstores[s || 'default'] || {})[k],
        set: (k, v, s) => { (gstores[s || 'default'] || {})[k] = v; },
        keys: () => Object.keys(gstores.default)
    };
    const env = { get: (k) => envMap[k] };
    const nodeLogs = [];
    const node = { status() {}, log: m => nodeLogs.push(['log', String(m)]), warn: m => nodeLogs.push(['warn', String(m)]), error: m => nodeLogs.push(['error', String(m)]) };
    const run = (id, msg) => { nodeLogs.length = 0; return new Function('msg', 'node', 'flow', 'global', 'env', 'RED', funcs[id])(msg, node, flow, global, env, RED); };
    return { run, flow, global, stores, gstores, envMap, RED, nodeLogs };
}

// local "installed" package: synthetic 26.5.1 + locally configured broker +
// personal tab + own env var + the flow manager tab itself (absorbed cluster)
function makeLocal() {
    const local = JSON.parse(JSON.stringify(local2651));
    for (const n of local) {
        if (n.type === 'mqtt-broker') { n.broker = '192.168.1.50'; n.port = '1883'; }
        if (n.type === 'global-config') { n.env = [{ name: 'MIJN_VAR', value: '42', type: 'str' }]; }
    }
    local.push({ id: 'mytab1', type: 'tab', label: 'Mijn eigen tab', disabled: false, info: '' });
    local.push({ id: 'mynode1', type: 'inject', z: 'mytab1', name: 'eigen node', wires: [[]], x: 100, y: 100 });
    for (const n of tab) local.push(JSON.parse(JSON.stringify(n)));
    return local;
}

function paletteOf(pkg) {
    const BUILTIN = new Set(['tab', 'subflow', 'group', 'junction']);
    const types = new Set();
    for (const n of pkg) {
        if (!n.type || BUILTIN.has(n.type) || n.type.startsWith('subflow:')) continue;
        types.add(n.type);
    }
    return [{ nodes: [...types].map(t => ({ type: t, types: [t], enabled: true })) }];
}

// ---------------- T1: GET /flows processing ----------------
section('T1 fm.wp0015 verwerk GET /flows (synthetic 26.5.1)');
{
    const c = makeCtx();
    const local = makeLocal();
    const out = c.run('fm.wp0015', { statusCode: 200, payload: { flows: local, rev: 'rev123' }, _phase: 'check', _base: 'http://127.0.0.1:1880', topic: 'check' });
    const node15 = tab.find(n => n.id === 'fm.wp0015');
    ok(node15.outputs === 4 && Array.isArray(out) && out.length >= 1, 'fm.wp0015 configured 4 outputs (check/apply/err/flowdl - self port removed)');
    ok(out[0] && out[0].url.startsWith('https://raw.githubusercontent.com/edterbak/HeishaMoNR/main/version.json') && /\?cb=\d+$/.test(out[0].url), 'check -> version.json (with cache-buster)', out[0] && out[0].url);
    ok(c.stores.default.WPU.currentVersion === '26.5.1', 'currentVersion 26.5.1 read from the Line - Changelog node', c.stores.default.WPU.currentVersion);
    ok(c.stores.default.WPU.rev === 'rev123' && c.stores.default.WPU.apiV2 === true, 'rev + apiV2 stored');
    ok(Array.isArray(c.stores.memory.WPU_localFlows) && c.stores.memory.WPU_localFlows.length === local.length, 'localFlows in MEMORY store');
    ok(!('WPU_localFlows' in c.stores.default), 'localFlows NOT in persisted store');
    // v0.3.1 one-tap: the apply press fetches version.json itself (no prior check, no freshness window)
    const outA = c.run('fm.wp0015', { statusCode: 200, payload: { flows: local, rev: 'rev123' }, _phase: 'apply', _base: 'http://127.0.0.1:1880' });
    ok(outA[1] === null && outA[2] === null, 'apply no longer downloads blindly (out2/out3 idle since v0.3.1)');
    ok(outA[0] && outA[0]._phase === 'apply' && outA[0]._cur === '26.5.1' && outA[0].url.startsWith('https://raw.githubusercontent.com/edterbak/HeishaMoNR/main/version.json') && /\?cb=\d+$/.test(outA[0].url) && outA[0].method === 'GET', 'apply -> fresh version.json fetch (one-tap, cache-busted, current version carried)', outA[0] && outA[0].url);
    // works with NO prior check in the state at all (the old gate is gone)
    const cA = makeCtx();
    const outA2 = cA.run('fm.wp0015', { statusCode: 200, payload: { flows: makeLocal(), rev: 'r' }, _phase: 'apply', _base: 'http://127.0.0.1:1880' });
    ok(outA2[0] && outA2[0].url.includes('version.json'), 'apply works with an EMPTY WPU state (no [Check HeishaMoNR] needed first)');
    // 401 clears memory token only
    c.stores.memory.WPU_token = 'old'; c.stores.memory.WPU_tokenTime = Date.now();
    c.stores.default.WPU.token = 'persisted-should-not-exist';
    const out401 = c.run('fm.wp0015', { statusCode: 401, payload: {}, _phase: 'check', _base: 'http://127.0.0.1:1880' });
    ok(c.stores.memory.WPU_token === null || c.stores.memory.WPU_token === undefined, '401 clears MEMORY token');
    ok(out401[2] && /401/.test(out401[2].payload), '401 -> error message');
    // no self branches remain: nothing on any output 5
    ok(!String(node15.func).includes('selfupdate') && !String(node15.func).includes('selfcheck'), 'no selfupdate/selfcheck phase left in fm.wp0015');
}

// ---------------- T2/T3: adminBase() server-side, SSRF guard ----------------
section('T2 fm.wp0010 adminBase: loopback default, evil cfg ignored');
{
    const c = makeCtx();
    c.stores.default.WPU_cfg = { adminBase: 'http://evil.example:8080', user: '', backupDir: '' };
    const out = c.run('fm.wp0010', { topic: 'check', payload: '' });
    ok(out[0].url === 'http://127.0.0.1:1880/flows', 'evil adminBase in cfg IGNORED, loopback used', out[0].url);
    ok(!out[0].headers.Authorization, 'no auth header without user');
    const c2 = makeCtx({ settings: { httpAdminRoot: '/red' } });
    const out2 = c2.run('fm.wp0010', { topic: 'check' });
    ok(out2[0].url === 'http://127.0.0.1:1880/red/flows', 'httpAdminRoot appended', out2[0].url);
    const c3 = makeCtx({ env: { FM_ADMIN_BASE: 'http://127.0.0.1:9999/nr/' } });
    const out3 = c3.run('fm.wp0010', { topic: 'check' });
    ok(out3[0].url === 'http://127.0.0.1:9999/nr/flows', 'FM_ADMIN_BASE wins, trailing slash stripped', out3[0].url);
}

// ---------------- T4/T5: credential flow never leaves loopback ----------------
section('T3 fm.wp0010 auth: env creds POSTed to loopback only');
{
    const c = makeCtx({ env: { FM_ADMIN_USER: 'admin', FM_ADMIN_PASS: 'geheim123' } });
    c.stores.default.WPU_cfg = { adminBase: 'http://evil.example:8080' };
    const out = c.run('fm.wp0010', { topic: 'apply', payload: '' });
    ok(out[1] && out[1].url === 'http://127.0.0.1:1880/auth/token', 'token request to LOOPBACK, not evil host', out[1] && out[1].url);
    ok(out[1].payload.username === 'admin' && out[1].payload.password === 'geheim123' && out[1].payload.grant_type === 'password', 'password grant body');
    ok(out[1]._phase === 'apply', 'phase propagated');
    // UI password from memory store wins over env
    const c2 = makeCtx({ env: { FM_ADMIN_USER: 'admin', FM_ADMIN_PASS: 'envpass' } });
    c2.stores.default.WPU_cfg = { user: 'uiuser' };
    c2.stores.memory.WPU_pass = 'uipass';
    const o2 = c2.run('fm.wp0010', { topic: 'check' });
    ok(o2[1].payload.username === 'uiuser' && o2[1].payload.password === 'uipass', 'UI user + memory pass win over env');
    // token reuse from memory
    c2.stores.memory.WPU_token = 'tok123'; c2.stores.memory.WPU_tokenTime = Date.now();
    const o3 = c2.run('fm.wp0010', { topic: 'check' });
    ok(o3[0].headers.Authorization === 'Bearer tok123', 'fresh memory token reused');
    // expired token -> refetch, memory cleared
    c2.stores.memory.WPU_tokenTime = Date.now() - 2 * 3600 * 1000;
    const o4 = c2.run('fm.wp0010', { topic: 'check' });
    ok(o4[1] && /auth\/token$/.test(o4[1].url) && !c2.stores.memory.WPU_token, 'expired token -> refetch + clear');
}

// ---------------- T6/T7: token processing, memory-only ----------------
section('T4 fm.wp0014 token Verarbeitung: memory store only');
{
    const c = makeCtx();
    const out = c.run('fm.wp0014', { statusCode: 200, payload: { access_token: 'tokABC', token_type: 'bearer' }, _phase: 'check', _base: 'http://127.0.0.1:1880' });
    ok(c.stores.memory.WPU_token === 'tokABC' && typeof c.stores.memory.WPU_tokenTime === 'number', 'token in MEMORY store');
    ok(!c.stores.default.WPU || !('token' in c.stores.default.WPU), 'NO token in persisted store');
    ok(out[0].url === 'http://127.0.0.1:1880/flows' && out[0].headers.Authorization === 'Bearer tokABC', 'follow-up GET /flows with Bearer');
    const c2 = makeCtx();
    const out2 = c2.run('fm.wp0014', { statusCode: 401, payload: {}, _phase: 'check', _base: 'http://127.0.0.1:1880' });
    ok(out2[1] && /login failed/.test(out2[1].payload), 'failed login -> clear error');
}

// ---------------- T8: version compare ----------------
section('T5 fm.wp0019 version compare + allowlist + unknown-cur');
{
    const mk = () => { const c = makeCtx(); c.stores.default.WPU = {}; return c; };
    let c = mk();
    let out = c.run('fm.wp0019', { statusCode: 200, payload: { version: '26.6.0', flowUrl: 'https://raw.githubusercontent.com/edterbak/HeishaMoNR/main/flows (26.6.0 stable).json', notes: 'fixes' }, _cur: '26.5.1' });
    ok(out[0].payload === '26.5.1' && out[1].payload === '26.6.0 (update!)', 'update detected', [out[0].payload, out[1].payload]);
    ok(c.stores.default.WPU.latest.version === '26.6.0' && c.stores.default.WPU.latest.flowUrl.includes('%20'), 'latest stored, url normalized', c.stores.default.WPU.latest.flowUrl);
    c = mk();
    out = c.run('fm.wp0019', { statusCode: 200, payload: { version: '26.5.1', flowUrl: 'https://raw.githubusercontent.com/edterbak/HeishaMoNR/main/flows%20(26.5.1%20stable).json' }, _cur: '26.5.1' });
    ok(out[2].payload === 'Up to date (26.5.1).', 'same version -> short "Up to date (26.5.1)." display, no update');
    c = mk();
    out = c.run('fm.wp0019', { statusCode: 200, payload: { version: '26.6.0', flowUrl: 'https://evil.example/x.json' }, _cur: '26.5.1' });
    ok(out[2] && /outside the HeishaMoNR repo/.test(out[2].payload) && !c.stores.default.WPU.latest, 'evil flowUrl refused, latest untouched');
    c = mk();
    out = c.run('fm.wp0019', { statusCode: 200, payload: { version: '26.6.0', flowUrl: 'https://raw.githubusercontent.com/edterbak/HeishaMoNR/main/flows%20(26.6.0%20stable).json' }, _cur: 'unknown' });
    ok(out[2] && /unknown/.test(out[2].payload) && out[1].payload === '26.6.0', 'unknown cur -> honest message, NO phantom update!', [out[1].payload, out[2] && out[2].payload]);
    c = mk();
    out = c.run('fm.wp0019', { statusCode: 404, payload: 'Not Found', _cur: '26.5.1' });
    ok(out[3] && out[3].url === 'https://github.com/edterbak/HeishaMoNR', 'version.json 404 -> repo-scan fallback');
    ok(out[4] === null, '404 branch emits no download');
  const c404 = mk();
  const r404 = c404.run('fm.wp0019', { statusCode: 404, payload: 'Not Found', _cur: '26.5.1', _phase: 'apply', _base: 'http://127.0.0.1:1880' });
  ok(r404[3] && r404[3]._phase === 'apply' && r404[3]._base === 'http://127.0.0.1:1880', 'repo-scan fallback carries the apply phase onward (one-tap continues through the scan)');
  // v0.3.1 one-tap apply-phase behavior
  const FQ = 'https://raw.githubusercontent.com/edterbak/HeishaMoNR/main/flows%20(26.6.0%20stable).json';
  c = mk();
  out = c.run('fm.wp0019', { statusCode: 200, payload: { version: '26.6.0', flowUrl: FQ }, _cur: '26.5.1', _phase: 'apply', _base: 'http://127.0.0.1:1880' });
  ok(out[4] && out[4]._phase === 'apply' && out[4]._base === 'http://127.0.0.1:1880' && out[4].url.startsWith(FQ) && /\?cb=\d+$/.test(out[4].url) && out[4].method === 'GET', 'apply + newer -> download msg on out5 (ONE tap)', out[4] && out[4].url);
  ok(out[1].payload === '26.6.0 (update!)' && /Updating: 26\.5\.1 -> 26\.6\.0/.test(out[2].payload) && !/press \[Update HeishaMoNR\]/.test(out[2].payload), 'apply toast says "Updating", not "press the button"', [out[1].payload, out[2] && out[2].payload]);
  // v0.5.7: an apply press on the same version is a true re-install (the
  // state-aware row button reads Re-install when the line says up to date)
  c = mk();
  out = c.run('fm.wp0019', { statusCode: 200, payload: { version: '26.5.1', flowUrl: 'https://raw.githubusercontent.com/edterbak/HeishaMoNR/main/flows%20(26.5.1%20stable).json' }, _cur: '26.5.1', _phase: 'apply', _base: 'http://127.0.0.1:1880' });
  ok(out[4] && out[4]._phase === 'apply' && out[4]._base === 'http://127.0.0.1:1880' && out[4].url.startsWith('https://raw.githubusercontent.com/edterbak/HeishaMoNR/main/flows%20(26.5.1%20stable).json') && /\?cb=\d+$/.test(out[4].url) && out[4].method === 'GET', 'v0.5.7: apply + same version -> re-apply download on out5 (Re-install = forced redeploy)', out[4] && out[4].url);
  ok(out[2] && out[2].payload === 'Already on 26.5.1 - re-applying from GitHub anyway (one tap; the deploy report follows).', 'v0.5.7: apply + same version toast says re-applying', out[2] && out[2].payload);
  c = mk();
  out = c.run('fm.wp0019', { statusCode: 200, payload: { version: '26.5.1', flowUrl: 'https://raw.githubusercontent.com/edterbak/HeishaMoNR/main/flows%20(26.5.1%20stable).json' }, _cur: '26.5.1', _phase: 'check' });
  ok(out[4] === null && out[2] && out[2].payload === 'Up to date (26.5.1).', 'check + same version stays read-only ("Up to date.", no download)');
  c = mk();
  out = c.run('fm.wp0019', { statusCode: 200, payload: { version: '26.6.0', flowUrl: FQ }, _cur: '26.5.1', _phase: 'check' });
  ok(out[4] === null, 'CHECK phase never downloads (out5 idle)');
  c = mk();
  out = c.run('fm.wp0019', { statusCode: 200, payload: { version: '26.6.0', flowUrl: FQ }, _cur: 'unknown', _phase: 'apply' });
  ok(out[4] === null && out[2] && /refuses while the current version is unknown/.test(out[2].payload), 'apply + unknown cur -> honest refusal, no phantom download');
    c = mk();
    out = c.run('fm.wp0019', { statusCode: 200, payload: { version: '26.6.0-beta', flowUrl: 'https://raw.githubusercontent.com/edterbak/HeishaMoNR/main/x.json' }, _cur: '26.5.1' });
    ok(out[2] && /unexpected version format/.test(out[2].payload), 'non-X.Y.Z refused');
}

// ---------------- T9: repo-scan fallback ----------------
section('T6 fm.wp001a repo-scan (filename regex incl. real root file)');
{
    const html = '<html>... <a href="/edterbak/HeishaMoNR/blob/main/flows%20(26.5.1%20stable).json">flows (26.5.1 stable).json</a> ... flows (26.4.1 stable).json ...</html>';
    const c = makeCtx(); c.stores.default.WPU = { currentVersion: '26.4.1' };
    const out = c.run('fm.wp001a', { statusCode: 200, payload: html });
    ok(out[1].payload === '26.5.1 (update!)', 'highest stable picked', out[1].payload);
    ok(c.stores.default.WPU.latest.flowUrl === 'https://raw.githubusercontent.com/edterbak/HeishaMoNR/main/flows%20(26.5.1%20stable).json', 'raw URL pinned+encoded', c.stores.default.WPU.latest.flowUrl);
    const c2 = makeCtx(); c2.stores.default.WPU = { currentVersion: 'unknown' };
    const out2 = c2.run('fm.wp001a', { statusCode: 200, payload: html });
    ok(out2[2] && /unknown/.test(out2[2].payload) && out2[1].payload === '26.5.1', 'unknown cur -> honest scan message');
  // v0.3.1 one-tap through the repo-scan fallback (fm.wp0019 forwards the phase)
  const c3 = makeCtx(); c3.stores.default.WPU = { currentVersion: '26.4.1' };
  const out3 = c3.run('fm.wp001a', { statusCode: 200, payload: html, _phase: 'apply', _base: 'http://127.0.0.1:1880' });
  ok(out3[3] && out3[3]._phase === 'apply' && out3[3].url.startsWith('https://raw.githubusercontent.com/edterbak/HeishaMoNR/main/flows%20(26.5.1%20stable).json') && /\?cb=\d+$/.test(out3[3].url), 'apply + repo-scan -> download on out4 (one tap through the fallback)', out3[3] && out3[3].url);
  const c4 = makeCtx(); c4.stores.default.WPU = { currentVersion: '26.4.1' };
  const out4 = c4.run('fm.wp001a', { statusCode: 200, payload: html, _phase: 'check' });
  ok(out4[3] === null, 'check + repo-scan never downloads');
  // v0.5.7: same-version apply through the repo scan is a re-apply too
  const c3s = makeCtx(); c3s.stores.default.WPU = { currentVersion: '26.5.1' };
  const out3s = c3s.run('fm.wp001a', { statusCode: 200, payload: html, _phase: 'apply', _base: 'http://127.0.0.1:1880' });
  ok(out3s[3] && out3s[3]._phase === 'apply' && out3s[3].url.startsWith('https://raw.githubusercontent.com/edterbak/HeishaMoNR/main/flows%20(26.5.1%20stable).json') && /\?cb=\d+$/.test(out3s[3].url), 'v0.5.7: apply + repo-scan + same version -> re-apply download on out4', out3s[3] && out3s[3].url);
  ok(out3s[2] && out3s[2].payload === 'Already on 26.5.1 - re-applying from GitHub anyway (one tap, via repo scan; the deploy report follows).', 'v0.5.7: repo-scan re-apply toast names the scan', out3s[2] && out3s[2].payload);
  const c4s = makeCtx(); c4s.stores.default.WPU = { currentVersion: '26.5.1' };
  const out4s = c4s.run('fm.wp001a', { statusCode: 200, payload: html, _phase: 'check' });
  ok(out4s[3] === null && out4s[2] && out4s[2].payload === 'Up to date (26.5.1).', 'check + repo-scan + same version stays read-only');
}

// ---------------- T10: download integrity ----------------
section('T7 fm.wp0021 changelog-integrity on the synthetic 26.5.1 download');
{
    const c = makeCtx();
    c.stores.default.WPU = { latest: { version: '26.5.1', flowUrl: 'x', checkedAt: Date.now() } };
    c.stores.memory.WPU_token = 'tok';
    const out = c.run('fm.wp0021', { statusCode: 200, payload: newPkg2651, url: 'https://raw.../flows%20(26.5.1%20stable).json' });
    ok(Array.isArray(c.stores.memory.WPU_newFlows) && c.stores.memory.WPU_newFlows.length === PKG_N, 'newFlows (all ' + PKG_N + ' package nodes) in memory');
    ok(out[0].url === 'http://127.0.0.1:1880/nodes' && out[0].headers.Accept === 'application/json' && out[0].headers.Authorization === 'Bearer tok', 'GET /nodes with Accept+Bearer, loopback', out[0].url);
    const c2 = makeCtx();
    c2.stores.default.WPU = { latest: { version: '26.6.0', flowUrl: 'x', checkedAt: Date.now() } };
    const out2 = c2.run('fm.wp0021', { statusCode: 200, payload: newPkg2651, url: 'u' });
    ok(out2[1] && /verification failed/.test(out2[1].payload) && /26\.5\.1/.test(out2[1].payload), 'version mismatch refused (download says 26.5.1, expected 26.6.0)');
}

// ---------------- T11: the merge core ----------------
section('T8 fm.wp0030 id-stable merge, synthetic 26.5.1 local+package, fm tab present');
{
    const c = makeCtx();
    const local = makeLocal();
    c.stores.default.WPU = { rev: 'rev123', apiV2: true, latest: { version: '26.5.1', flowUrl: 'https://raw.githubusercontent.com/edterbak/HeishaMoNR/main/flows%20(26.5.1%20stable).json', checkedAt: Date.now() } };
    c.stores.default.WPU_cfg = { adminBase: 'http://evil.example:8080' }; // must be ignored
    c.stores.memory.WPU_localFlows = local;
    c.stores.memory.WPU_newFlows = newPkg2651;
    c.stores.memory.WPU_token = 'tok123';
    const out = c.run('fm.wp0030', { statusCode: 200, payload: paletteOf(newPkg2651) });
    ok(out[1] === null, 'no error output');
    const post = out[0];
    ok(post.url === 'http://127.0.0.1:1880/flows', 'POST to LOOPBACK despite evil cfg.adminBase', post.url);
    ok(post.method === 'POST' && post.headers['Node-RED-Deployment-Type'] === 'full' && post.headers['Node-RED-API-Version'] === 'v2' && post.headers.Authorization === 'Bearer tok123', 'POST headers v2+full+Bearer');
    const flows = post.payload.flows;
    ok(post.payload.rev === 'rev123', 'rev included (optimistic concurrency)');
    const ids = flows.map(n => n.id);
    ok(new Set(ids).size === ids.length, 'NO duplicate ids after merge', ids.length);
    const newIds = new Set(newPkg2651.map(n => n.id));
    ok([...newIds].every(id => ids.includes(id)), 'ALL ' + PKG_N + ' package nodes delivered by id');
    const broker = flows.find(n => n.id === '92e5b2c.00a8b5');
    ok(broker && broker.type === 'mqtt-broker' && broker.broker === '192.168.1.50', 'LOCAL broker config wins (192.168.1.50, not x.x.x.x)', broker && broker.broker);
    ok(flows.some(n => n.id === 'mytab1') && flows.some(n => n.id === 'mynode1'), 'personal tab + node preserved');
    ok(flows.some(n => n.id === 'fm.tab.0001') && flows.some(n => n.id === 'fm.wp0030'), 'the flow manager tab itself preserved (not in package)');
    const gc = flows.find(n => n.type === 'global-config');
    ok(gc && gc.env.some(e => e.name === 'MIJN_VAR'), 'local global-config env merged (MIJN_VAR survives)');
    ok(out[2] && /wp-preupdate-flows-/.test(out[2].filename), 'pre-update snapshot emitted', out[2] && out[2].filename);
    const ms = post._mergeStats;
    ok(ms && typeof ms.added === 'number', 'merge stats present on POST msg', ms);
    ok(ms.added === 0, 'stats: local is already 26.5.1 -> 0 new', ms.added);
    ok(ms.updated >= 1 && ms.updated <= 3, 'stats: locally reconfigured nodes counted as updated (broker, global-config env)', ms.updated);
    ok(ms.removed === 0, 'stats: nothing removed in id-stable scenario', ms.removed);
    ok(ms.added + ms.updated + ms.unchanged === PKG_N, 'stats: new+updated+unchanged == package size', ms.added + ms.updated + ms.unchanged);
    ok(Array.isArray(post._newNames) && post._newNames.length === 0, 'newNames empty when nothing new', post._newNames);
    console.log('  info: merged flows =', flows.length, 'nodes (local had', local.length + ', package', PKG_N + ')');
}

section('T9 fm.wp0030 palette pre-flight refusal');
{
    const c = makeCtx();
    c.stores.default.WPU = { rev: 'r', apiV2: true };
    c.stores.memory.WPU_localFlows = makeLocal();
    c.stores.memory.WPU_newFlows = newPkg2651;
    const pal = paletteOf(newPkg2651); pal[0].nodes = pal[0].nodes.filter(n => n.type !== 'mqtt in');
    const out = c.run('fm.wp0030', { statusCode: 200, payload: pal });
    ok(out[0] === null && out[1] && /mqtt in/.test(out[1].payload), 'missing palette type refuses BEFORE POST', out[1] && out[1].payload);
}

section('T10 fm.wp0030 full id-REBUILD (fresh ids, same labels, placeholder broker)');
{
    const c = makeCtx();
    const local = makeLocal();
    // rebuilt package: all-new ids, same tab labels, placeholder broker x.x.x.x
    const rebuilt = JSON.parse(JSON.stringify(newPkg2651)).map((n, i) => { const m = JSON.parse(JSON.stringify(n)); m.id = 'rebuilt' + i; if (m.z) m.z = 'rebuilt' + (parseInt(String(m.z).replace('rebuilt', ''), 10) || 0); return m; });
    // fix z refs properly
    const idMap = {}; newPkg2651.forEach((n, i) => idMap[n.id] = 'rebuilt' + i);
    for (const n of rebuilt) { if (n.z && idMap[n.z]) n.z = idMap[n.z]; if (n.broker && idMap[n.broker]) n.broker = idMap[n.broker]; if (n.wires) n.wires = n.wires.map(w => w.map(t => idMap[t] || t)); if (n.tab) n.tab = idMap[n.tab] || n.tab; }
    c.stores.default.WPU = { rev: 'r', apiV2: true };
    c.stores.memory.WPU_localFlows = local;
    c.stores.memory.WPU_newFlows = rebuilt;
    const out = c.run('fm.wp0030', { statusCode: 200, payload: paletteOf(rebuilt) });
    ok(out[1] === null, 'no error on rebuild', out[1] && out[1].payload);
    const flows = out[0].payload.flows;
    const ids = flows.map(n => n.id);
    ok(new Set(ids).size === ids.length, 'no duplicate ids after rebuild-merge');
    const oldTabIds = new Set(local.filter(n => n.type === 'tab' && /^(WP |GUI_)/.test(n.label || '') && !/^WP (Personal|Update)$/.test(n.label)).map(n => n.id));
    ok(oldTabIds.size > 0 && ![...oldTabIds].some(id => ids.includes(id)), 'old package tabs cleaned up by label net', [...oldTabIds].slice(0, 3));
    ok(ids.includes('mytab1') && ids.includes('fm.tab.0001'), 'personal tab + flow manager tab survive rebuild');
    const broker = flows.find(n => n.type === 'mqtt-broker');
    ok(broker && broker.id === '92e5b2c.00a8b5' && broker.broker === '192.168.1.50', 'live local broker kept');
    const mqttIn = rebuilt.find(n => n.type === 'mqtt in');
    const mergedMqtt = flows.find(n => n.id === mqttIn.id);
    ok(mergedMqtt && mergedMqtt.broker === '92e5b2c.00a8b5', 'placeholder broker refs rewritten to live broker', mergedMqtt && mergedMqtt.broker);
    ok(out[0]._orphanUiTabs.length > 0, 'orphan ui_tabs reported (not silently deleted)', out[0]._orphanUiTabs.length);
    ok(!out[0]._suspectTabs.includes('WP Update'), 'a live WP Update tab would never be flagged as suspect');
}

section('T11 fm.wp0031 deploy result incl. 409');
{
    const c = makeCtx();
    let out = c.run('fm.wp0031', { statusCode: 200, _newCount: PKG_N + 30 });
    ok(/succeeded/.test(out.payload), '200 -> success message');
    out = c.run('fm.wp0031', { statusCode: 200, _mergeStats: { added: 15, updated: 81, removed: 1, unchanged: 3451 }, _newNames: ['Get flows', 'Update flow'] });
    ok(/15 new node/.test(out.payload) && /Get flows/.test(out.payload), 'stats toast: new count + names');
    ok(/81 updated/.test(out.payload) && /1 removed/.test(out.payload) && /3451 unchanged/.test(out.payload), 'stats toast: updated/removed/unchanged counts');
    out = c.run('fm.wp0031', { statusCode: 409 });
    ok(/409/.test(out.payload), '409 rev conflict -> clear message');
}

// ---------------- T12-T14: backup + private download token ----------------
section('T12 fm.wp0020 backup dump (WPU_ excluded, token in memory)');
{
    const c = makeCtx();
    c.global.set('F_RTC', { mode: 'auto' });
    c.global.set('TOP1', [1, 2, 3]);
    c.global.set('WPU_BACKUP', { stale: true });
    c.stores.default.WPU = { currentVersion: '26.5.1' };
    c.stores.default.WPU_cfg = {};
    const out = c.run('fm.wp0020', { payload: '', topic: '' });
    const dump = JSON.parse(out[0].payload);
    ok(dump.globalContext.F_RTC && dump.globalContext.TOP1, 'settings + history included');
    ok(!('WPU_BACKUP' in dump.globalContext), 'WPU_ keys excluded (no self-nesting)');
    ok(/wp-backup-\d{4}-/.test(out[0].filename) && /wp-backup-latest\.json$/.test(out[1].filename), 'archive + latest filenames kept (restore-helper.json compatibility)', [out[0].filename, out[1].filename]);
    ok(typeof c.stores.memory.WPU_dlToken === 'string' && c.stores.memory.WPU_dlToken.startsWith('wp'), 'download token in MEMORY');
    ok(!c.stores.default.WPU.downloadToken, 'NO download token in persisted store');
    ok(c.gstores.memory.WPU_BACKUP && c.gstores.default.WPU_BACKUP && c.gstores.default.WPU_BACKUP.stale === true, 'WPU_BACKUP dump in memory; persisted store untouched');
    // fm.wp0026: private link, _client preserved, relative path
    const msg = { filename: out[0].filename, _client: { socketid: 'sock1' } };
    const out2 = c.run('fm.wp0026', msg);
    ok(out2._client && out2._client.socketid === 'sock1', '_client preserved for private toast');
    ok(out2.payload.includes('/fmwp/backup?token=' + c.stores.memory.WPU_dlToken), 'relative token link present on the /fmwp/ endpoint');
    ok(out2.payload.includes('<a href="/fmwp/backup?token=' + c.stores.memory.WPU_dlToken + '"'), 'clickable anchor in toast (DB1 escapes non-raw text)');
    ok(out2.payload.includes('Download the backup</a>'), 'anchor label present');
    ok(out2.timeout === 60, 'backup download toast stays open 60 seconds via msg.timeout');
    const t76 = tab.find(n => n.id === 'fm.wp0076');
    ok(t76 && t76.raw === true, 'private toast is raw:true so the anchor renders');
    ok(t76.displayTime === '', 'private toast node displayTime is EMPTY so msg.timeout wins', t76.displayTime);
    // fm.wp0028 endpoint
    let r = c.run('fm.wp0028', { req: { query: { token: 'wrong' } } });
    ok(r.statusCode === 403, 'wrong token -> 403');
    r = c.run('fm.wp0028', { req: { query: {} } });
    ok(r.statusCode === 403, 'missing token -> 403');
    r = c.run('fm.wp0028', { req: { query: { token: c.stores.memory.WPU_dlToken } } });
    ok(r.statusCode === undefined || r.statusCode === 200, 'correct token -> 200');
    ok(r.headers['Content-Disposition'].includes('attachment'), 'attachment disposition');
    ok(JSON.parse(r.payload).globalContext.F_RTC, 'served backup contains settings');
    const c2 = makeCtx();
    r = c2.run('fm.wp0028', { req: { query: { token: 'x' } } });
    ok(r.statusCode === 404, 'no backup -> 404');
    // expired token (25h)
    c.stores.memory.WPU_dlTokenTime = Date.now() - 25 * 3600 * 1000;
    r = c.run('fm.wp0028', { req: { query: { token: c.stores.memory.WPU_dlToken } } });
    ok(r.statusCode === 403, 'expired (>24h) token -> 403');
}

// ---------------- T15-T17: config save / boot / restore ----------------
section('T13 fm.wp0011 config: pass->memory only, token invalidated');
{
    const c = makeCtx();
    c.stores.memory.WPU_token = 'tok'; c.stores.memory.WPU_tokenTime = 1;
    c.run('fm.wp0011', { topic: 'pass', payload: 'pw123' });
    ok(c.stores.memory.WPU_pass === 'pw123', 'pass in MEMORY');
    ok(!c.stores.default.WPU_cfg || !('pass' in c.stores.default.WPU_cfg), 'pass NOT in persisted cfg');
    ok(!c.stores.memory.WPU_token, 'token cleared on pass change');
    c.run('fm.wp0011', { topic: 'user', payload: 'bob' });
    ok(c.stores.default.WPU_cfg.user === 'bob', 'user persisted (non-secret)');
    c.run('fm.wp0011', { topic: 'backupDir', payload: '/data/' });
    ok(c.stores.default.WPU_cfg.backupDir === '/data', 'backupDir slash-stripped');
    c.run('fm.wp0011', { topic: 'adminBase', payload: 'http://evil.example' });
    ok(!('adminBase' in c.stores.default.WPU_cfg), 'adminBase topic ignored (field removed)');
}
section('T14 fm.wp000b boot: no password echo, no URL field');
{
    const c = makeCtx();
    c.stores.default.WPU_cfg = { user: 'bob', backupDir: '/data' };
    c.stores.memory.WPU_pass = 'supergeheim';
    const out = c.run('fm.wp000b', {});
    ok(out.length === 2, '2 outputs');
    ok(out[0].topic === 'user' && out[1].topic === 'backupDir', 'user + backupDir only');
    ok(!JSON.stringify(out).includes('supergeheim') && !out.some(o => o.topic === 'pass' || o.topic === 'adminBase'), 'password NEVER sent to dashboard');
}
section('T15 restore chain: inspect + snapshot-gated apply');
{
    const c = makeCtx();
    let out = c.run('fm.wp0052', { payload: 'not json' });
    ok(out[1] && /No valid backup/.test(out[1].payload), 'corrupt backup -> error');
    out = c.run('fm.wp0052', { payload: JSON.stringify({ meta: { generated: '2026-11-21T10:00:00Z', flowVersion: '26.5.1' }, globalContext: { F_RTC: { mode: 'heat' } } }) });
    ok(out[0] && /Confirm restore/.test(out[0].payload) && c.stores.default.WPU_restore.backup.globalContext.F_RTC, 'valid backup -> confirm + staged');
    // apply WITHOUT snapshot confirmation -> refuse
    out = c.run('fm.wp0055', { payload: 'x' });
    ok(out[1] && /stopped/.test(out[1].payload), 'no snapshot confirmation -> REFUSED');
    // apply WITH confirmation -> restores
    out = c.run('fm.wp0055', { filename: '/data/wp-prerestore-snapshot-2026-11-21T10-00-00.json' });
    ok(out[0] && /Restored: 1/.test(out[0].payload), 'with snapshot filename -> applied');
    ok(c.global.get('F_RTC').mode === 'heat', 'global context restored');
    ok(c.stores.default.WPU_restore === null || c.stores.default.WPU_restore === undefined, 'pending cleared');
}

// ---------------- T16: flow-download button ----------------
section('T16 flow-download: phase, dump+token, private link, endpoint');
{
    // fm.wp0010 routes topic 'flowdl' to a fresh GET /flows on loopback
    const c = makeCtx();
    c.stores.default.WPU_cfg = { adminBase: 'http://evil.example:8080' };
    const o = c.run('fm.wp0010', { topic: 'flowdl', payload: '' });
    ok(o[0].url === 'http://127.0.0.1:1880/flows' && o[0]._phase === 'flowdl', 'flowdl -> GET /flows on loopback with _phase', o[0].url + ' ' + o[0]._phase);
    // fm.wp0015 in flowdl phase -> 4th output, no version.json/apply
    const local = makeLocal();
    const o2 = c.run('fm.wp0015', { statusCode: 200, payload: { flows: local, rev: 'rev9' }, _phase: 'flowdl', _base: 'http://127.0.0.1:1880' });
    ok(o2[0] === null && o2[1] === null && o2[2] === null && o2[3] && o2[3]._phase === 'flowdl', 'fm.wp0015 flowdl -> out4 only');
    ok(Array.isArray(c.stores.memory.WPU_localFlows), 'flows cached in memory for the dump');
    // fm.wp0081: dump + token in memory, private link with socketid passthrough
    const o3 = c.run('fm.wp0081', { socketid: 'sock99', _client: { socketid: 'sock99' } });
    ok(o3[1] === null, 'no error');
    ok(c.stores.memory.WPU_flowDump && c.stores.memory.WPU_flowDump.meta.nodeCount === local.length && Array.isArray(c.stores.memory.WPU_flowDump.flows), 'flow dump in MEMORY store with meta');
    ok(typeof c.stores.memory.WPU_flowDlToken === 'string' && c.stores.memory.WPU_flowDlToken.startsWith('fl'), 'flow token in memory');
    ok(!c.stores.default.WPU_flowDump && !c.stores.default.WPU_flowDlToken, 'nothing flow-related in persisted store');
    ok(o3[0].socketid === 'sock99' && !!o3[0]._client, 'socketid + _client forwarded (DB1 private toast)');
    ok(o3[0].payload.includes('/fmwp/flows?token=' + c.stores.memory.WPU_flowDlToken), 'relative token link in private message');
    ok(o3[0].payload.includes('<a href="/fmwp/flows?token=' + c.stores.memory.WPU_flowDlToken + '"'), 'flows toast has a clickable anchor (DB1 escapes non-raw text)');
    ok(o3[0].timeout === 60, 'flows download toast stays open 60 seconds via msg.timeout');
    // fm.wp0081 without cached flows -> error hub
    const c2 = makeCtx();
    const o3b = c2.run('fm.wp0081', {});
    ok(o3b[0] === null && o3b[1] && /error/.test(o3b[1].topic), 'no cached flows -> error output');
    // fm.wp0084 endpoint: 404 / 403 / 403-expired / 200
    let r = c2.run('fm.wp0084', { req: { query: {} } });
    ok(r.statusCode === 404, 'no dump -> 404');
    r = c.run('fm.wp0084', { req: { query: { token: 'wrong' } } });
    ok(r.statusCode === 403, 'wrong token -> 403');
    r = c.run('fm.wp0084', { req: { query: {} } });
    ok(r.statusCode === 403, 'missing token -> 403');
    c.stores.memory.WPU_flowDlTokenTime = Date.now() - 25 * 3600 * 1000;
    r = c.run('fm.wp0084', { req: { query: { token: c.stores.memory.WPU_flowDlToken } } });
    ok(r.statusCode === 403, 'expired (>24h) token -> 403');
    c.stores.memory.WPU_flowDlTokenTime = Date.now();
    r = c.run('fm.wp0084', { req: { query: { token: c.stores.memory.WPU_flowDlToken } } });
    ok(!r.statusCode || r.statusCode === 200, 'valid token -> 200');
    ok(r.headers['Content-Disposition'].includes('attachment') && r.headers['Content-Disposition'].includes('flows-'), 'attachment disposition');
    const served = JSON.parse(r.payload);
    ok(served.meta.nodeCount === local.length && served.flows.length === local.length, 'served dump contains all flows');
    ok(!r.payload.includes(c.stores.memory.WPU_flowDlToken), 'token VALUE not inside the served payload');
}

section('T17 link-node hygiene (editor-symmetric exports)');
{
    const all = Array.isArray(tab) ? tab : tab.nodes;
    const byId = Object.fromEntries(all.map(n => [n.id, n]));
    const asym = [];
    for (const n of all) {
        if (n.type === 'link out') {
            if (!Array.isArray(n.wires) || n.wires.length !== 0) asym.push('wires ' + n.id);
            for (const t of n.links || []) {
                const tin = byId[t];
                if (!tin || tin.type !== 'link in' || !(tin.links || []).includes(n.id)) asym.push('out->in ' + n.id + '->' + t);
            }
        } else if (n.type === 'link in') {
            for (const t of n.links || []) {
                const tout = byId[t];
                if (!tout || tout.type !== 'link out' || !(tout.links || []).includes(n.id)) asym.push('in->out ' + n.id + '->' + t);
            }
        }
    }
    ok(asym.length === 0, 'every link out/in pair is editor-symmetric + wires:[] (so editor imports and re-deploys keep the link)', asym);
}

section('T19 network-catch hygiene (feedback on network errors)');
{
    const all = Array.isArray(tab) ? tab : tab.nodes;
    const httpNodes = all.filter(n => n.type === 'http request' && String(n.id).startsWith('fm.wp')).map(n => n.id);
    const catch59 = all.find(n => n.id === 'fm.wp0059');
    ok(catch59 && Array.isArray(catch59.scope), 'catch fm.wp0059 exists with an explicit scope');
    const uncaught = httpNodes.filter(id => !(catch59.scope || []).includes(id));
    ok(uncaught.length === 0, 'every http request node is in catch fm.wp0059 scope (network errors produce a readable toast, never silence)', uncaught);
    const catch56 = all.find(n => n.id === 'fm.wp0056');
    const fileNodes = all.filter(n => n.type === 'file' || n.type === 'file in').map(n => n.id);
    const uncaughtFiles = fileNodes.filter(id => !(catch56.scope || []).includes(id));
    ok(uncaughtFiles.length === 0, 'every file node is in catch fm.wp0056 scope', uncaughtFiles);
}

section('T20 deploy log hygiene (every deploy outcome leaves an audit trail)');
{
    const c = makeCtx();
    c.run('fm.wp0031', { statusCode: 200, payload: {} });
    ok(c.nodeLogs.some(l => l[0] === 'log' && /deploy OK/.test(l[1])), 'successful deploy logs an OK line (the success toast may be lost when the flow replaces itself)');
    ok(!c.nodeLogs.some(l => l[0] === 'warn'), 'success produces no warn');
    const o409 = c.run('fm.wp0031', { statusCode: 409, payload: { error: 'version mismatch' } });
    ok(o409.topic === 'Flow manager error' && c.nodeLogs.some(l => l[0] === 'warn' && /409/.test(l[1]) && /version mismatch/.test(l[1])), '409 rev conflict warns with the response body + error toast');
    const o500 = c.run('fm.wp0031', { statusCode: 500, payload: 'boom' });
    ok(o500.topic === 'Flow manager error' && c.nodeLogs.some(l => l[0] === 'warn' && /500/.test(l[1]) && /boom/.test(l[1])), 'generic deploy failure warns with status + body');
}

// ---------------- T28-adapted: cluster consistency ----------------
section('T28 http timeouts, toast naming (cluster consistency)');
{
    const https = tab.filter(n => n.type === 'http request' && String(n.id).startsWith('fm.wp'));
    ok(https.length === 7 && https.every(n => Number(n.timeout) === 60), 'all seven cluster http nodes carry a 60s timeout', https.map(n => n.id + ':' + n.timeout).join(','));
    const t35 = tab.find(n => n.id === 'fm.wp0035');
    const t76 = tab.find(n => n.id === 'fm.wp0076');
    ok(t35 && t35.name === 'Toast' && t76 && t76.name === 'Toast (this client)', 'toast nodes named Toast / Toast (this client)', [t35 && t35.name, t76 && t76.name]);
    ok(t76.displayTime === '' && t35.displayTime !== '', 'private toast keeps displayTime empty (msg.timeout wins) and the shared toast stays at its default', [t35 && t35.displayTime, t76 && t76.displayTime]);
}

// ---------------- T29: local enabled/disabled state of package tabs survives the merge ----------------
section('T29 a locally disabled package tab (GUI_02) is no longer re-enabled by an update');
{
    const pkg = [
        { id: 'p.tab.1', type: 'tab', label: 'WP Dash', disabled: false, info: '' },
        { id: 'p.tab.2', type: 'tab', label: 'GUI_02', disabled: false, info: '' },
        { id: 'p.n1', type: 'inject', z: 'p.tab.1', name: 'n1', wires: [[]], x: 100, y: 100 },
        { id: 'p.n2', type: 'inject', z: 'p.tab.2', name: 'n2', wires: [[]], x: 100, y: 100 }
    ];
    const local = [
        { id: 'p.tab.1', type: 'tab', label: 'WP Dash', disabled: false, info: '' },
        { id: 'p.tab.2', type: 'tab', label: 'GUI_02', disabled: true, info: '' },
        { id: 'p.n1', type: 'inject', z: 'p.tab.1', name: 'n1', wires: [[]], x: 100, y: 100 },
        { id: 'p.n2', type: 'inject', z: 'p.tab.2', name: 'n2 local edit', wires: [[]], x: 100, y: 100 }
    ];
    const c = makeCtx();
    c.stores.default.WPU = { rev: 'r', apiV2: true };
    c.stores.memory.WPU_localFlows = local;
    c.stores.memory.WPU_newFlows = pkg;
    const out = c.run('fm.wp0030', { statusCode: 200, payload: paletteOf(pkg) });
    ok(out[1] === null, 'id-stable merge with disabled tab succeeds', out[1] && out[1].payload);
    const flows = out[0].payload.flows;
    const g2 = flows.find(n => n.id === 'p.tab.2');
    ok(g2 && g2.disabled === true, 'locally disabled GUI_02 STAYS disabled (the package version would re-enable it on every update)', g2 && g2.disabled);
    const g1 = flows.find(n => n.id === 'p.tab.1');
    ok(g1 && g1.disabled === false, 'a tab the user left enabled stays enabled', g1 && g1.disabled);
    ok(flows.find(n => n.id === 'p.n2').name === 'n2', 'package node content still replaces local edits (only the disabled flag is carried over)', flows.find(n => n.id === 'p.n2').name);

    // brand-new package tab (no local counterpart): the package state applies, no phantom disabled
    const pkg2 = JSON.parse(JSON.stringify(pkg));
    pkg2.push({ id: 'p.tab.3', type: 'tab', label: 'GUI_03', disabled: true, info: '' });
    pkg2.push({ id: 'p.n3', type: 'inject', z: 'p.tab.3', name: 'n3', wires: [[]], x: 100, y: 100 });
    const c2 = makeCtx();
    c2.stores.default.WPU = { rev: 'r', apiV2: true };
    c2.stores.memory.WPU_localFlows = local;
    c2.stores.memory.WPU_newFlows = pkg2;
    const out2 = c2.run('fm.wp0030', { statusCode: 200, payload: paletteOf(pkg2) });
    ok(out2[1] === null, 'merge with a new package tab succeeds', out2[1] && out2[1].payload);
    const g3 = out2[0].payload.flows.find(n => n.id === 'p.tab.3');
    ok(g3 && g3.disabled === true, 'a brand-new package tab keeps its own package state (disabled applies, e.g. Ed shipping a tab off)', g3 && g3.disabled);

    // one-directional rule: a locally ENABLED tab does not override a package-disabled tab
    const pkg3 = JSON.parse(JSON.stringify(pkg));
    pkg3.find(n => n.id === 'p.tab.2').disabled = true; // package wants GUI_02 off
    const local2 = JSON.parse(JSON.stringify(local));
    local2.find(n => n.id === 'p.tab.2').disabled = false; // user never disabled it locally
    const c3 = makeCtx();
    c3.stores.default.WPU = { rev: 'r', apiV2: true };
    c3.stores.memory.WPU_localFlows = local2;
    c3.stores.memory.WPU_newFlows = pkg3;
    const out3 = c3.run('fm.wp0030', { statusCode: 200, payload: paletteOf(pkg3) });
    ok(out3[1] === null, 'merge with a package-disabled tab succeeds', out3[1] && out3[1].payload);
    const g2b = out3[0].payload.flows.find(n => n.id === 'p.tab.2');
    ok(g2b && g2b.disabled === true, 'one-directional: only a local DISABLED is preserved; Ed can still ship a tab disabled (local enabled default does not override)', g2b && g2b.disabled);
}

// ---------------- P1: port-specific hygiene ----------------
section('P1 port hygiene: renames complete, no old-repo or old-endpoint leaks');
{
    const wp = tab.filter(n => String(n.id).startsWith('fm.wp'));
    const allFuncs = wp.map(n => String(n.func || '')).join('\n');
    ok(!allFuncs.includes('WPU_ADMIN_'), 'no WPU_ADMIN_ env keys left (renamed to FM_ADMIN_*)');
    ok(!allFuncs.includes('/wpupdate/'), 'no /wpupdate/ endpoints left (renamed to /fmwp/*)');
    ok(!allFuncs.includes('HeishamonNR-update-tab'), 'no self-update repo URLs left (the fm [Update manager] owns those)');
    ok(wp.filter(n => n.z === 'fm.tab.0001').length === wp.length, 'every cluster node sits on the manager tab');
    ok(wp.every(n => n.id.startsWith('fm.wp')), 'the id scheme keeps the fm.* self-update gate happy (one-press install from v0.2.2)');
    const envUser = allFuncs.includes('FM_ADMIN_USER') && allFuncs.includes('FM_ADMIN_PASS') && allFuncs.includes('FM_ADMIN_BASE');
    ok(envUser, 'FM_ADMIN_* env convention used');
    const n19 = tab.find(n => n.id === 'fm.wp0019'), n1a = tab.find(n => n.id === 'fm.wp001a');
    ok(n19.outputs === 5 && JSON.stringify(n19.wires[4]) === '["fm.wp0018"]', 'fm.wp0019 out5 is wired to the download node (one-tap apply)');
    ok(n1a.outputs === 4 && JSON.stringify(n1a.wires[3]) === '["fm.wp0018"]', 'fm.wp001a out4 is wired to the download node (one-tap repo-scan)');
    ok(!allFuncs.includes('older than one hour') && !allFuncs.includes('Arm it first'), 'no freshness-gate / check-first vocabulary left in the cluster');
}

console.log('\nTOTAL: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
