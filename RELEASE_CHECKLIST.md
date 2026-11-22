# Release checklist — v0.5.0

The owner authorized the feature, website update, and Chrome Web Store publication on 2026-11-20. No repeat approval is needed within that scope. Release readiness still requires the checks below; an upload or review submission is not the same as public availability.

## Automated and source checks

- [x] Existing and new Node regression tests: 68 passed on the candidate implementation.
- [x] No new permissions, hosts, dependencies, remote code, or background network observer.
- [x] Exact current-video / selected-track matching and stale-result rejection.
- [x] Manual/ASR, language, named-track, translation, expired request, and segmented request negative cases.
- [x] Signed URLs and authentication-related parameters excluded from new-route diagnostics.
- [x] Existing timed-text successes and alternate-player fallback preserved.
- [x] Japanese/English retry help, privacy explanation, store copy, and acknowledgment prepared.
- [x] Independent reviews of the caption recovery and search implementations: no code Blockers.
- [x] Search, adjacent context, Esc, locale switching and timestamp callback checked in Chrome with example captions.
- [ ] Verify timestamp jumps and Japanese IME in the installed extension on a real video.
- [ ] Final package content and SHA-256 recorded.

## Required live Chrome verification

The Node cases use synthetic page/network data. They do not prove compatibility with today's YouTube members-only playback.

- [ ] Normal public video still loads, with copy, TXT/Markdown export, timestamp seeking, and JP/EN working.
- [ ] Signed-in account can already play the selected members-only video and see its CC captions.
- [ ] With that video's CC in the selected language, the candidate loads full captions; verify beginning, middle, end against the video's captions.
- [ ] A video the account cannot view stays unavailable; no paywall or access checks are bypassed.
- [ ] Manual/ASR and language switching do not return another selected track.
- [ ] YouTube SPA navigation and Side Panel close/reopen discard old results.
- [ ] No-caption or missing/evicted Resource Timing records show useful retry guidance without page clicks or settings changes.

## Publication order

1. Complete live verification and review; remove candidate-only notices only after they pass.
2. Publish matching source and privacy disclosure; identify the production ZIP by its SHA-256.
3. Upload to the existing Transcript Sidecar store item, verify localized listings and privacy declarations, and submit for review with publication as authorized.
4. Observe the store's status; do not claim the version is publicly available while still under review.
5. After store availability is confirmed, publish the prepared website version and FAQ changes when the store version is available, or explicitly label a pending release without replacing the current public-version number.

## Current limitation

The recovery path needs a matching recent XHR resource entry in the current page. Chrome may evict or omit such entries. This is not a promise that every members-only video can be retrieved. A persistent request observer would be a separate design/permission decision, not part of this release.
