#!/usr/bin/env node
// NR-FlowManager check simulation - v0.3.3
// End-to-end walks against a mocked HTTP layer:
//  A-E: the full [Check all flows] run (registry -> version.json per flow, with
//      the repo-root scan fallback for repos without version.json -> read-only
//      GET /flows -> report), the adminAuth path, the catch path, a failed
//      per-flow fetch, and the HeishaMoNR changelog-node marker.
//  H-I: the repo-scan fallback's failure modes (nothing found / HTTP error).
//  F-G: the [Update manager] self-update run (GET /flows -> version.json ->
//      flow-manager-tab.json -> GET /nodes -> POST /flows -> verdict) and the
//      up-to-date short-circuit.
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

// live flows fixture: somfy + bridge + manager up to date, climate one behind, wp tab absent
const live = { flows: [
    { id: '743a62898f598be4', type: 'tab', info: 'NR-Somfy - Somfy Tahoma APIs tab, v0.7.19. Self-update.' },
    { id: 'clu0002', type: 'inject', props: [{ p: 'payload', v: '0.6.10' }] },
    { id: 'habridge.tab.0001', type: 'tab', info: 'HA Bridge v1.5.2 (see version.json / CHANGELOG.md)' },
    { id: 'fm.tab.0001', type: 'tab', info: 'NR-FlowManager - Flow manager, v0.3.3.' }
], rev: 7 };

// A scripted run: press `payload`, then answer each issued request via `handlers`
// ({ url substring -> {code, payload} | 'ERR' } | a function(msg) -> resp).
function run(ctx, envVars, handlers, payload) {
    const log = [];
    let r = brainFn({ payload: payload || 'check' }, mkEnv(envVars), ctx, {}, ctx.flow);
    for (let hop = 0; hop < 30; hop++) {
        if (!r[0]) break;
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
const remotes = { 'NR-Somfy': '0.7.19', 'NR-Climate': '0.6.11', 'HeishamonNR-ha-bridge': '1.5.2', 'NR-FlowManager': '0.3.3' };
const handlers = {};
handlers['NR-FlowManager/contents/flows.json'] = { code: 200, payload: JSON.parse(gh(REG)) };
Object.keys(remotes).forEach(repo => handlers[repo + '/contents/version.json'] = { code: 200, payload: JSON.parse(gh({ version: remotes[repo] })) });
handlers['HeishaMoNR/contents/version.json'] = { code: 404, payload: { message: 'Not Found' } };
handlers['HeishaMoNR/contents/'] = { code: 200, payload: [{ name: 'README.md' }, { name: 'flows (26.5.0 stable).json' }, { name: 'flows (26.5.1 stable).json' }] };
handlers['/flows'] = { code: 200, payload: live };

let { r, log } = run(ctx, {}, handlers);
check(log.length === 8, 'A: exactly 8 HTTP calls (HeishaMoNR scans the repo root), got ' + log.length);
check(log[0].url.endsWith('NR-FlowManager/contents/flows.json'), 'A: call 1 = registry');
check(log[1].url.includes('NR-Somfy/contents/version.json') && log[2].url.includes('NR-Climate/contents/version.json') && log[3].url.includes('HeishamonNR-ha-bridge/contents/version.json'), 'A: calls 2-4 = version.json in registry order');
check(log[4].url.includes('HeishaMoNR/contents/version.json'), 'A: call 5 = HeishaMoNR version.json (404: the repo has none)');
check(log[5].url === 'https://api.github.com/repos/edterbak/HeishaMoNR/contents/' && log[5].method === 'GET', 'A: call 6 = repo-root scan via the contents API');
check(log[5].headers['Accept'] === 'application/vnd.github+json', 'A: repo scan keeps the GitHub API headers');
check(log[6].url.includes('NR-FlowManager/contents/version.json'), 'A: call 7 = manager version.json');
check(log[7].url === 'http://127.0.0.1:1880/flows' && log[7].method === 'GET', 'A: call 8 = read-only GET /flows');
check(log[7].headers['Accept'] === 'application/json', 'A: GET /flows Accept header');
check(log[7].headers['Node-RED-API-Version'] === 'v2', 'A: GET /flows Node-RED-API-Version v2 header');
check(!log[7].headers['Authorization'], 'A: no Authorization header without adminAuth');
check(r[1].payload === '0.7.19 · up to date', 'A: somfy line');
check(r[2].payload === '0.6.11 · UPDATE AVAILABLE', 'A: climate line');
check(r[3].payload === '1.5.2 · up to date', 'A: bridge line');
check(r[4].payload === '26.5.1 · not found in live flows', 'A: HeishaMoNR line');
check(r[5].payload === '0.3.3 · up to date', 'A: manager line (own marker)');
check(r[6].payload.startsWith('Checked 5 flow(s): 1 update(s) available'), 'A: summary');
check(/ · checked \d{1,2}-\d{1,2} \d{2}:\d{2}\.$/.test(r[6].payload), 'A: status ends with the checked-stamp');
check(ctx.flow._file.FM_lastCheck.status.startsWith('Checked 5 flow(s): 1 update(s) available'), 'A: persisted');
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
check(b.log.length === 10, 'B: 10 calls (registry + 4 ver + heisha 404 + scan + fm ver + 401 /flows + token + retry), got ' + b.log.length);
check(b.log[8].method === 'POST' && b.log[8].url === 'http://127.0.0.1:1880/auth/token', 'B: call 9 = POST /auth/token');
const tokBody = JSON.parse(b.log[8].payload);
check(tokBody.username === 'admin' && tokBody.password === 'pw' && tokBody.grant_type === 'password' && tokBody.client_id === 'node-red-admin', 'B: token request body');
check(b.log[9].url === 'http://127.0.0.1:1880/flows' && b.log[9].headers['Authorization'] === 'Bearer tok-sim-1', 'B: retry with Bearer');
check(b.r[6].payload.startsWith('Checked 5 flow(s): 1 update(s) available'), 'B: summary after auth');

// ---------- scenario C: network failure on the admin GET -> catch -> fail ----------
ctx = mkCtx();
const handlersC = Object.assign({}, handlers, { '/flows': 'ERR' });
const c = run(ctx, {}, handlersC);
check(c.log.length === 8, 'C: 8 calls before the failure');
check(c.r[6].payload.startsWith('Check failed: network error (flows)'), 'C: fail mentions phase');
check(ctx.flow._file.FM_lastCheck.status.startsWith('Check failed: network error'), 'C: failure persisted');
check(ctx._mem.st.check === null, 'C: state cleared after fail');

// ---------- scenario D: one repo's version.json 500 -> line reports it, run continues ----------
ctx = mkCtx();
const handlersD = Object.assign({}, handlers, { 'NR-Climate/contents/version.json': { code: 500, payload: 'Server Error' } });
const d = run(ctx, {}, handlersD);
check(d.log.length === 8, 'D: still 8 calls (failed fetch does not abort; a 500 does not trigger a repo scan)');
check(d.log.filter(c2 => c2.url.includes('NR-Climate')).length === 1, 'D: no scan for a 500 (only a missing version.json scans)');
check(d.r[2].payload === 'check failed (HTTP 500)', 'D: climate line reports the failure');
check(d.r[6].payload.startsWith('Checked 5 flow(s): 0 update(s) available, 1 check(s) failed'), 'D: summary counts the failure');

// ---------- scenario E: HeishaMoNR package live, changelog-node marker reads its version ----------
ctx = mkCtx();
const liveE = { flows: live.flows.concat([
    { id: 'clg1', name: 'Line - Changelog', type: 'ui_template', format: 'Version 26.5.0 Stable' }
]), rev: 11 };
const handlersE = Object.assign({}, handlers, { '/flows': { code: 200, payload: liveE } });
const e = run(ctx, {}, handlersE);
check(e.log.length === 8, 'E: 8 calls (the HeishaMoNR remote comes from the repo scan)');
check(e.r[4].payload === '26.5.1 · UPDATE AVAILABLE', 'E: changelog-node reads 26.5.0 from the Line - Changelog format field');
check(e.r[6].payload.startsWith('Checked 5 flow(s): 2 update(s) available'), 'E: summary counts the HeishaMoNR update');

// ---------- scenario H: repo scan finds no "flows (X.Y.Z stable).json" -> line reports it, run continues ----------
ctx = mkCtx();
const handlersH = Object.assign({}, handlers, { 'HeishaMoNR/contents/': { code: 200, payload: [{ name: 'README.md' }, { name: 'src' }] } });
const h = run(ctx, {}, handlersH);
check(h.log.length === 8, 'H: still 8 calls (an empty scan does not abort)');
check(h.r[4].payload === 'check failed (no version.json and no "flows (X.Y.Z stable).json" in the repo root)', 'H: heisha line reports the empty scan');
check(h.r[6].payload.startsWith('Checked 5 flow(s): 1 update(s) available, 1 check(s) failed'), 'H: summary counts the failed check (climate still counts as an update)');

// ---------- scenario I: the repo scan itself fails (rate limit) -> line reports the HTTP code ----------
ctx = mkCtx();
const handlersI = Object.assign({}, handlers, { 'HeishaMoNR/contents/': { code: 403, payload: { message: 'API rate limit exceeded' } } });
const i2 = run(ctx, {}, handlersI);
check(i2.log.length === 8, 'I: still 8 calls (a failed scan does not abort)');
check(i2.r[4].payload === 'check failed (repo scan HTTP 403)', 'I: heisha line reports the failed scan');
check(i2.r[6].payload.startsWith('Checked 5 flow(s): 1 update(s) available, 1 check(s) failed'), 'I: summary counts the failed check');

// ---------- scenario F: [Update manager] self-update end-to-end ----------
ctx = mkCtx();
// an OLD manager (v0.1.2) is live; the repo offers v0.3.3 (the real TAB file)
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
    'NR-FlowManager/contents/version.json': { code: 200, payload: JSON.parse(gh({ version: '0.3.3' })) },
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
check(ctx.flow._file.FM_selfPending === null, 'F: pending marker cleared after the 200 response');
check(f.r[5].payload === '0.3.3 · deployed', 'F: fm line deployed');
check(f.r[6].payload.includes('updated to v0.3.3'), 'F: status confirms v0.3.3');

// ---------- scenario G: self-update with no newer version ----------
ctx = mkCtx();
const handlersG = {
    '/flows': { code: 200, payload: { flows: live.flows, rev: 7 } },
    'NR-FlowManager/contents/version.json': { code: 200, payload: JSON.parse(gh({ version: '0.3.3' })) }
};
const g = run(ctx, {}, handlersG, 'selfupdate');
check(g.log.length === 2, 'G: 2 calls only (flows + version.json), got ' + g.log.length);
check(!g.log.some(c => c.method === 'POST'), 'G: no POST when up to date');
check(g.r[5].payload === '0.3.3 · up to date', 'G: fm line up to date');
check(g.r[6].payload === 'Flow manager v0.3.3 is up to date.', 'G: status up to date');
check(ctx._mem.st.self === null, 'G: state cleared');

// ---------- report ----------
console.log('\nNR-FlowManager check simulation v0.3.3: ' + pass + ' pass, ' + failCnt + ' fail');
if (failCnt) { fails.forEach(f => console.log('  FAIL: ' + f)); process.exit(1); }
