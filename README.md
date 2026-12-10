# NR-FlowManager

A flow manager for Node-RED on its own **Flow manager** dashboard tab (`fm.*` namespace, 21 nodes). One **[Check all flows]** button shows, for every watched flow, the installed version versus the remote version plus a summary; per-flow **[Update ...]** buttons drive each flow's own updater; and **[Update manager]** self-updates the manager tab itself.

Patterned after the self-updating tabs already running on the same instance (NR-Somfy, NR-Climate, HeishaMonNR-update-tab) and deliberately built the same way: an id-stable, merge-safe tab that no existing updater can touch.

## Why

The instance already has four flows that update themselves from GitHub, each with its own check button, version field and boot logic. "Is everything current?" needs four presses on two tabs. The manager centralizes that into one press, and once installed it updates itself like the others.

## What it does

### [Check all flows] (read-only)

1. Fetches the registry (`flows.json` in this repo): the watched flows, each with the marker that says how to read its installed version.
2. Fetches each flow's `version.json` from GitHub (the remote version).
3. Makes **one read-only `GET /flows`** against the local Node-RED Admin API (loopback by default) and extracts each installed version via its marker.
4. Reports one line per flow (`<remote> · up to date`, `<remote> · UPDATE AVAILABLE`, `<remote> · not found in live flows`, or the error), plus a summary like `Checked 5 flow(s): 1 update(s) available · checked 10-12 21:14.` (the stamp is local host time)
5. Persists the last report in the flow context (`FM_lastCheck`, default store): it survives flow redeploys (so the dashboard restores after a self-update) but not a Node-RED restart.

The check never POSTs to `/flows` and never deploys. Its only POST is `/auth/token`, and only if the instance enforces adminAuth.

### Per-flow [Update ...] buttons

Each button sends exactly the message that flow's own update button sends, wired straight into that flow's updater entry node (cross-tab wires, the proven pattern):

| Button | Message | Entry node |
| --- | --- | --- |
| Update Somfy | `{payload:'update', topic:'somfyupd'}` | `somfyupd.brain` |
| Update Climate | `{payload:'update', topic:'update'}` | `clu0010` |
| Update bridge | `{payload:'update', topic:'habridge'}` | `habridge.brain` |
| Update WP tab | `{payload:'', topic:'selfupdate'}` | `wpu0010` |

The manager does not reimplement any deploy: every gate, freshness rule, snapshot, rollback and deploy stays inside the flow that owns it. Climate's own rule applies: its updater needs a Climate check first if Node-RED just restarted (same as pressing its own button).

### [Update manager] (self-update)

Check-then-apply in one press, the same contract as the WP tab's [Update tab] and somfyupd.brain: read-only `GET /flows` (fresh rev + live marker) → `version.json` compare → download + validate `flow-manager-tab.json` (fm.* ids only, unique ids, `fm.tab.0001` present, info version matches) → palette pre-flight (`GET /nodes`) → pre-deploy snapshot of the old fm.* nodes (`FM_selfSnapshot`, file store) → atomic `POST /flows` with rev and `Node-RED-Deployment-Type: full`. The in-flight marker `FM_selfPending` is written before the POST; a successful deploy restarts the flows, and `fm.verfn` turns the marker into the boot verdict.

## Watched flows (registry)

| Flow | Repo | Installed-version marker |
| --- | --- | --- |
| Somfy update | MikeyMan83/NR-Somfy | `tab-info` on tab `743a62898f598be4` |
| Climate update | MikeyMan83/NR-Climate | `inject-payload` on node `clu0002` |
| HA bridge | MikeyMan83/HeishamonNR-ha-bridge | `tab-info` on tab `habridge.tab.0001` |
| WP update tab | MikeyMan83/HeishamonNR-update-tab | `tab-field` on tab `wpu-tab-0001`, fallback `field-version` on `wpu00c2.payload` |
| Flow manager | MikeyMan83/NR-FlowManager | `tab-info` on tab `fm.tab.0001` |

The registry order is the display order (entry i reports on status line i; MAX_LINES = 5; extra entries are reported in the summary as `not shown`).

### Marker kinds

- `tab-info`: first `v(x.y.z)` found in the named tab node's `info` field.
- `tab-field`: a literal field (default `version`) on the named tab node.
- `field-version`: the version inside the text of a plain registered field (e.g. an inject payload `Running tab version 4.12.15.`).
- `inject-payload`: the `v` of the `props` payload entry of the named node.

A marker may carry a `fallback` marker, used when the primary is absent or empty (an editor Deploy strips unregistered tab-node fields, WP tab v4.12.8 lesson).

## Install (one-time, manual)

1. In the Node-RED editor: menu → Import, and paste/select `flow-manager-tab.json` from this repo. It creates the new **Flow manager** tab.
2. Deploy.
3. Press **[Check all flows]**.

No configuration is needed on an instance whose Admin API answers unauthenticated on loopback (the default `adminAuth: false` setup). If the instance enforces `adminAuth`, set these Node-RED environment variables (used only after a 401):

- `FM_ADMIN_BASE` (default `http://127.0.0.1:1880`)
- `FM_ADMIN_USER`, `FM_ADMIN_PASS`

## Trust model and the phase 3 plan

The manager can now act in exactly two scoped ways: per-flow update buttons that reuse each flow's own updater, and a self-update that may only replace `fm.*` nodes validated against this repo. Everything else stays read-only. For the future:

- **Allowlist tiers for install (phase 3):** only flows from `MikeyMan83/*` GitHub repos by default; an explicit per-repo opt-in for anything else.
- **Verified source:** every flow is fetched from a pinned repo and file path; the installed commit SHA is recorded at update time so the report can always say exactly what is running.
- **Removal is a computed status, not a promise:** a flow is *clean* if fully contained in its own tab, *declared* if it owns foreign nodes it says it owns, and *entangled-undeclared* if wires cross into other tabs without a declaration. Only clean and declared flows are ever eligible for removal; the removal contract lives in the repo (manifest), verified against the live graph before acting.
- **Phase 3 (install/remove):** the registry grows into a manifest per flow (repo, files, tab ids, ownership declaration, entry points); install = import + verify, remove = verify-then-strip.

## Tests

```
node test/harness.js    # structural + logic checks (tab, registry, brain, verfn)
node test/check-sim.js  # end-to-end mocked-HTTP walks: full check + full self-update
```

## Files

- `flow-manager-tab.json` — the Node-RED tab (21 nodes, `fm.*` namespace, tab id `fm.tab.0001`).
- `flows.json` — the registry: watched flows + installed-version markers.
- `version.json` — manager version (the tab node's `info` field carries the same version; the self-update compares the two).
- `test/harness.js`, `test/check-sim.js` — test suites.
- `CHANGELOG.md` — history.
