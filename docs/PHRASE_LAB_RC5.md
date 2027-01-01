# RC5 — Phrase Lab

A local host-only deck tool, layered on RC4's actual transport and the existing in-memory take/ledger commands. No new agent protocol, cloud stream, private library export, permissions or auto playback.

- Beat jump: +/-1, 4 or 16 source beats, preserving the current beat fraction; refuses out-of-track target; clears an active loop.
- Grid cue: replaces the chosen existing hot cue with the closest grid beat; original hot cue buttons jump to it. Mark grid origin at the latest displayed/source playhead.
- Loop sculpt: 1/4, 1/2, 1, 2, 4, 8, 16, 32 beats. A new full loop starts on the previous grid beat. Half/double holds the exact loop start. Refuse out-of-track or too-short loops; release continues from the current loop playhead (not slip).
- Tap source BPM: zero pitch only; minimum four monotonic taps, most recent eight; median interval, maximum 15% interval deviation, 40–260 BPM. Apply separately to current selected deck; expires after 15 seconds; track/role/ownership/automation and other transport changes invalidate estimate.

These are nominal source-frame and beat-grid controls, not certified phase-lock, time stretch, onset detection, vinyl hardware latency or seamless loop crossfade. Timing uses latest worklet readback. Audio fixtures are synthetic; owner's MP3s remain on local disk.

Tests: npm test, npm run bench, npm run build, tests/phrase_acceptance.py (real audio worklet, three browsers in hosted CI), plus existing suites. Independent review and owner-approved exact GMED required before release.
