#!/usr/bin/env node
// NR-FlowManager test harness - v0.5.17
// Structural checks on flow-manager-tab.json / flows.json / version.json plus
// logic checks on fm.brain and fm.verfn (evaluated with new Function and
// mocked env/context). The check machine must stay read-only (GET /flows only,
// POST just /auth/token); the self-update machine may POST /flows with rev.
// Run: node test/harness.js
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
    const mem = {}, file = {};            // node context stores (st)
    const fmem = {}, ffile = {};          // flow context stores (FM_* markers, 'file' store)
    const ctx = {
        get: (k, store) => (store === 'file' ? file[k] : mem[k]),
        set: (k, v, store) => { if (store === 'file') file[k] = v; else mem[k] = v; },
        _file: file, _mem: mem
    };
    ctx.flow = {
        get: (k, store) => (store === 'file' ? ffile[k] : fmem[k]),
        set: (k, v, store) => { if (store === 'file') ffile[k] = v; else fmem[k] = v; },
        _file: ffile, _mem: fmem
    };
    return ctx;
}
const mkEnv = (vars) => ({ get: k => vars[k] });
function mkFn(code) { return new Function('msg', 'env', 'context', 'node', 'flow', code); }
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64');
const ghEnv = o => JSON.stringify({ name: 'x', content: b64(o), encoding: 'base64' });
const GH = 'https://api.github.com/repos/MikeyMan83/';
const regURL = GH + 'NR-FlowManager/contents/flows.json';
const verURL = r => GH + r + '/contents/version.json';
const FOREIGN = ['somfyupd.brain', 'clu0010', 'habridge.brain'];

// ---------- structural: tab ----------
check(JSON.stringify(TAB, null, 2) + '\n' === tabT, 'flow-manager-tab.json is 2-space roundtrip');
check(Array.isArray(TAB) && TAB.length === 104, 'tab has 104 nodes (v0.3.3 dropped 4 UI nodes; v0.5.0 added the 2 removal buttons; v0.5.2 added the 3 WP-row nodes; v0.5.7 added the reset button; v0.5.9 swapped fm.wp0009 for fm.log + fm.tpl.log; v0.5.10 restored fm.wp0009 and moved the history to fm.grp.log; v0.5.11 reordered the Backup & admin pairs; v0.5.12 retired the [Remove old WP tab] button; v0.5.13 retired [Confirm removal]; v0.5.15 added the boot-check inject + the toast gate), found ' + TAB.length);
check(new Set(TAB.map(n => n.id)).size === 104, 'all 104 ids unique');
const wireIds = new Set();
TAB.forEach(n => (n.wires || []).forEach(w => w.forEach(x => wireIds.add(x))));
wireIds.forEach(id => check(byId[id] !== undefined || FOREIGN.includes(id), 'wired target exists: ' + id));

const tabNode = TAB.find(n => n.type === 'tab');
must(tabNode, 'tab node exists');
check(tabNode.id === 'fm.tab.0001' && tabNode.label === 'Flow manager', 'tab node id/label');
check(/Flow manager, v0\.5\.17\./.test(tabNode.info), 'tab info carries the v0.5.17 marker');
check(tabNode.info.includes('github.com/MikeyMan83/NR-FlowManager'), 'tab info names the repo');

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
check(btn.group === 'fm.grp.flows' && btn.order === 1 && btn.width === 12 && btn.height === 1, 'button group/order/size');
check(btn.payload === 'check' && btn.payloadType === 'str' && btn.topic === 'fm', 'button payload contract');
check((btn.tooltip || '').length > 60, 'button tooltip explains the check');
check(JSON.stringify(btn.wires) === JSON.stringify([['fm.brain']]), 'button wires -> fm.brain');

const textIds = ['fm.ui.somfy', 'fm.ui.climate', 'fm.ui.bridge', 'fm.ui.wptab', 'fm.ui.wp', 'fm.ui.fm'];
const textLabels = ['Somfy update', 'Climate update', 'HA bridge', 'HeishaMoNR', 'WP update tab', 'Flow manager'];
const textOrders = [2, 5, 8, 11, 14, 17];
textIds.forEach((id, i) => {
    const t = N(id);
    check(t.type === 'ui_text' && t.label === textLabels[i], id + ' ui_text label ' + textLabels[i]);
    check(t.group === 'fm.grp.flows' && t.order === textOrders[i] && t.width === 6 && t.height === 1, id + ' group/order/width/height (v0.5.1: name+status first, w6 on every row)');
    check(t.format === '{{msg.payload}}' && t.layout === 'col-left', id + ' format/layout');
});
const st = N('fm.ui.status');
check(st.type === 'ui_text' && st.label === 'Status' && st.order === 19 && st.width === 12 && st.height === 2, 'status text shape');

// ---------- structural: per-flow update buttons (verified updater contracts) ----------
const rowTplContracts = [
    ['fm.tpl.upd.somfy', 3, "send({payload:'update',topic:'somfyupd'})", ['somfyupd.brain'], 'fm-somfy-btn'],
    ['fm.tpl.upd.climate', 6, "send({payload:'update',topic:'update'})", ['clu0010'], 'fm-climate-btn'],
    ['fm.tpl.upd.bridge', 9, "send({payload:'update',topic:'habridge'})", ['habridge.brain'], 'fm-bridge-btn'],
    ['fm.tpl.upd.wptab', 12, "send({payload:'',topic:'apply'})", ['fm.wp0010'], 'fm-wptab-btn']
];
rowTplContracts.forEach(([id, order, click, wires, cls], i) => {
    const t = N(id);
    check(t.type === 'ui_template' && t.group === 'fm.grp.flows' && t.order === order && t.width === 4 && t.height === 1, id + ': ui_template in the row slot (order ' + order + ', w4; v0.5.7 replaced the static ui_button)');
    check(t.fwdInMessages === false, id + ' does NOT forward the row line msgs (they only drive the label)');
    check(JSON.stringify(t.wires) === JSON.stringify([wires]), id + ' wires -> ' + wires[0] + ' (the press still delegates to its own updater)');
    check(t.format.includes(click), id + ' template click sends the updater button message');
    check(t.format.includes('UPDATE AVAILABLE') && t.format.includes("'Update'"), id + ' maps update-available -> Update');
    check(t.format.includes('up to date') && t.format.includes('(newer than') && t.format.includes("'Re-install'"), id + ' maps up-to-date / newer-than -> Re-install');
    check(t.format.includes("'Update / re-install'"), id + ' neutral label (also not-found / check-failed; a true Install is v0.6.0 scope)');
    check(!t.format.includes("'Install'"), id + ' has NO Install state');
    check(t.format.includes(cls), id + ' css class ' + cls);
    check((t.format.match(/indexOf/g) || []).length === 3, id + ' relabels only on the mapped states (transient texts keep the label)');
});
for (const id of ['fm.btn.upd.somfy', 'fm.btn.upd.climate', 'fm.btn.upd.bridge', 'fm.btn.upd.wptab']) {
    check(!TAB.some(n => n.id === id), id + ' ui_button fully replaced by the template (v0.5.7)');
}

// ---------- structural: WP row state-aware template button (v0.5.3) ----------
const tplBtn = N('fm.tpl.upd.wp');
check(tplBtn.type === 'ui_template' && tplBtn.group === 'fm.grp.flows' && tplBtn.order === 15 && tplBtn.width === 4 && tplBtn.height === 1, 'fm.tpl.upd.wp: ui_template in the WP row slot (order 15, w4)');
check(tplBtn.fwdInMessages === false, 'fm.tpl.upd.wp does NOT forward the WP line msgs into fm.brain (they only drive the label)');
check(JSON.stringify(tplBtn.wires) === JSON.stringify([['fm.brain']]), 'fm.tpl.upd.wp -> fm.brain');
check(tplBtn.x === 60 && (tplBtn.x - 60) % 320 === 0 && tplBtn.y === 960 && tplBtn.y % 80 === 0, 'fm.tpl.upd.wp sits on the editor grid');
check(tplBtn.format.includes("send({payload:'instwp',topic:'WP update tab'})"), 'template click sends the instwp press');
check(tplBtn.format.includes('not installed') && tplBtn.format.includes('not found in live flows') && tplBtn.format.includes("'Install'"), 'template maps not-installed -> Install (and still matches the pre-0.5.8 wording for a persisted stale line)');
check(tplBtn.format.includes('UPDATE AVAILABLE') && tplBtn.format.includes("'Update'"), 'template maps update-available -> Update');
check(tplBtn.format.includes('up to date') && tplBtn.format.includes('(newer than') && tplBtn.format.includes("'Re-install'"), 'template maps up-to-date / newer-than / installed -> Re-install');
check(tplBtn.format.includes("'Install / update'"), 'template neutral label before any check ran');
check((tplBtn.format.match(/indexOf/g) || []).length >= 6, 'template only relabels on the mapped states (transient texts keep the label)');
check(tplBtn.format.includes('Re-install when it is already up to date'), 'template tooltip explains the three states');
check(!TAB.some(n => n.id === 'fm.btn.upd.wp'), 'the v0.5.2 WP row ui_button is fully replaced by the template');

// ---------- structural: FM row state-aware template button (v0.5.5) ----------
const tplFm = N('fm.tpl.upd.fm');
check(tplFm.type === 'ui_template' && tplFm.group === 'fm.grp.flows' && tplFm.order === 18 && tplFm.width === 4 && tplFm.height === 1, 'fm.tpl.upd.fm: ui_template in the FM row slot (order 18, w4; replaced the static fm.btn.updfm)');
check(tplFm.fwdInMessages === false, 'fm.tpl.upd.fm does NOT forward the FM line msgs into fm.brain (they only drive the label)');
check(JSON.stringify(tplFm.wires) === JSON.stringify([['fm.brain']]), 'fm.tpl.upd.fm -> fm.brain');
check(tplFm.x === 60 && (tplFm.x - 60) % 320 === 0 && tplFm.y === 800 && tplFm.y % 80 === 0, 'fm.tpl.upd.fm sits on the editor grid');
check(tplFm.format.includes("send({payload:'selfupdate',topic:'fm'})"), 'fm template click sends the selfupdate press');
check(tplFm.format.includes('UPDATE AVAILABLE') && tplFm.format.includes("'Update'"), 'fm template maps update-available -> Update');
check(tplFm.format.includes('up to date') && tplFm.format.includes('(newer than') && tplFm.format.includes('· deployed') && tplFm.format.includes('· re-installed') && tplFm.format.includes("'Re-install'"), 'fm template maps up-to-date / newer-than / deployed / re-installed -> Re-install');
check(tplFm.format.includes("'Update / re-install'"), 'fm template neutral label before any check ran');
check(!tplFm.format.includes('not installed'), 'fm template has NO Install state (the manager cannot be absent)');
check((tplFm.format.match(/indexOf/g) || []).length >= 5, 'fm template only relabels on the mapped states (transient texts keep the label)');
check(tplFm.format.includes('Re-install when the manager is already up to date'), 'fm template tooltip explains the two states');
check(!TAB.some(n => n.id === 'fm.btn.updfm'), 'the FM row ui_button is fully replaced by the template');

// ---------- structural: wiring ----------
const brain = N('fm.brain');
check(brain.type === 'function' && brain.outputs === 10, 'brain 10 outputs (v0.5.17: 6 lines + status + the ride-echo line + the update lines)');
check(JSON.stringify(brain.wires[0]) === JSON.stringify(['fm.http']), 'brain out0 -> fm.http');
for (let i = 0; i < 4; i++) check(JSON.stringify(brain.wires[1 + i]) === JSON.stringify([textIds[i], rowTplContracts[i][0]]), 'brain out' + (1 + i) + ' -> ' + textIds[i] + ' + the state-aware template button (v0.5.7)');
check(JSON.stringify(brain.wires[5]) === JSON.stringify(['fm.ui.wp', 'fm.tpl.upd.wp']), 'brain out5 -> WP line text + the state-aware template button');
check(JSON.stringify(brain.wires[6]) === JSON.stringify(['fm.ui.fm', 'fm.tpl.upd.fm']), 'brain out6 -> FM line text + the state-aware template button');
check(JSON.stringify(brain.wires[7]) === JSON.stringify(['fm.ui.status', 'fm.toast.gate', 'fm.log']), 'brain out7 -> status + toast gate + fm.log (v0.5.15: the gate drops boot-check toasts; v0.5.9 added the machine history)');
check(JSON.stringify(brain.wires[8]) === JSON.stringify(['fm.log']), 'brain out8 -> fm.log only (v0.5.16: the ride echo feeds the machine history)');
check(JSON.stringify(brain.wires[9]) === JSON.stringify(['fm.log']), 'brain out9 -> fm.log only (v0.5.17: one update line per outdated flow)');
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
check(JSON.stringify(boot.wires) === JSON.stringify([['fm.verfn', 'fm.log']]), 'boot -> verfn + fm.log (single output, two targets)');
const verfn = N('fm.verfn');
check(verfn.type === 'function' && verfn.outputs === 7, 'verfn 7 outputs (v0.5.2: 6 lines + status)');
for (let i = 0; i < 4; i++) check(JSON.stringify(verfn.wires[i]) === JSON.stringify([textIds[i], rowTplContracts[i][0]]), 'verfn out' + i + ' -> ' + textIds[i] + ' + the state-aware template button (v0.5.7)');
check(JSON.stringify(verfn.wires[4]) === JSON.stringify(['fm.ui.wp', 'fm.tpl.upd.wp']), 'verfn out4 -> WP line text + the state-aware template button');
check(JSON.stringify(verfn.wires[5]) === JSON.stringify(['fm.ui.fm', 'fm.tpl.upd.fm']), 'verfn out5 -> FM line text + the state-aware template button');
check(JSON.stringify(verfn.wires[6]) === JSON.stringify(['fm.ui.status', 'fm.log']), 'verfn out6 -> status + fm.log (boot verdicts reach the history)');
check(!JSON.stringify(verfn.wires).includes('fm.toast'), 'boot restore does NOT toast');

// ---------- structural: reset button (v0.5.7 escape hatch) ----------
const rbtn = N('fm.btn.reset');
check(rbtn.type === 'ui_button' && rbtn.group === 'fm.grp.backup' && rbtn.order === 8 && rbtn.width === 6 && rbtn.height === 1, 'fm.btn.reset: Backup & admin, order 8, w6 (v0.5.11: pairs with the Password input, above the removal row)');
check(rbtn.payload === 'reset' && rbtn.payloadType === 'str' && rbtn.topic === 'fm', 'fm.btn.reset sends the reset press');
check(JSON.stringify(rbtn.wires) === JSON.stringify([['fm.brain']]), 'fm.btn.reset -> fm.brain');
check((rbtn.tooltip || '').includes('Never guarded') && (rbtn.tooltip || '').includes('Nothing is deployed'), 'fm.btn.reset tooltip explains the hatch');
check(brain.func.indexOf("if (msg.payload === 'reset')") !== -1 && brain.func.indexOf("if (msg.payload === 'reset')") < brain.func.indexOf('// ---- [Check all flows] button ----'), 'reset handler sits BEFORE the check handler (never guarded)');
check(brain.func.indexOf('FM_*Pending markers survive') !== -1, 'reset handler documents that the pending markers survive');

// ---------- structural: safety (check machine read-only; self-update scoped) ----------
const bf = brain.func;
const iSelf = bf.indexOf('// self-update machine');
const iRm = bf.indexOf('// removal machine');
const iCheck = bf.indexOf('// check machine');
must(iSelf > 0 && iRm > iSelf && iCheck > iRm, 'brain has self + removal + check machine sections');
const selfSec = bf.slice(iSelf, iRm), rmSec = bf.slice(iRm, iCheck), checkSec = bf.slice(iCheck);
checkSec.split('\n').forEach((ln, i) => {
    if (ln.includes("adminBase + '/flows'") && !ln.includes("msg.method === 'POST'")) check(ln.includes("method: 'GET'"), 'check machine: every /flows call is a GET (line ' + (i + 1) + ')');
});
check(checkSec.split('\n').every(ln => !(ln.includes("adminBase + '/flows'") && ln.includes("'POST'") && !ln.includes("msg.method === 'POST'"))), 'check machine never POSTs to /flows');
check(checkSec.includes("adminBase + '/auth/token'"), 'check machine POST only targets /auth/token');
selfSec.split('\n').forEach((ln, i, arr) => {
    if (ln.includes("adminBase + '/flows'") && ln.includes("'POST'")) check(arr.slice(Math.max(0, i - 3), i).some(x => x.includes('Node-RED-Deployment-Type')), 'self machine: POST /flows line follows the full deploy header');
});
check(selfSec.includes("'Node-RED-Deployment-Type': 'full'"), 'self machine deploys with Node-RED-Deployment-Type full');
check(selfSec.includes('rev: sf.rev'), 'self machine POST body carries the rev');
// removal machine (v0.5.0: generalized): same deploy discipline as the self-update
rmSec.split('\n').forEach((ln, i, arr) => {
    if (ln.includes("adminBase + '/flows'") && ln.includes("'POST'")) check(arr.slice(Math.max(0, i - 3), i).some(x => x.includes('Node-RED-Deployment-Type')), 'removal machine: POST /flows line follows the full deploy header');
    if (ln.includes("adminBase + '/flows'") && !ln.includes("'POST'")) check(ln.includes("method: 'GET'") || ln.includes('msg.method'), 'removal machine: every other /flows call is a GET or a stray-guard (line ' + (i + 1) + ')');
});
check(rmSec.includes("'Node-RED-Deployment-Type': 'full'"), 'removal machine deploys with Node-RED-Deployment-Type full');
check(rmSec.includes('rev: rev'), 'removal machine POST body carries the fresh rev');
check(rmSec.includes('FM_rmSnapshot') && rmSec.includes('FM_rmPending'), 'removal machine writes the snapshot + in-flight marker');
check(rmSec.includes('function classifyTarget'), 'removal machine classifies the target (wp + registry kinds)');
check(rmSec.includes('function resolveEntryTab') && rmSec.includes('function tangleReport'), 'registry targets resolve via the marker; tangles are reported by name');
check(rmSec.includes('/^WP Update$/i') && rmSec.includes('/^wpu/i'), 'wp gates: exact tab-name match + wpu id ownership');
check(rmSec.includes('changelog-node') && rmSec.includes('fm.tab.0001') && rmSec.includes('not fully self-contained'), 'registry gates: marker kinds resolve, the manager tab refuses, fm nodes on a target tab refuse');
check(rmSec.includes('tangle(s): ') && rmSec.includes('untangle first'), 'entanglement gate refuses with named tangles instead of deleting');
check(N('fm.verfn').func.includes("flow.get('FM_rmPending', 'file')"), 'verfn reads the removal pending marker (flow file store)');
check(!/ghp_|github_pat|Bearer [A-Za-z0-9]{20,}/.test(tabT), 'no embedded tokens in the tab');
check(bf.includes("env.get('FM_ADMIN_BASE')") && bf.includes('http://127.0.0.1:1880'), 'admin base defaults to loopback');
check(bf.includes('FM_selfSnapshot'), 'brain writes a pre-deploy snapshot');
check(bf.includes('FM_selfPending'), 'brain writes the in-flight marker before the POST');

// ---------- structural: registry + version ----------
check(VER.version === '0.5.17', 'version.json is 0.5.17');
check(tabNode.info.includes('v' + VER.version), 'tab info marker matches version.json');
check(JSON.stringify(JSON.parse(flowsT), null, 2) + '\n' === flowsT, 'flows.json roundtrip');
check(typeof REG.comment === 'string' && REG.comment.length > 40, 'registry has an explanatory comment');
check(Array.isArray(REG.flows) && REG.flows.length === 6, 'registry has exactly 6 flows');
const expectRepos = ['MikeyMan83/NR-Somfy', 'MikeyMan83/NR-Climate', 'MikeyMan83/HeishamonNR-ha-bridge', 'edterbak/HeishaMoNR', 'MikeyMan83/HeishamonNR-update-tab', 'MikeyMan83/NR-FlowManager'];
REG.flows.forEach((f, i) => {
    check(f.repo === expectRepos[i], 'registry[' + i + '] repo pinned: ' + f.repo);
    check(f.name === textLabels[i], 'registry[' + i + '] name matches ui_text order: ' + f.name);
    check(f.marker && f.marker.kind && (f.marker.kind === 'changelog-node' || f.marker.id), 'registry[' + i + '] has a marker');
});
check(JSON.stringify(REG.flows[0].marker) === JSON.stringify({ kind: 'tab-info', id: '743a62898f598be4' }), 'somfy marker');
check(JSON.stringify(REG.flows[1].marker) === JSON.stringify({ kind: 'inject-payload', id: 'clu0002' }), 'climate marker');
check(JSON.stringify(REG.flows[2].marker) === JSON.stringify({ kind: 'tab-info', id: 'habridge.tab.0001' }), 'bridge marker');
check(JSON.stringify(REG.flows[3].marker) === JSON.stringify({ kind: 'changelog-node', id: 'line-changelog' }), 'HeishaMoNR marker (changelog-node scans live flows by name; the id is a dummy required by fm <= 0.2.2 registry validation and ignored by this kind)');
check(JSON.stringify(REG.flows[4].marker) === JSON.stringify({ kind: 'tab-field', id: 'wpu-tab-0001', field: 'version', fallback: { kind: 'field-version', id: 'wpu00c2', field: 'payload' } }), 'WP update tab marker (tab-field on the wpu tab node; field-version fallback for editor-stripped fields)');
check(JSON.stringify(REG.flows[5].marker) === JSON.stringify({ kind: 'tab-info', id: 'fm.tab.0001' }), 'manager marker (self, tab-info on fm.tab.0001)');
['tab-info', 'tab-field', 'inject-payload', 'field-version', 'changelog-node'].forEach(k => check(bf.includes("'" + k + "'"), 'brain implements marker kind ' + k));
check(bf.includes('marker.fallback'), 'brain implements the marker fallback chain');
check(bf.includes('flows \\((\\d+\\.\\d+\\.\\d+) stable\\)\\.json'), 'brain implements the repo-scan fallback (no version.json -> "flows (X.Y.Z stable).json")');
check(bf.includes("API + flow.repo + '/contents/'"), 'repo scan lists the repo root via the contents API');
check(bf.includes('MAX_LINES = 6'), 'MAX_LINES is 6 (6 status lines)');

// ---------- logic: fm.brain - check machine ----------
const runBrain = (msg, ctx, envVars) => mkFn(bf)(msg, mkEnv(envVars || {}), ctx, {}, ctx.flow);
const req = (m) => m && m.method === 'GET' && m.url ? m : null;
const isFail = (r) => r[7] && typeof r[7].payload === 'string' && r[7].payload.startsWith('Check failed:');
const isSelfFail = (r) => r[6] && typeof r[6].payload === 'string' && r[6].payload.startsWith('update failed (');
const VERS = ['0.7.19', '0.6.11', '1.5.2', '26.5.1', '4.12.15', '0.5.17'];

// press the button
let ctx = mkCtx();
let r = runBrain({ payload: 'check' }, ctx, {});
check(req(r[0]) && r[0].url === regURL, 'press -> GET registry');
check(r[0].headers['Accept'] === 'application/vnd.github+json', 'GitHub Accept header');
check(r[0].headers['User-Agent'] === 'NR-FlowManager', 'GitHub User-Agent header');
check(r[7].payload === 'Fetching the flow registry...', 'press status message');
check(r[1] === null && r[2] === null && r[3] === null && r[4] === null && r[6] === null, 'press leaves flow lines untouched');

// registry failures (a fail clears the state, so re-press before each)
const retryReg = (pl, code) => { runBrain({ payload: 'check' }, ctx, {}); return runBrain({ statusCode: code, payload: pl }, ctx, {}); };
r = retryReg('', 404); check(isFail(r) && r[7].payload.includes('registry HTTP 404'), 'registry 404 -> fail');
r = retryReg('not json', 200); check(isFail(r) && r[7].payload.includes('not valid JSON'), 'registry invalid JSON -> fail');
r = retryReg(ghEnv({ nope: 1 }), 200); check(isFail(r) && r[7].payload.includes('no flows'), 'registry without flows -> fail');
r = retryReg(ghEnv({ flows: [{ name: 'x' }] }), 200); check(isFail(r) && r[7].payload.includes('missing name/repo/marker'), 'registry entry missing marker -> fail');
check(ctx.flow._file.FM_lastCheck && ctx.flow._file.FM_lastCheck.status.startsWith('Check failed:'), 'fail persisted to file store');

// good registry -> first version.json
ctx = mkCtx();
runBrain({ payload: 'check' }, ctx, {});
r = runBrain({ statusCode: 200, payload: ghEnv(REG) }, ctx, {});
check(req(r[0]) && r[0].url === verURL('NR-Somfy'), 'registry ok -> GET somfy version.json');
check(r[7].payload === 'Checking Somfy update (1/6)...', 'per-flow status message');

// per-flow versions, then GET /flows
r = runBrain({ statusCode: 200, payload: ghEnv({ version: VERS[0] }) }, ctx, {});
check(req(r[0]) && r[0].url === verURL('NR-Climate') && r[7].payload === 'Checking Climate update (2/6)...', 'ver 1 ok -> next flow');
r = runBrain({ statusCode: 200, payload: ghEnv({ version: VERS[1] }) }, ctx, {});
r = runBrain({ statusCode: 200, payload: ghEnv({ version: VERS[2] }) }, ctx, {});
check(ctx._mem.st.check.results[1].remote === '0.6.11', 'climate remote recorded');
r = runBrain({ statusCode: 200, payload: ghEnv({ version: VERS[3] }) }, ctx, {});
check(req(r[0]) && r[0].url === verURL('HeishamonNR-update-tab'), '4th flow -> WP update tab version.json');
r = runBrain({ statusCode: 200, payload: ghEnv({ version: VERS[4] }) }, ctx, {});
check(req(r[0]) && r[0].url === verURL('NR-FlowManager'), '5th flow -> manager version.json');
r = runBrain({ statusCode: 200, payload: ghEnv({ version: VERS[5] }) }, ctx, {});
check(req(r[0]) && r[0].url === 'http://127.0.0.1:1880/flows', 'after last version -> GET /flows (loopback default)');
check(r[0].headers['Accept'] === 'application/json', '/flows Accept header');
check(r[0].headers['Node-RED-API-Version'] === 'v2', '/flows Node-RED-API-Version v2 header');

// live flows fixtures: somfy up-to-date, climate UPDATE, bridge up-to-date, heisha absent, WP update tab present at 4.12.15, fm present
const live = [
    { id: '743a62898f598be4', type: 'tab', info: 'NR-Somfy - Somfy Tahoma APIs tab, v0.7.19. Self-update.' },
    { id: 'clu0002', type: 'inject', props: [{ p: 'payload', v: '0.6.10' }] },
    { id: 'habridge.tab.0001', type: 'tab', info: 'HA Bridge v1.5.2 (see version.json / CHANGELOG.md)' },
    { id: '4158a6db1a01f479', type: 'tab', info: 'climate' },
    { id: 'wpu-tab-0001', type: 'tab', label: 'WP Update', version: '4.12.15' },
    { id: 'fm.tab.0001', type: 'tab', info: 'NR-FlowManager - Flow manager, v0.5.17.' }
];
r = runBrain({ statusCode: 200, payload: JSON.stringify({ flows: live, rev: 42 }) }, ctx, {});
check(r[1].payload === '0.7.19 · up to date', 'somfy line: up to date');
check(r[2].payload === '0.6.11 · UPDATE AVAILABLE', 'climate line: UPDATE AVAILABLE');
check(r[3].payload === '1.5.2 · up to date', 'bridge line: up to date');
check(r[4].payload === '26.5.1 · not installed', 'HeishaMoNR line: not installed (no changelog node)');
check(r[5].payload === '4.12.15 · up to date', 'WP update tab line: up to date (tab-field marker)');
check(r[6].payload === '0.5.17 · up to date', 'manager line: up to date (reads its own tab marker)');
check(r[7].payload.startsWith('Checked 6 flow(s): 1 update(s) available'), 'status summary (v2 envelope shape)');
check(r[9] && Array.isArray(r[9]) && r[9].length === 1 && r[9][0].payload === 'Update available: Climate update 0.6.10 → 0.6.11.', 'update lines: exactly one history line per outdated flow on out9 (v0.5.17)');
check(ctx.flow._file.FM_lastCheck && ctx.flow._file.FM_lastCheck.lines.length === 6, 'report persisted to file store');
check(ctx._mem.st.check === null, 'check state cleared after report');
check(!r[0], 'no further HTTP request after report');
check(/ · checked \d{1,2}-\d{1,2} \d{2}:\d{2}\.$/.test(r[7].payload), 'status ends with the checked-stamp');

// ---------- logic: ride echo (v0.5.16) ----------
check(r[8] === null, 'ride echo: the first check on a fresh instance emits no ride line');
check(ctx.flow._file.FM_lastVers && ctx.flow._file.FM_lastVers['Climate update'] === '0.6.10', 'ride echo: the installed-version baseline is persisted (file store)');
check(ctx.flow._file.FM_lastVers && ctx.flow._file.FM_lastVers['Flow manager'] === undefined, 'ride echo: the manager row is exempt from the baseline');
// a delegated ride lands: climate live 0.6.11, everything else unchanged
const live2 = live.map(n => n.id === 'clu0002' ? { id: 'clu0002', type: 'inject', props: [{ p: 'payload', v: '0.6.11' }] } : n);
runBrain({ payload: 'check' }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv(REG) }, ctx, {});
VERS.forEach(v => runBrain({ statusCode: 200, payload: ghEnv({ version: v }) }, ctx, {}));
r = runBrain({ statusCode: 200, payload: JSON.stringify({ flows: live2, rev: 43 }) }, ctx, {});
check(r[8] && r[8].payload === 'Ride detected: Climate update 0.6.10 → 0.6.11.', 'ride echo: a version change lands exactly one ride line');
check(ctx.flow._file.FM_lastVers['Climate update'] === '0.6.11', 'ride echo: the baseline is updated after the ride');
check(r[7].payload.startsWith('Checked 6 flow(s): 0 update(s) available'), 'ride echo: the ride does not disturb the report itself');
// an unchanged re-check stays silent
runBrain({ payload: 'check' }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv(REG) }, ctx, {});
VERS.forEach(v => runBrain({ statusCode: 200, payload: ghEnv({ version: v }) }, ctx, {}));
r = runBrain({ statusCode: 200, payload: JSON.stringify({ flows: live2, rev: 44 }) }, ctx, {});
check(r[8] === null, 'ride echo: an unchanged re-check stays silent');
check(r[9] === null, 'update lines: nothing when every flow is current');
// a manager-only version change never rides (fm.verfn owns the manager verdict)
const live3 = live2.map(n => n.id === 'fm.tab.0001' ? { id: 'fm.tab.0001', type: 'tab', info: 'NR-FlowManager - Flow manager, v9.9.9.' } : n);
runBrain({ payload: 'check' }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv(REG) }, ctx, {});
VERS.forEach(v => runBrain({ statusCode: 200, payload: ghEnv({ version: v }) }, ctx, {}));
r = runBrain({ statusCode: 200, payload: JSON.stringify({ flows: live3, rev: 45 }) }, ctx, {});
check(r[8] === null, 'ride echo: a manager-only change never rides');

// ---------- logic: automatic boot check (v0.5.15) ----------
const gate = N('fm.toast.gate');
check(gate.type === 'function' && gate.outputs === 1 && JSON.stringify(gate.wires) === JSON.stringify([['fm.toast']]), 'fm.toast.gate -> fm.toast (the toast end node)');
const runGate = (m) => mkFn(gate.func)(m, mkEnv({}), mkCtx(), {}, mkCtx().flow);
check(runGate({ payload: 'silent', _fmSilent: true }) === null, 'gate drops _fmSilent statuses (boot checks never toast)');
const gm = runGate({ payload: 'manual' });
check(gm && gm.payload === 'manual', 'gate passes manual statuses through unchanged');
const bootchk = N('fm.boot.chk');
check(bootchk.type === 'inject' && bootchk.once === true && bootchk.onceDelay === '30' && bootchk.payload === 'bootchk' && bootchk.payloadType === 'str', 'boot check inject: once, 30 s delay, payload bootchk');
check(JSON.stringify(bootchk.wires) === JSON.stringify([['fm.brain']]), 'boot check inject -> fm.brain');
// clean boot -> the check machine starts, silently
ctx = mkCtx();
r = runBrain({ payload: 'bootchk' }, ctx, {});
check(req(r[0]) && r[0].url === regURL, 'bootchk -> GET registry');
check(r[7].payload === 'Boot check: fetching the flow registry...', 'bootchk status message');
check(r[7]._fmSilent === true, 'bootchk statuses are toast-silent (out tags _fmSilent while st.check.boot is set)');
check(ctx._mem.st.check && ctx._mem.st.check.boot === true, 'bootchk arms the machine with the boot flag');
// anything in flight -> silent skip, no nagging, no state damage
ctx = mkCtx();
ctx._mem.st = { self: { phase: 'flows' } };
check(runBrain({ payload: 'bootchk' }, ctx, {}) === null, 'bootchk skips silently while a self-update runs');
ctx = mkCtx();
ctx._mem.st = { check: { phase: 'registry', idx: 0, results: [] } };
check(runBrain({ payload: 'bootchk' }, ctx, {}) === null, 'bootchk skips silently while a check runs');
// boot fail -> one silent line, the last good report stays
ctx = mkCtx();
ctx.flow._file.FM_lastCheck = { lines: ['a'], status: 'old report', at: 't' };
runBrain({ payload: 'bootchk' }, ctx, {});
r = runBrain({ statusCode: 404, payload: '' }, ctx, {});
check(r[7].payload.startsWith('Boot check failed: registry HTTP 404') && r[7].payload.includes('last report stays'), 'boot fail: status says the report stays');
check(r[7]._fmSilent === true, 'boot fail status is toast-silent');
check(ctx.flow._file.FM_lastCheck && ctx.flow._file.FM_lastCheck.status === 'old report', 'boot fail never overwrites FM_lastCheck');
check(ctx._mem.st.check === null, 'boot fail clears the machine state');
// full boot check: same report as a manual press, but the summary is silent
ctx = mkCtx();
runBrain({ payload: 'bootchk' }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv(REG) }, ctx, {});
VERS.forEach(v => runBrain({ statusCode: 200, payload: ghEnv({ version: v }) }, ctx, {}));
r = runBrain({ statusCode: 200, payload: { flows: live, rev: 44 } }, ctx, {});
check(r[6].payload === '0.5.17 · up to date', 'boot check: full report (manager line)');
check(r[7].payload.startsWith('Checked 6 flow(s): 1 update(s) available'), 'boot check completes with the summary');
check(r[7]._fmSilent === true, 'the boot summary is toast-silent (wasBoot survives the machine-state clear)');
check(ctx.flow._file.FM_lastCheck && ctx.flow._file.FM_lastCheck.lines.length === 6, 'boot check persists the fresh report');
check(ctx.flow._file.FM_selfPending === null, 'the boot check clears a stale self verdict marker');
check(ctx._mem.st.check === null, 'boot check clears the machine state');
// manual presses stay audible
ctx = mkCtx();
r = runBrain({ payload: 'check' }, ctx, {});
check(r[7].payload === 'Fetching the flow registry...' && r[7]._fmSilent === undefined, 'manual check statuses keep their toasts');

// ---------- logic: repo-scan fallback (v0.3.2, live-found: Ed's repo has no version.json) ----------
ctx = mkCtx();
runBrain({ payload: 'check' }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv(REG) }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv({ version: VERS[0] }) }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv({ version: VERS[1] }) }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv({ version: VERS[2] }) }, ctx, {});
// 4th flow (HeishaMoNR) version.json -> 404: fall back to a repo-root scan
r = runBrain({ statusCode: 404, payload: { message: 'Not Found' } }, ctx, {});
check(req(r[0]) && r[0].url === 'https://api.github.com/repos/edterbak/HeishaMoNR/contents/', 'ver 404 -> repo-root scan (contents API)');
check(r[0].headers['Accept'] === 'application/vnd.github+json', 'repo scan keeps the GitHub API headers');
check(r[7].payload === 'Checking HeishaMoNR (4/6)... (repo scan)', 'scan status message');
// the scan lists "flows (X.Y.Z stable).json" files; the best pick wins
r = runBrain({ statusCode: 200, payload: [{ name: 'README.md' }, { name: 'flows (26.5.0 stable).json' }, { name: 'flows (26.5.1 stable).json' }] }, ctx, {});
check(req(r[0]) && r[0].url === verURL('HeishamonNR-update-tab'), 'scan recorded -> next flow: the WP update tab');
check(ctx._mem.st.check.results[3].remote === '26.5.1' && !ctx._mem.st.check.results[3].err, 'scan picks the best "flows (X.Y.Z stable).json" (26.5.1 over 26.5.0)');
check(ctx._mem.st.check.scan === false, 'scan flag cleared after the listing');
runBrain({ statusCode: 200, payload: ghEnv({ version: VERS[4] }) }, ctx, {});
r = runBrain({ statusCode: 200, payload: ghEnv({ version: VERS[5] }) }, ctx, {});
check(req(r[0]) && r[0].url === 'http://127.0.0.1:1880/flows', 'run continues after the scan -> GET /flows');
r = runBrain({ statusCode: 200, payload: JSON.stringify({ flows: live, rev: 43 }) }, ctx, {});
check(r[4].payload === '26.5.1 · not installed', 'scan-derived remote renders like any other remote');

// scan without stable-flow files -> the reason is recorded, the run continues
ctx = mkCtx();
runBrain({ payload: 'check' }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv(REG) }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv({ version: VERS[0] }) }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv({ version: VERS[1] }) }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv({ version: VERS[2] }) }, ctx, {});
runBrain({ statusCode: 404, payload: { message: 'Not Found' } }, ctx, {});
r = runBrain({ statusCode: 200, payload: [{ name: 'README.md' }] }, ctx, {});
check(req(r[0]) && r[0].url === verURL('HeishamonNR-update-tab'), 'empty scan -> next flow: the WP update tab (no abort)');
check(ctx._mem.st.check.results[3].err === 'no version.json and no "flows (X.Y.Z stable).json" in the repo root', 'empty scan records the reason');

// the scan itself fails (rate limit) -> the HTTP code is recorded, the run continues
ctx = mkCtx();
runBrain({ payload: 'check' }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv(REG) }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv({ version: VERS[0] }) }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv({ version: VERS[1] }) }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv({ version: VERS[2] }) }, ctx, {});
runBrain({ statusCode: 404, payload: { message: 'Not Found' } }, ctx, {});
r = runBrain({ statusCode: 403, payload: { message: 'rate limited' } }, ctx, {});
check(req(r[0]) && r[0].url === verURL('HeishamonNR-update-tab'), 'failed scan -> next flow: the WP update tab (no abort)');
check(ctx._mem.st.check.results[3].err === 'repo scan HTTP 403', 'failed scan records the HTTP code');

// a 500 does NOT trigger a scan (only a missing version.json scans; other errors fail fast)
ctx = mkCtx();
runBrain({ payload: 'check' }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv(REG) }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv({ version: VERS[0] }) }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv({ version: VERS[1] }) }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv({ version: VERS[2] }) }, ctx, {});
r = runBrain({ statusCode: 500, payload: 'Server Error' }, ctx, {});
check(req(r[0]) && r[0].url === verURL('HeishamonNR-update-tab'), 'ver 500 -> next flow directly (no scan)');
check(ctx._mem.st.check.results[3].err === 'HTTP 500', 'ver 500 records the code without scanning');

// ---------- logic: ret:'obj' semantics (fm.http parses successful responses) ----------
ctx = mkCtx();
runBrain({ payload: 'check' }, ctx, {});
r = runBrain({ statusCode: 200, payload: JSON.parse(ghEnv(REG)) }, ctx, {});
check(req(r[0]) && r[0].url === verURL('NR-Somfy'), 'ret obj: registry arrives as a parsed object');
VERS.forEach(v => runBrain({ statusCode: 200, payload: JSON.parse(ghEnv({ version: v })) }, ctx, {}));
r = runBrain({ statusCode: 200, payload: { flows: live, rev: 9 } }, ctx, {});
check(r[1].payload === '0.7.19 · up to date' && r[2].payload === '0.6.11 · UPDATE AVAILABLE' && r[4].payload === '26.5.1 · not installed' && r[5].payload === '4.12.15 · up to date' && r[6].payload === '0.5.17 · up to date', 'ret obj: /flows arrives as the parsed v2 object');
check(r[7].payload.startsWith('Checked 6 flow(s): 1 update(s) available'), 'ret obj: full report from parsed payloads');
ctx = mkCtx();
runBrain({ payload: 'check' }, ctx, {});
runBrain({ statusCode: 200, payload: JSON.parse(ghEnv(REG)) }, ctx, {});
VERS.forEach(v => runBrain({ statusCode: 200, payload: JSON.parse(ghEnv({ version: v })) }, ctx, {}));
r = runBrain({ statusCode: 200, payload: live }, ctx, {});
check(r[7].payload.startsWith('Checked 6 flow(s): 1 update(s) available'), 'ret obj: legacy /flows arrives as a parsed array');
ctx = mkCtx();
runBrain({ payload: 'check' }, ctx, { FM_ADMIN_USER: 'a', FM_ADMIN_PASS: 'b' });
runBrain({ statusCode: 200, payload: JSON.parse(ghEnv(REG)) }, ctx, { FM_ADMIN_USER: 'a', FM_ADMIN_PASS: 'b' });
VERS.forEach(v => runBrain({ statusCode: 200, payload: JSON.parse(ghEnv({ version: v })) }, ctx, { FM_ADMIN_USER: 'a', FM_ADMIN_PASS: 'b' }));
r = runBrain({ statusCode: 401 }, ctx, { FM_ADMIN_USER: 'a', FM_ADMIN_PASS: 'b' });
r = runBrain({ statusCode: 200, payload: { access_token: 'tk-obj' } }, ctx, { FM_ADMIN_USER: 'a', FM_ADMIN_PASS: 'b' });
check(r[0].headers['Authorization'] === 'Bearer tk-obj', 'ret obj: parsed token response');
r = runBrain({ statusCode: 200, payload: { flows: live } }, ctx, { FM_ADMIN_USER: 'a', FM_ADMIN_PASS: 'b' });
check(r[7].payload.startsWith('Checked 6 flow(s): 1 update(s) available'), 'ret obj: report after parsed-token auth retry');

// ---------- logic: changelog-node marker (Ed's HeishaMoNR package) ----------
// primary: the 'Line - Changelog' node carries the version in its format field
ctx = mkCtx();
runBrain({ payload: 'check' }, ctx, {});
runBrain({ statusCode: 200, payload: JSON.parse(ghEnv(REG)) }, ctx, {});
VERS.forEach(v => runBrain({ statusCode: 200, payload: JSON.parse(ghEnv({ version: v })) }, ctx, {}));
r = runBrain({ statusCode: 200, payload: { flows: live.concat([
    { id: 'clg1', name: 'Line - Changelog', type: 'ui_template', format: 'Version 26.5.1 Stable' }
]) } }, ctx, {});
check(r[4].payload === '26.5.1 · up to date', 'changelog: primary Line - Changelog format field');
// a first Line - Changelog without a version does not mask a later valid one
ctx = mkCtx();
runBrain({ payload: 'check' }, ctx, {});
runBrain({ statusCode: 200, payload: JSON.parse(ghEnv(REG)) }, ctx, {});
VERS.forEach(v => runBrain({ statusCode: 200, payload: JSON.parse(ghEnv({ version: v })) }, ctx, {}));
r = runBrain({ statusCode: 200, payload: { flows: live.concat([
    { id: 'clg1', name: 'Line - Changelog', type: 'ui_template', format: '<hr/>' },
    { id: 'clg2', name: 'Line - Changelog', type: 'ui_template', format: 'Version 26.5.0 Stable' }
]) } }, ctx, {});
check(r[4].payload === '26.5.1 · UPDATE AVAILABLE', 'changelog: versionless first match does not mask the valid one');
// renamed changelog node -> /changelog/i fallback over format/info/label
ctx = mkCtx();
runBrain({ payload: 'check' }, ctx, {});
runBrain({ statusCode: 200, payload: JSON.parse(ghEnv(REG)) }, ctx, {});
VERS.forEach(v => runBrain({ statusCode: 200, payload: JSON.parse(ghEnv({ version: v })) }, ctx, {}));
r = runBrain({ statusCode: 200, payload: { flows: live.concat([
    { id: 'zz9', name: 'Heisha changelog (renamed)', type: 'ui_template', info: '... Version 26.5.1 Stable ...' }
]) } }, ctx, {});
check(r[4].payload === '26.5.1 · up to date', 'changelog: renamed node detected via the /changelog/i fallback (info field)');
// changelog text without any version -> not found
ctx = mkCtx();
runBrain({ payload: 'check' }, ctx, {});
runBrain({ statusCode: 200, payload: JSON.parse(ghEnv(REG)) }, ctx, {});
VERS.forEach(v => runBrain({ statusCode: 200, payload: JSON.parse(ghEnv({ version: v })) }, ctx, {}));
r = runBrain({ statusCode: 200, payload: { flows: live.concat([
    { id: 'clg9', name: 'Line - Changelog', type: 'ui_template', format: 'no version here' }
]) } }, ctx, {});
check(r[4].payload === '26.5.1 · not installed', 'changelog: no version in the changelog text -> not installed');

// legacy array shape + one failed flow
ctx = mkCtx();
runBrain({ payload: 'check' }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv(REG) }, ctx, {});
VERS.forEach((v, i) => {
    r = runBrain(i === 1 ? { statusCode: 503 } : { statusCode: 200, payload: ghEnv({ version: v }) }, ctx, {});
});
r = runBrain({ statusCode: 200, payload: JSON.stringify(live) }, ctx, {});
check(r[2].payload === 'check failed (HTTP 503)', 'failed flow line reports the error');
check(r[7].payload.startsWith('Checked 6 flow(s): 0 update(s) available, 1 check(s) failed'), 'summary counts failures');
check(r[7].payload.includes('1 check(s) failed: Climate update (HTTP 503)'), 'summary names the failed flow + reason (v0.5.17)');

// installed ahead of remote
ctx = mkCtx();
runBrain({ payload: 'check' }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv(REG) }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv({ version: '0.7.19' }) }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv({ version: '0.6.12' }) }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv({ version: '1.5.2' }) }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv({ version: '26.5.1' }) }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv({ version: '4.12.15' }) }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv({ version: '0.2.2' }) }, ctx, {});
r = runBrain({ statusCode: 200, payload: JSON.stringify({ flows: [
    { id: '743a62898f598be4', type: 'tab', info: 'v0.7.20 local' },
    { id: 'clu0002', type: 'inject', props: [{ p: 'payload', v: '0.6.12' }] },
    { id: 'habridge.tab.0001', type: 'tab', info: 'HA Bridge v1.5.2 (see version.json)' },
    { id: 'clgA', name: 'Line - Changelog', type: 'ui_template', format: 'Version 26.5.0 Stable' },
    { id: 'fm.tab.0001', type: 'tab', info: 'Flow manager, v0.5.17 local' }
] }) }, ctx, {});
check(r[1].payload === '0.7.20 (newer than 0.7.19)', 'installed ahead of remote reported');
check(r[3].payload === '1.5.2 · up to date', 'tab-info marker on bridge');
check(r[4].payload === '26.5.1 · UPDATE AVAILABLE', 'changelog marker: 26.5.1 remote vs 26.5.0 live');
check(r[5].payload === '4.12.15 · not installed', 'WP update tab line: absent from this live set -> not installed');
check(r[6].payload === '0.5.17 (newer than 0.2.2)', 'manager line: installed ahead of remote');

// adminAuth path: 401 without creds
ctx = mkCtx();
runBrain({ payload: 'check' }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv(REG) }, ctx, {});
VERS.forEach(v => runBrain({ statusCode: 200, payload: ghEnv({ version: v }) }, ctx, {}));
r = runBrain({ statusCode: 401 }, ctx, {});
check(isFail(r) && r[7].payload.includes('FM_ADMIN_USER'), '401 without creds -> fail mentions FM_ADMIN_USER');

// adminAuth path: 401 with creds -> token -> retry
ctx = mkCtx();
runBrain({ payload: 'check' }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv(REG) }, ctx, {});
VERS.forEach(v => runBrain({ statusCode: 200, payload: ghEnv({ version: v }) }, ctx, {}));
r = runBrain({ statusCode: 401 }, ctx, { FM_ADMIN_USER: 'admin', FM_ADMIN_PASS: 'secret' });
check(r[0].method === 'POST' && r[0].url === 'http://127.0.0.1:1880/auth/token', '401 with creds -> POST /auth/token');
check(JSON.parse(r[0].payload).username === 'admin' && JSON.parse(r[0].payload).grant_type === 'password', 'token request body');
check(r[0].headers['Content-Type'] === 'application/json', 'token request JSON header');
r = runBrain({ statusCode: 200, payload: JSON.stringify({ access_token: 'tk123' }) }, ctx, { FM_ADMIN_USER: 'admin', FM_ADMIN_PASS: 'secret' });
check(req(r[0]) && r[0].url === 'http://127.0.0.1:1880/flows', 'token ok -> retry GET /flows');
check(r[0].headers['Authorization'] === 'Bearer tk123', 'Bearer retry header');
r = runBrain({ statusCode: 200, payload: JSON.stringify({ flows: live }) }, ctx, {});
check(r[7].payload.startsWith('Checked 6 flow(s): 1 update(s) available'), 'report after auth retry');
// token endpoint fails -> fail
ctx = mkCtx();
runBrain({ payload: 'check' }, ctx, { FM_ADMIN_USER: 'a', FM_ADMIN_PASS: 'b' });
runBrain({ statusCode: 200, payload: ghEnv(REG) }, ctx, { FM_ADMIN_USER: 'a', FM_ADMIN_PASS: 'b' });
VERS.forEach(v => runBrain({ statusCode: 200, payload: ghEnv({ version: v }) }, ctx, { FM_ADMIN_USER: 'a', FM_ADMIN_PASS: 'b' }));
r = runBrain({ statusCode: 401 }, ctx, { FM_ADMIN_USER: 'a', FM_ADMIN_PASS: 'b' });
r = runBrain({ statusCode: 500, payload: 'x' }, ctx, { FM_ADMIN_USER: 'a', FM_ADMIN_PASS: 'b' });
check(isFail(r) && r[7].payload.includes('admin login HTTP 500'), 'token 500 -> fail');
ctx = mkCtx();
runBrain({ payload: 'check' }, ctx, { FM_ADMIN_USER: 'a', FM_ADMIN_PASS: 'b' });
runBrain({ statusCode: 200, payload: ghEnv(REG) }, ctx, { FM_ADMIN_USER: 'a', FM_ADMIN_PASS: 'b' });
VERS.forEach(v => runBrain({ statusCode: 200, payload: ghEnv({ version: v }) }, ctx, { FM_ADMIN_USER: 'a', FM_ADMIN_PASS: 'b' }));
r = runBrain({ statusCode: 401 }, ctx, { FM_ADMIN_USER: 'a', FM_ADMIN_PASS: 'b' });
r = runBrain({ statusCode: 200, payload: JSON.stringify({ nope: 1 }) }, ctx, { FM_ADMIN_USER: 'a', FM_ADMIN_PASS: 'b' });
check(isFail(r) && r[7].payload.includes('access_token'), 'token response without access_token -> fail');

// non-array live flows
ctx = mkCtx();
runBrain({ payload: 'check' }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv(REG) }, ctx, {});
VERS.forEach(v => runBrain({ statusCode: 200, payload: ghEnv({ version: v }) }, ctx, {}));
r = runBrain({ statusCode: 200, payload: '{"flows": {}}' }, ctx, {});
check(isFail(r) && r[7].payload.includes('not an array'), 'non-array flows -> fail');

// network error via catch
ctx = mkCtx();
runBrain({ payload: 'check' }, ctx, {});
r = runBrain({ error: { message: 'ECONNREFUSED' } }, ctx, {});
check(isFail(r) && r[7].payload.includes('network error (registry)'), 'catch error -> fail with phase');

// unexpected message with no check state
ctx = mkCtx();
r = runBrain({ statusCode: 200, payload: ghEnv(REG) }, ctx, {});
check(isFail(r) && r[7].payload.includes('no check in progress'), 'response without check state -> fail');

// 6th registry entry -> unshown
ctx = mkCtx();
const reg6 = { flows: REG.flows.concat([{ name: 'Extra flow', repo: 'MikeyMan83/NR-Climate', marker: { kind: 'tab-info', id: 'xx' } }]) };
runBrain({ payload: 'check' }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv(reg6) }, ctx, {});
VERS.concat(['9.9.9']).forEach(v => runBrain({ statusCode: 200, payload: ghEnv({ version: v }) }, ctx, {}));
r = runBrain({ statusCode: 200, payload: JSON.stringify({ flows: live.concat([{ id: 'xx', type: 'tab', info: 'v9.9.9' }]) }) }, ctx, {});
check(r[7].payload.includes('not shown: Extra flow: 9.9.9 · up to date'), 'registry beyond MAX_LINES reported in status');

// FM_ADMIN_BASE override
ctx = mkCtx();
runBrain({ payload: 'check' }, ctx, { FM_ADMIN_BASE: 'http://nras:1880' });
runBrain({ statusCode: 200, payload: ghEnv(REG) }, ctx, { FM_ADMIN_BASE: 'http://nras:1880' });
VERS.forEach(v => runBrain({ statusCode: 200, payload: ghEnv({ version: v }) }, ctx, { FM_ADMIN_BASE: 'http://nras:1880' }));
r = runBrain({ statusCode: 200, payload: JSON.stringify({ flows: live }) }, ctx, { FM_ADMIN_BASE: 'http://nras:1880' });
check(r[7].payload.includes('Checked 6 flow(s)'), 'FM_ADMIN_BASE override works');

// ---------- logic: fm.brain - self-update machine ----------
const tabURL = GH + 'NR-FlowManager/contents/flow-manager-tab.json';
// live fixture for the self machine: an OLD manager (v0.1.2) + foreign nodes
const selfLive = { flows: [
    { id: '743a62898f598be4', type: 'tab', info: 'NR-Somfy, v0.7.19' },
    { id: 'fm.tab.0001', type: 'tab', info: 'NR-FlowManager - Flow manager, v0.1.2.' },
    { id: 'fm.page', type: 'ui_tab', name: 'Flow manager' },
    { id: 'fm.brain', type: 'function' },
    { id: 'fm.wp0010', type: 'function' },
    { id: 'clu0002', type: 'inject', props: [{ p: 'payload', v: '0.6.14' }] }
], rev: 5 };
// v0.5.5: a live manager AHEAD of the repo must never be downgraded
const selfLiveAhead = { flows: [
    { id: '743a62898f598be4', type: 'tab', info: 'NR-Somfy, v0.7.19' },
    { id: 'fm.tab.0001', type: 'tab', info: 'NR-FlowManager - Flow manager, v9.9.9.' },
    { id: 'clu0002', type: 'inject', props: [{ p: 'payload', v: '0.6.14' }] }
], rev: 5 };

// press the Flow manager row button -> GET /flows (read-only first)
ctx = mkCtx();
r = runBrain({ payload: 'selfupdate' }, ctx, {});
check(req(r[0]) && r[0].url === 'http://127.0.0.1:1880/flows', 'selfupdate press -> GET /flows');
check(r[0].headers['Node-RED-API-Version'] === 'v2', 'self GET /flows v2 header');
check(!r[0].headers['Authorization'], 'no auth header without adminAuth');
check(r[6].payload === 'reading the live flows (read-only)...', 'fm line progress');
check(r[7].payload === 'Checking the manager repo for updates...', 'status progress');

// 401 without creds -> selfFail mentions FM_ADMIN_USER
ctx = mkCtx();
runBrain({ payload: 'selfupdate' }, ctx, {});
r = runBrain({ statusCode: 401 }, ctx, {});
check(isSelfFail(r) && r[7].payload.includes('FM_ADMIN_USER'), 'self 401 without creds -> fail mentions FM_ADMIN_USER');
check(ctx._mem.st.self === null, 'self state cleared after fail');

// 401 with creds -> token -> Bearer retry of the same request
ctx = mkCtx();
runBrain({ payload: 'selfupdate' }, ctx, { FM_ADMIN_USER: 'a', FM_ADMIN_PASS: 'b' });
r = runBrain({ statusCode: 401 }, ctx, { FM_ADMIN_USER: 'a', FM_ADMIN_PASS: 'b' });
check(r[0].method === 'POST' && r[0].url === 'http://127.0.0.1:1880/auth/token', 'self 401 -> POST /auth/token');
r = runBrain({ statusCode: 200, payload: { access_token: 'stk1' } }, ctx, { FM_ADMIN_USER: 'a', FM_ADMIN_PASS: 'b' });
check(req(r[0]) && r[0].url === 'http://127.0.0.1:1880/flows' && r[0].headers['Authorization'] === 'Bearer stk1', 'self token -> Bearer retry GET /flows');

// legacy array (no rev) -> refused
ctx = mkCtx();
runBrain({ payload: 'selfupdate' }, ctx, {});
r = runBrain({ statusCode: 200, payload: selfLive.flows }, ctx, {});
check(isSelfFail(r) && r[6].payload.includes('no rev'), 'self: legacy array without rev -> fail');

// marker missing -> refused
ctx = mkCtx();
runBrain({ payload: 'selfupdate' }, ctx, {});
r = runBrain({ statusCode: 200, payload: { flows: [{ id: 'x1', type: 'tab' }], rev: 3 } }, ctx, {});
check(isSelfFail(r) && r[6].payload.includes('marker not found'), 'self: no fm.tab.0001 marker -> fail');

// good GET /flows -> snapshot + version.json
ctx = mkCtx();
runBrain({ payload: 'selfupdate' }, ctx, {});
r = runBrain({ statusCode: 200, payload: selfLive }, ctx, {});
check(req(r[0]) && r[0].url === verURL('NR-FlowManager'), 'self: live ok -> GET own version.json');
check(ctx.flow._file.FM_selfSnapshot && ctx.flow._file.FM_selfSnapshot.version === '0.1.2', 'self: pre-deploy snapshot persisted (file store)');
check(ctx.flow._file.FM_selfSnapshot.flows.length === 4, 'self: snapshot holds the 4 fm.* nodes (incl. the absorbed cluster)');
check(r[6].payload === '0.1.2 · reading the manager repo...', 'self: fm line shows live version while reading');

// v0.5.5: same version PROCEEDS (the up-to-date short-circuit is gone; Re-install = forced redeploy, the repair path)
r = runBrain({ statusCode: 200, payload: ghEnv({ version: '0.1.2' }) }, ctx, {});
check(req(r[0]) && r[0].url === tabURL, 'self: same version -> still downloads the tab (Re-install)');
check(r[6].payload === '0.1.2 · re-installing - downloading...', 'self: fm line says re-installing');
check(r[7].payload === 'Manager v0.1.2 - re-installing - downloading...', 'self: status says re-installing');
check(ctx._mem.st.self && ctx._mem.st.self.phase === 'tab', 'self: state alive in the tab phase');
// live AHEAD of the repo -> refuse to downgrade (the only remaining short-circuit)
ctx = mkCtx();
runBrain({ payload: 'selfupdate' }, ctx, {});
runBrain({ statusCode: 200, payload: selfLiveAhead }, ctx, {});
r = runBrain({ statusCode: 200, payload: ghEnv({ version: '0.1.2' }) }, ctx, {});
check(!r[0], 'self: live ahead -> no further request');
check(r[6].payload === '9.9.9 (newer than 0.1.2)', 'self: fm line newer-than');
check(r[7].payload === 'Live manager v9.9.9 is newer than the repo (0.1.2); nothing to update.', 'self: downgrade refused');
check(ctx._mem.st.self === null, 'self: state cleared on downgrade refusal');

// newer version -> download tab
ctx = mkCtx();
runBrain({ payload: 'selfupdate' }, ctx, {});
runBrain({ statusCode: 200, payload: selfLive }, ctx, {});
r = runBrain({ statusCode: 200, payload: ghEnv({ version: '0.5.17' }) }, ctx, {});
check(req(r[0]) && r[0].url === tabURL, 'self: newer remote -> GET flow-manager-tab.json');
check(r[6].payload === '0.5.17 · downloading...', 'self: fm line downloading');

// tab download failures (re-run up to the tab phase for each)
const toTab = () => { const c = mkCtx(); runBrain({ payload: 'selfupdate' }, c, {}); runBrain({ statusCode: 200, payload: selfLive }, c, {}); runBrain({ statusCode: 200, payload: ghEnv({ version: '0.5.17' }) }, c, {}); return c; };
ctx = toTab();
r = runBrain({ statusCode: 500, payload: 'x' }, ctx, {});
check(isSelfFail(r) && r[6].payload.includes('flow-manager-tab.json HTTP 500'), 'self: tab 500 -> fail');
ctx = toTab();
r = runBrain({ statusCode: 200, payload: ghEnv({ nope: 1 }) }, ctx, {});
check(isSelfFail(r) && r[6].payload.includes('not a JSON array'), 'self: non-array tab -> fail');
ctx = toTab();
r = runBrain({ statusCode: 200, payload: ghEnv([{ id: 'foreign.node', type: 'function' }]) }, ctx, {});
check(isSelfFail(r) && r[7].payload.includes('non-fm node ids'), 'self: foreign id -> refused');
ctx = toTab();
r = runBrain({ statusCode: 200, payload: ghEnv([{ id: 'fm.a', type: 'function' }, { id: 'fm.a', type: 'function' }]) }, ctx, {});
check(isSelfFail(r) && r[7].payload.includes('duplicate node ids'), 'self: duplicate ids -> refused');
ctx = toTab();
r = runBrain({ statusCode: 200, payload: ghEnv([{ id: 'fm.b', type: 'function' }]) }, ctx, {});
check(isSelfFail(r) && r[7].payload.includes('no fm.tab.0001 tab node'), 'self: no tab node -> refused');
ctx = toTab();
r = runBrain({ statusCode: 200, payload: ghEnv([{ id: 'fm.tab.0001', type: 'tab', info: 'Flow manager, v9.9.9' }]) }, ctx, {});
check(isSelfFail(r) && r[7].payload.includes('does not mention v0.5.17'), 'self: tab info version mismatch -> refused');

// good tab (the real built file) -> palette GET /nodes
ctx = toTab();
r = runBrain({ statusCode: 200, payload: ghEnv(TAB) }, ctx, {});
check(req(r[0]) && r[0].url === 'http://127.0.0.1:1880/nodes', 'self: tab validated -> GET /nodes');
check(r[6].payload === '0.5.17 · checking the palette...', 'self: fm line palette');

// palette failures
const toPalette = () => { const c = toTab(); runBrain({ statusCode: 200, payload: ghEnv(TAB) }, c, {}); return c; };
ctx = toPalette();
r = runBrain({ statusCode: 500, payload: 'x' }, ctx, {});
check(isSelfFail(r) && r[6].payload.includes('GET /nodes HTTP 500'), 'self: /nodes 500 -> fail');
ctx = toPalette();
r = runBrain({ statusCode: 200, payload: 'nope' }, ctx, {});
check(isSelfFail(r) && r[6].payload.includes('no palette list'), 'self: /nodes non-array -> fail');
// missing type in the palette: craft a tab whose only exotic type is absent
ctx = toTab();
runBrain({ statusCode: 200, payload: ghEnv([{ id: 'fm.tab.0001', type: 'tab', info: 'Flow manager, v0.5.17' }, { id: 'fm.x', type: 'ui_nonexistent' }]) }, ctx, {});
r = runBrain({ statusCode: 200, payload: [{ types: ['function', 'inject'] }] }, ctx, {});
check(isSelfFail(r) && r[7].payload.includes('ui_nonexistent'), 'self: missing palette type -> refused');
check(ctx._mem.st.self === null && ctx.flow._file.FM_selfPending == null, 'self: refused palette leaves no pending marker');

// good palette -> deploy POST issued with rev + snapshot + pending marker
const paletteTypes = Array.from(new Set(TAB.map(n => n.type)));
ctx = toPalette();
r = runBrain({ statusCode: 200, payload: [{ types: paletteTypes }] }, ctx, {});
check(r[0] && r[0].method === 'POST' && r[0].url === 'http://127.0.0.1:1880/flows', 'self: palette ok -> POST /flows');
check(r[0].headers['Node-RED-API-Version'] === 'v2' && r[0].headers['Node-RED-Deployment-Type'] === 'full', 'self: POST headers v2 + full');
check(r[0].headers['Content-Type'] === 'application/json', 'self: POST Content-Type');
const postBody = JSON.parse(r[0].payload);
check(postBody.rev === 5, 'self: POST body carries the live rev (5)');
check(postBody.flows.length === 2 + TAB.length, 'self: merged = non-fm live (' + 2 + ') + new tab (' + TAB.length + ')');
check(postBody.flows.filter(n => /^fm\./.test(String(n.id))).length === TAB.length, 'self: merged holds exactly the new fm.* nodes');
check(!postBody.flows.some(n => n.id === 'fm.brain' && n.func === undefined), 'self: merged fm nodes carry their func');
check(ctx.flow._file.FM_selfPending && ctx.flow._file.FM_selfPending.version === '0.5.17' && ctx.flow._file.FM_selfPending.from === '0.1.2', 'self: in-flight marker written before the POST');
check(ctx.flow._file.FM_selfPending.changed === TAB.length && ctx.flow._file.FM_selfPending.total === TAB.length, 'self: marker carries the changed counter (all ' + TAB.length + ' nodes differ from the 0.1.2 live set)');
check(r[7].payload.includes('Deploy sent'), 'self: status says deploy sent');

// v0.5.15 verdict-fix: the landed deploy 200 stays silent - the marker
// survives for fm.verfn (the live 0.5.14 ride cleared it here and the
// restart swallowed the emit: a successful ride with zero trace)
r = runBrain({ statusCode: 200, payload: '' }, ctx, {});
check(r === null, 'self: deploy 200 emits nothing (v0.5.15: verfn owns the verdict)');
check(ctx.flow._file.FM_selfPending && ctx.flow._file.FM_selfPending.version === '0.5.17' && ctx.flow._file.FM_selfPending.from === '0.1.2', 'self: deploy 200 leaves the pending marker in place');
check(ctx.flow._file.FM_selfPending.changed === TAB.length && ctx.flow._file.FM_selfPending.total === TAB.length, 'self: the surviving marker still carries the changed counter');
check(ctx._mem.st.self === null, 'self: state cleared after deploy');
// boot after the landed 200: the verdict lands exactly once, from the marker
r = mkFn(N('fm.verfn').func)({ payload: 'boot' }, mkEnv({}), ctx, {}, ctx.flow);
check(r[5].payload === '0.5.17 · deployed', 'boot after a landed 200: fm line deployed');
check(r[6].payload.includes('updated to v0.5.17') && r[6].payload.includes('from v0.1.2') && r[6].payload.includes(': ' + TAB.length + ' of ' + TAB.length + ' nodes changed'), 'boot after a landed 200: the full verdict lands exactly once');
check(ctx.flow._file.FM_selfPending === null, 'boot after a landed 200: marker cleared after the single verdict');

// v0.5.5: reinstall end-to-end (live == repo) -> POST + re-installed verdict, changed 0
const selfLiveRe = { flows: [
    { id: '743a62898f598be4', type: 'tab', info: 'NR-Somfy, v0.7.19' },
    { id: 'clu0002', type: 'inject', props: [{ p: 'payload', v: '0.6.14' }] }
].concat(TAB), rev: 6 };
ctx = mkCtx();
runBrain({ payload: 'selfupdate' }, ctx, {});
runBrain({ statusCode: 200, payload: selfLiveRe }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv({ version: '0.5.17' }) }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv(TAB) }, ctx, {});
r = runBrain({ statusCode: 200, payload: [{ types: paletteTypes }] }, ctx, {});
check(r[0] && r[0].method === 'POST', 'self reinstall: palette ok -> POST /flows');
const reBody = JSON.parse(r[0].payload);
check(reBody.rev === 6, 'self reinstall: POST body carries the live rev (6)');
check(reBody.flows.length === 2 + TAB.length, 'self reinstall: merged = non-fm live (2) + the repo tab (' + TAB.length + ')');
check(reBody.flows.filter(n => /^fm\./.test(String(n.id))).length === TAB.length, 'self reinstall: merged holds exactly the repo fm set');
check(ctx.flow._file.FM_selfPending && ctx.flow._file.FM_selfPending.version === '0.5.17' && ctx.flow._file.FM_selfPending.from === '0.5.17', 'self reinstall: marker from == version (the re-flag)');
check(ctx.flow._file.FM_selfPending.changed === 0 && ctx.flow._file.FM_selfPending.total === TAB.length, 'self reinstall: changed = 0 (the live set already matches the repo)');
r = runBrain({ statusCode: 200, payload: '' }, ctx, {});
check(r === null, 'self reinstall: the landed 200 emits nothing (v0.5.15)');
check(ctx.flow._file.FM_selfPending && ctx.flow._file.FM_selfPending.version === '0.5.17' && ctx.flow._file.FM_selfPending.from === '0.5.17', 'self reinstall: the marker stays (from == version)');
check(ctx.flow._file.FM_selfPending.changed === 0 && ctx.flow._file.FM_selfPending.total === TAB.length, 'self reinstall: the surviving marker carries changed = 0');
check(ctx._mem.st.self === null, 'self reinstall: state cleared after deploy');
r = mkFn(N('fm.verfn').func)({ payload: 'boot' }, mkEnv({}), ctx, {}, ctx.flow);
check(r[5].payload === '0.5.17 · re-installed', 'boot after a landed reinstall 200: fm line re-installed');
check(r[6].payload === 'Flow manager re-installed at v0.5.17: 0 of ' + TAB.length + ' nodes changed. Reload the browser tab if it is open.', 'boot after a landed reinstall 200: the verdict lands exactly once');
check(ctx.flow._file.FM_selfPending === null, 'boot after a reinstall 200: marker cleared after the verdict');

// deploy 409 -> fail, marker cleared
ctx = toPalette();
runBrain({ statusCode: 200, payload: [{ types: paletteTypes }] }, ctx, {});
r = runBrain({ statusCode: 409 }, ctx, {});
check(isSelfFail(r) && r[6].payload.includes('409'), 'self: 409 -> fail with retry hint');
check(ctx.flow._file.FM_selfPending === null, 'self: pending marker cleared after 409');

// guards: check during self; self during check
ctx = mkCtx();
runBrain({ payload: 'selfupdate' }, ctx, {});
r = runBrain({ payload: 'check' }, ctx, {});
check(r[7].payload.includes('Self-update in progress'), 'guard: check press during self -> wait message');
check(ctx._mem.st.check == null, 'guard: check NOT started during self');
ctx = mkCtx();
runBrain({ payload: 'check' }, ctx, {});
r = runBrain({ payload: 'selfupdate' }, ctx, {});
check(r[7].payload.includes('A check is in progress'), 'guard: self press during check -> wait message');
check(ctx._mem.st.self == null, 'guard: self NOT started during check');

// network error during self
ctx = mkCtx();
runBrain({ payload: 'selfupdate' }, ctx, {});
r = runBrain({ error: { message: 'ECONNREFUSED' } }, ctx, {});
check(isSelfFail(r) && r[7].payload.includes('network error (self:flows)'), 'self: catch error -> selfFail with phase');

// orphaned phase-'deploy' state does not block a check (live-found 10 Dec)
ctx = mkCtx();
ctx._mem.st = { self: { phase: 'deploy', remote: '0.2.2' } };
r = runBrain({ payload: 'check' }, ctx, {});
check(req(r[0]) && r[0].url === regURL, 'orphan deploy state -> check starts anyway');
check(ctx._mem.st.self === null, 'orphan deploy state cleared');
check(ctx._mem.st.check && ctx._mem.st.check.phase === 'registry', 'check machine active');
// stray deploy POST response in a fresh instance is ignored silently
ctx = mkCtx();
r = runBrain({ statusCode: 409, method: 'POST', url: 'http://127.0.0.1:1880/flows', payload: '' }, ctx, {});
check(r === null, 'stray deploy POST response -> silent null (no fail noise)');
r = runBrain({ statusCode: 200, payload: ghEnv(REG) }, ctx, {});
check(isFail(r) && r[7].payload.includes('no check in progress'), 'non-stray response without state still fails');

// a successful check clears a stale pending marker
ctx = mkCtx();
ctx.flow._file.FM_selfPending = { version: '0.2.2', from: '0.1.2', at: 't' };
runBrain({ payload: 'check' }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv(REG) }, ctx, {});
VERS.forEach(v => runBrain({ statusCode: 200, payload: ghEnv({ version: v }) }, ctx, {}));
runBrain({ statusCode: 200, payload: { flows: live, rev: 1 } }, ctx, {});
check(ctx.flow._file.FM_selfPending === null, 'successful check clears FM_selfPending');

// ---------- logic: removal machine (v0.4.0 buttons, now on the v0.5.0 general machine) ----------
const wpLiveF = { flows: (live || []).filter(n => !/^wpu/.test(String(n && n.id))).concat([
    { id: 'wpu-tab-0001', type: 'tab', label: 'WP Update' },
    { id: 'wpu0010', type: 'function', z: 'wpu-tab-0001' },
    { id: 'wpu0011', type: 'function', z: 'wpu-tab-0001' },
    { id: 'wpu-ui-tab', type: 'ui_tab', name: 'WP Update' },
    { id: 'wpu-ui-grp', type: 'ui_group', name: 'Update', tab: 'wpu-ui-tab' },
    { id: 'wpu0001', type: 'ui_button', z: 'wpu-tab-0001', group: 'wpu-ui-grp' }
]), rev: 50 };
ctx = mkCtx();
r = runBrain({ payload: 'rmwp', topic: 'arm' }, ctx, {});
check(req(r[0]) && r[0].url === 'http://127.0.0.1:1880/flows', 'rm arm press -> read-only GET /flows');
check(r[7].payload === 'Verifying "WP Update" (read-only)...', 'rm arm status message');
r = runBrain({ statusCode: 200, payload: JSON.stringify(wpLiveF) }, ctx, {});
check(r[7].payload.startsWith('"WP Update" verified clean: 6 node(s) to remove (1 tab, 1 dashboard group(s))'), 'rm arm verdict counts the whole removal set: ' + r[7].payload);
check(ctx._mem.st.rm && ctx._mem.st.rm.armed && ctx._mem.st.rm.armed.count === 6 && !ctx._mem.st.rm.phase, 'rm armed state (resting, no active phase)');
check(!r[0], 'rm arm issues no second request');
// confirm: fresh GET -> re-verify -> snapshot + marker BEFORE the POST -> POST
r = runBrain({ payload: 'rmwp', topic: 'confirm' }, ctx, {});
check(req(r[0]) && r[0].url === 'http://127.0.0.1:1880/flows', 'rm confirm press -> fresh GET /flows (re-verify)');
r = runBrain({ statusCode: 200, payload: JSON.stringify(wpLiveF) }, ctx, {});
check(r[0] && r[0].method === 'POST' && r[0].url === 'http://127.0.0.1:1880/flows', 'rm confirm -> POST /flows (the only write)');
check(r[0].headers['Node-RED-Deployment-Type'] === 'full' && r[0].headers['Node-RED-API-Version'] === 'v2', 'rm POST headers v2 + full');
check(r[0].headers['Content-Type'] === 'application/json', 'rm POST Content-Type');
const rmBody = JSON.parse(r[0].payload);
check(rmBody.rev === 50, 'rm POST carries the live rev');
check(!rmBody.flows.some(n => /^wpu/i.test(String(n && n.id))), 'rm POST removes every wpu node');
check(rmBody.flows.some(n => n && n.id === 'fm.tab.0001'), 'rm POST keeps the manager itself');
check(rmBody.flows.length === wpLiveF.flows.length - 6, 'rm POST keeps exactly the non-wpu set');
check(ctx.flow._file.FM_rmSnapshot && ctx.flow._file.FM_rmSnapshot.flows.length === 6, 'rm snapshot holds the removed set');
check(ctx.flow._file.FM_rmPending && ctx.flow._file.FM_rmPending.count === 6, 'rm in-flight marker written before the POST');
r = runBrain({ statusCode: 200, payload: '' }, ctx, {});
check(r[7].payload === '"WP Update" removed (6 nodes). Reload the dashboard if it is open.', 'rm deploy 200 -> removed report');
check(ctx._mem.st.rm === null && ctx.flow._file.FM_rmPending === null, 'rm state + marker cleared after 200');
// 409 -> refused with a re-arm hint
ctx = mkCtx();
runBrain({ payload: 'rmwp', topic: 'arm' }, ctx, {});
runBrain({ statusCode: 200, payload: JSON.stringify(wpLiveF) }, ctx, {});
runBrain({ payload: 'rmwp', topic: 'confirm' }, ctx, {});
runBrain({ statusCode: 200, payload: JSON.stringify(wpLiveF) }, ctx, {});
r = runBrain({ statusCode: 409, payload: '' }, ctx, {});
check(r[7].payload.includes('409') && r[7].payload.includes('press the trashcan again'), 'rm 409 -> re-arm hint (v0.5.12: the retired arm button is gone from the hint)');
check(ctx._mem.st.rm === null, 'rm 409 clears the armed state (re-verify required)');
// confirm without arm -> refused
ctx = mkCtx();
r = runBrain({ payload: 'rmwp', topic: 'confirm' }, ctx, {});
check(r[7].payload.startsWith('Removal refused: not armed'), 'rm confirm without arm -> refused at the press (no request issued)');
check(!r[0], 'rm refused confirm issues no request at all');
// non-wpu node on the tab -> ownership refusal
ctx = mkCtx();
runBrain({ payload: 'rmwp', topic: 'arm' }, ctx, {});
r = runBrain({ statusCode: 200, payload: JSON.stringify({ flows: wpLiveF.flows.concat([{ id: 'sneaky1', type: 'function', z: 'wpu-tab-0001' }]), rev: 50 }) }, ctx, {});
check(r[7].payload.includes('non-wpu ids (sneaky1)') && r[7].payload.startsWith('Removal refused:'), 'rm ownership gate: non-wpu node refuses');
check(ctx._mem.st.rm === null, 'rm refusal clears the state');
// editor group/junction nodes on the tab are structural (travel with the tab)
ctx = mkCtx();
runBrain({ payload: 'rmwp', topic: 'arm' }, ctx, {});
r = runBrain({ statusCode: 200, payload: JSON.stringify({ flows: wpLiveF.flows.concat([{ id: 'nr-group-1', type: 'group', z: 'wpu-tab-0001' }]), rev: 50 }) }, ctx, {});
check(r[7].payload.startsWith('"WP Update" verified clean: 7 node(s) to remove'), 'rm editor groups are structural, not foreign: ' + r[7].payload);
// entangled: a remaining node wires into the tab -> refused
ctx = mkCtx();
runBrain({ payload: 'rmwp', topic: 'arm' }, ctx, {});
r = runBrain({ statusCode: 200, payload: JSON.stringify({ flows: wpLiveF.flows.map(n => n.id === 'fm.tab.0001' ? Object.assign({}, n, { wires: [['wpu0010']] }) : n), rev: 50 }) }, ctx, {});
check(r[7].payload.includes('wpu0010') && r[7].payload.includes('tangle(s): '), 'rm entanglement gate: cross-tab wire refuses with a named tangle');
// no tab found -> refused (already removed)
ctx = mkCtx();
runBrain({ payload: 'rmwp', topic: 'arm' }, ctx, {});
r = runBrain({ statusCode: 200, payload: JSON.stringify({ flows: wpLiveF.flows.filter(n => !/^wpu/i.test(String(n.id))), rev: 50 }) }, ctx, {});
check(r[7].payload.includes('no "WP Update" tab found'), 'rm arm without the tab -> clear message');
// guards: an active removal blocks check / self-update presses
ctx = mkCtx();
runBrain({ payload: 'rmwp', topic: 'arm' }, ctx, {});
r = runBrain({ payload: 'check' }, ctx, {});
check(r[7].payload === 'Removal verification in progress - press [Check all flows] again when it finishes.', 'rm active blocks the check press');
r = runBrain({ payload: 'selfupdate' }, ctx, {});
check(r[7].payload === 'Removal verification in progress - press the Flow manager row button again when it finishes.', 'rm active blocks the self-update press');
// v0.5.6: a removal-phase network error routes to rmFail (Michael's live
// incident: a fetch died mid-chain on 0.5.4, the error fell through to the
// check-fail handler, st.rm.phase stayed armed forever and guarded all four
// machines until a Node-RED restart)
ctx = mkCtx();
ctx._mem.st = { rm: { phase: 'reg', mode: 'arm', target: { kind: 'wp', name: 'WP Update' } } };
r = runBrain({ error: { message: 'connect ECONNREFUSED' } }, ctx, {});
check(r[7].payload === 'Removal refused: network error (rm:reg): connect ECONNREFUSED. Nothing changed.', 'rm network error -> rmFail with the phase in the report');
check(ctx._mem.st.rm === null, 'rm network error clears the state (the 0.5.4 gap)');
ctx = mkCtx();
ctx._mem.st = { rm: { phase: 'flows', mode: 'confirm' } };
r = runBrain({ error: { message: 'connect ETIMEDOUT' } }, ctx, {});
check(r[7].payload === 'Removal refused: network error (rm:flows): connect ETIMEDOUT. Nothing changed.', 'rm network error mid-chain -> rmFail too');
check(ctx._mem.st.rm === null, 'rm mid-chain error clears the state');
// an armed-but-idle removal does not claim stray errors
ctx = mkCtx();
ctx._mem.st = { rm: { armed: { name: 'WP Update', count: 6 } } };
r = runBrain({ error: { message: 'connect ECONNREFUSED' } }, ctx, {});
check(r[7].payload.includes('network error (start)'), 'armed rm does not claim stray errors');
check(ctx._mem.st.rm && ctx._mem.st.rm.armed && ctx._mem.st.rm.armed.count === 6, 'armed rm survives a stray error');
// v0.5.6: a stuck rm deploy phase is an orphan - every press clears it and proceeds
ctx = mkCtx();
ctx._mem.st = { rm: { phase: 'deploy', target: { kind: 'wp', name: 'WP Update' }, armed: { name: 'WP Update', count: 6 } } };
r = runBrain({ payload: 'check' }, ctx, {});
check(req(r[0]) && r[0].url === regURL, 'rm deploy orphan -> check proceeds (marker + verfn carry the verdict)');
check(ctx._mem.st.rm === null, 'rm deploy orphan cleared by the check press');
ctx = mkCtx();
ctx._mem.st = { rm: { phase: 'deploy' } };
r = runBrain({ payload: 'selfupdate' }, ctx, {});
check(req(r[0]) && r[0].url === 'http://127.0.0.1:1880/flows', 'rm deploy orphan -> self-update press proceeds');
check(ctx._mem.st.rm === null && ctx._mem.st.self && ctx._mem.st.self.phase === 'flows', 'rm deploy orphan cleared, self machine active');
ctx = mkCtx();
ctx._mem.st = { rm: { phase: 'deploy' } };
r = runBrain({ payload: 'instwp' }, ctx, {});
check(req(r[0]) && r[0].url === 'http://127.0.0.1:1880/flows', 'rm deploy orphan -> WP row press proceeds');
check(ctx._mem.st.inst && ctx._mem.st.inst.phase === 'flows' && ctx._mem.st.rm === null, 'rm deploy orphan cleared, install machine active');
ctx = mkCtx();
ctx._mem.st = { rm: { phase: 'deploy' } };
r = runBrain({ payload: 'rmwp', topic: 'arm' }, ctx, {});
check(req(r[0]) && r[0].url === 'http://127.0.0.1:1880/flows', 'rm deploy orphan -> a fresh removal press proceeds');
check(ctx._mem.st.rm && ctx._mem.st.rm.phase === 'flows', 'rm deploy orphan cleared, new rm chain active');
// rm 401 -> token (with credentials)
ctx = mkCtx();
runBrain({ payload: 'rmwp', topic: 'arm' }, ctx, { FM_ADMIN_USER: 'admin', FM_ADMIN_PASS: 'pw' });
r = runBrain({ statusCode: 401, payload: 'Unauthorized' }, ctx, { FM_ADMIN_USER: 'admin', FM_ADMIN_PASS: 'pw' });
check(r[0] && r[0].method === 'POST' && r[0].url === 'http://127.0.0.1:1880/auth/token', 'rm 401 -> POST /auth/token');
r = runBrain({ statusCode: 200, payload: { access_token: 'tok-rm' } }, ctx, { FM_ADMIN_USER: 'admin', FM_ADMIN_PASS: 'pw' });
check(req(r[0]) && r[0].url === 'http://127.0.0.1:1880/flows' && r[0].headers['Authorization'] === 'Bearer tok-rm', 'rm token retry with Bearer');
// stray removal POST response in a fresh instance -> silent
ctx = mkCtx();
r = runBrain({ method: 'POST', url: 'http://127.0.0.1:1880/flows', statusCode: 200, payload: '' }, ctx, {});
check(r === null, 'rm stray deploy POST response -> silent null');

// ---------- logic: install deploy orphan (v0.5.8; the live 0.5.7 deadlock) ----------
// Michael's live report after the 0.5.7 ride: an install + delete round on the
// WP row left the install machine stuck in its deploy phase (the POST response
// was swallowed by the restart it caused), the check refused forever and the FM
// row replayed the stale pre-ride line. Every press now clears a stuck deploy
// phase and proceeds; other phases still guard. FM_instPending + fm.verfn
// carry the verdict (same contract as self v0.2.2 and rm v0.5.6).
check((brain.func.split("if (st.inst.phase === 'deploy') {").length - 1) === 4, 'v0.5.8: four inst deploy-orphan branches (check/self/inst/rm handlers)');
check(brain.func.includes("' \u00b7 not installed'") && !brain.func.includes("' \u00b7 not found in live flows'"), 'v0.5.8: the absent-flow line reads not installed');
check(verfn.func.includes("v + 'not installed'") && !verfn.func.includes("v + 'not found in live flows'"), 'v0.5.8: the boot rm-flip writes not installed');
check(tabNode.info.includes('shortens the absent-flow line to "not installed"'), 'v0.5.8: info sentence');
ctx = mkCtx();
ctx._mem.st = { inst: { phase: 'deploy' } };
r = runBrain({ payload: 'check' }, ctx, {});
check(req(r[0]) && r[0].url === regURL, 'inst deploy orphan -> check proceeds (marker + verfn carry the verdict)');
check(ctx._mem.st.inst === null && ctx._mem.st.check && ctx._mem.st.check.phase === 'registry', 'inst deploy orphan cleared by the check press');
ctx = mkCtx();
ctx._mem.st = { inst: { phase: 'deploy' } };
r = runBrain({ payload: 'selfupdate' }, ctx, {});
check(req(r[0]) && r[0].url === 'http://127.0.0.1:1880/flows', 'inst deploy orphan -> self-update press proceeds');
check(ctx._mem.st.inst === null && ctx._mem.st.self && ctx._mem.st.self.phase === 'flows', 'inst deploy orphan cleared, self machine active');
ctx = mkCtx();
ctx._mem.st = { inst: { phase: 'deploy' } };
r = runBrain({ payload: 'instwp' }, ctx, {});
check(req(r[0]) && r[0].url === 'http://127.0.0.1:1880/flows', 'inst deploy orphan -> WP row press proceeds');
check(ctx._mem.st.inst && ctx._mem.st.inst.phase === 'flows', 'inst deploy orphan cleared, install machine restarted');
ctx = mkCtx();
ctx._mem.st = { inst: { phase: 'deploy' } };
r = runBrain({ payload: 'rmwp', topic: 'arm' }, ctx, {});
check(req(r[0]) && r[0].url === 'http://127.0.0.1:1880/flows', 'inst deploy orphan -> a removal press proceeds (the guard v0.5.8 added)');
check(ctx._mem.st.inst === null && ctx._mem.st.rm && ctx._mem.st.rm.phase === 'flows', 'inst deploy orphan cleared, rm chain active');
// non-deploy phases still guard every press
ctx = mkCtx();
ctx._mem.st = { inst: { phase: 'palette' } };
r = runBrain({ payload: 'check' }, ctx, {});
check(r[0] === null && r[7].payload === 'Install in progress - press [Check all flows] again when it finishes.', 'inst palette still blocks the check press');
r = runBrain({ payload: 'selfupdate' }, ctx, {});
check(r[0] === null && r[7].payload === 'Install in progress - press the Flow manager row button again when it finishes.', 'inst palette still blocks the self-update press');
r = runBrain({ payload: 'instwp' }, ctx, {});
check(r[0] === null && r[7].payload === 'Install in progress - press again when it finishes.', 'inst palette still blocks a second inst press');
r = runBrain({ payload: 'rmwp', topic: 'arm' }, ctx, {});
check(r[0] === null && r[7].payload === 'Install in progress - press again when it finishes.', 'inst palette still blocks a removal press (v0.5.8 guard)');
check(ctx._mem.st.inst && ctx._mem.st.inst.phase === 'palette', 'guarded presses leave the install state intact');

// ---------- structure + logic: machine history window (v0.5.9) ----------
// Michael's request after the 0.5.8 ride, after the pattern of the flow-log on
// Ed's HeishaMoNR system tab: one persisted, timestamped history for every
// machine on the tab. fm.log (flow 'file' store, FM_log) records events, not
// chatter; fm.verfn marks its boot restore replay so a restart does not
// duplicate the last report.
const fmLog = N('fm.log'), fmTplLog = N('fm.tpl.log');
check(fmLog.type === 'function' && fmLog.outputs === 1 && JSON.stringify(fmLog.wires) === JSON.stringify([['fm.tpl.log']]), 'fm.log -> fm.tpl.log');
check(fmTplLog.type === 'ui_template' && fmTplLog.group === 'fm.grp.log' && fmTplLog.order === 1 && fmTplLog.width === 12 && fmTplLog.height === 8 && fmTplLog.label === 'Machine log' && fmTplLog.templateScope === 'local' && fmTplLog.fwdInMessages === false, 'fm.tpl.log lives in fm.grp.log (v0.5.10: w12 h8, order 1, fwdInMessages false)');
const fmGrpLog = N('fm.grp.log');
check(fmGrpLog.type === 'ui_group' && fmGrpLog.name === 'Machine history' && fmGrpLog.tab === 'fm.page' && fmGrpLog.order === 4 && fmGrpLog.width === 12, 'fm.grp.log: Machine history group at the very bottom (order 4, after Flows 1 and Backup & admin 3)');
check(fmTplLog.format.indexOf('ng-click="dl()"') > -1 && fmTplLog.format.indexOf('new Blob') > -1 && fmTplLog.format.indexOf('machine-log-') > -1 && fmTplLog.format.indexOf('Download logs') > -1, 'the history window carries a client-side [Download logs] button (v0.5.10, no server roundtrip)');
check(fmTplLog.format.includes('ng-repeat="l in lines') && fmTplLog.format.includes("split('\\n')") && !/send\(/.test(fmTplLog.format), 'the history template renders payload lines and never sends');
check(JSON.stringify(N('fm.wp075').wires) === JSON.stringify([['fm.wp0035', 'fm.wp0009', 'fm.log']]), 'fm.wp075 -> toast + single-line log + history (v0.5.10 restored fm.wp0009)');
check(JSON.stringify(N('fm.wp0040').wires) === JSON.stringify([['fm.wp0009', 'fm.log'], ['fm.wp0035']]), 'fm.wp0040 -> single-line log + history + toast (errors reach both windows)');
const runFmLog = (msg, c) => mkFn(fmLog.func)(msg, mkEnv({}), c, {}, c.flow);
ctx = mkCtx();
r = runFmLog({ payload: 'Fetching the flow registry...' }, ctx);
check(ctx.flow._file.FM_log === undefined && r.payload === 'No events yet.', 'progress (trailing ...) is not logged');
r = runFmLog({ payload: 'Checking HeishaMoNR (4/6)... (repo scan)' }, ctx);
check(ctx.flow._file.FM_log === undefined && r.payload === 'No events yet.', 'progress with a suffix after the ... (live: Checking HeishaMoNR (4/6)... (repo scan)) is not logged either (v0.5.14)');
r = runFmLog({ payload: 'Checked 6 flow(s): 0 update(s) available - checked 11-12 21:41.' }, ctx);
check(ctx.flow._file.FM_log.length === 1 && /^\d{1,2}-\d{1,2} \d{2}:\d{2}  Checked 6 flow/.test(ctx.flow._file.FM_log[0]), 'an event lands stamped, newest first');
runFmLog({ payload: 'Install in progress - press [Check all flows] again when it finishes.', replay: true }, ctx);
check(ctx.flow._file.FM_log.length === 1, 'replay (the boot restore) is not logged');
runFmLog({ payload: 'boot' }, ctx);
check(ctx.flow._file.FM_log.length === 1, 'the boot inject is not logged');
runFmLog({ payload: 'Machines reset (removal). Nothing was deployed - press [Check all flows] to refresh the report.' }, ctx);
check(ctx.flow._file.FM_log.length === 2 && ctx.flow._file.FM_log[0].includes('Machines reset'), 'a second event goes on top');
// v0.5.15: the automatic boot check leaves exactly one event line (or one
// failure line); its progress is ordinary chatter and stays out
r = runFmLog({ payload: 'Boot check: fetching the flow registry...' }, ctx);
check(ctx.flow._file.FM_log.length === 2, 'boot check progress is not logged (trailing ...)');
runFmLog({ payload: 'Checked 6 flow(s): 0 update(s) available · checked 15-12 10:41.', _fmSilent: true }, ctx);
check(ctx.flow._file.FM_log.length === 3 && /^\d{1,2}-\d{1,2} \d{2}:\d{2}  Checked 6 flow/.test(ctx.flow._file.FM_log[0]), 'the boot check summary is one stamped history event');
runFmLog({ payload: 'Boot check failed: registry HTTP 404 - the last report stays as-is.', _fmSilent: true }, ctx);
check(ctx.flow._file.FM_log.length === 4 && ctx.flow._file.FM_log[0].includes('Boot check failed'), 'a failed boot check leaves one event line');
for (let i = 0; i < 30; i++) runFmLog({ payload: 'Event ' + i + ' lands.' }, ctx);
check(ctx.flow._file.FM_log.length === 20 && ctx.flow._file.FM_log[0].includes('Event 29'), 'ring buffer caps at 20, newest kept');
const fmLogPersisted = ctx.flow._file.FM_log;
ctx = mkCtx(); ctx.flow._file.FM_log = fmLogPersisted;
r = runFmLog({ payload: 'boot' }, ctx);
check(r.payload.split('\n').length === 20, 'the history survives a restart (flow file store)');
// fm.verfn: the boot restore is a replay, a pending verdict is an event
ctx = mkCtx();
r = mkFn(verfn.func)({ payload: 'boot' }, mkEnv({}), ctx, {}, ctx.flow);
check(r[6].payload === 'No check run yet.' && r[6].replay === true, 'plain boot restore carries replay:true');
ctx = mkCtx();
ctx.flow._file.FM_instPending = { version: '4.12.15', from: '4.12.15', changed: 0, total: 3, at: 't' };
r = mkFn(verfn.func)({ payload: 'boot' }, mkEnv({}), ctx, {}, ctx.flow);
check(r[6].payload.startsWith('WP update tab re-installed at v4.12.15') && r[6].replay === undefined, 'a boot verdict is an event (no replay flag)');
check(fmTplLog.format.includes('Machine history (v0.5.10)'), 'the template tooltip documents the v0.5.10 window');

// ---------- logic: reset machine (v0.5.7 escape hatch; invariant over every machine x phase) ----------
// Michael (live 0.5.4 class): "It can never happen all buttons are locked. There
// needs to be a workaround on screen at all times." The reset press must clear
// EVERY (machine, phase) combination, report what it cleared, deploy nothing,
// and leave the instance usable afterwards.
const resetPhases = { check: ['registry', 'ver', 'flows'], self: ['flows', 'ver', 'tab', 'palette', 'deploy'], inst: ['flows', 'ver', 'tab', 'palette', 'deploy'], rm: ['reg', 'flows', 'deploy'] };
let resetCombos = 0;
for (const m of Object.keys(resetPhases)) {
    for (const p of resetPhases[m]) {
        ctx = mkCtx();
        ctx._mem.st = m === 'check' ? { check: { phase: p, idx: 0, results: [] } } : m === 'self' ? { self: { phase: p } } : m === 'inst' ? { inst: { phase: p } } : { rm: { phase: p } };
        r = runBrain({ payload: 'reset' }, ctx, {});
        check(ctx._mem.st.check === null && ctx._mem.st.self === null && ctx._mem.st.inst === null && ctx._mem.st.rm === null, 'reset clears ' + m + ':' + p);
        check(r[7] && r[7].payload.indexOf('Machines reset (') === 0 && r[7].payload.indexOf('Nothing was deployed') !== -1, 'reset reports ' + m + ':' + p);
        check(r[0] === null && r[1] === null && r[5] === null, 'reset deploys nothing and touches no line (out0/1/5 idle)');
        resetCombos++;
    }
}
check(resetCombos === 16, 'reset invariant covers 17 machine x phase combinations (plus armed-only rm below)');
ctx = mkCtx();
ctx._mem.st = { rm: {} };  // armed but idle removal (no phase) is cleared too
r = runBrain({ payload: 'reset' }, ctx, {});
check(ctx._mem.st.rm === null && r[7].payload === 'Machines reset (removal). Nothing was deployed - press [Check all flows] to refresh the report.', 'armed-only rm resets and reports removal');
// empty reset
ctx = mkCtx();
r = runBrain({ payload: 'reset' }, ctx, {});
check(r[7] && r[7].payload === 'Nothing to reset - no machine was in progress.', 'reset with nothing in progress says so');
check(ctx._mem.st.check === null && ctx._mem.st.self === null && ctx._mem.st.inst === null && ctx._mem.st.rm === null, 'empty reset normalizes st');
// multi-machine seed lists every machine it cleared
ctx = mkCtx();
ctx._mem.st = { check: { phase: 'ver' }, self: { phase: 'deploy' }, rm: { phase: 'flows' } };
r = runBrain({ payload: 'reset' }, ctx, {});
check(r[7].payload === 'Machines reset (check, self-update, removal). Nothing was deployed - press [Check all flows] to refresh the report.', 'reset lists every machine it cleared');
// the hatch unblocks a guarded press (the live 0.5.4 scenario)
ctx = mkCtx();
ctx._mem.st = { rm: { phase: 'flows' } };
r = runBrain({ payload: 'check' }, ctx, {});
check(r[7] && r[7].payload.indexOf('Removal verification in progress') === 0, 'pre-reset check is guarded');
runBrain({ payload: 'reset' }, ctx, {});
r = runBrain({ payload: 'check' }, ctx, {});
check(req(r[0]) && r[0].url === regURL, 'post-reset check proceeds');
check(r[7].payload === 'Fetching the flow registry...', 'post-reset check status');
// a reset press is NOT a machine: a later guard press does not trip on it
check(!brain.func.includes("payload === 'reset'") || brain.func.indexOf("if (msg.payload === 'reset')") < brain.func.indexOf('// self-update machine'), 'reset handler lives before the machine sections (no machine state ever set)');

// ---------- logic: fm.verfn ----------
const vf = verfn.func;
const runVerfn = (ctx) => mkFn(vf)({ payload: 'boot' }, mkEnv({}), ctx, {}, ctx.flow);
ctx = mkCtx();
r = runVerfn(ctx);
check(r.length === 7 && r.every(x => x.payload === 'No check run yet.'), 'no last check -> placeholder on all 6 outputs');
ctx = mkCtx();
ctx.flow._file.FM_lastCheck = { lines: ['a', 'b', 'c', 'd', 'e', 'f'], status: 'Checked 6 flow(s): 1 update(s) available', at: 't' };
r = runVerfn(ctx);
check(r[0].payload === 'a' && r[1].payload === 'b' && r[2].payload === 'c' && r[3].payload === 'd' && r[4].payload === 'e' && r[5].payload === 'f', 'boot restores the 6 lines');
check(r[6].payload.startsWith('Checked 6 flow(s): 1 update(s) available'), 'boot restores the status');
ctx = mkCtx();
ctx.flow._file.FM_lastCheck = { lines: ['a'], status: 'Check failed: registry HTTP 404', at: 't' };
r = runVerfn(ctx);
check(r[0].payload === 'a' && r[1].payload === 'No data.' && r[6].payload.startsWith('Check failed'), 'partial lines -> No data. placeholders');
// pending marker -> boot verdict
ctx = mkCtx();
ctx.flow._file.FM_lastCheck = { lines: ['a', 'b', 'c', 'd', 'e', 'f'], status: 'old', at: 't' };
ctx.flow._file.FM_selfPending = { version: '0.2.2', from: '0.1.2', at: 't2' };
r = runVerfn(ctx);
check(r[5].payload === '0.2.2 · deployed', 'boot: pending marker -> fm line deployed');
check(r[6].payload.includes('updated to v0.2.2') && r[6].payload.includes('from v0.1.2'), 'boot: pending marker -> status verdict');
check(ctx.flow._file.FM_selfPending === null, 'boot: pending marker cleared after the verdict');
check(r[0].payload === 'a', 'boot: other lines still restored');
// v0.5.5: a reinstall marker (from == version) reads re-installed
ctx = mkCtx();
ctx.flow._file.FM_lastCheck = { lines: ['a', 'b', 'c', 'd', 'e', 'f'], status: 'old', at: 't' };
ctx.flow._file.FM_selfPending = { version: '0.5.5', from: '0.5.5', changed: 0, total: 100, at: 't2' };
r = runVerfn(ctx);
check(r[5].payload === '0.5.5 · re-installed', 'boot: reinstall marker -> fm line re-installed');
check(r[6].payload === 'Flow manager re-installed at v0.5.5: 0 of 100 nodes changed. Reload the browser tab if it is open.', 'boot: reinstall marker -> verdict');
check(ctx.flow._file.FM_selfPending === null, 'boot: reinstall marker cleared after the verdict');
// removal pending marker -> boot verdict (v0.4.0)
ctx = mkCtx();
ctx.flow._file.FM_lastCheck = { lines: ['a'], status: 'old', at: 't' };
ctx.flow._file.FM_rmPending = { name: 'WP Update', count: 100, at: 't2' };
r = runVerfn(ctx);
check(r[6].payload === '"WP Update" removed (100 nodes). Reload the dashboard if it is open.', 'boot: removal marker -> removal verdict');
check(ctx.flow._file.FM_rmPending === null, 'boot: removal marker cleared after the verdict');
check(r[0].payload === 'a', 'boot: lines still restored alongside the removal verdict');
check(r[4].payload === 'not installed', 'boot: removal marker flips the WP line (no version known, the row button reads INSTALL)');
// with a persisted pre-removal line the version carries over and the flip is persisted
ctx = mkCtx();
ctx.flow._file.FM_lastCheck = { lines: ['a', 'b', 'c', 'd', '4.12.15 · up to date', 'f'], status: 'old', at: 't' };
ctx.flow._file.FM_rmPending = { name: 'WP Update', count: 100, at: 't2' };
r = runVerfn(ctx);
check(r[4].payload === '4.12.15 · not installed', 'boot: WP line flip keeps the version: ' + r[4].payload);
check(ctx.flow._file.FM_lastCheck.lines[4] === '4.12.15 · not installed', 'boot: the flipped line is persisted into FM_lastCheck (restart-safe)');
// a broken 'file' store must not crash the boot restore (try/catch reads)
ctx = mkCtx();
ctx.flow.get = (k, store) => { if (store === 'file') throw new Error('store offline'); return ctx.flow._mem[k]; };
r = runVerfn(ctx);
check(r.length === 7 && r.every(x => x.payload === 'No check run yet.'), 'throwing file store -> placeholders, no crash');

// ---------- structural: removal machine buttons (v0.4.0 pair, v0.5.0 trashcans) ----------
check(!TAB.some(n => n.id === 'fm.btn.rmwp'), 'fm.btn.rmwp is retired (v0.5.12: the row trashcans own removal since v0.5.0)');
check(!TAB.some(n => n.id === 'fm.btn.rmwp.ok'), 'fm.btn.rmwp.ok is retired (v0.5.13: pressing the same trashcan again confirms - the removal cycle is fully row-local)');

// ---------- structural: absorbed fm.wp cluster ----------
const WPN = TAB.filter(n => String(n.id).indexOf('fm.wp') === 0);
check(WPN.length === 69, 'fm.wp cluster has 69 nodes (v0.3.3 dropped 3 UI nodes; v0.5.9 replaced fm.wp0009 with the fm.log history; v0.5.10 restored it), found ' + WPN.length);
check(WPN.every(n => n.z === 'fm.tab.0001'), 'fm.wp nodes live on the manager tab');
check(!tabT.includes('WPU_ADMIN_') && !tabT.includes('/wpupdate/'), 'no WPU_ADMIN_ env vars, no /wpupdate/ endpoints');
check(N('fm.wp0027').url === '/fmwp/backup' && N('fm.wp0083').url === '/fmwp/flows', 'http-in endpoints moved to /fmwp/*');
const p10f = N('fm.wp0010').func;
check(p10f.includes('FM_ADMIN_USER') && p10f.includes('FM_ADMIN_PASS') && p10f.includes('FM_ADMIN_BASE'), 'fm.wp0010 uses the FM_ADMIN_* env convention');
check(!p10f.includes('selfupdate') && !p10f.includes('selfcheck'), 'fm.wp0010 has no self-update phases ([Update manager] owns that)');
check(N('fm.wp0015').wires.length === 4 && N('fm.wp0015').outputs === 4, 'fm.wp0015 has 4 outputs + 4 wires (self-update branch removed)');
check(!TAB.some(n => n !== brain && n.id !== 'fm.tpl.upd.wp' && JSON.stringify(n).includes('HeishamonNR-update-tab')), 'v0.5.2: the updater-tab repo slug lives only in fm.brain (install machine) and the WP row button tooltip');
check(bf.indexOf('WP update tab install/update machine') > 0 && !bf.slice(0, bf.indexOf('WP update tab install/update machine')).includes('HeishamonNR-update-tab'), 'v0.4.0 rule kept: no updater-tab slug before the v0.5.2 install machine section');
check(N('fm.tpl.upd.wptab').wires[0][0] === 'fm.wp0010' && N('fm.tpl.upd.wptab').format.includes("topic:'apply'"), 'the HeishaMoNR row template arms the fm.wp apply machine');
check((N('fm.tpl.upd.wptab').format || '').includes('one tap'), 'update template tooltip sells the one-tap update (v0.5.7: it re-applies the same version too)');
check(N('fm.wp0019').outputs === 5 && JSON.stringify(N('fm.wp0019').wires[4]) === '["fm.wp0018"]', 'fm.wp0019 out5 is wired to the download node (one-tap apply)');
check(N('fm.wp001a').outputs === 4 && JSON.stringify(N('fm.wp001a').wires[3]) === '["fm.wp0018"]', 'fm.wp001a out4 is wired to the download node (one-tap repo-scan)');
check(N('fm.wp0015').func.includes('_phase === "apply"') && !N('fm.wp0015').func.includes('older than one hour'), 'fm.wp0015 apply fetches version.json itself (no freshness gate)');
const wpFuncs = WPN.map(n => String(n.func || '')).join('\n');
check(!wpFuncs.includes('Arm it first') && !wpFuncs.includes('1-hour check'), 'no check-first / 1-hour vocabulary left in the cluster');
check(byId['fm.wp0001'] === undefined && byId['fm.wp0007'] === undefined && byId['fm.wp0008'] === undefined && byId['fm.grp.heisha'] === undefined, 'the duplicate HeishaMoNR card is gone (check button + Installed/Available texts; [Check all flows] owns the status)');
const wp0009 = N('fm.wp0009');
check(wp0009 && wp0009.type === 'ui_text' && wp0009.group === 'fm.grp.flows' && wp0009.order === 20 && wp0009.width === 12 && wp0009.height === 2 && wp0009.label === 'Machine log' && wp0009.format === '{{msg.payload}}' && wp0009.layout === 'col-left', 'fm.wp0009 (the single-line Machine log) is restored in the Flows group (v0.5.10; v0.5.9 had removed it)');
check(JSON.stringify(N('fm.wp0019').wires[0]) === '[]' && JSON.stringify(N('fm.wp0019').wires[1]) === '[]', 'fm.wp0019 installed/available outputs unwired (their texts are removed)');
check(JSON.stringify(N('fm.wp001a').wires[0]) === '[]' && JSON.stringify(N('fm.wp001a').wires[1]) === '[]', 'fm.wp001a installed/available outputs unwired (their texts are removed)');
check(N('fm.wp0002').label === 'Back up settings' && N('fm.wp0002').group === 'fm.grp.backup', 'fm.wp0002 is the backup button');
const backupGrp = N('fm.grp.backup');
check(backupGrp.type === 'ui_group' && backupGrp.name === 'Backup & admin' && backupGrp.tab === 'fm.page' && backupGrp.order === 3 && backupGrp.width === 12, 'fm.grp.backup is full-width');
const bWidgets = TAB.filter(n => n.group === 'fm.grp.backup').sort((a, b) => a.order - b.order);
check(bWidgets.length === 8 && bWidgets.every(w => w.width === 6) && bWidgets.map(w => w.order).join(',') === '1,2,3,4,5,6,7,8', 'backup widgets stay w6, ordered 1-8 -> two per row (v0.5.7 added the reset button; v0.5.11 pairs every confirm with its parent; v0.5.12 retired the arm button; v0.5.13 retired the shared confirm)');
check(bWidgets[0].id === 'fm.wp0002' && bWidgets[1].id === 'fm.wp0080' && bWidgets[2].id === 'fm.wp0048' && bWidgets[3].id === 'fm.wp0049', 'button rows: Back up settings / Download flows / Restore backup / Confirm restore backup (v0.5.11: every confirm next to its parent)');
check(bWidgets[4].id === 'fm.wp0058' && bWidgets[5].id === 'fm.wp0005' && bWidgets[6].id === 'fm.wp0006', 'input rows: backup folder / user / password');
check(bWidgets[7].id === 'fm.btn.reset', 'Backup & admin ends with Reset stuck machines next to Password (v0.5.13: [Confirm removal] retired, removal is row-local)');
TAB.filter(n => n.type === 'link out').forEach(n => (n.links || []).forEach(t => check(byId[t] && byId[t].type === 'link in', 'link out ' + n.id + ' -> link in ' + t)));
TAB.filter(n => n.type === 'link in').forEach(n => (n.links || []).forEach(t => check(byId[t] && byId[t].type === 'link out', 'link in ' + n.id + ' names its source ' + t)));
TAB.filter(n => n.type === 'catch').forEach(n => (n.scope || []).forEach(t => check(byId[t] !== undefined, 'catch ' + n.id + ' scope exists: ' + t)));
check(JSON.stringify(N('fm.wp0059').scope) === JSON.stringify(['fm.wp0012', 'fm.wp0013', 'fm.wp0016', 'fm.wp0017', 'fm.wp0018', 'fm.wp0022', 'fm.wp0023']), 'network catch scope drops the non-ported self-update http nodes');
check(N('fm.wp0020').func.includes('wp-backup-latest.json'), 'backup keeps the wp-backup-latest.json file name (restore-helper.json compatible)');
check(N('fm.wp0055').func.includes('wp-prerestore-snapshot'), 'restore gate keeps the wp-prerestore-snapshot confirmation');
check(N('fm.wp0030').func.includes('/^WP (Personal|Update)$/i'), 'merge keeps the live-tab exclusions (old WP Update tab still runs in parallel)');

// ---------- report ----------
// ---------- structural: per-flow trashcans (v0.5.0) ----------
const trashRows = [['fm.btn.rm.somfy', 'Somfy update', 4, 160], ['fm.btn.rm.climate', 'Climate update', 7, 320], ['fm.btn.rm.bridge', 'HA bridge', 10, 480], ['fm.btn.rm.heisha', 'HeishaMoNR', 13, 640], ['fm.btn.rm.wp', 'WP update tab', 16, 800]];
trashRows.forEach(([id, topic, order, y]) => {
    const b = N(id);
    check(b.type === 'ui_button' && b.label === '\u{1F5D1}', id + ' is a trashcan button');
    check(b.group === 'fm.grp.flows' && b.width === 2 && b.height === 1 && b.order === order, id + ' group/order/size (w2 in its row)');
    check(b.payload === 'rm' && b.payloadType === 'str' && b.topic === topic, id + ' carries its registry name as topic');
    check(JSON.stringify(b.wires) === JSON.stringify([['fm.brain']]), id + ' -> fm.brain');
    check((b.tooltip || '').toLowerCase().includes('read-only') && (b.tooltip || '').includes('press it again to confirm') && !(b.tooltip || '').includes('Confirm removal'), id + ' tooltip explains the verify-first, same-press-confirm design (v0.5.13)');
    check(b.x === 700 && (b.x - 60) % 320 === 0 && b.y === y && b.y % 80 === 0, id + ' sits on the editor grid');
});
check(!TAB.some(n => n.id && /^fm\.btn\.rm\./.test(n.id) && n.topic === 'Flow manager'), 'the manager row has NO trashcan (the manager cannot remove itself)');

// ---------- logic: removal machine, registry targets (v0.5.0 trashcans) ----------
const somfyLiveF = { flows: live.concat([
    { id: 'somfy-ui-tab', type: 'ui_tab', name: 'Somfy' },
    { id: 'somfy-ui-grp', type: 'ui_group', name: 'Main', tab: 'somfy-ui-tab' },
    { id: 'somfyupd.brain', type: 'function', z: '743a62898f598be4' },
    { id: 'somfy-btn', type: 'ui_button', z: '743a62898f598be4', group: 'somfy-ui-grp' }
]), rev: 44 };
ctx = mkCtx();
r = runBrain({ payload: 'rm', topic: 'Somfy update' }, ctx, {});
check(req(r[0]) && r[0].url === regURL, 'rm registry-target press -> GET flows.json (marker resolution)');
check(r[7].payload.includes('Fetching the registry'), 'rm registry-target status message');
r = runBrain({ statusCode: 200, payload: ghEnv(REG) }, ctx, {});
check(req(r[0]) && r[0].url === 'http://127.0.0.1:1880/flows', 'rm registry ok -> read-only GET /flows');
r = runBrain({ statusCode: 200, payload: JSON.stringify(somfyLiveF) }, ctx, {});
check(r[7].payload.startsWith('"Somfy update" verified clean: 5 node(s) to remove (1 tab, 1 dashboard group(s))'), 'rm somfy arm verdict: ' + r[7].payload);
check(ctx._mem.st.rm && ctx._mem.st.rm.armed && ctx._mem.st.rm.armed.target && ctx._mem.st.rm.armed.target.kind === 'registry' && ctx._mem.st.rm.armed.target.name === 'Somfy update', 'armed state carries the registry target');
check(!r[0], 'rm arm issues no third request');
// confirm via the SHARED button confirms the armed registry target
r = runBrain({ payload: 'rmwp', topic: 'confirm' }, ctx, {});
check(req(r[0]) && r[0].url === regURL, 'rm shared confirm re-fetches the registry for the armed target');
r = runBrain({ statusCode: 200, payload: ghEnv(REG) }, ctx, {});
check(req(r[0]) && r[0].url === 'http://127.0.0.1:1880/flows', 'rm shared confirm -> fresh GET /flows');
r = runBrain({ statusCode: 200, payload: JSON.stringify(somfyLiveF) }, ctx, {});
check(r[0] && r[0].method === 'POST', 'rm shared confirm -> POST /flows for the somfy tab');
const rmBody2 = JSON.parse(r[0].payload);
check(rmBody2.rev === 44, 'rm registry-target POST carries the live rev');
check(!rmBody2.flows.some(n => n && (n.z === '743a62898f598be4' || n.id === '743a62898f598be4' || n.id === 'somfy-ui-tab' || n.id === 'somfy-ui-grp')), 'rm POST removes the somfy tab + nodes + groups + ui_tab');
check(rmBody2.flows.some(n => n && n.id === 'fm.tab.0001') && rmBody2.flows.some(n => n && n.id === 'clu0002'), 'rm POST keeps the manager and the other flows');
check(ctx.flow._file.FM_rmSnapshot && ctx.flow._file.FM_rmSnapshot.flows.length === 5 && ctx.flow._file.FM_rmSnapshot.name === 'Somfy update', 'rm snapshot holds the somfy removal set');
check(ctx.flow._file.FM_rmPending && ctx.flow._file.FM_rmPending.count === 5 && ctx.flow._file.FM_rmPending.name === 'Somfy update', 'rm marker carries the somfy target');
r = runBrain({ statusCode: 200, payload: '' }, ctx, {});
check(r[7].payload === '"Somfy update" removed (5 nodes). Reload the dashboard if it is open.', 'rm registry-target deploy 200 -> removed report');

// tangle: the fm update button wires into the somfy brain -> named refusal
ctx = mkCtx();
runBrain({ payload: 'rm', topic: 'Somfy update' }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv(REG) }, ctx, {});
r = runBrain({ statusCode: 200, payload: JSON.stringify({ flows: somfyLiveF.flows.concat([{ id: 'fm.btn.upd.somfy', type: 'ui_button', z: 'fm.tab.0001', label: 'Update Somfy', wires: [['somfyupd.brain']] }]), rev: 44 }) }, ctx, {});
check(r[7].payload.includes('1 tangle(s): Update Somfy (fm.btn.upd.somfy) -> somfyupd.brain'), 'rm tangle refusal names the blocker: ' + r[7].payload);
check(!r[0] && ctx._mem.st.rm === null, 'rm tangle refusal issues no POST and clears state');

// the manager target refuses
ctx = mkCtx();
runBrain({ payload: 'rm', topic: 'Flow manager' }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv(REG) }, ctx, {});
r = runBrain({ statusCode: 200, payload: JSON.stringify({ flows: live, rev: 42 }) }, ctx, {});
check(r[7].payload.includes('the manager cannot remove its own tab'), 'rm manager target -> refused');

// climate marker without a z -> clear refusal
ctx = mkCtx();
runBrain({ payload: 'rm', topic: 'Climate update' }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv(REG) }, ctx, {});
r = runBrain({ statusCode: 200, payload: JSON.stringify({ flows: live, rev: 42 }) }, ctx, {});
check(r[7].payload.includes('does not sit on a tab'), 'rm marker node without z -> clear refusal');

// unknown registry name
ctx = mkCtx();
runBrain({ payload: 'rm', topic: 'Nope flow' }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv(REG) }, ctx, {});
r = runBrain({ statusCode: 200, payload: JSON.stringify({ flows: live, rev: 42 }) }, ctx, {});
check(r[7].payload.includes('is not in the flow registry'), 'rm unknown target -> refused');

// fm node living on a registry tab -> self-containment refusal
ctx = mkCtx();
runBrain({ payload: 'rm', topic: 'Somfy update' }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv(REG) }, ctx, {});
r = runBrain({ statusCode: 200, payload: JSON.stringify({ flows: somfyLiveF.flows.concat([{ id: 'fm.stray', type: 'function', z: '743a62898f598be4' }]), rev: 44 }) }, ctx, {});
check(r[7].payload.includes('manager node(s) (fm.stray)'), 'rm fm node on the target tab -> refused');

// changelog-node resolution (the HeishaMoNR package tab)
ctx = mkCtx();
runBrain({ payload: 'rm', topic: 'HeishaMoNR' }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv(REG) }, ctx, {});
r = runBrain({ statusCode: 200, payload: JSON.stringify({ flows: live.concat([
    { id: 'wp-personal', type: 'tab', label: 'WP Personal' },
    { id: 'ed-changelog', type: 'template', z: 'wp-personal', name: 'Line - Changelog', format: 'Version 26.5.1' },
    { id: 'ed-btn', type: 'ui_button', z: 'wp-personal' }
]), rev: 7 }) }, ctx, {});
check(r[7].payload.startsWith('"HeishaMoNR" verified clean: 3 node(s) to remove (1 tab, 0 dashboard group(s))'), 'rm changelog-node marker resolves the package tab: ' + r[7].payload);

// registry fetch failure -> refused
ctx = mkCtx();
runBrain({ payload: 'rm', topic: 'Somfy update' }, ctx, {});
r = runBrain({ statusCode: 404, payload: { message: 'Not Found' } }, ctx, {});
check(r[7].payload.startsWith('Removal refused: registry HTTP 404'), 'rm registry fetch failure -> refused');

// guard: a check press during an active registry-target verification
ctx = mkCtx();
runBrain({ payload: 'rm', topic: 'Somfy update' }, ctx, {});
r = runBrain({ payload: 'check' }, ctx, {});
check(r[7].payload.includes('Removal verification in progress'), 'rm active blocks the check press (registry target)');

// verfn: a registry-target removal marker
ctx = mkCtx();
ctx.flow._file.FM_rmPending = { name: 'Somfy update', count: 46, at: 't' };
r = runVerfn(ctx);
check(r[6].payload === '"Somfy update" removed (46 nodes). Reload the dashboard if it is open.', 'boot: registry-target removal marker -> verdict');
check(r[4].payload === 'No check run yet.', 'boot: a non-WP removal leaves the WP line untouched');

// ---------- logic: WP update tab install machine (v0.5.2) ----------
const isInstFail = (r) => r[5] && typeof r[5].payload === 'string' && r[5].payload.startsWith('install failed (');
check(bf.includes('FM_instSnapshot') && bf.includes('FM_instPending'), 'install machine writes the pre-install snapshot + in-flight marker');
check(bf.includes('palette pre-flight failed'), 'install machine pre-flights the node palette');
// press -> read-only GET /flows
ctx = mkCtx();
r = runBrain({ payload: 'instwp', topic: 'WP update tab' }, ctx, {});
check(req(r[0]) && r[0].url === 'http://127.0.0.1:1880/flows', 'inst press -> GET /flows (read-only first)');
check(r[5].payload === 'reading the live flows (read-only)...', 'inst press: WP line announces the read');
// guards: other presses blocked while installing
r = runBrain({ payload: 'check' }, ctx, {});
check(r[7].payload === 'Install in progress - press [Check all flows] again when it finishes.', 'inst active blocks the check press');
r = runBrain({ payload: 'selfupdate' }, ctx, {});
check(r[7].payload === 'Install in progress - press the Flow manager row button again when it finishes.', 'inst active blocks the self-update press');
r = runBrain({ payload: 'instwp' }, ctx, {});
check(r[7].payload === 'Install in progress - press again when it finishes.', 'inst active blocks a second inst press');
// 401 without creds -> instFail mentions FM_ADMIN_USER
ctx = mkCtx();
runBrain({ payload: 'instwp' }, ctx, {});
r = runBrain({ statusCode: 401, payload: 'Unauthorized' }, ctx, {});
check(isInstFail(r) && r[7].payload.includes('FM_ADMIN_USER'), 'inst 401 without creds -> instFail mentions FM_ADMIN_USER');
// 401 with creds -> token -> retry with Bearer
ctx = mkCtx();
runBrain({ payload: 'instwp' }, ctx, { FM_ADMIN_USER: 'a', FM_ADMIN_PASS: 'b' });
r = runBrain({ statusCode: 401, payload: 'Unauthorized' }, ctx, { FM_ADMIN_USER: 'a', FM_ADMIN_PASS: 'b' });
check(r[0] && r[0].method === 'POST' && r[0].url === 'http://127.0.0.1:1880/auth/token', 'inst 401 -> POST /auth/token');
r = runBrain({ statusCode: 200, payload: { access_token: 'tok-i' } }, ctx, { FM_ADMIN_USER: 'a', FM_ADMIN_PASS: 'b' });
check(req(r[0]) && r[0].url === 'http://127.0.0.1:1880/flows' && r[0].headers['Authorization'] === 'Bearer tok-i', 'inst token retry with Bearer');
// live flows phase: snapshot + installed version, then WP repo version.json
const noWpuLive = live.filter(n => !/^wpu/.test(String(n && n.id)));
ctx = mkCtx();
runBrain({ payload: 'instwp' }, ctx, {});
r = runBrain({ statusCode: 200, payload: JSON.stringify({ flows: live, rev: 42 }) }, ctx, {});
check(req(r[0]) && r[0].url === verURL('HeishamonNR-update-tab'), 'inst live -> GET WP repo version.json');
check(r[5].payload === '4.12.15 · reading the WP update tab repo...', 'inst WP line shows the installed version');
check(ctx.flow._file.FM_instSnapshot && ctx.flow._file.FM_instSnapshot.version === '4.12.15' && ctx.flow._file.FM_instSnapshot.flows.length === 1, 'inst: pre-install snapshot persisted (the live wpu set)');
// v0.5.3: same version proceeds (Re-install; the state-aware button names the action)
r = runBrain({ statusCode: 200, payload: ghEnv({ version: '4.12.15' }) }, ctx, {});
check(req(r[0]) && r[0].url.includes('HeishamonNR-update-tab/contents/update-tab.json'), 'inst: up to date -> still downloads (Re-install)');
check(r[7].payload === 'WP update tab v4.12.15 - re-installing - downloading...', 'inst: status says re-installing');
const wpuSetRe = [{ id: 'wpu-tab-0001', type: 'tab', label: 'WP Update', version: '4.12.15' }, { id: 'wpu0010', type: 'function', z: 'wpu-tab-0001' }, { id: 'wpu0001', type: 'ui_button', z: 'wpu-tab-0001' }];
r = runBrain({ statusCode: 200, payload: ghEnv(wpuSetRe) }, ctx, {});
check(req(r[0]) && r[0].url === 'http://127.0.0.1:1880/nodes', 'inst: reinstall tab validated -> palette GET /nodes');
r = runBrain({ statusCode: 200, payload: [{ types: ['tab', 'function', 'ui_button'] }] }, ctx, {});
check(r[0] && r[0].method === 'POST', 'inst: reinstall POSTs (a press always restores the repo version)');
check(ctx.flow._file.FM_instPending && ctx.flow._file.FM_instPending.from === '4.12.15' && ctx.flow._file.FM_instPending.changed === 2 && ctx.flow._file.FM_instPending.total === 3, 'inst: reinstall marker (from = same version; the live set only had the tab, so 2 nodes are new)');
r = runBrain({ statusCode: 200, payload: '' }, ctx, {});
check(r[5].payload === '4.12.15 · re-installed' && r[7].payload === 'WP update tab re-installed at v4.12.15: 2 of 3 nodes changed. Reload the dashboard if it is open.', 'inst: reinstall verdict');
check(ctx._mem.st.inst === null, 'inst: state cleared after the reinstall');
// install-when-absent chain
const instToTab = (liveF) => { const c = mkCtx(); runBrain({ payload: 'instwp' }, c, {}); runBrain({ statusCode: 200, payload: JSON.stringify(liveF) }, c, {}); runBrain({ statusCode: 200, payload: ghEnv({ version: '4.12.15' }) }, c, {}); return c; };
ctx = instToTab({ flows: noWpuLive, rev: 42 });
check(ctx.flow._file.FM_instSnapshot && ctx.flow._file.FM_instSnapshot.flows.length === 0 && ctx.flow._file.FM_instSnapshot.version == null, 'inst: snapshot empty on a fresh install (no wpu nodes live)');
// absent-variant on its own chain: the WP line says "not installed"
ctx = mkCtx();
runBrain({ payload: 'instwp' }, ctx, {});
r = runBrain({ statusCode: 200, payload: JSON.stringify({ flows: noWpuLive, rev: 42 }) }, ctx, {});
check(r[5].payload === 'not installed · reading the WP update tab repo...', 'inst: WP line says "not installed" when absent');
// download validation refusals (each on a fresh chain; nothing changes)
ctx = instToTab({ flows: noWpuLive, rev: 42 });
r = runBrain({ statusCode: 200, payload: ghEnv([{ id: 'x001', type: 'function' }, { id: 'wpu-tab-0001', type: 'tab', label: 'WP Update', version: '4.12.15' }]) }, ctx, {});
check(isInstFail(r) && r[5].payload.includes('non-wpu node ids'), 'inst refusal: non-wpu id');
check(ctx._mem.st.inst === null, 'inst refusal clears the machine state');
ctx = instToTab({ flows: noWpuLive, rev: 42 });
r = runBrain({ statusCode: 200, payload: ghEnv([{ id: 'wpu0010', type: 'function' }, { id: 'wpu0010', type: 'function' }]) }, ctx, {});
check(isInstFail(r) && r[5].payload.includes('duplicate node ids'), 'inst refusal: duplicate ids');
ctx = instToTab({ flows: noWpuLive, rev: 42 });
r = runBrain({ statusCode: 200, payload: ghEnv([{ id: 'wpu0010', type: 'function' }]) }, ctx, {});
check(isInstFail(r) && r[5].payload.includes('no wpu-tab-0001 tab node'), 'inst refusal: no tab node');
ctx = instToTab({ flows: noWpuLive, rev: 42 });
r = runBrain({ statusCode: 200, payload: ghEnv([{ id: 'wpu-tab-0001', type: 'tab', label: 'Wrong name', version: '4.12.15' }, { id: 'wpu0010', type: 'function' }]) }, ctx, {});
check(isInstFail(r) && r[5].payload.includes('not named \"WP Update\"'), 'inst refusal: wrong tab name');
ctx = instToTab({ flows: noWpuLive, rev: 42 });
r = runBrain({ statusCode: 200, payload: ghEnv([{ id: 'wpu-tab-0001', type: 'tab', label: 'WP Update', version: '4.12.14' }, { id: 'wpu0010', type: 'function' }]) }, ctx, {});
check(isInstFail(r) && r[5].payload.includes('carries version 4.12.14, expected v4.12.15'), 'inst refusal: tab version mismatch');
// palette pre-flight
const wpuSet = [{ id: 'wpu-tab-0001', type: 'tab', label: 'WP Update', version: '4.12.15' }, { id: 'wpu0010', type: 'function', z: 'wpu-tab-0001', func: 'return msg;' }, { id: 'wpu0001', type: 'ui_button', z: 'wpu-tab-0001' }];
ctx = instToTab({ flows: noWpuLive, rev: 42 });
r = runBrain({ statusCode: 200, payload: ghEnv(wpuSet) }, ctx, {});
check(req(r[0]) && r[0].url === 'http://127.0.0.1:1880/nodes', 'inst: tab validated -> palette GET /nodes');
check(r[5].payload === '4.12.15 · checking the palette...', 'inst: WP line palette message');
ctx = instToTab({ flows: noWpuLive, rev: 42 });
runBrain({ statusCode: 200, payload: ghEnv(wpuSet) }, ctx, {});
r = runBrain({ statusCode: 200, payload: [{ types: ['ui_button'] }] }, ctx, {});
check(isInstFail(r) && r[5].payload.includes('palette pre-flight failed: node type(s) not installed: function'), 'inst: palette pre-flight refusal names the missing type');
// palette ok -> merge + FM_instPending BEFORE the POST
ctx = instToTab({ flows: noWpuLive, rev: 42 });
runBrain({ statusCode: 200, payload: ghEnv(wpuSet) }, ctx, {});
r = runBrain({ statusCode: 200, payload: [{ types: ['tab', 'function', 'ui_button'] }] }, ctx, {});
check(r[0] && r[0].method === 'POST' && r[0].url === 'http://127.0.0.1:1880/flows', 'inst: palette ok -> POST /flows (full deploy)');
check(r[0].headers['Node-RED-Deployment-Type'] === 'full' && r[0].headers['Node-RED-API-Version'] === 'v2', 'inst: POST deploy headers (full/v2)');
const instBody = JSON.parse(r[0].payload);
check(instBody.rev === 42, 'inst: POST carries the live rev');
check(instBody.flows.filter(n => /^wpu/.test(String(n && n.id))).length === 3, 'inst: POST merge holds exactly the new wpu set');
check(instBody.flows.some(n => n && n.id === 'fm.tab.0001'), 'inst: POST keeps the manager');
check(ctx.flow._file.FM_instPending && ctx.flow._file.FM_instPending.version === '4.12.15' && ctx.flow._file.FM_instPending.from === null && ctx.flow._file.FM_instPending.changed === 3 && ctx.flow._file.FM_instPending.total === 3, 'inst: in-flight marker written before the POST');
r = runBrain({ statusCode: 200, payload: '' }, ctx, {});
check(r[5].payload === '4.12.15 · installed', 'inst: deploy 200 -> WP line installed');
check(r[7].payload.includes('WP update tab installed at v4.12.15') && r[7].payload.includes('3 of 3 nodes changed'), 'inst: deploy 200 -> verdict with the changed counter');
check(ctx.flow._file.FM_instPending === null && ctx._mem.st.inst === null, 'inst: marker + state cleared after 200');
// 409 -> retry hint
ctx = instToTab({ flows: noWpuLive, rev: 42 });
runBrain({ statusCode: 200, payload: ghEnv(wpuSet) }, ctx, {});
runBrain({ statusCode: 200, payload: [{ types: ['tab', 'function', 'ui_button'] }] }, ctx, {});
r = runBrain({ statusCode: 409, payload: '' }, ctx, {});
check(isInstFail(r) && r[5].payload.includes('deploy HTTP 409') && r[5].payload.includes('press the WP update tab button again'), 'inst: 409 -> retry hint');
// verfn: FM_instPending boot verdict
ctx = mkCtx();
ctx.flow._file.FM_lastCheck = { lines: ['a'], status: 'old', at: 't' };
ctx.flow._file.FM_instPending = { version: '4.12.15', from: '4.12.14', changed: 3, total: 3, at: 't2' };
r = runVerfn(ctx);
check(r[4].payload === '4.12.15 · installed', 'boot: install marker -> WP line installed');
check(r[6].payload.includes('WP update tab installed at v4.12.15 (from v4.12.14): 3 of 3 nodes changed'), 'boot: install marker -> verdict');
check(ctx.flow._file.FM_instPending === null, 'boot: install marker cleared after the verdict');
check(r[0].payload === 'a', 'boot: lines still restored alongside the install verdict');
// verfn: FM_instPending reinstall variant (from === version)
ctx = mkCtx();
ctx.flow._file.FM_lastCheck = { lines: ['a'], status: 'old', at: 't' };
ctx.flow._file.FM_instPending = { version: '4.12.15', from: '4.12.15', changed: 0, total: 3, at: 't2' };
r = runVerfn(ctx);
check(r[4].payload === '4.12.15 · re-installed', 'boot: reinstall marker -> WP line re-installed');
check(r[6].payload === 'WP update tab re-installed at v4.12.15: 0 of 3 nodes changed. Reload the dashboard if it is open.', 'boot: reinstall marker -> verdict');
check(ctx.flow._file.FM_instPending === null, 'boot: reinstall marker cleared after the verdict');

// ---------- logic: WP row trashcan rides the removal machine ----------
const wpRowLiveF = { flows: noWpuLive.concat([
    { id: 'wpu-tab-0001', type: 'tab', label: 'WP Update', version: '4.12.15' },
    { id: 'wpu-btn', type: 'ui_button', z: 'wpu-tab-0001' }
]), rev: 45 };
ctx = mkCtx();
r = runBrain({ payload: 'rm', topic: 'WP update tab' }, ctx, {});
check(req(r[0]) && r[0].url === regURL, 'rm WP trashcan press -> GET flows.json (marker resolution)');
r = runBrain({ statusCode: 200, payload: ghEnv(REG) }, ctx, {});
check(req(r[0]) && r[0].url === 'http://127.0.0.1:1880/flows', 'rm WP target -> read-only GET /flows');
r = runBrain({ statusCode: 200, payload: JSON.stringify(wpRowLiveF) }, ctx, {});
check(r[7].payload.startsWith('"WP update tab" verified clean: 2 node(s) to remove (1 tab, 0 dashboard group(s))'), 'rm WP arm verdict: ' + r[7].payload);
check(ctx._mem.st.rm && ctx._mem.st.rm.armed && ctx._mem.st.rm.armed.target && ctx._mem.st.rm.armed.target.name === 'WP update tab', 'rm WP: armed state carries the registry target');
// shared confirm -> POST removes exactly the wpu set
r = runBrain({ payload: 'rmwp', topic: 'confirm' }, ctx, {});
check(req(r[0]) && r[0].url === regURL, 'rm WP confirm re-fetches the registry');
r = runBrain({ statusCode: 200, payload: ghEnv(REG) }, ctx, {});
check(req(r[0]) && r[0].url === 'http://127.0.0.1:1880/flows', 'rm WP confirm -> fresh GET /flows');
r = runBrain({ statusCode: 200, payload: JSON.stringify(wpRowLiveF) }, ctx, {});
check(r[0] && r[0].method === 'POST', 'rm WP confirm -> POST /flows');
const wpRmBody = JSON.parse(r[0].payload);
check(wpRmBody.rev === 45 && !wpRmBody.flows.some(n => /^wpu/.test(String(n && n.id))), 'rm WP POST removes every wpu node');
check(wpRmBody.flows.some(n => n && n.id === 'fm.tab.0001'), 'rm WP POST keeps the manager');
check(ctx.flow._file.FM_rmPending && ctx.flow._file.FM_rmPending.name === 'WP update tab' && ctx.flow._file.FM_rmPending.count === 2, 'rm WP marker carries the target + count');
r = runBrain({ statusCode: 200, payload: '' }, ctx, {});
check(r[7].payload === '"WP update tab" removed (2 nodes). Reload the dashboard if it is open.', 'rm WP deploy 200 -> removed report');


// ---------- logic: v0.5.4 second-press confirm + distinct group count ----------
// second press of the SAME trashcan confirms the armed removal (Michael:
// "There is no confirm button. But 'press trashcan again' is what you mean?")
ctx = mkCtx();
runBrain({ payload: 'rm', topic: 'WP update tab' }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv(REG) }, ctx, {});
r = runBrain({ statusCode: 200, payload: JSON.stringify(wpRowLiveF) }, ctx, {});
check(r[7].payload.includes('Press the trashcan on its row again to delete it'), 'arm verdict tells the same-press confirm: ' + r[7].payload);
r = runBrain({ payload: 'rm', topic: 'WP update tab' }, ctx, {});
check(ctx._mem.st.rm && ctx._mem.st.rm.mode === 'confirm', 'second press of the same trashcan -> mode confirm (not a re-arm)');
check(req(r[0]) && r[0].url === regURL, 'second press rides the confirm chain (registry re-fetch)');
r = runBrain({ statusCode: 200, payload: ghEnv(REG) }, ctx, {});
check(req(r[0]) && r[0].url === 'http://127.0.0.1:1880/flows', 'second press -> fresh GET /flows (re-verify)');
r = runBrain({ statusCode: 200, payload: JSON.stringify(wpRowLiveF) }, ctx, {});
check(r[0] && r[0].method === 'POST', 'second-press confirm -> POST /flows (the only write)');
check(ctx.flow._file.FM_rmSnapshot && ctx.flow._file.FM_rmSnapshot.flows.length === 2, 'second-press confirm stores the snapshot before the POST');
r = runBrain({ statusCode: 200, payload: '' }, ctx, {});
check(r[7].payload === '"WP update tab" removed (2 nodes). Reload the dashboard if it is open.', 'second-press confirm -> removed report');
check(r[5] && r[5].payload === 'not installed', 'second-press confirm flips the WP line (the row button reads INSTALL)');
// second rmwp press confirms the wp-kind arm too (v0.5.4 same-press contract; the arm button was retired in v0.5.12, the machine path stays)
ctx = mkCtx();
runBrain({ payload: 'rmwp', topic: 'arm' }, ctx, {});
runBrain({ statusCode: 200, payload: JSON.stringify(wpLiveF) }, ctx, {});
r = runBrain({ payload: 'rmwp', topic: 'arm' }, ctx, {});
check(ctx._mem.st.rm && ctx._mem.st.rm.mode === 'confirm', 'second rmwp press -> mode confirm');
check(r[7].payload === 'Re-verifying "WP Update" before removal...', 'second press shows the re-verify message');
check(req(r[0]) && r[0].url === 'http://127.0.0.1:1880/flows', 'wp-kind second press -> fresh GET /flows');
r = runBrain({ statusCode: 200, payload: JSON.stringify(wpLiveF) }, ctx, {});
check(r[0] && r[0].method === 'POST', 'wp-kind second-press confirm -> POST /flows');
r = runBrain({ statusCode: 200, payload: '' }, ctx, {});
check(r[7].payload === '"WP Update" removed (6 nodes). Reload the dashboard if it is open.', 'wp-kind second-press removed report');
// a DIFFERENT trashcan while armed re-arms the new target (never confirms the old one)
ctx = mkCtx();
runBrain({ payload: 'rm', topic: 'Somfy update' }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv(REG) }, ctx, {});
runBrain({ statusCode: 200, payload: JSON.stringify(somfyLiveF) }, ctx, {});
r = runBrain({ payload: 'rm', topic: 'WP update tab' }, ctx, {});
check(ctx._mem.st.rm && ctx._mem.st.rm.mode === 'arm' && ctx._mem.st.rm.target.name === 'WP update tab', 'a different trashcan while armed re-arms the new target');
r = runBrain({ statusCode: 200, payload: ghEnv(REG) }, ctx, {});
r = runBrain({ statusCode: 200, payload: JSON.stringify(wpRowLiveF) }, ctx, {});
check(!r[0] && r[7].payload.startsWith('"WP update tab" verified clean'), 'the different-target press ends in its own arm verdict (no POST)');
// distinct dashboard groups: two widgets sharing one group count as ONE group
const dupGrpLiveF = { flows: (live || []).filter(n => !/^wpu/.test(String(n && n.id))).concat([
    { id: 'wpu-tab-0001', type: 'tab', label: 'WP Update' },
    { id: 'wpu0010', type: 'function', z: 'wpu-tab-0001' },
    { id: 'wpu-ui-tab', type: 'ui_tab', name: 'WP Update' },
    { id: 'wpu-ui-grp', type: 'ui_group', name: 'Update', tab: 'wpu-ui-tab' },
    { id: 'wpu0001', type: 'ui_button', z: 'wpu-tab-0001', group: 'wpu-ui-grp' },
    { id: 'wpu0002', type: 'ui_text', z: 'wpu-tab-0001', group: 'wpu-ui-grp' }
]), rev: 51 };
ctx = mkCtx();
runBrain({ payload: 'rmwp', topic: 'arm' }, ctx, {});
r = runBrain({ statusCode: 200, payload: JSON.stringify(dupGrpLiveF) }, ctx, {});
check(r[7].payload.startsWith('"WP Update" verified clean: 6 node(s) to remove (1 tab, 1 dashboard group(s))'), 'group count is DISTINCT (2 widgets share 1 group; pre-0.5.4 said 2): ' + r[7].payload);

console.log('\nNR-FlowManager harness v0.5.17: ' + pass + ' pass, ' + failCnt + ' fail');
if (failCnt) { fails.forEach(f => console.log('  FAIL: ' + f)); process.exit(1); }
