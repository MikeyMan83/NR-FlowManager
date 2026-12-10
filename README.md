# NR-FlowManager

A flow manager for Node-RED: one **[Check all flows]** button on its own **Flow manager** dashboard tab shows, for every watched flow, the installed version versus the remote version, plus a status summary. Phase 1 (v0.1.x) is strictly **check-only**: it reads, it never writes.

Patterned after the self-updating tabs already running on the same instance (NR-Somfy, NR-Climate, HeishaMonNR-update-tab) and deliberately built the same way: an id-stable, merge-safe tab in the `fm.*` namespace that no existing updater can touch.

## Why

The instance already has four flows that update themselves from GitHub, each with its own [Check for updates] button, its own version field and its own boot logic. That works, but the questions "is everything current?" and later "what is installed here at all?" need four presses on two tabs. The manager centralizes that into one press.

## What it does (v0.1.0)

1. Fetches the registry (`flows.json` in this repo): the allowlist of watched flows, each with the marker that says how to read its installed version.
2. Fetches each flow's `version.json` from GitHub (the remote version).
3. Makes **one read-only `GET /flows`** against the local Node-RED Admin API (loopback by default) and extracts each installed version via its marker.
4. Reports one line per flow (`<remote> · up to date`, `<remote> · UPDATE AVAILABLE`, `<remote> · not found in live flows`, or the error), plus a summary like `Checked 4 flow(s): 1 update(s) available.`
5. Persists the last report to the file context (`FM_lastCheck`), so a Node-RED restart restores the dashboard.

It never POSTs to `/flows`, never deploys, and never touches other tabs. The only POST it can ever issue is `/auth/token`, and only if your instance enforces adminAuth.

## Watched flows (registry)

| Flow | Repo | Installed-version marker |
| --- | --- | --- |
| Somfy update | MikeyMan83/NR-Somfy | `tab-info` on tab `743a62898f598be4` (v-marker in the tab info field) |
| Climate update | MikeyMan83/NR-Climate | `inject-payload` on node `clu0002` (the boot version marker) |
| HA bridge | MikeyMan83/HeishaMonNR-ha-bridge | `tab-info` on tab `habridge.tab.0001` |
| WP update tab | MikeyMan83/HeishamonNR-update-tab | `tab-field` on tab `wpu-tab-0001` (literal `version` field) |

The registry order must match the order of the status texts on the tab (phase 1 ships exactly four lines; extra entries are reported in the summary as `not shown`).

### Marker kinds

- `tab-info`: first `v(x.y.z)` found in the named tab node's `info` field.
- `tab-field`: a literal field (default `version`) on the named tab node.
- `inject-payload`: the `v` of the `props` payload entry of the named node (the boot version marker used by the Climate updater).

## Install (one-time, manual)

1. In the Node-RED editor: menu → Import, and paste/select `flow-manager-tab.json` from this repo. It creates the new **Flow manager** tab.
2. Deploy.
3. Press **[Check all flows]**.

No configuration is needed on an instance whose Admin API answers unauthenticated on loopback (the default `adminAuth: false` setup). The Admin API is reached at `FM_ADMIN_BASE` (default `http://127.0.0.1:1880`), with the v2 API headers (`Accept: application/json`, `Node-RED-API-Version: v2`).

If the instance enforces `adminAuth`, set these Node-RED environment variables (used only for the read-only GET, and only after a 401):

- `FM_ADMIN_BASE` (default `http://127.0.0.1:1880`)
- `FM_ADMIN_USER`, `FM_ADMIN_PASS`

## Trust model and the phase 2/3 plan

Phase 1 is check-only, so it cannot change the instance. The moment the manager can *act* (phase 2: update; phase 3: install/remove), "which flows may it touch?" becomes the central question. The design:

- **Allowlist tiers for install (phase 3):** only flows from `MikeyMan83/*` GitHub repos by default (the same trust level as the existing self-updaters); an explicit per-repo opt-in for anything else.
- **Verified source:** every flow is fetched from a pinned repo and file path, and the installed commit SHA is recorded at update time so the report can always say exactly what is running, not just a version string.
- **Removal is a computed status, not a promise (design note):** a flow is *clean* if it is fully contained in its own tab (tab node + its nodes + its dashboard widgets), *declared* if it owns foreign nodes it says it owns (the updater-merge ownership model), and *entangled-undeclared* if wires cross into other tabs without a declaration. Only clean and declared flows are ever eligible for removal; entangled-undeclared flows are refused, with a report of exactly which wires block it. A flow that is already installed cannot self-declare, so the removal contract lives in the repo (manifest), and the manager verifies it against the live graph before acting.
- **Phase 2 (update):** per-flow [Update] buttons on the manager tab that reuse each flow's own pinned update contract (the existing updater brains already own this job; the manager orchestrates, it does not reimplement deploys).
- **Phase 3 (install/remove):** the registry grows into a manifest per flow (repo, files, tab ids, ownership declaration, entry points), and install = import + verify, remove = verify-then-strip.

## Tests

```
node test/harness.js    # structural + logic checks (tab, registry, brain, verfn)
node test/check-sim.js  # end-to-end mocked-HTTP walk of the whole check
```

## Files

- `flow-manager-tab.json` — the Node-RED tab (15 nodes, `fm.*` namespace, id `fm.tab.0001`).
- `flows.json` — the registry: watched flows + installed-version markers.
- `version.json` — manager version (the tab node's `info` field carries the same version for future self-update).
- `test/harness.js`, `test/check-sim.js` — test suites.
