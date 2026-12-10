#!/usr/bin/env node
// NR-FlowManager test harness - v0.1.2
// Structural checks on flow-manager-tab.json / flows.json / version.json plus
// logic checks on fm.brain and fm.verfn (evaluated with new Function and
// mocked env/context). Run: node test/harness.js
'use strict';
const fs = require('fs');
let pass = 0, failCnt = 0; const fails = [];
function check(cond, msg) { if (cond) { pass++; } else { failCnt++; fails.push(msg); console.log('FAIL: ' + msg); } }
function must(cond, msg) { if (!cond) { console.log('ABORT: ' + msg); process.exit(2); } }

// ---------- helpers ----------
const tabT = fs.readFileSync('flow-manager-tab.json', 'utf8');
const TAB = JSON.parse(tabT);
const flowsT = fs.readFileSync('flows.json', 'utf8');
const REG = JSON.parse(flowsT);
const VER = JSON.parse(fs.readFileSync('version.json', 'utf8'));
const byId = Object.fromEntries(TAB.map(n => [n.id, n]));
const N = id => { must(byId[id] !== undefined, 'missing node ' + id); return byId[id]; };

function mkCtx() {
    const mem = {}, file = {};
    return {
        get: (k, store) => (store === 'file' ? file[k] : mem[k]),
        set: (k, v, store) => { if (store === 'file') file[k] = v; else mem[k] = v; },
        _file: file, _mem: mem
    };
}
const mkEnv = (vars) => ({ get: k => vars[k] });
function mkFn(code) { return new Function('msg', 'env', 'context', 'node', code); }
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64');
const ghEnv = o => JSON.stringify({ name: 'x', content: b64(o), encoding: 'base64' });
const GH = 'https://api.github.com/repos/MikeyMan83/';
const regURL = GH + 'NR-FlowManager/contents/flows.json';
const verURL = r => GH + r + '/contents/version.json';

// ---------- structural: tab ----------
check(JSON.stringify(TAB, null, 2) + '\n' === tabT, 'flow-manager-tab.json is 2-space roundtrip');
check(Array.isArray(TAB) && TAB.length === 15, 'tab has 15 nodes, found ' + TAB.length);
check(new Set(TAB.map(n => n.id)).size === 15, 'all 15 ids unique');
const wireIds = new Set();
TAB.forEach(n => (n.wires || []).forEach(w => w.forEach(x => wireIds.add(x))));
wireIds.forEach(id => check(byId[id] !== undefined, 'wired target exists: ' + id));

const tabNode = TAB.find(n => n.type === 'tab');
must(tabNode, 'tab node exists');
check(tabNode.id === 'fm.tab.0001' && tabNode.label === 'Flow manager', 'tab node id/label');
check(/NR-FlowManager .*v0\.1\.2/.test(tabNode.info), 'tab info carries the v0.1.2 marker');
check(tabNode.info.includes('github.com/MikeyMan83/NR-FlowManager'), 'tab info names the repo');
check(tabNode.info.includes('check-only') || tabNode.info.includes('Check-only'), 'tab info states check-only');

const page = N('fm.page');
check(page.type === 'ui_tab' && page.name === 'Flow manager', 'fm.page is ui_tab Flow manager');
check(page.disabled === false && page.hidden === false, 'fm.page enabled and visible');
const grp = N('fm.grp.flows');
check(grp.type === 'ui_group' && grp.name === 'Flows' && grp.tab === 'fm.page', 'fm.grp.flows shape');
check(grp.order === 1 && grp.width === 12, 'group full-width order 1');
check(!('z' in grp) && !('x' in grp), 'ui_group has no z/x/y (DB1 style)');

TAB.filter(n => n.z === 'fm.tab.0001').forEach(n => {
    check((n.x - 60) % 320 === 0, n.id + ' x on 60+320k grid (x=' + n.x + ')');
    check(n.y % 80 === 0, n.id + ' y on 80 grid (y=' + n.y + ')');
});

// ---------- structural: widgets ----------
const btn = N('fm.btn.check');
check(btn.type === 'ui_button' && btn.label === 'Check all flows', 'button label');
check(btn.group === 'fm.grp.flows' && btn.order === 1 && btn.width === 6 && btn.height === 1, 'button group/order/size');
check(btn.payload === 'check' && btn.payloadType === 'str' && btn.topic === 'fm', 'button payload contract');
check((btn.tooltip || '').length > 60, 'button tooltip explains the check');
check(JSON.stringify(btn.wires) === JSON.stringify([['fm.brain']]), 'button wires -> fm.brain');

const textIds = ['fm.ui.somfy', 'fm.ui.climate', 'fm.ui.bridge', 'fm.ui.wptab'];
const textLabels = ['Somfy update', 'Climate update', 'HA bridge', 'WP update tab'];
textIds.forEach((id, i) => {
    const t = N(id);
    check(t.type === 'ui_text' && t.label === textLabels[i], id + ' ui_text label ' + textLabels[i]);
    check(t.group === 'fm.grp.flows' && t.order === 2 + i && t.width === 12 && t.height === 1, id + ' group/order/width/height');
    check(t.format === '{{msg.payload}}' && t.layout === 'col-left', id + ' format/layout');
});
const st = N('fm.ui.status');
check(st.type === 'ui_text' && st.label === 'Status' && st.order === 6 && st.width === 12 && st.height === 2, 'status text shape');

// ---------- structural: wiring ----------
const brain = N('fm.brain');
check(brain.type === 'function' && brain.outputs === 6, 'brain 6 outputs');
check(JSON.stringify(brain.wires[0]) === JSON.stringify(['fm.http']), 'brain out0 -> fm.http');
for (let i = 0; i < 4; i++) check(JSON.stringify(brain.wires[1 + i]) === JSON.stringify([textIds[i]]), 'brain out' + (1 + i) + ' -> ' + textIds[i]);
check(JSON.stringify(brain.wires[5]) === JSON.stringify(['fm.ui.status', 'fm.toast']), 'brain out5 -> status + toast (dual-wire)');
const http = N('fm.http');
check(http.type === 'http request' && http.method === 'use' && http.ret === 'obj' && http.timeout === 60, 'http node use/obj/60');
check(JSON.stringify(http.wires) === JSON.stringify([['fm.brain']]), 'http -> brain (updater loop)');
const cat = N('fm.catch');
check(cat.type === 'catch' && JSON.stringify(cat.scope) === JSON.stringify(['fm.http']) && cat.uncaught === false, 'catch scoped to fm.http');
check(JSON.stringify(cat.wires) === JSON.stringify([['fm.brain']]), 'catch -> brain');
const toast = N('fm.toast');
check(toast.type === 'ui_toast' && toast.outputs === 0 && toast.wires.length === 0, 'toast is an end node');
const boot = N('fm.boot');
check(boot.type === 'inject' && boot.once === true && JSON.stringify(boot.props) === JSON.stringify([{ p: 'payload' }]), 'boot inject once');
check(JSON.stringify(boot.wires) === JSON.stringify([['fm.verfn']]), 'boot -> verfn');
const verfn = N('fm.verfn');
check(verfn.type === 'function' && verfn.outputs === 5, 'verfn 5 outputs');
for (let i = 0; i < 4; i++) check(JSON.stringify(verfn.wires[i]) === JSON.stringify([textIds[i]]), 'verfn out' + i + ' -> ' + textIds[i]);
check(JSON.stringify(verfn.wires[4]) === JSON.stringify(['fm.ui.status']), 'verfn out4 -> status');
check(!toast.wires.some(w => verfn.wires.some(v => v.includes('fm.toast'))) && !JSON.stringify(verfn.wires).includes('fm.toast'), 'boot restore does NOT toast');

// ---------- structural: safety (read-only) ----------
const bf = brain.func;
check((bf.match(/method:\s*'POST'/g) || []).length === 1, 'exactly one POST in brain (admin token only)');
bf.split('\n').forEach((ln, i) => {
    if (ln.includes("adminBase + '/flows'")) check(ln.includes("method: 'GET'"), 'every /flows call is a GET (line ' + (i + 1) + ')');
});
check(bf.includes("adminBase + '/auth/token'"), 'POST only targets /auth/token');
check(!bf.includes('POST /flows') && !bf.match(/method:\s*'POST'[^}]*\/flows/), 'never POSTs to /flows');
check(bf.includes("'Node-RED-API-Version': 'v2'") && bf.includes("'Accept': 'application/json'"), 'admin GET uses the v2 API headers');
check(!/ghp_|github_pat|Bearer [A-Za-z0-9]{20,}/.test(tabT), 'no embedded tokens in the tab');
check(bf.includes("env.get('FM_ADMIN_BASE')") && bf.includes("http://127.0.0.1:1880"), 'admin base defaults to loopback');

// ---------- structural: registry + version ----------
check(VER.version === '0.1.2', 'version.json is 0.1.2');
check(tabNode.info.includes('v' + VER.version), 'tab info marker matches version.json');
check(JSON.stringify(JSON.parse(flowsT), null, 2) + '\n' === flowsT, 'flows.json roundtrip');
check(typeof REG.comment === 'string' && REG.comment.length > 40, 'registry has an explanatory comment');
check(Array.isArray(REG.flows) && REG.flows.length === 4, 'registry has exactly 4 flows');
const expectRepos = ['MikeyMan83/NR-Somfy', 'MikeyMan83/NR-Climate', 'MikeyMan83/HeishamonNR-ha-bridge', 'MikeyMan83/HeishamonNR-update-tab'];
REG.flows.forEach((f, i) => {
    check(f.repo === expectRepos[i], 'registry[' + i + '] repo pinned: ' + f.repo);
    check(f.name === textLabels[i], 'registry[' + i + '] name matches ui_text order: ' + f.name);
    check(f.marker && f.marker.id && f.marker.kind, 'registry[' + i + '] has a marker');
});
check(JSON.stringify(REG.flows[0].marker) === JSON.stringify({ kind: 'tab-info', id: '743a62898f598be4' }), 'somfy marker');
check(JSON.stringify(REG.flows[1].marker) === JSON.stringify({ kind: 'inject-payload', id: 'clu0002' }), 'climate marker');
check(JSON.stringify(REG.flows[2].marker) === JSON.stringify({ kind: 'tab-info', id: 'habridge.tab.0001' }), 'bridge marker');
check(JSON.stringify(REG.flows[3].marker) === JSON.stringify({ kind: 'tab-field', id: 'wpu-tab-0001', field: 'version', fallback: { kind: 'field-version', id: 'wpu00c2', field: 'payload' } }), 'wp tab marker with deploy-proof fallback');
['tab-info', 'tab-field', 'inject-payload', 'field-version'].forEach(k => check(bf.includes("'" + k + "'"), 'brain implements marker kind ' + k));
check(bf.includes('marker.fallback'), 'brain implements the marker fallback chain');

// ---------- logic: fm.brain ----------
const runBrain = (msg, ctx, envVars) => mkFn(bf)(msg, mkEnv(envVars || {}), ctx, {});
const req = (m) => m && m.method === 'GET' && m.url ? m : null;
const isFail = (r) => r[5] && typeof r[5].payload === 'string' && r[5].payload.startsWith('Check failed:');

// press the button
let ctx = mkCtx();
let r = runBrain({ payload: 'check' }, ctx, {});
check(req(r[0]) && r[0].url === regURL, 'press -> GET registry');
check(r[0].headers['Accept'] === 'application/vnd.github+json', 'GitHub Accept header');
check(r[0].headers['User-Agent'] === 'NR-FlowManager', 'GitHub User-Agent header');
check(r[5].payload === 'Fetching the flow registry...', 'press status message');
check(r[1] === null && r[2] === null && r[3] === null && r[4] === null, 'press leaves flow lines untouched');


// registry failures (a fail clears the state, so re-press before each)
const retryReg = (pl, code) => { runBrain({ payload: 'check' }, ctx, {}); return runBrain({ statusCode: code, payload: pl }, ctx, {}); };
r = retryReg('', 404); check(isFail(r) && r[5].payload.includes('registry HTTP 404'), 'registry 404 -> fail');
r = retryReg('not json', 200); check(isFail(r) && r[5].payload.includes('not valid JSON'), 'registry invalid JSON -> fail');
r = retryReg(ghEnv({ nope: 1 }), 200); check(isFail(r) && r[5].payload.includes('no flows'), 'registry without flows -> fail');
r = retryReg(ghEnv({ flows: [{ name: 'x' }] }), 200); check(isFail(r) && r[5].payload.includes('missing name/repo/marker'), 'registry entry missing marker -> fail');
check(ctx._file.FM_lastCheck && ctx._file.FM_lastCheck.status.startsWith('Check failed:'), 'fail persisted to file store');

// good registry -> first version.json
ctx = mkCtx();
runBrain({ payload: 'check' }, ctx, {});
r = runBrain({ statusCode: 200, payload: ghEnv(REG) }, ctx, {});
check(req(r[0]) && r[0].url === verURL('NR-Somfy'), 'registry ok -> GET somfy version.json');
check(r[5].payload === 'Checking Somfy update (1/4)...', 'per-flow status message');

// per-flow versions, then GET /flows
r = runBrain({ statusCode: 200, payload: ghEnv({ version: '0.7.19' }) }, ctx, {});
check(req(r[0]) && r[0].url === verURL('NR-Climate') && r[5].payload === 'Checking Climate update (2/4)...', 'ver 1 ok -> next flow');
r = runBrain({ statusCode: 200, payload: ghEnv({ version: '0.6.11' }) }, ctx, {});
r = runBrain({ statusCode: 200, payload: ghEnv({ version: '1.5.2' }) }, ctx, {});
check(ctx._mem.st.check.results[1].remote === '0.6.11', 'climate remote recorded');
r = runBrain({ statusCode: 200, payload: ghEnv({ version: '4.12.15' }) }, ctx, {});
check(req(r[0]) && r[0].url === 'http://127.0.0.1:1880/flows', 'after last version -> GET /flows (loopback default)');
check(r[0].headers['Accept'] === 'application/json', '/flows Accept header');
check(r[0].headers['Node-RED-API-Version'] === 'v2', '/flows Node-RED-API-Version v2 header');

// live flows fixtures: somfy up-to-date, climate UPDATE, bridge up-to-date, wp tab absent
const live = [
    { id: '743a62898f598be4', type: 'tab', info: 'NR-Somfy - Somfy Tahoma APIs tab, v0.7.19. Self-update.' },
    { id: 'clu0002', type: 'inject', props: [{ p: 'payload', v: '0.6.10' }] },
    { id: 'habridge.tab.0001', type: 'tab', info: 'HA Bridge v1.5.2 (see version.json / CHANGELOG.md)' },
    { id: '4158a6db1a01f479', type: 'tab', info: 'climate' }
];
r = runBrain({ statusCode: 200, payload: JSON.stringify({ flows: live, rev: 42 }) }, ctx, {});
check(r[1].payload === '0.7.19 · up to date', 'somfy line: up to date');
check(r[2].payload === '0.6.11 · UPDATE AVAILABLE', 'climate line: UPDATE AVAILABLE');
check(r[3].payload === '1.5.2 · up to date', 'bridge line: up to date');
check(r[4].payload === '4.12.15 · not found in live flows', 'wp tab line: not found in live flows');
check(r[5].payload === 'Checked 4 flow(s): 1 update(s) available.', 'status summary (v2 envelope shape)');
check(ctx._file.FM_lastCheck && ctx._file.FM_lastCheck.lines.length === 4, 'report persisted to file store');
check(ctx._mem.st.check === null, 'check state cleared after report');
check(!r[0], 'no further HTTP request after report');

// ---------- logic: ret:'obj' semantics (fm.http parses successful responses) ----------
ctx = mkCtx();
runBrain({ payload: 'check' }, ctx, {});
r = runBrain({ statusCode: 200, payload: JSON.parse(ghEnv(REG)) }, ctx, {});
check(req(r[0]) && r[0].url === verURL('NR-Somfy'), 'ret obj: registry arrives as a parsed object');
r = runBrain({ statusCode: 200, payload: JSON.parse(ghEnv({ version: '0.7.19' })) }, ctx, {});
check(ctx._mem.st.check.results[0].remote === '0.7.19', 'ret obj: version.json envelope arrives parsed');
['0.6.11', '1.5.2', '4.12.15'].forEach(v => runBrain({ statusCode: 200, payload: JSON.parse(ghEnv({ version: v })) }, ctx, {}));
r = runBrain({ statusCode: 200, payload: { flows: live, rev: 9 } }, ctx, {});
check(r[1].payload === '0.7.19 · up to date' && r[2].payload === '0.6.11 · UPDATE AVAILABLE' && r[4].payload === '4.12.15 · not found in live flows', 'ret obj: /flows arrives as the parsed v2 object');
check(r[5].payload === 'Checked 4 flow(s): 1 update(s) available.', 'ret obj: full report from parsed payloads');
ctx = mkCtx();
runBrain({ payload: 'check' }, ctx, {});
runBrain({ statusCode: 200, payload: JSON.parse(ghEnv(REG)) }, ctx, {});
['0.7.19', '0.6.11', '1.5.2', '4.12.15'].forEach(v => runBrain({ statusCode: 200, payload: JSON.parse(ghEnv({ version: v })) }, ctx, {}));
r = runBrain({ statusCode: 200, payload: live }, ctx, {});
check(r[5].payload === 'Checked 4 flow(s): 1 update(s) available.', 'ret obj: legacy /flows arrives as a parsed array');
ctx = mkCtx();
runBrain({ payload: 'check' }, ctx, { FM_ADMIN_USER: 'a', FM_ADMIN_PASS: 'b' });
runBrain({ statusCode: 200, payload: JSON.parse(ghEnv(REG)) }, ctx, { FM_ADMIN_USER: 'a', FM_ADMIN_PASS: 'b' });
['0.7.19', '0.6.11', '1.5.2', '4.12.15'].forEach(v => runBrain({ statusCode: 200, payload: JSON.parse(ghEnv({ version: v })) }, ctx, { FM_ADMIN_USER: 'a', FM_ADMIN_PASS: 'b' }));
r = runBrain({ statusCode: 401 }, ctx, { FM_ADMIN_USER: 'a', FM_ADMIN_PASS: 'b' });
r = runBrain({ statusCode: 200, payload: { access_token: 'tk-obj' } }, ctx, { FM_ADMIN_USER: 'a', FM_ADMIN_PASS: 'b' });
check(r[0].headers['Authorization'] === 'Bearer tk-obj', 'ret obj: parsed token response');
r = runBrain({ statusCode: 200, payload: { flows: live } }, ctx, { FM_ADMIN_USER: 'a', FM_ADMIN_PASS: 'b' });
check(r[5].payload === 'Checked 4 flow(s): 1 update(s) available.', 'ret obj: report after parsed-token auth retry');


// ---------- logic: WP-tab marker fallback chain (editor Deploy strips tab fields) ----------
// primary present: wpu-tab-0001.version wins
ctx = mkCtx();
runBrain({ payload: 'check' }, ctx, {});
runBrain({ statusCode: 200, payload: JSON.parse(ghEnv(REG)) }, ctx, {});
['0.7.19', '0.6.11', '1.5.2', '4.12.15'].forEach(v => runBrain({ statusCode: 200, payload: JSON.parse(ghEnv({ version: v })) }, ctx, {}));
r = runBrain({ statusCode: 200, payload: { flows: live.concat([
    { id: 'wpu-tab-0001', type: 'tab', version: '4.12.15' },
    { id: 'wpu00c2', type: 'inject', payload: 'Running tab version 4.12.14.' }
]) } }, ctx, {});
check(r[4].payload === '4.12.15 · up to date', 'chain: primary tab-field wins over fallback');
// primary stripped by an editor Deploy: fallback reads wpu00c2 payload
ctx = mkCtx();
runBrain({ payload: 'check' }, ctx, {});
runBrain({ statusCode: 200, payload: JSON.parse(ghEnv(REG)) }, ctx, {});
['0.7.19', '0.6.11', '1.5.2', '4.12.15'].forEach(v => runBrain({ statusCode: 200, payload: JSON.parse(ghEnv({ version: v })) }, ctx, {}));
r = runBrain({ statusCode: 200, payload: { flows: live.concat([
    { id: 'wpu-tab-0001', type: 'tab', label: 'WP Update' },
    { id: 'wpu00c2', type: 'inject', payload: 'Running tab version 4.12.14.' }
]) } }, ctx, {});
check(r[4].payload === '4.12.15 · UPDATE AVAILABLE', 'chain: stripped version field -> field-version fallback on boot inject payload');
check(r[5].payload === 'Checked 4 flow(s): 2 update(s) available.', 'chain: summary counts the fallback-installed update');
// fallback node also absent -> not found
ctx = mkCtx();
runBrain({ payload: 'check' }, ctx, {});
runBrain({ statusCode: 200, payload: JSON.parse(ghEnv(REG)) }, ctx, {});
['0.7.19', '0.6.11', '1.5.2', '4.12.15'].forEach(v => runBrain({ statusCode: 200, payload: JSON.parse(ghEnv({ version: v })) }, ctx, {}));
r = runBrain({ statusCode: 200, payload: { flows: live.concat([{ id: 'wpu-tab-0001', type: 'tab', label: 'WP Update' }]) } }, ctx, {});
check(r[4].payload === '4.12.15 · not found in live flows', 'chain: no primary, no fallback -> not found in live flows');
// field-version kind standalone: non-string field -> null
ctx = mkCtx();
runBrain({ payload: 'check' }, ctx, {});
runBrain({ statusCode: 200, payload: JSON.parse(ghEnv(REG)) }, ctx, {});
['0.7.19', '0.6.11', '1.5.2', '4.12.15'].forEach(v => runBrain({ statusCode: 200, payload: JSON.parse(ghEnv({ version: v })) }, ctx, {}));
r = runBrain({ statusCode: 200, payload: { flows: live.concat([{ id: 'wpu-tab-0001', type: 'tab', label: 'WP Update' }, { id: 'wpu00c2', type: 'inject', payload: '' }]) } }, ctx, {});
check(r[4].payload === '4.12.15 · not found in live flows', 'chain: empty fallback payload counts as absent');

// legacy array shape
ctx = mkCtx();
runBrain({ payload: 'check' }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv(REG) }, ctx, {});
['0.7.19', '0.6.11', '1.5.2', '4.12.15'].forEach((v, i) => {
    r = runBrain(i === 1 ? { statusCode: 503 } : { statusCode: 200, payload: ghEnv({ version: v }) }, ctx, {});
});
r = runBrain({ statusCode: 200, payload: JSON.stringify(live) }, ctx, {});
check(r[2].payload === 'check failed (HTTP 503)', 'failed flow line reports the error');
check(r[5].payload === 'Checked 4 flow(s): 0 update(s) available, 1 check(s) failed.', 'summary counts failures');

// installed ahead of remote
ctx = mkCtx();
runBrain({ payload: 'check' }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv(REG) }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv({ version: '0.7.19' }) }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv({ version: '0.6.12' }) }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv({ version: '1.5.2' }) }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv({ version: '4.12.15' }) }, ctx, {});
r = runBrain({ statusCode: 200, payload: JSON.stringify({ flows: [
    { id: '743a62898f598be4', type: 'tab', info: 'v0.7.20 local' },
    { id: 'clu0002', type: 'inject', props: [{ p: 'payload', v: '0.6.12' }] },
    { id: 'habridge.tab.0001', type: 'tab', info: 'HA Bridge v1.5.2 (see version.json)' },
    { id: 'wpu-tab-0001', type: 'tab', version: '4.12.14' }
] }) }, ctx, {});
check(r[1].payload === '0.7.20 (newer than 0.7.19)', 'installed ahead of remote reported');
check(r[3].payload === '1.5.2 · up to date', 'tab-info marker on bridge');
check(r[4].payload === '4.12.15 · UPDATE AVAILABLE', 'tab-field marker: 4.12.15 remote vs 4.12.14 live');

// adminAuth path: 401 without creds
ctx = mkCtx();
runBrain({ payload: 'check' }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv(REG) }, ctx, {});
['0.7.19', '0.6.11', '1.5.2', '4.12.15'].forEach(v => runBrain({ statusCode: 200, payload: ghEnv({ version: v }) }, ctx, {}));
r = runBrain({ statusCode: 401 }, ctx, {});
check(isFail(r) && r[5].payload.includes('FM_ADMIN_USER'), '401 without creds -> fail mentions FM_ADMIN_USER');

// adminAuth path: 401 with creds -> token -> retry
ctx = mkCtx();
runBrain({ payload: 'check' }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv(REG) }, ctx, {});
['0.7.19', '0.6.11', '1.5.2', '4.12.15'].forEach(v => runBrain({ statusCode: 200, payload: ghEnv({ version: v }) }, ctx, {}));
r = runBrain({ statusCode: 401 }, ctx, { FM_ADMIN_USER: 'admin', FM_ADMIN_PASS: 'secret' });
check(r[0].method === 'POST' && r[0].url === 'http://127.0.0.1:1880/auth/token', '401 with creds -> POST /auth/token');
check(JSON.parse(r[0].payload).username === 'admin' && JSON.parse(r[0].payload).grant_type === 'password', 'token request body');
check(r[0].headers['Content-Type'] === 'application/json', 'token request JSON header');
r = runBrain({ statusCode: 200, payload: JSON.stringify({ access_token: 'tk123' }) }, ctx, { FM_ADMIN_USER: 'admin', FM_ADMIN_PASS: 'secret' });
check(req(r[0]) && r[0].url === 'http://127.0.0.1:1880/flows', 'token ok -> retry GET /flows');
check(r[0].headers['Authorization'] === 'Bearer tk123', 'Bearer retry header');
r = runBrain({ statusCode: 200, payload: JSON.stringify({ flows: live }) }, ctx, {});
check(r[5].payload === 'Checked 4 flow(s): 1 update(s) available.', 'report after auth retry');
// token endpoint fails -> fail
ctx = mkCtx();
runBrain({ payload: 'check' }, ctx, { FM_ADMIN_USER: 'a', FM_ADMIN_PASS: 'b' });
runBrain({ statusCode: 200, payload: ghEnv(REG) }, ctx, { FM_ADMIN_USER: 'a', FM_ADMIN_PASS: 'b' });
['0.7.19', '0.6.11', '1.5.2', '4.12.15'].forEach(v => runBrain({ statusCode: 200, payload: ghEnv({ version: v }) }, ctx, { FM_ADMIN_USER: 'a', FM_ADMIN_PASS: 'b' }));
r = runBrain({ statusCode: 401 }, ctx, { FM_ADMIN_USER: 'a', FM_ADMIN_PASS: 'b' });
r = runBrain({ statusCode: 500, payload: 'x' }, ctx, { FM_ADMIN_USER: 'a', FM_ADMIN_PASS: 'b' });
check(isFail(r) && r[5].payload.includes('admin login HTTP 500'), 'token 500 -> fail');
ctx = mkCtx();
runBrain({ payload: 'check' }, ctx, { FM_ADMIN_USER: 'a', FM_ADMIN_PASS: 'b' });
runBrain({ statusCode: 200, payload: ghEnv(REG) }, ctx, { FM_ADMIN_USER: 'a', FM_ADMIN_PASS: 'b' });
['0.7.19', '0.6.11', '1.5.2', '4.12.15'].forEach(v => runBrain({ statusCode: 200, payload: ghEnv({ version: v }) }, ctx, { FM_ADMIN_USER: 'a', FM_ADMIN_PASS: 'b' }));
r = runBrain({ statusCode: 401 }, ctx, { FM_ADMIN_USER: 'a', FM_ADMIN_PASS: 'b' });
r = runBrain({ statusCode: 200, payload: JSON.stringify({ nope: 1 }) }, ctx, { FM_ADMIN_USER: 'a', FM_ADMIN_PASS: 'b' });
check(isFail(r) && r[5].payload.includes('access_token'), 'token response without access_token -> fail');

// non-array live flows
ctx = mkCtx();
runBrain({ payload: 'check' }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv(REG) }, ctx, {});
['0.7.19', '0.6.11', '1.5.2', '4.12.15'].forEach(v => runBrain({ statusCode: 200, payload: ghEnv({ version: v }) }, ctx, {}));
r = runBrain({ statusCode: 200, payload: '{"flows": {}}' }, ctx, {});
check(isFail(r) && r[5].payload.includes('not an array'), 'non-array flows -> fail');

// network error via catch
ctx = mkCtx();
runBrain({ payload: 'check' }, ctx, {});
r = runBrain({ error: { message: 'ECONNREFUSED' } }, ctx, {});
check(isFail(r) && r[5].payload.includes('network error (registry)'), 'catch error -> fail with phase');

// unexpected message with no check state
ctx = mkCtx();
r = runBrain({ statusCode: 200, payload: ghEnv(REG) }, ctx, {});
check(isFail(r) && r[5].payload.includes('no check in progress'), 'response without check state -> fail');

// 5th registry entry -> unshown
ctx = mkCtx();
const reg5 = { flows: REG.flows.concat([{ name: 'Flow manager', repo: 'MikeyMan83/NR-FlowManager', marker: { kind: 'tab-info', id: 'fm.tab.0001' } }]) };
runBrain({ payload: 'check' }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv(reg5) }, ctx, {});
['0.7.19', '0.6.11', '1.5.2', '4.12.15', '0.1.0'].forEach(v => runBrain({ statusCode: 200, payload: ghEnv({ version: v }) }, ctx, {}));
r = runBrain({ statusCode: 200, payload: JSON.stringify({ flows: live.concat([{ id: 'fm.tab.0001', type: 'tab', info: 'Flow manager, v0.1.0' }]) }) }, ctx, {});
check(r[5].payload.includes('not shown: Flow manager: 0.1.0 · up to date'), 'registry beyond MAX_LINES reported in status');

// FM_ADMIN_BASE override
ctx = mkCtx();
runBrain({ payload: 'check' }, ctx, { FM_ADMIN_BASE: 'http://nras:1880' });
runBrain({ statusCode: 200, payload: ghEnv(REG) }, ctx, { FM_ADMIN_BASE: 'http://nras:1880' });
['0.7.19', '0.6.11', '1.5.2', '4.12.15'].forEach(v => runBrain({ statusCode: 200, payload: ghEnv({ version: v }) }, ctx, { FM_ADMIN_BASE: 'http://nras:1880' }));
r = runBrain({ statusCode: 200, payload: JSON.stringify({ flows: live }) }, ctx, { FM_ADMIN_BASE: 'http://nras:1880' });
check(r[5].payload.includes('Checked 4 flow(s)'), 'FM_ADMIN_BASE override works');

// ---------- logic: fm.verfn ----------
const vf = verfn.func;
const runVerfn = (ctx) => mkFn(vf)({ payload: 'boot' }, mkEnv({}), ctx, {});
ctx = mkCtx();
r = runVerfn(ctx);
check(r.length === 5 && r.every(x => x.payload === 'No check run yet.'), 'no last check -> placeholder on all texts');
ctx = mkCtx();
ctx._file.FM_lastCheck = { lines: ['a', 'b', 'c', 'd'], status: 'Checked 4 flow(s): 1 update(s) available.', at: 't' };
r = runVerfn(ctx);
check(r[0].payload === 'a' && r[1].payload === 'b' && r[2].payload === 'c' && r[3].payload === 'd', 'boot restores the 4 lines');
check(r[4].payload === 'Checked 4 flow(s): 1 update(s) available.', 'boot restores the status');
ctx = mkCtx();
ctx._file.FM_lastCheck = { lines: ['a'], status: 'Check failed: registry HTTP 404', at: 't' };
r = runVerfn(ctx);
check(r[0].payload === 'a' && r[1].payload === 'No data.' && r[4].payload.startsWith('Check failed'), 'partial lines -> No data. placeholders');

// ---------- report ----------
console.log('\nNR-FlowManager harness v0.1.2: ' + pass + ' pass, ' + failCnt + ' fail');
if (failCnt) { fails.forEach(f => console.log('  FAIL: ' + f)); process.exit(1); }
