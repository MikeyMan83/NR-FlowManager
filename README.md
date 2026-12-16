# NR-FlowManager

A flow manager for Node-RED on its own **Flow manager** dashboard tab (`fm.*` namespace, 104 nodes). One **[Check all flows]** button shows, for every watched flow, the installed version versus the remote version plus a summary. Each row gets a state-aware **update button** (Update / Re-install / Install) that drives that flow's own updater, and a **🗑 trashcan** that removes the flow from the instance (arm, then press the same trashcan again to confirm). The tab also carries a **Backup & admin** group (settings backup, flow export, restore) and a persistent **machine history** with a **[Download logs]** button, and it updates itself like the flows it watches.

Patterned after the self-updating tabs already running on the same instance (NR-Somfy, NR-Climate, HeishamonNR-update-tab) and deliberately built the same way: an id-stable, merge-safe tab that no existing updater can touch.

## Why

The instance has several flows that update themselves from GitHub, each with its own check button, version field and boot logic. "Is everything current?" needs a press per tab. The manager centralizes that into one press, adds removal and re-install to the same rows, and once installed it updates itself like the others.

## What it does

### The Flows group

**[Check all flows]** (read-only):

1. Fetches the registry (`flows.json` in this repo): the watched flows, each with the marker that says how to read its installed version.
2. Fetches each flow's `version.json` from GitHub (the remote version).
3. Makes **one read-only `GET /flows`** against the local Node-RED Admin API (loopback by default) and extracts each installed version via its marker.
4. Reports one line per flow (`<remote> · up to date`, `<remote> · UPDATE AVAILABLE`, `<remote> · not found in live flows`, or the error), plus a summary like `Checked 6 flow(s): 1 update(s) available · checked 10-12 21:14.` (the stamp is local host time). The registry order is the display order (entry i reports on status line i; MAX_LINES = 6).
5. Persists the last report in the flow `file` store (`FM_lastCheck`): it survives flow redeploys **and** Node-RED restarts (boot restores it).

**Automatic boot check (v0.5.15):** ~30 s after every boot (a Node-RED restart or any deploy ride) the same check runs silently: the dashboard lines and the status line refresh and the machine history gains one summary line, but nothing toasts (`fm.brain` tags the statuses `_fmSilent` and `fm.toast.gate` drops them). If any machine is in flight the boot check skips without a trace, and a failed boot check never overwrites the last good report (one event line says so). The report therefore refreshes itself after every ride; the "[Check all flows] after a ride" ritual is retired.

The check never POSTs to `/flows` and never deploys. Its only POST is `/auth/token`, and only if the instance enforces adminAuth.

**One row per watched flow**, each with a status line, a state-aware button and (except the manager's own row) a trashcan:

| Row | Button press sends | Wired into | Button reads |
| --- | --- | --- | --- |
| Somfy update | `{payload:'update', topic:'somfyupd'}` | `somfyupd.brain` | Update / Re-install |
| Climate update | `{payload:'update', topic:'update'}` | `clu0010` | Update / Re-install |
| HA bridge | `{payload:'update', topic:'habridge'}` | `habridge.brain` | Update / Re-install |
| HeishaMoNR | one-tap flow update | the manager's own flow-update chain | Update / Re-install (re-applies the same version too) |
| WP update tab | `{payload:'instwp'}` | the manager's own install chain | **Install** when the tab is not in the live flows, Update / Re-install otherwise |
| Flow manager | self-update | `fm.brain` | Update / Re-install |

The button label follows the status line: **Update** when the repo has a newer version, **Re-install** when the flow is already up to date (a press then re-applies the repo version, also the repair path). The manager does not reimplement any deploy for the first four rows: every gate, freshness rule, snapshot, rollback and deploy stays inside the flow that owns it. The HeishaMoNR and WP update tab rows do have their own manager-side machinery (one-tap apply and install), reusing the WP-tab patterns.

**🗑 Trashcans (removal):** press the trashcan on a row to arm the removal (a snapshot is stored first), press the **same** trashcan again to confirm and delete. Removal is verify-then-strip: the flow's nodes are verified against the ownership declaration before anything is deleted. The manager's own row has no trashcan (it cannot remove itself). The separate [Remove old WP tab] / [Confirm removal] buttons of v0.4.0 were retired in v0.5.12/v0.5.13; removal is fully row-local.

### The Backup & admin group

Borrowed from the proven HeishamonNR-update-tab machinery, namespaced to this tab:

- **Back up settings**: dumps the complete global context (settings like `F_RTC`/`F_CCC`/`F_SS`, but also all history: everything) to a timestamped archive plus a fixed `wp-backup-latest.json`; the tab's own state is skipped so backups never nest themselves. Download via `/fmwp/backup`, only with the one-time token from a **private** toast (visible only to the clicking client).
- **Download flows**: fetches the complete running flow via `GET /flows` and serves it at `/fmwp/flows` with the same token protection; the dump lives only in the memory store.
- **Restore backup** + **Confirm restore backup**: two-click restore from disk (`wp-backup-latest.json`, so it also works after a Node-RED restart). A safety copy of the current state is written first, which makes the restore itself reversible.
- **Backup folder / User / Password (optional)**: fixed backup path (e.g. `/data` in Docker) and admin credentials; the password and tokens are session-only in the memory store, never persisted.
- **[Reset stuck machines]**: clears the armed state of all four machines (check, self-update, install, removal) after e.g. a failed run; nothing is deployed.

### Machine log and Machine history

- The single-line **Machine log** (bottom of the Flows group) shows the latest machine message.
- The **Machine history** group at the bottom of the tab shows the last 20 events from every machine (check, self-update, install, removal, HeishaMoNR one-tap, backup, restore) plus the boot verdicts, timestamped, newest first. Only real events land there - transient progress lines (e.g. `Checking HeishaMoNR (4/6)`) are filtered out. A self-update's verdict is boot-owned (v0.5.15): the deploy response (when it lands at all) stays silent and the boot restore reports the update exactly once from the pre-deploy marker, so a successful ride always leaves exactly one trace. It is persisted in the flow `file` store, so it survives redeploys **and** restarts. Since v0.5.16 every check report also diffs the installed versions against the previous report and logs one **ride echo** per changed flow ("Ride detected: Climate update 0.6.10 → 0.6.11."), so a delegated update ride leaves an audit trail even though the deploy restart swallows the updater's own last words; the manager row is exempt (its boot verdict already covers it). Since v0.5.17 the check also names what it counts: one **"Update available: X A → B."** history line per outdated flow, and failed checks carry their name + reason in the summary.
- **[Download logs]**: client-side download of the history as a dated text file (`machine-log-<yyyymmdd-hhmm>.txt`), straight from the browser window, no server roundtrip.

While any machine runs, the other buttons refuse with a clear message instead of interleaving.

## Watched flows (registry)

| Flow | Repo | Installed-version marker |
| --- | --- | --- |
| Somfy update | MikeyMan83/NR-Somfy | `tab-info` on tab `743a62898f598be4` |
| Climate update | MikeyMan83/NR-Climate | `inject-payload` on node `clu0002` |
| HA bridge | MikeyMan83/HeishamonNR-ha-bridge | `tab-info` on tab `habridge.tab.0001` |
| HeishaMoNR | edterbak/HeishaMoNR | `changelog-node` (the `Version X.Y.Z` in the "Line - Changelog" node's format field) |
| WP update tab | MikeyMan83/HeishamonNR-update-tab | `tab-field` on tab `wpu-tab-0001`, fallback `field-version` on `wpu00c2.payload` |
| Flow manager | MikeyMan83/NR-FlowManager | `tab-info` on tab `fm.tab.0001` |

### Marker kinds

- `tab-info`: first `v(x.y.z)` found in the named tab node's `info` field.
- `tab-field`: a literal field (default `version`) on the named tab node.
- `field-version`: the version inside the text of a plain registered field (e.g. an inject payload `Running tab version 4.12.15.`).
- `inject-payload`: the `v` of the `props` payload entry of the named node.
- `changelog-node`: the `Version X.Y.Z` in the "Line - Changelog" node's format field (Ed's HeishaMoNR package; a renamed node is found via a `/changelog/i` name match).

A marker may carry a `fallback` marker, used when the primary is absent or empty (an editor Deploy strips unregistered tab-node fields, WP tab v4.12.8 lesson).

## Install (one-time, manual)

1. In the Node-RED editor: menu → Import, and paste/select `flow-manager-tab.json` from this repo. It creates the new **Flow manager** tab.
2. Deploy.
3. Press **[Check all flows]**.

No configuration is needed on an instance whose Admin API answers unauthenticated on loopback (the default `adminAuth: false` setup). If the instance enforces `adminAuth`, set these Node-RED environment variables (used only after a 401):

- `FM_ADMIN_BASE` (default `http://127.0.0.1:1880`)
- `FM_ADMIN_USER`, `FM_ADMIN_PASS`

## Trust model

The manager acts in exactly these scoped ways: per-row update buttons that reuse each flow's own updater, a self-update that may only replace `fm.*` nodes validated against this repo, row-local removal that verifies ownership before stripping, an install path for the WP update tab pinned to its repo, and the token-gated backup/download endpoints. Everything else stays read-only. Every fetch is pinned to a known repo, and the update buttons never carry credentials: admin login (if needed) happens inside each flow's own updater.

## Tests

```
node test/harness.js    # structural + logic checks (tab, registry, brain, verfn, removal, install)
node test/check-sim.js  # end-to-end mocked-HTTP walks: full check + full self-update
node test/wp-harness.js # the Backup & admin chain (backup, download, restore, reset)
```

## Files

- `flow-manager-tab.json` — the Node-RED tab (104 nodes, `fm.*` namespace, tab id `fm.tab.0001`).
- `flows.json` — the registry: watched flows + installed-version markers.
- `version.json` — manager version (the tab node's `info` field carries the same version; the self-update compares the two).
- `test/harness.js`, `test/check-sim.js`, `test/wp-harness.js` — test suites.
- `CHANGELOG.md` — history.
