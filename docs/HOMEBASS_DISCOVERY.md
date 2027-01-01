# HomeBass discovery addendum — a place first, an app second

Read-only public-source discovery, 2026-12-31 Pacific. HomeBass and all other external repositories are unchanged. This is a proposed interoperability architecture and an independently authored **Backspin96-only fixture adapter**, not a connected HomeBass installation, joint license grant, or live session service.

## Actual HomeBass baseline

[HomeBass public main, a3707edb](https://github.com/MichaelWave369/HomeBass/tree/a3707edb12869d61eb7cc0f09a583618c7ab5e39) (45 tree entries). [Hosted run #22](https://github.com/MichaelWave369/HomeBass/actions/runs/37274234128) passed the npm install and typecheck/build job. That workflow does not establish functional browser interaction, runtime integrations, audio or a deployed Pages revision. Exact Pages availability was not verified in this review. No LICENSE or lockfile was found in the inspected tree; do not copy or relicense the HomeBass code, pixel art or assets by inference.

| Surface | Source and observed behavior | Boundary |
| --- | --- | --- |
| Place and movement | README.md, docs/WORLD.md, docs/WALKABLE-HUB.md, src/world/WorldHub.tsx: six rooms in a 3x2 walkable Gen-X 16-bit house; movement via arrows/WASD, Enter, clicks and touch pad. | Preserve door tiles, sprite-scale art and navigation. Do not turn the house into a dashboard or replace existing room engines. |
| Room state | src/App.tsx: room/modal entry, visited state, porch/house toggle and N.E.R.D.S. records overlay. Six physical zones: hangout, last-credit, afterhours, tape-deck, hot-shots, lackluster. | N.E.R.D.S. is an overlay, not a seventh physical room. No authenticated membership or shared room state established. |
| Local event bus | docs/HOUSE-BUS.md, src/world/houseBus.ts: page-local DOM custom event homebass:event, localStorage homebass.house-bus.events.v1, last 60 entries, nine event vocabulary types. | Mutable unauthenticated browser storage and event shape, not a durable, signed or cross-app bus. |
| Porch | src/world/porch.ts: local/fixture Vessie and Field Liaison labels. | No live peer connection, discovery or identity proof. |
| Last Credit | LastCreditRoom.tsx: READY spends fictional credits and queues a local event; PhiCade COMING SOON. | A queued intention is not an accepted external launch. |
| Tape Deck | TapeDeckRoom.tsx: modeled transport/record lights and labels. | No actual audio/recording service or licensed media transfer. |
| CI | Successful job 111647612337 in run 37274234128. | Typecheck/build only, no independent browser, physical or native-device certification. |

Room UI words such as ONLINE and 14.4K are atmosphere, not networking evidence. Source-level concerns to test in HomeBass under separate approval: storage read/write failures and schema validation, bounded allowlisted visited IDs/state restoration, keyboard/focus isolation in modal rooms, tape side indexing, and truthful distinction between proposal, navigation and actual destination receipt. Retain historical House Bus events; do not silently relabel old records.

## Source-pinned compatibility matrix

All entries are public source inspection, not runtime integration certification. The listed exact commits were retrieved read-only; no code or asset is copied from external repos.

| Destination | Verified interface / inspected source | Proposed HomeBass doorway and remaining gate |
| --- | --- | --- |
| [Backspin96](https://github.com/MichaelWave369/Backspin96/tree/671a2063f0425acd858ad2ea2a04f328de45de82) | README.md, contracts/backspin96.d.ts, docs/INTEGRATIONS.md: independent HTTPS DJ booth, local media/AgentDeck/SetLedger, no HomeBass adapter at baseline. | Candidate AfterHours late-night nightclub door (leave the BBS intact); Tape Deck may display a second sign to the same destination. No music, REC, microphone, command or grant transfer. The actual booth remains independent. |
| [PhiCade](https://github.com/MichaelWave369/PhiCade/tree/cf134c20dc7f5341051c32eb42ce888ee77072b1) | README.md, docs/XBOX_EDITION.md: HTTPS browser gateway documented; native emulator permission is separate. | Last Credit to gateway first. No credit spent until a real accepted-result contract exists; no ROM/game redistribution or native execution. |
| [YOU DON'T KNOW PHI](https://github.com/MichaelWave369/youdontknowphi/tree/e43ad1d7b95a8835a1d960cc7eac887cfd233e98) | README.md, dist/room.js: independent trivia game; in-page window.PhiTrivia.getTurn()/submitAgentAnswer({turnId,choice,wager}) for connected seats. | Hot Shots doorway to independent game; host-directed participation. In-page agent interface does not grant cross-app authority. No automatic answers or score import. |
| [PhiAgora](https://github.com/MichaelWave369/PhiAgora/tree/7eac2b1d7bb9fd89d6f2b507cb27c77c968e8612) | README.md, src/contracts.ts: Entry rights/provenance and ListenState queue, local IndexedDB authorized media and explicit Play. | Tape Deck library doorway or Hangout reading nook. No external queue API, licensing inference or audio transfer. |
| [PHircQ](https://github.com/MichaelWave369/PHircQ/tree/7ca0e823e0cc7008863cfe4d38f5d37b5c1effa0) | README.md, docs/agent-exchange.md: native signed peers/exact trust plus local in-memory advisory exchange. | Preserve AfterHours BBS as local ambience. Separate authenticated opt-in for real messaging; no secret, peer handshake or network calls now. |
| [Infinite Porch](https://github.com/MichaelWave369/Infinite-Porch/tree/cad7f0d93719672f3b572e2e8969410a590c372b) and [Infinite Commons](https://github.com/MichaelWave369/Infinite-Commons/tree/fc23eb1bf40ddea03185cfbf2f36af1c33608f4a) | Porch docs/INFINITE_HOUSE_INTEGRATION_V0_1.md, apps/house/src/rooms.json; Commons docs/bootstrap_contract.md, apps/commons-react/src/moreBounceProtocol.mjs: separate public doorway/fixture contracts. | HomeBass can be a social/entertainment destination in a future independently qualified Home directory. No authoritative native Infinite Home public room/service launch manifest was resolved. No native access, boot, locks, identity or memory change. |

Existing [B06/B07 source review](B06_B07_INTEGRATION_REVIEW.md) remains in force.

## Versioned candidate contracts (never an authorization)

[Venue schema](../contracts/entertainment-venue.schema.json) and [launch schema](../contracts/entertainment-launch.schema.json) describe the version-1 envelope shapes. A JSON Schema is descriptive only, not the actual admission check. Every destination owns its allowlist, local permissions, expiry checks and execution controls.

The [Backspin96 candidate venue manifest](../src/homebass/venue-manifest.json) is an independently maintained nightclub record with stable venueId, revision, source baseline, official reviewed destination URL, descriptive capabilities, proposed HomeBass room hint and authority none. An adopter must pin the exact reviewed manifest bytes/digest and its own destination allowlist. The source commit identifies the inspected **baseline**, not self-referential proof of the final build. No URL, path, media identifier, credential or arbitrary command may be supplied in a launch request.

The portable request format phi.entertainment.launch/1 contains only:
- declared (unverified) source label, room, venue ID, exact manifest revision and SHA-256;
- a bounded non-authenticating request identifier;
- declared human visitor, local scripted profile, or external advisory participant; visit or local-rehearsal intent;
- canonical four-digit UTC issuance and expiry (1970–9999), maximum ten minutes;
- simulated evidence and authority none.

Backspin96 accepts only the exact known candidate HomeBass AfterHours/nightclub pair. The manifest file has path-specific byte preservation for Windows checkouts. The adapter refuses duplicates, escaped duplicate keys, wrong manifests, unknown fields, invalid IDs, late/future requests, self-declared authority and real/live evidence labels. It returns REVIEW_ONLY, identityAuthenticated=false, sessionCreated=false, modelConnected=false, mediaTransferred=false. The UI has no provider, playback, microphone, storage, live peer transport or command imports. A distinct user click may export the exact current reviewed request once; edits, clearing, expiry or navigation invalidate review. A fixed ordinary local booth link is separate and carries **no** request data; it does not instantiate a session. The next real destination acknowledgement and replay protection are not implemented.

For a future verified launch, the host user explicitly clicks a pinned HTTPS doorway opening a separate browsing context with noopener/noreferrer. No iframe or shared localStorage, opaque URL payload, tokens or auto-play. Source label and request ID do not authenticate actor or attendance. Target applies its own permissions, and only a real independently observed typed destination receipt may state an accepted session. Until then distinguish requested, reviewed, opened-as-navigation, held, cancelled and unknown. A proposal does not authorize activity, credits, remote dispatch, audio, scoring or return status.

## Staged HomeBass work (separate owner authorization)

HB00: preserve main and Gen-X identity; review rights/license; rerun installed build and actual keyboard/touch/focus paths, local storage failure and restore.

HB01: static pinned local destination registry, display Doorway candidate instead of LIVE, add negative fixtures and explicit event-bus review proposal subtype. Keep six existing room definitions, assets, zones, N.E.R.D.S., porch and visited state.

HB02: make the existing AfterHours room's edge a **Nightclub** doorway with compatible pixel-art signage; optionally refer from Tape Deck to the same door. No seventh engine, no new room layout until the owner wants one. After link review, use explicit separate-window navigation to Backspin96, then a Last Credit PhiCade gateway, Hot Shots trivia, and Tape Deck/Hangout PhiAgora. Preserve other room activities. No credit/title/achievements inferred from navigation.

HB03: exact portable request export, separate human review and destination acknowledgement, expiry/replay denial and optional return receipt. Support human and local scripted profile choices with explicit role labels; external agents advisory only until independently authenticated, capability-scoped and demonstrably connected.

HB04: separately qualify actual PHircQ, Infinite Home, audio/provider and network interfaces with owner approval individually. No forced consolidation, duplicated engine, protected demo music, embedded private data, shared storage or unauthorized media distribution.

## Fixture reproduction

Run `npm test` and `npm run build` from Backspin96. Open Backstage review > HomeBass doorway lab (fixture) from the local served build or verified Pages. Generate a fictional participant request, Review only, and download that exact request. Edit a field and verify the prior export button is disabled; forged authority and stale requests must refuse. Tests assert the static candidate manifest digest, all six role/intent combinations, missing/extra fields, duplicate keys, expiry, malformed inputs and consumed review. No external destination was launched by the adapter. HomeBass owner decisions remain held.
