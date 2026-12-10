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
