#!/usr/bin/env node
// NR-FlowManager test harness - v0.5.16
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
check(/Flow manager, v0\.5\.16\./.test(tabNode.info), 'tab info carries the v0.5.16 marker');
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
check(brain.type === 'function' && brain.outputs === 9, 'brain 9 outputs (v0.5.16: 6 lines + status + the ride-echo line)');
check(JSON.stringify(brain.wires[0]) === JSON.stringify(['fm.http']), 'brain out0 -> fm.http');
for (let i = 0; i < 4; i++) check(JSON.stringify(brain.wires[1 + i]) === JSON.stringify([textIds[i], rowTplContracts[i][0]]), 'brain out' + (1 + i) + ' -> ' + textIds[i] + ' + the state-aware template button (v0.5.7)');
check(JSON.stringify(brain.wires[5]) === JSON.stringify(['fm.ui.wp', 'fm.tpl.upd.wp']), 'brain out5 -> WP line text + the state-aware template button');
check(JSON.stringify(brain.wires[6]) === JSON.stringify(['fm.ui.fm', 'fm.tpl.upd.fm']), 'brain out6 -> FM line text + the state-aware template button');
check(JSON.stringify(brain.wires[7]) === JSON.stringify(['fm.ui.status', 'fm.toast.gate', 'fm.log']), 'brain out7 -> status + toast gate + fm.log (v0.5.15: the gate drops boot-check toasts; v0.5.9 added the machine history)');
check(JSON.stringify(brain.wires[8]) === JSON.stringify(['fm.log']), 'brain out8 -> fm.log only (v0.5.16: the ride echo feeds the machine history)');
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
check(VER.version === '0.5.16', 'version.json is 0.5.16');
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
const VERS = ['0.7.19', '0.6.11', '1.5.2', '26.5.1', '4.12.15', '0.5.16'];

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
    { id: 'fm.tab.0001', type: 'tab', info: 'NR-FlowManager - Flow manager, v0.5.16.' }
];
r = runBrain({ statusCode: 200, payload: JSON.stringify({ flows: live, rev: 42 }) }, ctx, {});
check(r[1].payload === '0.7.19 · up to date', 'somfy line: up to date');
check(r[2].payload === '0.6.11 · UPDATE AVAILABLE', 'climate line: UPDATE AVAILABLE');
check(r[3].payload === '1.5.2 · up to date', 'bridge line: up to date');
check(r[4].payload === '26.5.1 · not installed', 'HeishaMoNR line: not installed (no changelog node)');
check(r[5].payload === '4.12.15 · up to date', 'WP update tab line: up to date (tab-field marker)');
check(r[6].payload === '0.5.16 · up to date', 'manager line: up to date (reads its own tab marker)');
check(r[7].payload.startsWith('Checked 6 flow(s): 1 update(s) available'), 'status summary (v2 envelope shape)');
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
check(r[6].payload === '0.5.16 · up to date', 'boot check: full report (manager line)');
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
check(r[1].payload === '0.7.19 · up to date' && r[2].payload === '0.6.11 · UPDATE AVAILABLE' && r[4].payload === '26.5.1 · not installed' && r[5].payload === '4.12.15 · up to date' && r[6].payload === '0.5.16 · up to date', 'ret obj: /flows arrives as the parsed v2 object');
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
    { id: 'fm.tab.0001', type: 'tab', info: 'Flow manager, v0.5.16 local' }
] }) }, ctx, {});
check(r[1].payload === '0.7.20 (newer than 0.7.19)', 'installed ahead of remote reported');
check(r[3].payload === '1.5.2 · up to date', 'tab-info marker on bridge');
check(r[4].payload === '26.5.1 · UPDATE AVAILABLE', 'changelog marker: 26.5.1 remote vs 26.5.0 live');
check(r[5].payload === '4.12.15 · not installed', 'WP update tab line: absent from this live set -> not installed');
check(r[6].payload === '0.5.16 (newer than 0.2.2)', 'manager line: installed ahead of remote');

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
r = runBrain({ statusCode: 200, payload: ghEnv({ version: '0.5.16' }) }, ctx, {});
check(req(r[0]) && r[0].url === tabURL, 'self: newer remote -> GET flow-manager-tab.json');
check(r[6].payload === '0.5.16 · downloading...', 'self: fm line downloading');

// tab download failures (re-run up to the tab phase for each)
const toTab = () => { const c = mkCtx(); runBrain({ payload: 'selfupdate' }, c, {}); runBrain({ statusCode: 200, payload: selfLive }, c, {}); runBrain({ statusCode: 200, payload: ghEnv({ version: '0.5.16' }) }, c, {}); return c; };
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
check(isSelfFail(r) && r[7].payload.includes('does not mention v0.5.16'), 'self: tab info version mismatch -> refused');

// good tab (the real built file) -> palette GET /nodes
ctx = toTab();
r = runBrain({ statusCode: 200, payload: ghEnv(TAB) }, ctx, {});
check(req(r[0]) && r[0].url === 'http://127.0.0.1:1880/nodes', 'self: tab validated -> GET /nodes');
check(r[6].payload === '0.5.16 · checking the palette...', 'self: fm line palette');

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
runBrain({ statusCode: 200, payload: ghEnv([{ id: 'fm.tab.0001', type: 'tab', info: 'Flow manager, v0.5.16' }, { id: 'fm.x', type: 'ui_nonexistent' }]) }, ctx, {});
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
check(ctx.flow._file.FM_selfPending && ctx.flow._file.FM_selfPending.version === '0.5.16' && ctx.flow._file.FM_selfPending.from === '0.1.2', 'self: in-flight marker written before the POST');
check(ctx.flow._file.FM_selfPending.changed === TAB.length && ctx.flow._file.FM_selfPending.total === TAB.length, 'self: marker carries the changed counter (all ' + TAB.length + ' nodes differ from the 0.1.2 live set)');
check(r[7].payload.includes('Deploy sent'), 'self: status says deploy sent');

// v0.5.15 verdict-fix: the landed deploy 200 stays silent - the marker
// survives for fm.verfn (the live 0.5.14 ride cleared it here and the
// restart swallowed the emit: a successful ride with zero trace)
r = runBrain({ statusCode: 200, payload: '' }, ctx, {});
check(r === null, 'self: deploy 200 emits nothing (v0.5.15: verfn owns the verdict)');
check(ctx.flow._file.FM_selfPending && ctx.flow._file.FM_selfPending.version === '0.5.16' && ctx.flow._file.FM_selfPending.from === '0.1.2', 'self: deploy 200 leaves the pending marker in place');
check(ctx.flow._file.FM_selfPending.changed === TAB.length && ctx.flow._file.FM_selfPending.total === TAB.length, 'self: the surviving marker still carries the changed counter');
check(ctx._mem.st.self === null, 'self: state cleared after deploy');
// boot after the landed 200: the verdict lands exactly once, from the marker
r = mkFn(N('fm.verfn').func)({ payload: 'boot' }, mkEnv({}), ctx, {}, ctx.flow);
check(r[5].payload === '0.5.16 · deployed', 'boot after a landed 200: fm line deployed');
check(r[6].payload.includes('updated to v0.5.16') && r[6].payload.includes('from v0.1.2') && r[6].payload.includes(': ' + TAB.length + ' of ' + TAB.length + ' nodes changed'), 'boot after a landed 200: the full verdict lands exactly once');
check(ctx.flow._file.FM_selfPending === null, 'boot after a landed 200: marker cleared after the single verdict');

// v0.5.5: reinstall end-to-end (live == repo) -> POST + re-installed verdict, changed 0
const selfLiveRe = { flows: [
    { id: '743a62898f598be4', type: 'tab', info: 'NR-Somfy, v0.7.19' },
    { id: 'clu0002', type: 'inject', props: [{ p: 'payload', v: '0.6.14' }] }
].concat(TAB), rev: 6 };
ctx = mkCtx();
runBrain({ payload: 'selfupdate' }, ctx, {});
runBrain({ statusCode: 200, payload: selfLiveRe }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv({ version: '0.5.16' }) }, ctx, {});
runBrain({ statusCode: 200, payload: ghEnv(TAB) }, ctx, {});
r = runBrain({ statusCode: 200, payload: [{ types: paletteTypes }] }, ctx, {});
check(r[0] && r[0].method === 'POST', 'self reinstall: palette ok -> POST /flows');
const reBody = JSON.parse(r[0].payload);
check(reBody.rev === 6, 'self reinstall: POST body carries the live rev (6)');
check(reBody.flows.length === 2 + TAB.length, 'self reinstall: merged = non-fm live (2) + the repo tab (' + TAB.length + ')');
check(reBody.flows.filter(n => /^fm\./.test(String(n.id))).length === TAB.length, 'self reinstall: merged holds exactly the repo fm set');
check(ctx.flow._file.FM_selfPending && ctx.flow._file.FM_selfPending.version === '0.5.16' && ctx.flow._file.FM_selfPending.from === '0.5.16', 'self reinstall: marker from == version (the re-flag)');
check(ctx.flow._file.FM_selfPending.changed === 0 && ctx.flow._file.FM_selfPending.total === TAB.length, 'self reinstall: changed = 0 (the live set already matches the repo)');
r = runBrain({ statusCode: 200, payload: '' }, ctx, {});
check(r === null, 'self reinstall: the landed 200 emits nothing (v0.5.15)');
check(ctx.flow._file.FM_selfPending && ctx.flow._file.FM_selfPending.version === '0.5.16' && ctx.flow._file.FM_selfPending.from === '0.5.16', 'self reinstall: the marker stays (from == version)');
check(ctx.flow._file.FM_selfPending.changed === 0 && ctx.flow._file.FM_selfPending.total === TAB.length, 'self reinstall: the surviving marker carries changed = 0');
check(ctx._mem.st.self === null, 'self reinstall: state cleared after deploy');
r = mkFn(N('fm.verfn').func)({ payload: 'boot' }, mkEnv({}), ctx, {}, ctx.flow);
check(r[5].payload === '0.5.16 · re-installed', 'boot after a landed reinstall 200: fm line re-installed');
check(r[6].payload === 'Flow manager re-installed at v0.5.16: 0 of ' + TAB.length + ' nodes changed. Reload the browser tab if it is open.', 'boot after a landed reinstall 200: the verdict lands exactly once');
check(ctx.flow._file.FM_selfPending === null, 'boot after a reinstall 200: marker cleared after the verdict');

// deploy 409 -> fail, marker cleared
ctx = toPalette();
runBrain({ statusCode: 200, payload: [{ types: paletteTypes }] }, ctx, {});
r = runBrain({ statusCode: 409 }, ctx, {});
