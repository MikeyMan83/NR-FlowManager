## [0.5.17] - 2026-12-16
### Added
- **The check names what it counts (Michael's review, 16 Dec).** The Machine history said "1 update(s) available" without naming the flow - after the 0.5.16 ride the summary could not be analyzed on its own. Every outdated flow now logs its own history line: "Update available: Climate update 0.6.21 → 0.6.23." (one message per flow, via a new 10th `fm.brain` output wired to `fm.log` only; also on the silent boot check, so a pre-ride check names exactly what the ride is about to fix). Failed checks carry their name + reason in the summary: "1 check(s) failed: HeishaMoNR (repo scan HTTP 403)". The per-flow dashboard lines, the update counter and the v0.5.16 ride echo are unchanged.
### Verified
- test/harness.js 1024 -> 1028 (0.5.16 -> 0.5.17 sweep; new: out9 wiring pin, one update line per outdated flow, no lines when current, the failed-flow summary names flow + reason). test/check-sim.js 331 -> 335 (new asserts: A names the climate update line on the 9th output, D/I name the failed flow + reason in the summary, U re-check stays silent). test/wp-harness.js 166/0 unchanged.

## [0.5.16] - 2026-12-16
### Added
- **Ride echo in the Machine history (Michael's call, 16 Dec).** A delegated [Update ...] ride redeploys and restarts the flows, which swallows the updater's own last log words - after the 13:06 Climate ride the Machine history showed very little besides the boot verdict. Every check report (manual or the silent boot check) now diffs each registry flow's installed version against the previous report and logs exactly one line per changed flow: "Ride detected: Climate update 0.6.10 → 0.6.11." The baseline (`FM_lastVers`) persists in the flow-scoped `file` store next to `FM_lastCheck`: node context is private per node and flow context is per-tab, so the updaters' own lastUpdate markers on their tabs cannot be read from the manager tab - the version diff is the ride signal. The manager row is exempt (`fm.verfn`'s boot verdict owns it), a failed line keeps the old baseline (no false ride after a failed check), and the first run on a fresh store saves its baseline silently.
### Changed
- `fm.brain` grows a 9th output (wired to `fm.log` only) that carries the ride line; the existing 8 outputs are byte-identical in shape.
### Verified
- test/harness.js 1015 -> 1024 (0.5.16 sweep: all self-update/check fixtures and pins moved 0.5.15 -> 0.5.16; new: out8 wiring pin, ride-echo behavior - first run silent, baseline persisted, manager row exempt, ride line on a version change, silence on an unchanged re-check). test/check-sim.js 277 -> 331 (new scenario U: two checks with a version change between them, the ride line in the 9th output, baseline persistence, failed-line carry-over, manager exemption end-to-end). test/wp-harness.js 166/0 unchanged.

## [0.5.15] - 2026-12-15
### Fixed
- **Deploy verdict gap (live-found on the 0.5.14 ride).** The self-update's deploy 200/204 branch cleared `FM_selfPending` and emitted the "Flow manager updated to ..." verdict directly. A full deploy always restarts the flows; when the response lands just before that restart the emit (and the fm.log file-store flush behind it) dies with it, and the cleared marker left nothing for the boot restore - the 10:06 ride left a successful self-update with zero trace in the machine history. The branch now only clears the machine state: it never touches the marker and never emits. `fm.verfn` owns the verdict at boot as the single source, identical for a swallowed and a landed response, and the next check (automatic or manual) clears the marker.
### Added
- **Automatic check at every boot (Michael's call), ~30 s after start.** A new boot inject (`fm.boot.chk`, payload `bootchk`) starts the check machine after every restart or deploy ride. It is silent: statuses refresh the status line and leave exactly one summary line in the machine history, but never toast (`fm.brain` tags them `_fmSilent` while the boot flag is set and the new `fm.toast.gate` node drops those before the toast node). Any machine in flight makes the boot check skip without a trace; a failed boot check never overwrites the last good report (one event line says so). Consequence: the report refreshes itself after every ride - the "[Check all flows] after a ride" ritual is retired. The 30 s delay guarantees the 5 s boot restore (and its verdicts) always lands first.
### Verified
- test/harness.js 980 -> 1015 (0.5.15 sweep; new: toast gate logic, boot inject pins, bootchk dispatch incl. the in-flight skips and the boot-fail report retention, the verdict-fix with the boot verdict landing exactly once). test/check-sim.js 277/0 (0.5.15 sweep; F/G assert the landed-200 silence and the surviving marker; run() tolerates a silent final response). test/wp-harness.js 166/0 unchanged.

## [0.5.14] - 2026-12-15
### Fixed
- **Machine history filter leak (live-found by Michael).** The v0.5.9 skip rule only dropped status lines ending in '...'; the HeishaMoNR repo-scan progress line "Checking HeishaMoNR (4/6)... (repo scan)" carries a suffix after the ellipsis and therefore landed in the history as chatter (two stray lines per check). fm.log now also skips the whole per-flow "Checking X (n/m)" progress family, suffix or not - a check leaves exactly one summary line ("Checked 6 flow(s): ...") again. No machine logic touched: brain, verfn, self-update, install, removal and the fm.wp cluster are byte-identical; node count stays 102.
### Verified
- test/harness.js 979 -> 980 (25 live 0.5.13-sites swept, 5 historical mentions intact; new behavioral check: progress with a "(repo scan)" suffix is not logged). test/check-sim.js 278/0 (15-sites sweep, the historical P-pin intact). test/wp-harness.js untouched.

## Docs: README rewritten for the 0.5.x tab (no version bump, 14 Dec 2026)

The README still described the 21-node v0.2.0 era (plain [Update ...] buttons, a 5-flow registry, removal as a phase-3 plan). Rewritten against the actual v0.5.13 tab: 102 nodes, the three groups (Flows, Backup & admin, Machine history), state-aware row buttons (Update / Re-install / Install), the trashcan arm+confirm removal, the six-flow registry (incl. HeishaMoNR, MAX_LINES = 6, the changelog-node marker), the backup/download/restore chain, the persistent machine history with [Download logs], and all three test files. No flow change: only README.md and this CHANGELOG were touched.

## [0.5.13] - 2026-12-14
### Removed
- The [Confirm removal] button in Backup & admin. Since v0.5.4 the same trashcan that armed a removal confirms it on its second press, every removal starts at a row trashcan, and the round trip is live-proven. The old v0.4.0 two-button pattern (arm + shared confirm) is now fully retired; Backup & admin ends with [Reset stuck machines].
### Changed
- Trashcan tooltips and the arm verdict no longer mention the shared confirm: "press it again to confirm the deletion (a snapshot is stored first)" / "Press the trashcan on its row again to delete it".
- The removal machine is unchanged: verify-first arm, fresh re-verification + snapshot + atomic deploy on confirm.

## [0.5.12] - 2026-12-12
### Removed
- The [Remove old WP tab] button in Backup & admin. It dated from v0.4.0, when it was the only way to remove a tab without the Node-RED editor; since v0.5.0 every flow row's trashcan owns removal, and Michael confirmed the round trip live (removed via the trashcan, re-installed with the row Install button). The arm machine's 'rmwp' brain path stays - [Confirm removal] still uses it.
### Changed
- [Confirm removal] moves up to the retired button's slot: last row of Backup & admin, order 9, alone. Its tooltip now points only at the trashcans.
- Brain messages no longer mention the retired button: "not armed - press a trashcan first", "press the trashcan again" (409), and the arm verdict always says "press the trashcan on its row again".

## [0.5.11] - 2026-12-12
### Changed
- Backup & admin rows reordered so every confirm button sits next to its parent (Michael's live review of 0.5.10: "the button pairs are not logical"): Back up settings + Download flows, then Restore backup + Confirm restore backup, then the three inputs with Reset stuck machines next to Password, then the removal pair (Remove old WP tab + Confirm removal) on its own last row.
- Layout-only release: widget orders and editor positions only, no logic, wiring or message changes.

## [0.5.10] - 2026-12-11
### Added
- [Download logs] button in the history window: a client-side text download (machine-log-<date>.txt) straight from the browser - the history is already rendered there, so no server endpoint, token or fm.wp download chain is involved (deliberately NOT mirroring the WP-tab download machinery).
- 'Machine history' group (fm.grp.log) at the very bottom of the tab, below Backup & admin; the window is taller there (h8, internal scroll).
### Changed
- The single-line Machine log (fm.wp0009) is back in its Flows slot, fed by fm.wp075/fm.wp0040 exactly as before v0.5.9 - the latest fm.wp message at a glance; the full history stays in fm.log + the bottom window.
- fm.tpl.log moved from the Flows group (order 20) to fm.grp.log (order 1).

## [0.5.9] - 2026-12-11
### Added
- Machine history window (the flow-log pattern from the HeishaMoNR system tab): the "Machine log" slot is now a persistent, timestamped history of the last 20 events from every machine on the tab - check, self-update, install, removal, HeishaMoNR one-tap, backup, restore - plus the boot verdicts, newest first, surviving restarts (FM_log, flow 'file' store).
- fm.log (event collector) and fm.tpl.log (scrollable history display); fed by fm.brain status, fm.verfn verdicts, fm.wp075 messages and fm.wp0040 errors.
### Changed
- fm.wp0009 (the single-line "Machine log" ui_text, an absorbed WP-tab node) is replaced by fm.tpl.log; the fm.wp cluster is otherwise untouched.
- Progress chatter (status lines ending in "...") is not logged; guards, verdicts, refusals and summaries are. fm.verfn marks its boot status restore with replay:true so a restart does not duplicate the last report.

## [0.5.8] - 2026-12-11

### Fixed

- **A stuck install deploy phase no longer blocks the manager** (Michael's live report after the 0.5.7 ride: an install + delete round on the WP row left 'Install in progress - press [Check all flows] again when it finishes.' on the status forever, so the check never ran and the Flow manager row kept replaying the stale pre-ride line '0.5.7 · UPDATE AVAILABLE', its button reading Update while already on 0.5.7). The install deploy POST response is swallowed by the restart it causes, exactly like the self-update (v0.2.2) and removal (v0.5.6) machines; FM_instPending + fm.verfn carry the verdict, so every press (check / Flow manager row / WP row / a removal press) now clears a stuck `st.inst.phase === 'deploy'` and proceeds. Other phases still guard, and the removal press handler gained the same install guard it was missing (it was the only press without one - which is why the delete round worked while the check was stuck).
- **On 0.5.7 the escape hatch already unblocks this**: press [Reset stuck machines] once, then [Check all flows]; the report refreshes and every row reads its true state.

### Changed

- **The absent-flow line is shorter**: 'not found in live flows' -> 'not installed' (Michael: too long), e.g. '4.12.15 · not installed'. Rendered by the check (line()), the removal flip (fm.brain + fm.verfn) and mapped to INSTALL by the WP row template, which also still matches the pre-0.5.8 wording so a persisted stale line keeps the button honest until the next check rewrites it.

## [0.5.7] - 2026-12-11

### Added

- **[Reset stuck machines]: a never-guarded escape hatch** (Michael, live 0.5.4 class: 'It can never happen all buttons are locked. There needs to be a workaround on screen at all times.'). New fm.btn.reset in Backup & admin (order 10, w6, wires to fm.brain payload 'reset'), placed BEFORE the guards so it works in any state, including the deadlock where check/self/install/removal all refuse. It clears st.check / st.self / st.inst / st.rm and reports which machines were cleared; nothing is deployed. The FM_*Pending markers survive (the boot verdict still fires after the restart it belongs to), and an in-flight HTTP response arriving after the reset lands as harmless noise - the machine state that would advance it is gone. Status: 'Machines reset (check, removal cleared). Nothing was deployed - press [Check all flows] to refresh the report.' / 'Nothing to reset - no machine was in progress.'

### Changed

- **The four delegating rows are state-aware** (Michael: 'still shows update for the installed flows, while there is no update'): fm.btn.upd.somfy / .climate / .bridge / .wptab (static ui_buttons labeled Update) are replaced by fm.tpl.upd.somfy / .climate / .bridge / .wptab templates in the same slots (orders 3/6/9/12, w4, same wires to each flow's own updater). Label from the row line the machines already produce: **Update** on 'UPDATE AVAILABLE', **Re-install** on 'up to date' / '(newer than', neutral 'Update / re-install' otherwise (also 'not found in live flows' / 'check failed'; a true Install button there is v0.6.0 scope). fm.brain out1-4 and fm.verfn out0-3 dual-wire to the line text + the template (the v0.5.5 FM-row pattern).
- **True re-install on the HeishaMoNR row**: the one-tap apply (fm.wp0019, and the repo-scan fallback fm.wp001a) proceeds on a same-version press - 'Already on <v> - re-applying from GitHub anyway (one tap; the deploy report follows).' - mirroring NR-Somfy 0.7.20 and NR-Climate 0.6.16, which already force-redeploy on an update press (source-verified this build; the earlier assumption that all four updaters short-circuit was wrong). A check press stays read-only ('Up to date (<v>).').
- **HA bridge v1.5.3 rides this release**: the bridge row can only honestly read Re-install once the bridge's own updater re-applies on a same-version press (the v1.5.2 brain short-circuited 'Up to date (x).'). Separate push in HeishamonNR-ha-bridge; the bridge row shows Re-install only when the live bridge already runs 1.5.3+.

## [0.5.6] - 2026-12-11

### Fixed

- **A removal chain that dies on a network error no longer blocks the whole manager** (Michael's live incident on 0.5.4: 'Removal verification in progress' stuck on the status line, every press refused until a Node-RED restart). Network errors (fm.catch) during a removal phase now route to the removal machine's own fail path (rmFail), which clears the state and reports 'Removal refused: network error (rm:<phase>): ... Nothing changed.' Previously the error fell through to the check-fail handler, which left st.rm.phase armed forever and guarded all four machines ([Check all flows], the Flow manager row button, every trashcan, the WP row button). An armed-but-idle removal (no phase) still ignores stray errors.
- **A stuck removal deploy phase is treated as an orphan**: every press (check / Flow manager row / WP row / a fresh removal press) clears it and proceeds, mirroring the 0.5.4 self-update orphan fix - the deploy POST response was swallowed by the restart it caused, and FM_rmPending + fm.verfn carry the verdict, so clearing loses nothing.

## [0.5.5] - 2026-12-11

### Changed

- **The Flow manager row is state-aware too** (Michael, live 0.5.4: "Update when there's no update available (should be re-install)"): fm.btn.updfm (static ui_button) is replaced by fm.tpl.upd.fm, same slot (order 18, w4), deriving its label from the FM line the machines already produce: **Update** when the line says "UPDATE AVAILABLE", **Re-install** when it says "up to date" (also "(newer than", "deployed", "re-installed"). Neutral "Update / re-install" before any check; transient machine texts keep the last label. fm.brain out6 and fm.verfn out5 dual-wire to the line text + the template.
- **A manager press always restores the repo version**: the self-update up-to-date short-circuit ("Flow manager vX is up to date.", no POST) is gone, mirroring the v0.5.3 WP-row semantics. Re-install = forced redeploy of the repo tab (changed = 0 of N when the live set already matches; the repair path), Update = the normal ride. Verdicts say "re-installed at vX" when the installed and repo versions match (deploy response + fm.verfn boot verdict via FM_selfPending; FM line reads "vX · re-installed"). A live manager AHEAD of the repo still refuses to downgrade. Guard/409 messages say "press the Flow manager row button again" (the label varies now, no [Update manager] shorthand).
- **Removing the WP update tab flips its line immediately** (the second half of Michael's report): the removal deploy response AND the fm.verfn boot verdict now rewrite the WP line to "<version> · not found in live flows" (version parsed off the stale persisted line when possible) and persist it into FM_lastCheck, so the state-aware row button reads **INSTALL** right after a removal instead of replaying the stale "up to date" text as RE-INSTALL until the next check.

## [0.5.4] - 2026-12-11

### Changed

- **Second press of the same trashcan confirms the removal** (Michael, live-testing the WP row trashcan: "There is no confirm button. But 'press trashcan again' is what you mean? Bit inconsistent."): the [Confirm removal] button lives in Backup & admin, off-screen from the row you armed. Pressing the same row trashcan again now rides the confirm chain (fresh registry + live re-verify, snapshot, atomic deploy); the same rule applies to a second [Remove old WP tab] press. A different trashcan still re-arms its own target, and [Confirm removal] in Backup & admin stays as the shared alternative. The arm verdict now names the confirming press per target kind ("Press the trashcan on its row again (or [Confirm removal] in Backup & admin) to delete it (a snapshot is stored first)"; "[Remove old WP tab]" for the wp kind). Tooltips updated to match.
- **The arm verdict counts distinct dashboard groups** (found via Michael's live arm report): it said "18 dashboard group(s)" for the WP update tab because it counted group references (18 widgets live in groups), not groups. The tab has 2 groups; the count is now distinct.

## [0.5.3] - 2026-12-11

### Changed

- **The WP row button is state-aware** (Michael, live 0.5.2 screenshot: "That the button says update when there's no update doesnt make sense... Install when not installed, update when update available and re-install when there's no update and its installed?"). DB1 button labels are static at runtime, so the row's ui_button is replaced by a template button (fm.tpl.upd.wp, same slot: order 15, w4) that derives its label from the WP line status the check machine already produces: **Install** when the line says "not found in live flows", **Update** when it says "UPDATE AVAILABLE", **Re-install** when it says "up to date" (also "newer than" and after install verdicts). Neutral "Install / update" before any check has run; transient machine texts keep the last label. It does not forward the line msgs into fm.brain (fwdInMessages false, label input only); brain out5 and verfn out4 now dual-wire to the line text + the template.
- **A press always restores the repo version** (Michael's choice): the up-to-date short-circuit is gone. Pressing Re-install redeploys the tab (changed = 0 of N when the live set already matches; doubles as the repair path), pressing Update updates, pressing Install installs. Verdicts now say "re-installed at vX" when the installed and repo versions match (deploy response + fm.verfn boot verdict); guard/409 messages say "press the WP update tab button again" (the label varies now, so no [Update] shorthand). No changes to the other five rows or their machines.
## [0.5.2] - 2026-12-11

### Added

- **The WP update tab is back as a 6th line** (Michael: "Why is wp update tab not mentioned anymore? Should be a separate line for now so we can test install and removal. Please put back."): a new registry entry "WP update tab" (MikeyMan83/HeishamonNR-update-tab) with a tab-field marker on the wpu-tab-0001 tab node's version field and a field-version fallback (wpu00c2 payload), so the line reads the installed version straight off the tab node. The check reports 6 lines now; the dashboard gets a full 6th row (name+status w6 + [Update] w4 + trashcan w2), the manager row shifts down, status to order 19, Machine log to 20. 97 -> 100 nodes.
- **Dual-use [Update] on the WP row** (v0.6.0's install machine pulled forward for this one own repo, by Michael's explicit choice): one tap installs the tab when it is absent, updates it when it is present. Same deploy discipline as the self-update: read-only GET /flows first (fresh rev + installed version + FM_instSnapshot of the live wpu set), version.json compare, download + validate update-tab.json (wpu* ids only, unique, the wpu-tab-0001 tab named "WP Update" carrying the remote version), palette pre-flight, FM_instPending written BEFORE the POST, atomic full/v2 deploy with the live rev. Up-to-date short-circuits without a POST; 409 tells you to press again. fm.verfn turns the marker into a boot verdict ("WP update tab installed at vX (from vY): N of M nodes changed") when the restart swallows the response.
- **Trashcan on the WP row too**: both removal paths coexist (row trashcan + the [Remove old WP tab] pair in Backup & admin) with the shared arm/confirm state, so the full install + removal testcase is mobile-capable.

### Changed

- fm.brain grows to 8 outputs (6 lines + status) and fm.verfn to 7; MAX_LINES 5 -> 6. Install presses and check/self-update/removal presses block each other while in progress. No changes to the other five rows or their machines.
## [0.5.1] - 2026-12-11

### Changed

- **Layout cleanup after Michael's live 0.5.0 review** (three points: "Layout not consistent", "Flow name on the button a bit obsolete", "Column 3 can go to first column"):
  - Every flow row now reads [name + status] (w6) first, then [Update] (w4), then the trashcan (w2); the manager row uses the same columns with its trashcan slot empty, so all rows align (the 0.5.0 manager row had w6/w6 and no third column).
  - All five update buttons drop the flow name and just say [Update] (the name sits right next to them; tooltips keep the full context).
- Layout-only: no machine logic, message or wiring changes; machine messages keep the [Update manager] / [Update HeishaMoNR] shorthand on purpose (Michael's call: buttons short, messages keep long names). 97 nodes unchanged.

## [0.5.0] - 2026-12-11

### Added

- **General removal: every flow row gets a trashcan** (Michael's phase-3 plan: "maybe with a trashcan logo"): arm (read-only) fetches the registry + the live flows, resolves the row's marker to its tab (all marker kinds incl. the changelog-node scan + fallback chain), verifies self-containment and reports counters: "Somfy update" verified clean: 5 node(s) to remove (1 tab, 1 dashboard group(s)). The manager row gets NO trashcan (it cannot remove its own tab); fm.* nodes on a target tab refuse; two registry entries claiming the same tab refuse; config nodes outside the tab are reported and left in place.
- **Named tangles instead of blind refusal** (Michael: "maybe report the tangles"): if anything outside references the removal set, the refusal names the blockers: Removal refused: 1 tangle(s): Update Somfy (fm.btn.upd.somfy) -> somfyupd.brain - untangle first. Over-eager by design: refuse, never delete.
- **[Confirm removal] is shared**: it snapshots + deploys the deletion for whatever is armed (a trashcan or the old WP tab), re-verifying against the fresh registry + flows first. FM_rmSnapshot + FM_rmPending boot verdict unchanged.
- **Self-update counter**: the update verdict (deploy response + boot verdict) now reports "N of M nodes changed". The HeishaMoNR apply machine already reported new/updated/removed/unchanged since the v0.3.0 port.

### Changed

- The old WP Update tab rides through the same machine (classifyTarget kind 'wp': exact name match + wpu* ownership gate, identical buttons). Arm/removed messages unified across kinds: "WP Update" verified clean: ..., "WP Update" removed (N nodes).
- Layout: rows are [Update X] (w5) + trashcan (w2) + status (w5); the manager row keeps [Update manager] + status. 93 -> 97 nodes, no check/update/backup logic changes.

## [0.4.0] - 2026-12-11

### Added

- **The old WP Update tab can now be removed from the manager itself** (Michael: "i think we can remove the heishamonnr tab fully now?"), as a gated two-press machine in Backup & admin, mirroring the Restore backup precedent:
  - **[Remove old WP tab]** (arm) is read-only: one GET /flows, then classifyWpTab checks (1) exactly one tab named `WP Update` (case-insensitive, refuse on 0 or >1), (2) ownership: every node on the tab must have a `wpu*` id (editor group/junction nodes exempt as structural), (3) an entanglement gate: if any surviving node's JSON quotes a removed id, the removal is refused and nothing changes - over-eager by design, it never deletes on doubt. Clean result: "Old "WP Update" tab verified clean: N nodes", state armed.
  - **[Confirm removal]** re-fetches the live flows, re-runs all gates on the fresh set, stores an `FM_rmSnapshot` of the removed nodes plus an `FM_rmPending` marker in the flow file store BEFORE the POST, then deploys the deletion atomically (live rev + full/v2 headers, the self-update contract). 409 rev-conflict: "press [Remove old WP tab] again"; the arm press stays valid until the tab changes.
  - **Boot verdict**: if the restart swallows the POST response, fm.verfn reads `FM_rmPending` and reports "Old "WP Update" tab removed (N nodes). Reload the dashboard if it is open.` - same belt as the self-update.
  - Guards: while a removal is in flight, check/self-update/arm presses are blocked ("Removal verification in progress...`), and the rm handler clears an orphaned self-deploy phase, so the two machines can never interleave their POSTs.
- Safety nets: the deleted set is snapshotted in the flow file store (`FM_rmSnapshot`), and the HeishamonNR-update-tab repo keeps `update-tab.json` 4.12.15 (all 100 nodes `wpu*`) re-importable in the editor as the ultimate fallback.

### Changed

- fm.tab.0001 info: v0.3.3 -> v0.4.0, the "until removal" sentence replaced with the removal-capability description (91 -> 93 nodes: two buttons, no check/update/backup logic changes).

## [0.3.3] - 2026-12-10

### Changed (Michael's UI review: "half of it is redundant, the other half looks shitty ui")

- **The duplicate HeishaMoNR card is gone**: `[Check HeishaMoNR]`, `Installed` and `Available` are removed - `[Check all flows]` owns check status and the Flows row already carries the one-tap `[Update HeishaMoNR]` button. `fm.wp0019`/`fm.wp001a` keep emitting installed/available on their outputs (logic untouched), only the UI texts they fed are unwired and deleted.
- **One machine feedback line instead**: the fm.wp machine's reports (one-tap update, backup, restore, errors) land on a single full-width `Machine log` line under Status (the old `Flow status` text `fm.wp0009`, moved into the Flows group).
- **Backup & admin is full-width** (group width 12) with two widgets per row: `[Back up settings]` / `[Restore backup]`, `[Confirm restore backup]` / `[Download flows]`, then the folder / user / password inputs - one clean column on mobile instead of the raw half-page stack.

### Unchanged

- No logic changes: the check machine, one-tap update, backup and restore machines are byte-identical; only dashboard widgets, one group and two wires changed (95 -> 91 nodes).

## [0.3.2] - 2026-12-10

### Fixed (live-found on Michael's first 0.3.1 check)

- **The HeishaMoNR registry line no longer reports `check failed (HTTP 404)`**: Ed's repo publishes no `version.json` (it ships `flows (X.Y.Z stable).json` files instead - the reason the fm.wp cluster always had a repo-scan fallback). The check's version phase now falls back to scanning the repo root via the contents API and reading the version from those file names, the same source the fm.wp cluster's repo scan reads from the regular HTML page. Only a 404 triggers the scan; other errors (500, rate limit) still fail fast, and a failed or empty scan is reported per line (`check failed (repo scan HTTP 403)` / `check failed (no version.json and no "flows (X.Y.Z stable).json" in the repo root)`) without aborting the run.
- Test-fixture lesson applied: the check simulation now mocks HeishaMoNR's repo as it really is (version.json 404 + a repo-root listing), not as the happy path wished it were - the old fixture served a version.json that does not exist, which is exactly why this gap reached live.

## [0.3.1] - 2026-12-10

### Changed

- **One-tap HeishaMoNR update** (Michael: "Those double tap updates need to go"): `[Update HeishaMoNR]` now does its own fresh version check inside the same press, then downloads and deploys, exactly like the Somfy/Climate/bridge update buttons. No `[Check HeishaMoNR]` press first, no 1-hour freshness window, nothing stale. `[Check HeishaMoNR]` stays as the read-only status view.
- `fm.wp0019` gained a 5th output wired straight into the download/merge machine (apply phase only; the check phase never downloads), and the repo-scan fallback (`fm.wp001a`, used only if Ed's version.json ever 404s) got the same one-tap continuation with the phase forwarded through the scan.
- Unknown current version still refuses to deploy (no phantom updates); 401/409 retry messages no longer ask for a check press.
- `fm.wp0015`'s legacy download port stays wired but idle (editor stability; the download now leaves `fm.wp0019` out5).
## [0.3.0] - 2026-12-10

### Added

- **The WP update tab is absorbed into the Flow manager** as the `fm.wp*` cluster (72 nodes ported from HeishamonNR-update-tab v4.12.15): the HeishaMoNR check/apply machine and the global-context backup/restore chain now live on the manager tab (`HeishaMoNR` and `Backup & admin` groups). The old WP Update tab keeps running in parallel untouched as the rollback path; removing it is a separate later release.
- Registry entry 4 now tracks Ed's HeishaMoNR PACKAGE (`edterbak/HeishaMoNR`) with a new `changelog-node` marker: the installed version is read from the live `Line - Changelog` node's `Version X.Y.Z` text (renamed-node fallback via `/changelog/i`), exactly like the WP tab did.
- `[Update HeishaMoNR]` applies a package update from the manager tab: `[Check HeishaMoNR]` first (1-hour window), id-stable merge with broker/global-config/env preservation, palette pre-flight, `wp-preupdate-flows-` snapshot, disabled-tab carry-over, full id-rebuild with label-net cleanup.
- Backup & restore on the manager tab: `wp-backup-latest.json` archive (+ token-gated `/fmwp/backup` download), flow download (`/fmwp/flows`), and the snapshot-gated restore chain. Disk file names unchanged for `restore-helper.json` compatibility.
- `test/wp-harness.js`: the WP tab harness ported to the fm repo (148 checks against the absorbed cluster with a synthetic HeishaMoNR package stand-in).

### Changed

- Ids `wpu*` -> `fm.wp*` (matches the fm self-update `/^fm\./` gate, so v0.2.2 installs v0.3.0 with one `[Update manager]` press), env `WPU_ADMIN_*` -> `FM_ADMIN_*`, endpoints `/wpupdate/*` -> `/fmwp/*`, topics `WP Update ...` -> `Flow manager ...`.
- `FM_lastCheck` / `FM_selfPending` / `FM_selfSnapshot` moved to the flow-scoped 'file' store: NODE context is private per node, so `fm.verfn` could never read what `fm.brain` wrote (live-proven by Somfy v0.7.20). This also fixes the boot restore that v0.2.2's default-store switch missed.
- The absorbed cluster drops the old self-update machine (wpu0090-wpu0097): `[Update manager]` on the fm tab owns manager self-updates now; `fm.wp0015` is trimmed to 4 outputs.

### Fixed

- `fm.brain` changelog marker: the id-gated early return no longer blocks the id-less `changelog-node` kind (real live flows always carry ids), and the `inject-payload` marker kind (used by the Climate registry entry) is kept.
## [0.2.2] - 2026-12-10

### Fixed (live-found on the first real self-update, v0.2.1's ride)

- **The named 'file' context store does not exist on the live instance**: every `context.set(..., 'file')` was silently dropped, so FM_lastCheck never persisted (the boot restore showed "No check run yet." after the update deploy even though a check had run) and the FM_selfPending boot verdict never fired. All fm context now uses the DEFAULT store: memory flow context SURVIVES flow redeploys on this instance (live-proven by the stuck self-update state), so the report restore and the self-update boot verdict now work across redeploys; a Node-RED restart still clears them (same as the other updaters' state).
- **An orphaned phase-'deploy' self-update state no longer blocks [Check all flows]**: the deploy POST response is swallowed by the full-deploy restart (expected), but the machine state outlives its node because flow context survives redeploys, so the "Self-update in progress" guard fired forever. A check press now clears an orphaned deploy-phase state and starts the check (any other self phase still yields the wait message).
- **A stray deploy POST response surfacing in a fresh instance is ignored silently** (method POST + url adminBase /flows + no active machine): fm.verfn already reports the outcome via the pending marker, so the old "Check failed: no check in progress" noise is gone.

### Verified

- Harness 293 -> 298 (orphan deploy state cleared + check starts; stray POST response silent; non-stray responses still fail), check-sim 95/95; all store assertions moved to the default store; the read-only safety checks learn the difference between issuing a POST and detecting one.
## [0.2.1] - 2026-12-10

### Added

- The check status line ends with a "· checked <d-m hh:mm>" stamp (local host time): `Checked 5 flow(s): 0 update(s) available · checked 10-12 21:41.` The stamp makes a fresh check visually distinguishable from a boot-restored report, and after a self-update it is the visible proof that the new code is live (not just the version marker).

### Purpose

- This is the first live ride for the [Update manager] self-update: v0.2.0's deploy path has only run against mocked HTTP (check-sim scenario F). Per the working rule that the first real press finds live-only bugs (v0.1.0's ret:'obj' lesson), the smallest real change ships first to prove the whole loop: press, compare, download, validate, palette pre-flight, snapshot, atomic POST /flows, restart, boot verdict.

### Verified

- Harness 292 -> 293, check-sim 94 -> 95 (status assertions now prefix-based + checked-stamp format check; all manager version fixtures bumped to 0.2.1, self-update scenarios run against the real 0.2.1 tab file).
## [0.2.0] - 2026-12-10

### Added

- **Per-flow [Update ...] buttons** on the manager tab, one per watched flow, each wired straight into that flow's own updater with exactly the message its own update button sends (verified from the repo files): Somfy `{payload:'update', topic:'somfyupd'}` -> somfyupd.brain, Climate `{payload:'update', topic:'update'}` -> clu0010, bridge `{payload:'update', topic:'habridge'}` -> habridge.brain, WP tab `{payload:'', topic:'selfupdate'}` -> wpu0010. The manager orchestrates; each updater keeps owning its own gates, freshness rules, rollback and deploy.
- **The manager watches itself**: 5th registry entry (this repo, `tab-info` marker on fm.tab.0001) and a 5th status line, so [Check all flows] now reports 5 flows incl. the manager. MAX_LINES 4 -> 5.
- **[Update manager] self-update** (WP-tab [Update tab] pattern, somfyupd.brain deploy contract): read-only GET /flows (fresh rev + live marker), version.json compare, download + validate flow-manager-tab.json (fm.* ids only, unique ids, fm.tab.0001 present, info version matches), palette pre-flight via GET /nodes, pre-deploy snapshot of the old fm.* nodes (FM_selfSnapshot, file store), atomic POST /flows with rev + `Node-RED-Deployment-Type: full`. The in-flight marker FM_selfPending is written BEFORE the POST; a successful full deploy restarts the flows and usually kills the response, so fm.verfn turns the marker into the boot verdict ("0.2.0 · deployed"; Somfy v0.7.15 pattern).
- Guards: [Check all flows] during a self-update and [Update manager] during a check return a wait message instead of interleaving two state machines on one http node.

### Changed

- fm.brain 6 -> 7 outputs (out5 = the manager line, out6 = status + toast); fm.verfn 5 -> 6 outputs; dashboard layout: [Check all flows] full-width, per-flow rows of [Update] button + status text (width 6 + 6); 15 -> 21 nodes.
- The check machine stays read-only exactly as in v0.1.x: its only POST is still /auth/token, and it never POSTs to /flows (asserted per line in the harness).

### Verified

- All four update-entry contracts extracted from the flow files in the repos (button payload/topic/wires), not from memory.
- Harness 178 -> 292 (update-button contracts; self machine: press/401/token-retry/no-rev/no-marker/up-to-date/download/validation refusals/palette pre-flight/merge+rev/pending marker/deploy 200/409/guards/catch; verfn 6 outputs + boot verdict).
- check-sim 54 -> 94 incl. scenario F: full self-update run against mocked HTTP (5 calls, rev 21 in the POST, merged = non-fm live + 21 new nodes, snapshot + marker) and scenario G: up-to-date short-circuit (2 calls, no POST).

### Delivery

- Delivered live via the Climate carrier (0.6.15, the 4th and final smuggle round); from this version on the manager self-updates from this repo and the Climate revert (0.6.16) drops the fm kit for good.
## [0.1.2] - 2026-12-10

### Fixed
- WP update tab showed "4.12.15 · not found in live flows" although the tab runs fine. Cause (live-found, and already documented in the WP tab repo itself since v4.12.8): a manual editor Deploy strips UNREGISTERED fields from tab nodes, so the live wpu-tab-0001 carries no version field. The WP tab survives via a fallback that regexes the version out of the wpu00c2 boot inject payload ("Running tab version 4.12.14.").
- The registry marker now mirrors that proven chain: primary tab-field wpu-tab-0001.version, fallback field-version on wpu00c2.payload. New marker kind field-version (a registered plain field whose text contains the version). Markers may now carry a fallback object, used when the primary is absent or empty.

### Verified
- Harness 171 -> 178 (chain tests: primary wins, editor-Deploy-stripped field falls back, both absent -> not found, empty fallback payload counts as absent).
- check-sim 45 -> 54 incl. scenario E: exactly Michaels live WP-tab state (stripped version field + boot inject 4.12.14) -> reported as 4.12.15 UPDATE AVAILABLE, truthfully.

## [0.1.1] - 2026-12-10

### Fixed
- fm.brain body() now accepts ALREADY-PARSED response objects: fm.http is ret obj, so every successful response (GitHub registry/version.json envelopes, GET /flows, /auth/token) arrives as an object, and v0.1.0 ran JSON.parse on it - the very first registry call failed with "Check failed: flows.json is not valid JSON" (live-found on the first real press, 10 Dec). Strings are still parsed, so both delivery shapes work.
- No wiring, id or node changes; only the fm.brain func and the fm.tab.0001 info marker (0.1.0 -> 0.1.1).

### Verified
- Harness 164 -> 171 (new ret-obj block: parsed registry, parsed version.json envelopes, parsed v2-object AND legacy-array /flows, parsed token response through the 401/Bearer retry).
- check-sim 45/45 now feeds ALL successful responses as parsed objects, exactly as the live http node delivers them - the gap that let this bug through.

# Changelog

All notable changes to NR-FlowManager are documented here.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.1.0] - 2026-12-10

### Added

- First release: check-only flow manager on its own **Flow manager** dashboard tab (`fm.*` namespace, tab id `fm.tab.0001`, 15 nodes).
- One **[Check all flows]** button: fetches the registry (`flows.json`), each flow's remote `version.json`, and reads all installed versions from ONE read-only `GET /flows` (loopback Admin API, v2 headers).
- Per-flow status lines for the four watched flows (Somfy update, Climate update, HA bridge, WP update tab) with `up to date` / `UPDATE AVAILABLE` / `not found in live flows` / error states, plus a summary line.
- Installed-version markers: `tab-info`, `tab-field`, `inject-payload` (one kind per flow, pinned per registry entry).
- Boot restore of the last report from the file store (`FM_lastCheck`) after a Node-RED restart.
- Optional adminAuth support (`FM_ADMIN_BASE` / `FM_ADMIN_USER` / `FM_ADMIN_PASS` env vars; the only POST the manager can issue is `/auth/token`, only after a 401).
- Test suites: `test/harness.js` (164 checks) and `test/check-sim.js` (45 checks).

### Notes

- Phase 1 never POSTs to `/flows` and never deploys. Update (phase 2) and install/remove (phase 3) are design-only for now; see README for the trust model and the removal statuses (clean / declared / entangled-undeclared).
