#!/usr/bin/env node
// NR-FlowManager check simulation - v0.1.2
// End-to-end walk of the full [Check all flows] run against a mocked HTTP
// layer: registry -> per-flow version.json -> read-only GET /flows -> report.
// v0.1.1: all successful responses arrive as PARSED objects, exactly as the
// fm.http node (ret obj) delivers them in the live runtime.
// Also covers the adminAuth (401 -> /auth/token -> Bearer retry) path and the
// network-catch fail path. Run: node test/check-sim.js
'use strict';
const fs = require('fs');
let pass = 0, failCnt = 0; const fails = [];
function check(cond, msg) { if (cond) { pass++; } else { failCnt++; fails.push(msg); console.log('FAIL: ' + msg); } }

const TAB = JSON.parse(fs.readFileSync('flow-manager-tab.json', 'utf8'));
const REG = JSON.parse(fs.readFileSync('flows.json', 'utf8'));
const brainFn = new Function('msg', 'env', 'context', 'node', TAB.find(n => n.id === 'fm.brain').func);

const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64');
const gh = o => JSON.stringify({ name: 'x', content: b64(o), encoding: 'base64' });

function mkCtx() {
    const mem = {}, file = {};
    return { get: (k, s) => (s === 'file' ? file[k] : mem[k]), set: (k, v, s) => { if (s === 'file') file[k] = v; else mem[k] = v; }, _file: file, _mem: mem };
}
const mkEnv = (v = {}) => ({ get: k => v[k] });

// live flows fixture: somfy + bridge up to date, climate one behind, wp tab absent
const live = { flows: [
    { id: '743a62898f598be4', type: 'tab', info: 'NR-Somfy - Somfy Tahoma APIs tab, v0.7.19. Self-update.' },
    { id: 'clu0002', type: 'inject', props: [{ p: 'payload', v: '0.6.10' }] },
    { id: 'habridge.tab.0001', type: 'tab', info: 'HA Bridge v1.5.2 (see version.json / CHANGELOG.md)' },
    { id: 'fm.tab.0001', type: 'tab', info: 'NR-FlowManager - Flow manager, v0.1.2.' }
], rev: 7 };

// A check run driven by a scripted HTTP responder.
// handlers: { url substring -> {code, payload} | 'ERR' }
function runCheck(ctx, envVars, handlers) {
    const log = [];
    let r = brainFn({ payload: 'check' }, mkEnv(envVars), ctx, {});
    for (let hop = 0; hop < 25; hop++) {
        if (!r[0]) break;
        const m = r[0];
        check(m.method && m.url, 'hop ' + hop + ' issues a request');
        const h = Object.keys(handlers).find(k => m.url.includes(k));
        must(h !== undefined, 'no handler for ' + m.url);
        log.push({ method: m.method, url: m.url, headers: m.headers || {}, payload: m.payload });
        if (handlers[h] === 'ERR') {
            r = brainFn({ error: { message: 'connect ECONNREFUSED 127.0.0.1:1880' } }, mkEnv(envVars), ctx, {});
        } else {
            const resp = handlers[h];
            r = brainFn({ statusCode: resp.code, payload: resp.payload }, mkEnv(envVars), ctx, {});
        }
    }
    return { r, log };
}
function must(cond, msg) { if (!cond) { console.log('ABORT: ' + msg); process.exit(2); } }

// ---------- scenario A: happy path, no adminAuth ----------
let ctx = mkCtx();
const remotes = { 'NR-Somfy': '0.7.19', 'NR-Climate': '0.6.11', 'HeishamonNR-ha-bridge': '1.5.2', 'HeishamonNR-update-tab': '4.12.15' };
const handlers = {};
handlers['NR-FlowManager/contents/flows.json'] = { code: 200, payload: JSON.parse(gh(REG)) };
Object.keys(remotes).forEach(repo => handlers[repo + '/contents/version.json'] = { code: 200, payload: JSON.parse(gh({ version: remotes[repo] })) });
handlers['/flows'] = { code: 200, payload: live };

let { r, log } = runCheck(ctx, {}, handlers);
check(log.length === 6, 'happy path: exactly 6 HTTP calls, got ' + log.length);
check(log[0].url.endsWith('NR-FlowManager/contents/flows.json'), 'call 1 = registry');
check(log.slice(1, 5).every((c, i) => c.url.includes(Object.keys(remotes)[i])), 'calls 2-5 = version.json in registry order');
check(log[5].url === 'http://127.0.0.1:1880/flows' && log[5].method === 'GET', 'call 6 = read-only GET /flows');
check(log[5].headers['Accept'] === 'application/json', 'GET /flows Accept header');
check(log[5].headers['Node-RED-API-Version'] === 'v2', 'GET /flows Node-RED-API-Version v2 header');
check(!log[5].headers['Authorization'], 'no Authorization header without adminAuth');
check(r[1].payload === '0.7.19 · up to date', 'A: somfy line');
check(r[2].payload === '0.6.11 · UPDATE AVAILABLE', 'A: climate line');
check(r[3].payload === '1.5.2 · up to date', 'A: bridge line');
check(r[4].payload === '4.12.15 · not found in live flows', 'A: wp tab line');
check(r[5].payload === 'Checked 4 flow(s): 1 update(s) available.', 'A: summary');
check(r[5] !== null && ctx._file.FM_lastCheck.status === 'Checked 4 flow(s): 1 update(s) available.', 'A: persisted');
check(ctx._file.FM_lastCheck.lines[1] === '0.6.11 · UPDATE AVAILABLE', 'A: persisted lines');
check(ctx._mem.st.check === null, 'A: state cleared');

// ---------- scenario B: adminAuth (401 -> token -> Bearer retry) ----------
ctx = mkCtx();
const handlersB = Object.assign({}, handlers, {
    '/flows': { code: 401, payload: 'Unauthorized' },
    '/auth/token': { code: 200, payload: JSON.stringify({ access_token: 'tok-sim-1' }) }
});
// after a successful token, the retry /flows must succeed: use a two-phase handler
let flowsTries = 0;
const b = { r: null, log: [] };
let rb = brainFn({ payload: 'check' }, mkEnv({ FM_ADMIN_USER: 'admin', FM_ADMIN_PASS: 'pw' }), ctx, {});
for (let hop = 0; hop < 25; hop++) {
    if (!rb[0]) break;
    const m = rb[0];
    b.log.push({ method: m.method, url: m.url, headers: m.headers || {}, payload: m.payload });
    let resp;
    if (m.url.includes('flows.json')) resp = { code: 200, payload: JSON.parse(gh(REG)) };
    else if (m.url.includes('/auth/token')) resp = { code: 200, payload: { access_token: 'tok-sim-1' } };
    else if (m.url.endsWith('/flows')) { flowsTries++; resp = flowsTries === 1 ? { code: 401, payload: 'Unauthorized' } : { code: 200, payload: live }; }
    else { const repo = Object.keys(remotes).find(rp => m.url.includes(rp + '/contents/')); must(repo, 'version.json handler for ' + m.url); resp = { code: 200, payload: JSON.parse(gh({ version: remotes[repo] })) }; }
    rb = brainFn({ statusCode: resp.code, payload: resp.payload }, mkEnv({ FM_ADMIN_USER: 'admin', FM_ADMIN_PASS: 'pw' }), ctx, {});
}
check(b.log.length === 8, 'B: 8 calls (registry + 4 ver + 401 /flows + token + retry), got ' + b.log.length);
check(b.log[6].method === 'POST' && b.log[6].url === 'http://127.0.0.1:1880/auth/token', 'B: call 7 = POST /auth/token');
const tokBody = JSON.parse(b.log[6].payload);
check(tokBody.username === 'admin' && tokBody.password === 'pw' && tokBody.grant_type === 'password' && tokBody.client_id === 'node-red-admin', 'B: token request body');
check(b.log[7].url === 'http://127.0.0.1:1880/flows' && b.log[7].headers['Authorization'] === 'Bearer tok-sim-1', 'B: retry with Bearer');
check(rb[5].payload === 'Checked 4 flow(s): 1 update(s) available.', 'B: summary after auth');

// ---------- scenario C: network failure on the admin GET -> catch -> fail ----------
ctx = mkCtx();
const handlersC = Object.assign({}, handlers, { '/flows': 'ERR' });
const c = runCheck(ctx, {}, handlersC);
check(c.log.length === 6, 'C: 6 calls before the failure');
check(c.r[5].payload.startsWith('Check failed: network error (flows)'), 'C: fail mentions phase');
check(ctx._file.FM_lastCheck.status.startsWith('Check failed: network error'), 'C: failure persisted');
check(ctx._mem.st.check === null, 'C: state cleared after fail');

// ---------- scenario D: one repo's version.json 500 -> line reports it, run continues ----------
ctx = mkCtx();
const handlersD = Object.assign({}, handlers, { 'NR-Climate/contents/version.json': { code: 500, payload: 'Server Error' } });
const d = runCheck(ctx, {}, handlersD);
check(d.log.length === 6, 'D: still 6 calls (failed fetch does not abort)');
check(d.r[2].payload === 'check failed (HTTP 500)', 'D: climate line reports the failure');
check(d.r[5].payload === 'Checked 4 flow(s): 0 update(s) available, 1 check(s) failed.', 'D: summary counts the failure');


// ---------- scenario E: WP tab version stripped by an editor Deploy, boot inject fallback ----------
ctx = mkCtx();
const liveE = { flows: live.flows.concat([
    { id: 'wpu-tab-0001', type: 'tab', label: 'WP Update' },
    { id: 'wpu00c2', type: 'inject', payload: 'Running tab version 4.12.14.' }
]), rev: 11 };
const handlersE = Object.assign({}, handlers, { '/flows': { code: 200, payload: liveE } });
const e = runCheck(ctx, {}, handlersE);
check(e.log.length === 6, 'E: 6 calls');
check(e.r[4].payload === '4.12.15 · UPDATE AVAILABLE', 'E: fallback reads 4.12.14 from the boot inject payload');
check(e.r[5].payload === 'Checked 4 flow(s): 2 update(s) available.', 'E: summary counts the WP tab update');

// ---------- report ----------
console.log('\nNR-FlowManager check simulation v0.1.2: ' + pass + ' pass, ' + failCnt + ' fail');
if (failCnt) { fails.forEach(f => console.log('  FAIL: ' + f)); process.exit(1); }
