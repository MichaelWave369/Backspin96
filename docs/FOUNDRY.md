# DJ Foundry, Battle96 and RaveGrid: local performance

## Resident and creative presets

The original Ion Relay and Violet Static remain available. Mikey More Bounce is a manual human profile; Juno, Heli, Monday, Ori and Relay are creative, local scripted profiles. Their names are style labels, not authentication, model connections, consent from named people, or evidence of a live participant. The genres and BPM ranges are preferences; the blend/cut and echo/filter selections use the existing bounded AgentDeck transition, not AI generation. ' / ' separates exact case-insensitive preferred genre labels during local track selection.

A portable export is a JSON DJ identity with `format: "dj96/1"`, name (1–40), color (#rrggbb), genre and philosophy (1–80), a pair of integer BPM bounds in 40–260, strategy (blend or cut), fx (echo or filter), role (human or agent), and derived needs. Legacy unversioned manifests are accepted; unknown fields and versions are refused. Imported needs are never grants and are derived anew. Human profiles have no automation capabilities. Name uniqueness is NFC-normalized, case-insensitive, and excludes reserved local host/guest names. The session holds at most 12 identities; files are bounded to 16 KiB. Refresh resets the roster to the built-in profiles, unless the user imports a portable manifest again. No audio, credentials, model connection, or authorization is exported by this format.

## Turn model

Battle formats include Human vs human, Human vs agent, Agent vs agent and Team vs team. Choose two distinct scripts for the scripted sides; fixed human sides ignore the script selectors. Cooperative B2B can combine either two manual performers or distinct local scripts and does not offer votes or competitive scores. The audio clock determines turn boundaries. Scripted turns initiate one bounded transition on approved main decks; manual turns announce the performer and rely on the trusted shared device. The host may take over or end early; the result retains the terminal reason and partial observation and cannot resume automatically. A failed script turn is recorded as held, not successful. A late tick advances to the current turn, never replays the skipped one. Playback remains under the human's control at completion; Stop all always halts it. This is trusted local rehearsal, not authenticated competitive play.

## Measurement and voting

Audience votes are distinct from technical points. Each local alias may vote once (NFC normalized, trimmed and case-insensitive), after the turn sequence ends, with a maximum of 4,096 votes in a battle. A terminal reason such as 'interrupted' or 'ended early' remains visible; votes are subjective and unverified. No simulated cheer or audience reaction counts. There is no combined score.

The shared master over-range counter and approximate beat-grid timing samples are indicative, not isolated performer attribution. A counter delta crossing a turn boundary is reported as unattributed and cannot establish which performer caused it. A turn must have at least 80% coverage by same-turn counter intervals of at most 500 ms before technical points can be awarded; otherwise its technical score is null (unavailable), not zero. An eligible turn gains one point for zero observed overs and no ambiguous overs, and one for mean sampled error of 60 ms or less with at least one timing sample. Counter samples do not establish audible quality, clipping absence between unknown intervals, or physical latency. Reports preserve the separate vote count, technical value, attributed and unassigned counter totals, sample count, timing mean and coverage.

## RaveGrid

Each local slot has stage, performer, role, duration and optional genre (defaulting to the selected profile preference). Stage schedules use absolute offsets; only the monitored stage drives the booth. There are at most 48 slots, 10–7,200 seconds per slot, and 24 hours per stage. Unknown roles, stages, invalid names and genres are refused. Regression of the observed local clock is ignored. Explicit event start resets the stage cursor, while late ticks select only the current slot. No remote performers, network sync, media distribution, or authenticated public room are active.

Before release: run `npm test` and actual browser tests; verify roster/import refusals, scoped handoffs, interrupted B2B, independent local votes and local lineup metadata. Physical audio timing, external model-driven participation and network rehearsals require separate gates.
