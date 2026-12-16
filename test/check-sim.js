#!/usr/bin/env node
// NR-FlowManager check simulation - v0.5.17
// End-to-end walks against a mocked HTTP layer:
//  A-E: the full [Check all flows] run (registry -> version.json per flow, with
//      the repo-root scan fallback for repos without version.json -> read-only
//      GET /flows -> report), the adminAuth path, the catch path, a failed
//      per-flow fetch, and the HeishaMoNR changelog-node marker.
//  H-I: the repo-scan fallback's failure modes (nothing found / HTTP error).
//  N-O: the WP row state-aware button runs: install when the tab is absent
//      (v0.5.2) and reinstall when it is already at the repo version (v0.5.3).
//  F-G: the Flow manager row self-update run (GET /flows -> version.json ->
//      flow-manager-tab.json -> GET /nodes -> POST /flows -> verdict) and the
//      same-version reinstall (v0.5.5 removed the up-to-date short-circuit).
// All successful responses arrive as PARSED objects, exactly as the fm.http
// node (ret obj) delivers them in the live runtime. Run: node test/check-sim.js
'use strict';
const fs = require('fs');
let pass = 0, failCnt = 0; const fails = [];
function check(cond, msg) { if (cond) { pass++; } else { failCnt++; fails.push(msg); console.log('FAIL: ' + msg); } }
function must(cond, msg) { if (!cond) { console.log('ABORT: ' + msg); process.exit(2); } }

const TAB = JSON.parse(fs.readFileSync('flow-manager-tab.json', 'utf8'));
const REG = JSON.parse(fs.readFileSync('flows.json', 'utf8'));
const brainFn = new Function('msg', 'env', 'context', 'node', 'flow', TAB.find(n => n.id === 'fm.brain').func);

const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64');
const gh = o => JSON.stringify({ name: 'x', content: b64(o), encoding: 'base64' });

function mkCtx() {
    const mem = {}, file = {};            // node context (st)
    const fmem = {}, ffile = {};          // flow context (FM_* markers, 'file' store)
    const ctx = { get: (k, s) => (s === 'file' ? file[k] : mem[k]), set: (k, v, s) => { if (s === 'file') file[k] = v; else mem[k] = v; }, _file: file, _mem: mem };
    ctx.flow = { get: (k, s) => (s === 'file' ? ffile[k] : fmem[k]), set: (k, v, s) => { if (s === 'file') ffile[k] = v; else fmem[k] = v; }, _file: ffile, _mem: fmem };
    return ctx;
}
const mkEnv = (v = {}) => ({ get: k => v[k] });

// live flows fixture: somfy + bridge + manager up to date, climate one behind, WP update tab present at 4.12.15
const live = { flows: [
    { id: '743a62898f598be4', type: 'tab', info: 'NR-Somfy - Somfy Tahoma APIs tab, v0.7.19. Self-update.' },
    { id: 'clu0002', type: 'inject', props: [{ p: 'payload', v: '0.6.10' }] },
    { id: 'habridge.tab.0001', type: 'tab', info: 'HA Bridge v1.5.2 (see version.json / CHANGELOG.md)' },
    { id: 'wpu-tab-0001', type: 'tab', label: 'WP Update', version: '4.12.15' },
    { id: 'fm.tab.0001', type: 'tab', info: 'NR-FlowManager - Flow manager, v0.5.17.' }
], rev: 7 };

// A scripted run: press `payload`, then answer each issued request via `handlers`
// ({ url substring -> {code, payload} | 'ERR' } | a function(msg) -> resp).
function run(ctx, envVars, handlers, payload) {
    const log = [];
    // payload: a button string, or a full msg object (the removal buttons carry a topic)
    let r = brainFn(typeof payload === 'object' && payload !== null ? payload : { payload: payload || 'check' }, mkEnv(envVars), ctx, {}, ctx.flow);
    for (let hop = 0; hop < 30; hop++) {
        if (!r || !r[0]) break;
        const m = r[0];
        check(m.method && m.url, 'hop ' + hop + ' issues a request');
        const key = Object.keys(handlers).find(k => m.url.includes(k));
        must(key !== undefined, 'no handler for ' + m.url);
        log.push({ method: m.method, url: m.url, headers: m.headers || {}, payload: m.payload });
        const h = handlers[key];
        if (h === 'ERR') {
            r = brainFn({ error: { message: 'connect ECONNREFUSED 127.0.0.1:1880' } }, mkEnv(envVars), ctx, {}, ctx.flow);
        } else {
            const resp = typeof h === 'function' ? h(m, log.length) : h;
            r = brainFn({ statusCode: resp.code, payload: resp.payload }, mkEnv(envVars), ctx, {}, ctx.flow);
        }
        if (log.length > 29) { console.log('ABORT: run exceeded 30 hops'); process.exit(2); }
    }
    return { r, log };
}

// ---------- scenario A: happy path, no adminAuth ----------
// Live reality for HeishaMoNR: Ed's repo has NO version.json (404) and publishes
// "flows (X.Y.Z stable).json" files; since v0.3.2 the check scans the repo root
// via the contents API instead of failing the line (the fixture-lesson: mock
// the repo as it really is, not as the happy path wishes it were).
let ctx = mkCtx();
const remotes = { 'NR-Somfy': '0.7.19', 'NR-Climate': '0.6.11', 'HeishamonNR-ha-bridge': '1.5.2', 'HeishamonNR-update-tab': '4.12.15', 'NR-FlowManager': '0.5.17' };
const handlers = {};
handlers['NR-FlowManager/contents/flows.json'] = { code: 200, payload: JSON.parse(gh(REG)) };
Object.keys(remotes).forEach(repo => handlers[repo + '/contents/version.json'] = { code: 200, payload: JSON.parse(gh({ version: remotes[repo] })) });
handlers['HeishaMoNR/contents/version.json'] = { code: 404, payload: { message: 'Not Found' } };
handlers['HeishaMoNR/contents/'] = { code: 200, payload: [{ name: 'README.md' }, { name: 'flows (26.5.0 stable).json' }, { name: 'flows (26.5.1 stable).json' }] };
handlers['/flows'] = { code: 200, payload: live };

let { r, log } = run(ctx, {}, handlers);
check(log.length === 9, 'A: exactly 9 HTTP calls (HeishaMoNR scans the repo root; the WP update tab has a version.json), got ' + log.length);
check(log[0].url.endsWith('NR-FlowManager/contents/flows.json'), 'A: call 1 = registry');
check(log[1].url.includes('NR-Somfy/contents/version.json') && log[2].url.includes('NR-Climate/contents/version.json') && log[3].url.includes('HeishamonNR-ha-bridge/contents/version.json'), 'A: calls 2-4 = version.json in registry order');
check(log[4].url.includes('HeishaMoNR/contents/version.json'), 'A: call 5 = HeishaMoNR version.json (404: the repo has none)');
check(log[5].url === 'https://api.github.com/repos/edterbak/HeishaMoNR/contents/' && log[5].method === 'GET', 'A: call 6 = repo-root scan via the contents API');
check(log[5].headers['Accept'] === 'application/vnd.github+json', 'A: repo scan keeps the GitHub API headers');
check(log[6].url.includes('HeishamonNR-update-tab/contents/version.json'), 'A: call 7 = WP update tab version.json');
check(log[7].url.includes('NR-FlowManager/contents/version.json'), 'A: call 8 = manager version.json');
check(log[8].url === 'http://127.0.0.1:1880/flows' && log[8].method === 'GET', 'A: call 9 = read-only GET /flows');
check(log[8].headers['Accept'] === 'application/json', 'A: GET /flows Accept header');
check(log[8].headers['Node-RED-API-Version'] === 'v2', 'A: GET /flows Node-RED-API-Version v2 header');
check(!log[8].headers['Authorization'], 'A: no Authorization header without adminAuth');
check(r[1].payload === '0.7.19 · up to date', 'A: somfy line');
check(r[2].payload === '0.6.11 · UPDATE AVAILABLE', 'A: climate line');
check(r[3].payload === '1.5.2 · up to date', 'A: bridge line');
check(r[4].payload === '26.5.1 · not installed', 'A: HeishaMoNR line');
check(r[5].payload === '4.12.15 · up to date', 'A: WP update tab line (tab-field marker)');
check(r[6].payload === '0.5.17 · up to date', 'A: manager line (own marker)');
check(r[7].payload.startsWith('Checked 6 flow(s): 1 update(s) available'), 'A: summary');
check(r[9] && Array.isArray(r[9]) && r[9].length === 1 && r[9][0].payload === 'Update available: Climate update 0.6.10 → 0.6.11.', 'A: one history line per outdated flow (v0.5.17)');
check(/ · checked \d{1,2}-\d{1,2} \d{2}:\d{2}\.$/.test(r[7].payload), 'A: status ends with the checked-stamp');
check(ctx.flow._file.FM_lastCheck.status.startsWith('Checked 6 flow(s): 1 update(s) available'), 'A: persisted');
check(ctx.flow._file.FM_lastCheck.lines[1] === '0.6.11 · UPDATE AVAILABLE', 'A: persisted lines');
check(ctx._mem.st.check === null, 'A: state cleared');

// ---------- scenario B: adminAuth (401 -> token -> Bearer retry) ----------
ctx = mkCtx();
let flowsTries = 0;
const handlersB = Object.assign({}, handlers, {
    '/auth/token': { code: 200, payload: { access_token: 'tok-sim-1' } },
    '/flows': (m) => { flowsTries++; return flowsTries === 1 ? { code: 401, payload: 'Unauthorized' } : { code: 200, payload: live }; }
});
const b = run(ctx, { FM_ADMIN_USER: 'admin', FM_ADMIN_PASS: 'pw' }, handlersB);
check(b.log.length === 11, 'B: 11 calls (registry + 5 ver + heisha 404 + scan + 401 /flows + token + retry), got ' + b.log.length);
check(b.log[9].method === 'POST' && b.log[9].url === 'http://127.0.0.1:1880/auth/token', 'B: call 10 = POST /auth/token');
const tokBody = JSON.parse(b.log[9].payload);
check(tokBody.username === 'admin' && tokBody.password === 'pw' && tokBody.grant_type === 'password' && tokBody.client_id === 'node-red-admin', 'B: token request body');
check(b.log[10].url === 'http://127.0.0.1:1880/flows' && b.log[10].headers['Authorization'] === 'Bearer tok-sim-1', 'B: retry with Bearer');
check(b.r[7].payload.startsWith('Checked 6 flow(s): 1 update(s) available'), 'B: summary after auth');

// ---------- scenario C: network failure on the admin GET -> catch -> fail ----------
ctx = mkCtx();
const handlersC = Object.assign({}, handlers, { '/flows': 'ERR' });
const c = run(ctx, {}, handlersC);
check(c.log.length === 9, 'C: 9 calls before the failure');
check(c.r[7].payload.startsWith('Check failed: network error (flows)'), 'C: fail mentions phase');
check(ctx.flow._file.FM_lastCheck.status.startsWith('Check failed: network error'), 'C: failure persisted');
check(ctx._mem.st.check === null, 'C: state cleared after fail');

// ---------- scenario D: one repo's version.json 500 -> line reports it, run continues ----------
ctx = mkCtx();
const handlersD = Object.assign({}, handlers, { 'NR-Climate/contents/version.json': { code: 500, payload: 'Server Error' } });
const d = run(ctx, {}, handlersD);
check(d.log.length === 9, 'D: still 9 calls (failed fetch does not abort; a 500 does not trigger a repo scan)');
check(d.log.filter(c2 => c2.url.includes('NR-Climate')).length === 1, 'D: no scan for a 500 (only a missing version.json scans)');
check(d.r[2].payload === 'check failed (HTTP 500)', 'D: climate line reports the failure');
check(d.r[7].payload.startsWith('Checked 6 flow(s): 0 update(s) available, 1 check(s) failed'), 'D: summary counts the failure');
check(d.r[7].payload.includes('1 check(s) failed: Climate update (HTTP 500)'), 'D: summary names the failed flow + reason (v0.5.17)');

// ---------- scenario E: HeishaMoNR package live, changelog-node marker reads its version ----------
ctx = mkCtx();
const liveE = { flows: live.flows.concat([
    { id: 'clg1', name: 'Line - Changelog', type: 'ui_template', format: 'Version 26.5.0 Stable' }
]), rev: 11 };
const handlersE = Object.assign({}, handlers, { '/flows': { code: 200, payload: liveE } });
const e = run(ctx, {}, handlersE);
check(e.log.length === 9, 'E: 9 calls (the HeishaMoNR remote comes from the repo scan)');
check(e.r[4].payload === '26.5.1 · UPDATE AVAILABLE', 'E: changelog-node reads 26.5.0 from the Line - Changelog format field');
check(e.r[7].payload.startsWith('Checked 6 flow(s): 2 update(s) available'), 'E: summary counts the HeishaMoNR update');

// ---------- scenario H: repo scan finds no "flows (X.Y.Z stable).json" -> line reports it, run continues ----------
ctx = mkCtx();
const handlersH = Object.assign({}, handlers, { 'HeishaMoNR/contents/': { code: 200, payload: [{ name: 'README.md' }, { name: 'src' }] } });
const h = run(ctx, {}, handlersH);
check(h.log.length === 9, 'H: still 9 calls (an empty scan does not abort)');
check(h.r[4].payload === 'check failed (no version.json and no "flows (X.Y.Z stable).json" in the repo root)', 'H: heisha line reports the empty scan');
check(h.r[7].payload.startsWith('Checked 6 flow(s): 1 update(s) available, 1 check(s) failed'), 'H: summary counts the failed check (climate still counts as an update)');

// ---------- scenario I: the repo scan itself fails (rate limit) -> line reports the HTTP code ----------
ctx = mkCtx();
const handlersI = Object.assign({}, handlers, { 'HeishaMoNR/contents/': { code: 403, payload: { message: 'API rate limit exceeded' } } });
const i2 = run(ctx, {}, handlersI);
check(i2.log.length === 9, 'I: still 9 calls (a failed scan does not abort)');
check(i2.r[4].payload === 'check failed (repo scan HTTP 403)', 'I: heisha line reports the failed scan');
check(i2.r[7].payload.startsWith('Checked 6 flow(s): 1 update(s) available, 1 check(s) failed'), 'I: summary counts the failed check');
check(i2.r[7].payload.includes('1 check(s) failed: HeishaMoNR (repo scan HTTP 403)'), 'I: summary names the failed scan + reason (v0.5.17)');

// ---------- scenario F: [Update manager] self-update end-to-end ----------
ctx = mkCtx();
// an OLD manager (v0.1.2) is live; the repo offers v0.5.17 (the real TAB file)
const liveF = { flows: [
    { id: '743a62898f598be4', type: 'tab', info: 'NR-Somfy, v0.7.19' },
    { id: 'clu0002', type: 'inject', props: [{ p: 'payload', v: '0.6.14' }] },
    { id: 'fm.tab.0001', type: 'tab', info: 'NR-FlowManager - Flow manager, v0.1.2.' },
    { id: 'fm.page', type: 'ui_tab', name: 'Flow manager' },
    { id: 'fm.btn.check', type: 'ui_button' },
    { id: 'fm.wp0010', type: 'function' }
], rev: 21 };
const paletteTypes = Array.from(new Set(TAB.map(n => n.type)));
const handlersF = {
    '/flows': { code: 200, payload: liveF },
    'NR-FlowManager/contents/version.json': { code: 200, payload: JSON.parse(gh({ version: '0.5.17' })) },
    'NR-FlowManager/contents/flow-manager-tab.json': { code: 200, payload: JSON.parse(gh(TAB)) },
    '/nodes': { code: 200, payload: [{ types: paletteTypes }] }
};
let fPendingSeen = false;
const f = run(ctx, {}, handlersF, 'selfupdate');
check(f.log.length === 5, 'F: 5 calls (flows + version + tab + nodes + POST), got ' + f.log.length);
check(f.log[0].method === 'GET' && f.log[0].url === 'http://127.0.0.1:1880/flows', 'F: call 1 = GET /flows');
check(f.log[1].url.includes('NR-FlowManager/contents/version.json'), 'F: call 2 = own version.json');
check(f.log[2].url.includes('NR-FlowManager/contents/flow-manager-tab.json'), 'F: call 3 = tab download');
check(f.log[3].url === 'http://127.0.0.1:1880/nodes', 'F: call 4 = palette pre-flight GET /nodes');
check(f.log[4].method === 'POST' && f.log[4].url === 'http://127.0.0.1:1880/flows', 'F: call 5 = POST /flows (the only write)');
check(f.log[4].headers['Node-RED-Deployment-Type'] === 'full' && f.log[4].headers['Node-RED-API-Version'] === 'v2', 'F: POST v2 + full headers');
const fBody = JSON.parse(f.log[4].payload);
check(fBody.rev === 21, 'F: POST carries the live rev');
check(fBody.flows.filter(n => /^fm\./.test(String(n.id))).length === TAB.length, 'F: merged contains exactly the new fm.* set');
check(fBody.flows.filter(n => !/^fm\./.test(String(n.id))).length === 2, 'F: non-fm live nodes preserved');
check(ctx.flow._file.FM_selfSnapshot && ctx.flow._file.FM_selfSnapshot.version === '0.1.2' && ctx.flow._file.FM_selfSnapshot.flows.length === 4, 'F: pre-deploy snapshot of the old fm nodes (incl. fm.wp0010)');
check(f.r === null, 'F: the landed 200 emits nothing (v0.5.15: verfn owns the verdict at boot)');
check(ctx.flow._file.FM_selfPending && ctx.flow._file.FM_selfPending.version === '0.5.17' && ctx.flow._file.FM_selfPending.from === '0.1.2', 'F: the landed 200 leaves the pending marker in place');
check(ctx.flow._file.FM_selfPending.changed === TAB.length && ctx.flow._file.FM_selfPending.total === TAB.length, 'F: the surviving marker still carries the changed counter');
check(ctx._mem.st.self === null, 'F: state cleared after the deploy response');

// ---------- scenario G: same version = full reinstall (v0.5.5 removed the up-to-date short-circuit) ----------
ctx = mkCtx();
let gPendingSeen = null;
const handlersG = {
    ':1880/flows': (m) => m.method === 'GET'
        ? { code: 200, payload: { flows: live.flows, rev: 7 } }
        : (gPendingSeen = ctx.flow._file.FM_selfPending, { code: 200, payload: '' }),
    'NR-FlowManager/contents/version.json': { code: 200, payload: JSON.parse(gh({ version: '0.5.17' })) },
    'NR-FlowManager/contents/flow-manager-tab.json': { code: 200, payload: JSON.parse(gh(TAB)) },
    '/nodes': { code: 200, payload: [{ types: paletteTypes }] }
};
const g = run(ctx, {}, handlersG, 'selfupdate');
check(g.log.length === 5, 'G: 5 calls (flows + version + tab + nodes + POST), got ' + g.log.length);
check(g.log[4].method === 'POST' && g.log[4].url === 'http://127.0.0.1:1880/flows', 'G: same version still POSTs the redeploy (Re-install = forced restore)');
check(g.log.every(c => c.method === 'GET' || c.url === 'http://127.0.0.1:1880/flows'), 'G: only the final POST writes');
check(gPendingSeen && gPendingSeen.version === '0.5.17' && gPendingSeen.from === '0.5.17', 'G: reinstall marker written before the POST (from = same version)');
check(g.r === null, 'G: the landed 200 emits nothing (the re-install verdict lands at boot)');
check(ctx.flow._file.FM_selfPending && ctx.flow._file.FM_selfPending.version === '0.5.17' && ctx.flow._file.FM_selfPending.total === TAB.length, 'G: the marker survives the landed 200 (version + counters intact)');
check(ctx._mem.st.self === null, 'G: state cleared');

// ---------- scenario J: remove the old WP Update tab (arm -> confirm -> POST; v0.5.0) ----------
ctx = mkCtx();
const wpTabLiveJ = { flows: live.flows.concat([
    // (the wpu-tab-0001 tab node itself now comes from the shared live fixture)
    { id: 'wpu0010', type: 'function', z: 'wpu-tab-0001' },
    { id: 'wpu-ui-tab', type: 'ui_tab', name: 'WP Update' },
    { id: 'wpu-ui-grp', type: 'ui_group', name: 'Update', tab: 'wpu-ui-tab' },
    { id: 'wpu0001', type: 'ui_button', z: 'wpu-tab-0001', group: 'wpu-ui-grp' }
]), rev: 61 };
const handlersJ = { '/flows': { code: 200, payload: wpTabLiveJ } };
let j = run(ctx, {}, handlersJ, { payload: 'rmwp', topic: 'arm' });
check(j.log.length === 1 && j.log[0].method === 'GET', 'J: arm = one read-only GET /flows');
check(j.r[7].payload.startsWith('"WP Update" verified clean: 5 node(s) to remove (1 tab, 1 dashboard group(s))'), 'J: arm verdict (tab + 2 nodes + ui_tab + group)');
// manual hop-through so the transient states are captured before the 200 clears
// them (marker written pre-POST, the deploy-sent report) - in the live runtime
// the restart usually swallows the 200, which is what FM_rmPending + the
// fm.verfn boot verdict are for
let jr = brainFn({ payload: 'rmwp', topic: 'confirm' }, mkEnv({}), ctx, {}, ctx.flow);
check(jr[0] && jr[0].method === 'GET', 'J: confirm starts with a fresh GET /flows');
jr = brainFn({ statusCode: 200, payload: wpTabLiveJ }, mkEnv({}), ctx, {}, ctx.flow);
check(jr[0] && jr[0].method === 'POST' && jr[0].url === 'http://127.0.0.1:1880/flows', 'J: confirm re-verifies, then POSTs the deletion');
check(jr[0].headers['Node-RED-Deployment-Type'] === 'full' && jr[0].headers['Node-RED-API-Version'] === 'v2', 'J: removal POST is a rev-carrying full deploy');
const jBody = JSON.parse(jr[0].payload);
check(jBody.rev === 61, 'J: POST carries the live rev (61)');
check(!jBody.flows.some(n => /^wpu/i.test(String(n && n.id))), 'J: no wpu node survives the POST');
check(jBody.flows.some(n => n && n.id === 'fm.tab.0001') && jBody.flows.some(n => n && n.id === 'clu0002'), 'J: the manager and the other flows survive');
check(ctx.flow._file.FM_rmSnapshot && ctx.flow._file.FM_rmSnapshot.flows.length === 5, 'J: snapshot of the removed set stored before the POST (5 nodes)');
check(ctx.flow._file.FM_rmPending && ctx.flow._file.FM_rmPending.count === 5, 'J: in-flight marker written before the POST');
check(jr[7] && String(jr[7].payload).startsWith('Removal deploy sent (5 nodes)'), 'J: deploy-sent report');
jr = brainFn({ statusCode: 200, payload: '' }, mkEnv({}), ctx, {}, ctx.flow);
check(jr[7] && jr[7].payload === '"WP Update" removed (5 nodes). Reload the dashboard if it is open.', 'J: deploy 200 -> removed report');
check(ctx.flow._file.FM_rmPending === null && ctx._mem.st.rm === null, 'J: marker + state cleared after 200');

// ---------- scenario K: the removal refuses an entangled tab (no POST) ----------
ctx = mkCtx();
const entangledLive = { flows: wpTabLiveJ.flows.map(n => n.id === 'clu0002' ? Object.assign({}, n, { wires: [['wpu0010']] }) : n), rev: 62 };
const handlersK = { '/flows': { code: 200, payload: entangledLive } };
const k = run(ctx, {}, handlersK, { payload: 'rmwp', topic: 'arm' });
check(k.log.length === 1 && k.log[0].method === 'GET', 'K: one GET only');
check(k.r[7].payload.startsWith('Removal refused: 1 tangle(s): clu0002 (clu0002) -> wpu0010'), 'K: entanglement refusal names the tangle');
check(!k.log.some(c2 => c2.method === 'POST'), 'K: nothing is ever POSTed');


// ---------- scenario L: registry-target removal (trashcan) end-to-end (v0.5.0) ----------
ctx = mkCtx();
const somfyLiveL = { flows: live.flows.concat([
    { id: 'somfy-ui-tab', type: 'ui_tab', name: 'Somfy' },
    { id: 'somfy-ui-grp', type: 'ui_group', name: 'Main', tab: 'somfy-ui-tab' },
    { id: 'somfyupd.brain', type: 'function', z: '743a62898f598be4' },
    { id: 'somfy-btn', type: 'ui_button', z: '743a62898f598be4', group: 'somfy-ui-grp' }
]), rev: 63 };
const handlersL = {
    'NR-FlowManager/contents/flows.json': { code: 200, payload: JSON.parse(gh(REG)) },
    ':1880/flows': { code: 200, payload: somfyLiveL }
};
let l = run(ctx, {}, handlersL, { payload: 'rm', topic: 'Somfy update' });
check(l.log.length === 2 && l.log[0].url.includes('contents/flows.json') && l.log[1].method === 'GET', 'L: arm = registry GET + live GET, both read-only, got ' + l.log.length);
check(l.r[7].payload.startsWith('"Somfy update" verified clean: 5 node(s) to remove (1 tab, 1 dashboard group(s))'), 'L: arm verdict names the registry target');
check(l.r[7].payload.includes('no references from other flows'), 'L: arm verdict confirms self-containment');
let lr = brainFn({ payload: 'rmwp', topic: 'confirm' }, mkEnv({}), ctx, {}, ctx.flow);
check(lr[0] && lr[0].url.includes('contents/flows.json'), 'L: the shared confirm re-fetches the registry for the armed target');
lr = brainFn({ statusCode: 200, payload: JSON.parse(gh(REG)) }, mkEnv({}), ctx, {}, ctx.flow);
check(lr[0] && lr[0].method === 'GET', 'L: confirm re-verifies against the fresh flows');
lr = brainFn({ statusCode: 200, payload: somfyLiveL }, mkEnv({}), ctx, {}, ctx.flow);
check(lr[0] && lr[0].method === 'POST', 'L: confirm POSTs the deletion');
const lBody = JSON.parse(lr[0].payload);
check(lBody.rev === 63, 'L: POST carries the live rev');
check(!lBody.flows.some(nn => nn && (nn.z === '743a62898f598be4' || nn.id === '743a62898f598be4' || nn.id === 'somfy-ui-tab' || nn.id === 'somfy-ui-grp')), 'L: the somfy tab + nodes + groups + ui_tab are gone');
check(lBody.flows.some(nn => nn && nn.id === 'fm.tab.0001') && lBody.flows.some(nn => nn && nn.id === 'clu0002'), 'L: manager + other flows survive');
check(ctx.flow._file.FM_rmSnapshot && ctx.flow._file.FM_rmSnapshot.flows.length === 5 && ctx.flow._file.FM_rmSnapshot.name === 'Somfy update', 'L: snapshot holds the somfy set');
lr = brainFn({ statusCode: 200, payload: '' }, mkEnv({}), ctx, {}, ctx.flow);
check(lr[7] && lr[7].payload === '"Somfy update" removed (5 nodes). Reload the dashboard if it is open.', 'L: deploy 200 -> removed report');
check(ctx.flow._file.FM_rmPending === null && ctx._mem.st.rm === null, 'L: marker + state cleared after 200');

// ---------- scenario M: registry target with a named tangle -> refusal, no POST ----------
ctx = mkCtx();
const tangledLiveM = { flows: somfyLiveL.flows.concat([
    { id: 'fm.btn.upd.somfy', type: 'ui_button', z: 'fm.tab.0001', label: 'Update Somfy', wires: [['somfyupd.brain']] }
]), rev: 64 };
const handlersM = {
    'NR-FlowManager/contents/flows.json': { code: 200, payload: JSON.parse(gh(REG)) },
    ':1880/flows': { code: 200, payload: tangledLiveM }
};
const m = run(ctx, {}, handlersM, { payload: 'rm', topic: 'Somfy update' });
check(m.r[7].payload.includes('1 tangle(s): Update Somfy (fm.btn.upd.somfy) -> somfyupd.brain'), 'M: named tangle refusal (' + m.r[7].payload + ')');
check(!m.log.some(c3 => c3.method === 'POST'), 'M: nothing is ever POSTed');
check(ctx._mem.st.rm === null, 'M: refusal leaves no state');

// ---------- report ----------
// ---------- scenario N: [Update] on the WP row installs the absent tab (v0.5.2) ----------
ctx = mkCtx();
const liveN = { flows: live.flows.filter(n => !/^wpu/.test(String(n && n.id))), rev: 71 };
const wpuSetN = [
    { id: 'wpu-tab-0001', type: 'tab', label: 'WP Update', version: '4.12.15' },
    { id: 'wpu0010', type: 'function', z: 'wpu-tab-0001' },
    { id: 'wpu0001', type: 'ui_button', z: 'wpu-tab-0001' }
];
let nPendingSeen = null;
const handlersN = {
    ':1880/flows': (m) => {
        if (m.method === 'POST') { nPendingSeen = JSON.parse(JSON.stringify(ctx.flow._file.FM_instPending)); return { code: 200, payload: '' }; }
        return { code: 200, payload: liveN };
    },
    'HeishamonNR-update-tab/contents/version.json': { code: 200, payload: JSON.parse(gh({ version: '4.12.15' })) },
    'HeishamonNR-update-tab/contents/update-tab.json': { code: 200, payload: JSON.parse(gh(wpuSetN)) },
    '/nodes': { code: 200, payload: [{ types: ['tab', 'function', 'ui_button'] }] }
};
const n = run(ctx, {}, handlersN, { payload: 'instwp', topic: 'WP update tab' });
check(n.log.length === 5, 'N: 5 calls (flows + version + update-tab + nodes + POST), got ' + n.log.length);
check(n.log[0].method === 'GET' && n.log[0].url === 'http://127.0.0.1:1880/flows', 'N: call 1 = GET /flows (read-only)');
check(n.log[1].url.includes('HeishamonNR-update-tab/contents/version.json'), 'N: call 2 = WP repo version.json');
check(n.log[2].url.includes('HeishamonNR-update-tab/contents/update-tab.json'), 'N: call 3 = update-tab.json download');
check(n.log[3].url === 'http://127.0.0.1:1880/nodes', 'N: call 4 = palette pre-flight GET /nodes');
check(n.log[4].method === 'POST' && n.log[4].url === 'http://127.0.0.1:1880/flows', 'N: call 5 = POST /flows (the only write)');
check(n.log[4].headers['Node-RED-Deployment-Type'] === 'full' && n.log[4].headers['Node-RED-API-Version'] === 'v2', 'N: POST v2 + full headers');
const nBody = JSON.parse(n.log[4].payload);
check(nBody.rev === 71, 'N: POST carries the live rev');
check(nBody.flows.filter(nn => /^wpu/.test(String(nn && nn.id))).length === 3, 'N: merged holds exactly the new wpu set');
check(nBody.flows.some(nn => nn && nn.id === 'fm.tab.0001') && nBody.flows.some(nn => nn && nn.id === 'clu0002'), 'N: the manager and the other flows survive');
check(ctx.flow._file.FM_instSnapshot && ctx.flow._file.FM_instSnapshot.flows.length === 0 && ctx.flow._file.FM_instSnapshot.version == null, 'N: pre-install snapshot empty (fresh install)');
check(nPendingSeen && nPendingSeen.version === '4.12.15' && nPendingSeen.from === null && nPendingSeen.changed === 3 && nPendingSeen.total === 3, 'N: in-flight marker written before the POST');
check(n.r[5].payload === '4.12.15 · installed', 'N: WP line installed');
check(n.r[7].payload.includes('WP update tab installed at v4.12.15') && n.r[7].payload.includes('3 of 3 nodes changed'), 'N: verdict carries the changed counter');
check(ctx.flow._file.FM_instPending === null && ctx._mem.st.inst === null, 'N: marker + state cleared after the 200');

// ---------- scenario O: pressed while installed + up to date -> reinstall (v0.5.3) ----------
ctx = mkCtx();
let oPendingSeen = null;
const handlersO = {
    ':1880/flows': (m) => {
        if (m.method === 'POST') { oPendingSeen = JSON.parse(JSON.stringify(ctx.flow._file.FM_instPending)); return { code: 200, payload: '' }; }
        return { code: 200, payload: live };
    },
    'HeishamonNR-update-tab/contents/version.json': { code: 200, payload: JSON.parse(gh({ version: '4.12.15' })) },
    'HeishamonNR-update-tab/contents/update-tab.json': { code: 200, payload: JSON.parse(gh(wpuSetN)) },
    '/nodes': { code: 200, payload: [{ types: ['tab', 'function', 'ui_button'] }] }
};
const o = run(ctx, {}, handlersO, { payload: 'instwp', topic: 'WP update tab' });
check(o.log.length === 5, 'O: 5 calls (flows + version + update-tab + nodes + POST), got ' + o.log.length);
check(o.log[4].method === 'POST', 'O: reinstall POSTs (no up-to-date short-circuit anymore)');
check(o.r[5].payload === '4.12.15 · re-installed', 'O: WP line re-installed');
check(o.r[7].payload === 'WP update tab re-installed at v4.12.15: 2 of 3 nodes changed. Reload the dashboard if it is open.', 'O: reinstall verdict');
check(oPendingSeen && oPendingSeen.from === '4.12.15' && oPendingSeen.changed === 2 && oPendingSeen.total === 3, 'O: reinstall marker written before the POST (from = same version)');
check(ctx._mem.st.inst === null, 'O: state cleared');


// ---------- scenario P: second press of the same trashcan confirms (v0.5.4) ----------
ctx = mkCtx();
const wpRowLiveP = { flows: wpTabLiveJ.flows, rev: 71 };
const handlersP = {
    'NR-FlowManager/contents/flows.json': { code: 200, payload: JSON.parse(gh(REG)) },
    ':1880/flows': { code: 200, payload: wpRowLiveP }
};
let p = run(ctx, {}, handlersP, { payload: 'rm', topic: 'WP update tab' });
check(p.log.length === 2 && p.log.every(c2 => c2.method === 'GET'), 'P: arm = registry GET + live GET, both read-only, got ' + p.log.length);
check(p.r[7].payload.startsWith('"WP update tab" verified clean: 5 node(s) to remove (1 tab, 1 dashboard group(s))'), 'P: arm verdict on the registry target');
check(p.r[7].payload.includes('Press the trashcan on its row again to delete it'), 'P: the verdict names the same-press confirm (v0.5.13)');
let pr = brainFn({ payload: 'rm', topic: 'WP update tab' }, mkEnv({}), ctx, {}, ctx.flow);
check(pr[0] && pr[0].url.includes('contents/flows.json'), 'P: the SECOND press of the same trashcan rides the confirm chain (registry re-fetch)');
pr = brainFn({ statusCode: 200, payload: JSON.parse(gh(REG)) }, mkEnv({}), ctx, {}, ctx.flow);
check(pr[0] && pr[0].method === 'GET', 'P: confirm re-verifies against the fresh flows');
pr = brainFn({ statusCode: 200, payload: wpRowLiveP }, mkEnv({}), ctx, {}, ctx.flow);
check(pr[0] && pr[0].method === 'POST' && pr[0].url === 'http://127.0.0.1:1880/flows', 'P: second-press confirm POSTs the deletion');
const pBody = JSON.parse(pr[0].payload);
check(pBody.rev === 71, 'P: POST carries the live rev (71)');
check(!pBody.flows.some(nn => /^wpu/i.test(String(nn && nn.id))), 'P: no wpu node survives the POST');
check(pBody.flows.some(nn => nn && nn.id === 'fm.tab.0001'), 'P: the manager survives');
check(ctx.flow._file.FM_rmSnapshot && ctx.flow._file.FM_rmSnapshot.flows.length === 5 && ctx.flow._file.FM_rmSnapshot.name === 'WP update tab', 'P: snapshot of the removed set stored before the POST');
pr = brainFn({ statusCode: 200, payload: '' }, mkEnv({}), ctx, {}, ctx.flow);
check(pr[7] && pr[7].payload === '"WP update tab" removed (5 nodes). Reload the dashboard if it is open.', 'P: deploy 200 -> removed report');
check(pr[5] && pr[5].payload === 'not installed', 'P: the WP line flips to not-found (the row button reads INSTALL)');

// ---------- scenario Q: a removal chain dies on a network error -> rmFail, and the next check just runs (v0.5.6) ----------
ctx = mkCtx();
const handlersQ = {
    'NR-FlowManager/contents/flows.json': 'ERR',
    ':1880/flows': { code: 200, payload: live }
};
let q = run(ctx, {}, handlersQ, { payload: 'rm', topic: 'WP update tab' });
check(q.log.length === 1 && q.log[0].method === 'GET', 'Q: the arm press starts with the registry GET');
check(q.r[7].payload === 'Removal refused: network error (rm:reg): connect ECONNREFUSED 127.0.0.1:1880. Nothing changed.', 'Q: the network error lands in rmFail with the phase (the 0.5.4 incident path)');
check(!q.log.some(c => c.method === 'POST'), 'Q: no POST ever happened');
check(ctx._mem.st.rm === null, 'Q: the removal state is cleared, nothing is stuck');
let q2 = run(ctx, {}, handlers, 'check');
check(q2.log.length === 9, 'Q: the follow-up check runs (9 calls) - the stuck guard is gone');

// ---------- scenario R: a stuck rm deploy phase is an orphan - a check press clears it and runs (v0.5.6) ----------
ctx = mkCtx();
ctx._mem.st = { rm: { phase: 'deploy' } };
let rr = run(ctx, {}, handlers, 'check');
check(rr.log.length === 9, 'R: the rm deploy orphan does not block the check');
check(ctx._mem.st.rm === null, 'R: the orphan is cleared');

// ---------- scenario S: a stuck machine state is cleared by [Reset stuck machines] and a check then runs (v0.5.7) ----------
ctx = mkCtx();
ctx._mem.st = { rm: { phase: 'flows', target: { kind: 'registry', name: 'Somfy update' } } };
let s = run(ctx, {}, handlers, 'reset');
check(s.log.length === 0, 'S: the reset press issues no HTTP calls');
check(s.r[7].payload === 'Machines reset (removal). Nothing was deployed - press [Check all flows] to refresh the report.', 'S: reset reports the cleared machine (' + s.r[7].payload + ')');
check(ctx._mem.st.rm === null && ctx._mem.st.check === null, 'S: the stuck state is gone');
let s2 = run(ctx, {}, handlers, 'check');
check(s2.log.length === 9, 'S: the follow-up check runs (9 calls) - the hatch unblocked it');
check(s2.r[7].payload.startsWith('Checked 6 flow(s): 1 update(s) available'), 'S: the check after the reset reports normally');
// and the reset is honest when nothing is stuck
ctx = mkCtx();
let s3 = run(ctx, {}, handlers, 'reset');
check(s3.r[7].payload === 'Nothing to reset - no machine was in progress.', 'S: reset with nothing in progress says so');

// ---------- scenario T: a stuck install deploy phase is an orphan - a check press clears it and runs (v0.5.8) ----------
ctx = mkCtx();
ctx._mem.st = { inst: { phase: 'deploy' } };
let tt = run(ctx, {}, handlers, 'check');
check(tt.log.length === 9, 'T: the inst deploy orphan does not block the check');
check(ctx._mem.st.inst === null, 'T: the orphan is cleared');
check(tt.r[7].payload.startsWith('Checked 6 flow(s): 1 update(s) available'), 'T: the check reports normally after the clear');

// ---------- scenario U: ride echo (v0.5.16) - a version change between two checks lands one machine-history line ----------
ctx = mkCtx();
let u1 = run(ctx, {}, handlers, 'check');
check(u1.r[8] === null, 'U: the first check on a fresh instance emits no ride line');
check(ctx.flow._file.FM_lastVers && ctx.flow._file.FM_lastVers['Climate update'] === '0.6.10', 'U: the baseline is persisted (file store)');
check(ctx.flow._file.FM_lastVers['Flow manager'] === undefined, 'U: the manager row is exempt from the baseline');
const liveU = { flows: live.flows.map(n => n.id === 'clu0002' ? { id: 'clu0002', type: 'inject', props: [{ p: 'payload', v: '0.6.11' }] } : n), rev: 7 };
const handlersU = Object.assign({}, handlers, { '/flows': { code: 200, payload: liveU } });
let u2 = run(ctx, {}, handlersU, 'check');
check(u2.r[8] && u2.r[8].payload === 'Ride detected: Climate update 0.6.10 → 0.6.11.', 'U: the version change lands exactly one ride line');
check(u2.r[9] === null, 'U: the re-check with everything current emits no update lines (v0.5.17)');
check(ctx.flow._file.FM_lastVers['Climate update'] === '0.6.11', 'U: the baseline is updated after the ride');
let u3 = run(ctx, {}, handlersU, 'check');
check(u3.r[8] === null, 'U: an unchanged re-check stays silent');
const handlersU2 = Object.assign({}, handlersU, { 'NR-Climate/contents/version.json': { code: 500, payload: 'Server Error' } });
let u4 = run(ctx, {}, handlersU2, 'check');
check(u4.r[8] === null, 'U: a failed climate line emits no ride line');
check(ctx.flow._file.FM_lastVers['Climate update'] === '0.6.11', 'U: the failed check carried the old baseline over');
const liveU2 = { flows: liveU.flows.map(n => n.id === 'fm.tab.0001' ? { id: 'fm.tab.0001', type: 'tab', info: 'NR-FlowManager - Flow manager, v9.9.9.' } : n), rev: 7 };
const handlersU3 = Object.assign({}, handlersU, { '/flows': { code: 200, payload: liveU2 } });
let u5 = run(ctx, {}, handlersU3, 'check');
check(u5.r[8] === null, 'U: a manager-only change never rides (fm.verfn owns its verdict)');

console.log('\nNR-FlowManager check simulation v0.5.17: ' + pass + ' pass, ' + failCnt + ' fail');
if (failCnt) { fails.forEach(f => console.log('  FAIL: ' + f)); process.exit(1); }
