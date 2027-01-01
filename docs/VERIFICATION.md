# Release ledger · 2.0.0-rc.1

December 31, 2026 · Pacific time. Public candidate for local performance.

**Implemented** means code exists. **Tested** identifies a named check or observation. **Independently verified** requires separate evidence from another verifier. **Experimental** needs further measurement. **Proposed** is design only. **Blocked** identifies a missing dependency. No independent human review or headset pass is claimed.

| Gate | Evidence | Remaining boundary |
| --- | --- | --- |
| B00–01 · preservation | Tested. Source SHA-256 matched, 77 checksums matched, 45 files retained unchanged, Classic suite 94/94. | Host artwork and wrapper excluded. See [origins](ORIGINS.md). |
| B02–03 · cockpit | Tested. Local Chrome opened the 48 kHz context. A advanced, hot cue 1 latched, four beats looped and both decks stopped. Node tests exercise interpolation, reverse, wrap, scheduled start and ceiling. | No professional latency, pitch-independent stretching or phase guarantee. |
| B04 · AgentDeck | Tested. Ion Relay completed an A/B handoff. Negative fixtures cover malformed messages, stale ownership, consent withdrawal, duplicate IDs, bounded queues, host override, missed deadlines and thrown operations. | Scripted only. No external inference runtime. |
| B05 · Battle96 and co-op | Tested. Two ten-second scripted turns, one local test vote and no synthetic votes. Fixtures check guest permissions, handover time, genre lock, technical and audience scores. | Team seats and ballots are trusted local inputs. No authenticated competitive play. |
| B06 · MashLab and recording | Tested. Loaded C/D, played a pad, captured and replayed a two-beat take. Chrome emitted master recording and JSON downloads. | Browser encoding and memory vary. Imported stems only. No recording quality certification or external ledger playback. |
| B07 · RaveGrid | Tested. Scheduled a ten-second agent slot. Confirmed both decks advancing, crossfader at B and handoff released on the corrected build. | Simulation. One monitored program, no discovery or broadcast. |
| B08 · scheduled state | Experimental. Real loopback TCP reconnect with synthetic offsets, sequence gaps, old epochs and uncertainty checks. | Multi-device clocks, jitter, authoritative networking and rights-cleared streams are proposed. |
| B09 · Spatial96 | Tested desktop WebGL view, forward movement and seated switch. Chrome reported VR unavailable and the button was disabled. | Immersive rendering and controller mappings experimental. Five additional rooms proposed. |
| B10 · Quest 3 | Blocked. No physical headset available for this run. | Use the device checklist below. |
| B11 · ecosystem | Tested strict Commons parser and parent checks against public source shapes. Documented 11 public projects, including MoreBounceLabs. | Live pairing unverified. Two named projects still require unambiguous public sources. No upstream links changed. |
| B12 · distribution | Implemented. MIT notices, typed contracts, JS checks, deterministic static build, CI and Pages-ready repository. | Check the exact deployed revision and Actions status before a performance. |

## Results and corrections

- The first Chromium session found a control refresh error in MashLab and a late transition under load. The revised console isolates auxiliary displays, avoids redundant waveform draws, arms the incoming start on the worklet clock and returns controls on a missed deadline. The repeat mix completed. The phone and tablet checks used 390 × 844 and 915 × 805 browser frames, not physical devices.
- The initial browser job could not install the pinned browsers on the moving Ubuntu image. Pinning Ubuntu 24.04 allowed Chromium and WebKit to pass. Firefox did not reach the processor load before timeout on the first headless run. CI now supplies a virtual 48 kHz sink and reports startup errors explicitly.
- [Application revision b04d11f](https://github.com/MichaelWave369/Backspin96/commit/b04d11fcd27708e854636cf6c5034b7bec2ff5d0) passed [both CI jobs](https://github.com/MichaelWave369/Backspin96/actions/runs/53061459545). The test log shows **94 Classic + 35 new = 129 checks passed**, plus Chromium 141.0.7390.37, Firefox 142.0.1 and WebKit 26.0. The headless flow checks four viewport widths, demo playback, a loop, override, stopping, WAV import, auxiliary decks, reduced motion, handedness, JSON download and absence of remote page requests. WebKit on Linux does not establish Safari device behavior.
- Two local builds produced the same sorted distribution digest, `19c6c983051cbc9db51d7a7e4ac527bf661d38db295de33e8c2c412e83e7e859`. Compute with `find dist -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum | sha256sum` on Linux. CI repeats the build and checks individual files. A digest identifies bytes and says nothing about performance quality.

## Render benchmark

Run `npm run bench`. Four playing stereo transports at 48 kHz, 128 frames per block, 512 warm-up blocks and 11,250 measured blocks simulate 30 seconds. Wall time covers the four transport calls together. The nominal block duration is 2.667 ms.

| Environment | Median ms | p95 ms | p99 ms | Maximum ms |
| --- | ---: | ---: | ---: | ---: |
| First local Node v24.24.0 run | 0.00812 | 0.00999 | 0.04230 | 3.38599 |
| Repeat local Node v24.24.0 run | 0.00521 | 0.00989 | 0.08045 | 1.95541 |

The first maximum exceeded one nominal block. This is an offline JS microbenchmark. It excludes the browser graph, output driver, UI, XR and network. The values establish neither freedom from dropouts nor end-to-end latency. A physical test needs an input/output loopback recording, known impulse times and repeated measurements under sustained load.

## Reproduce and extend

1. Start from a clean checkout of the commit shown in Actions. Run the commands in the [README](../README.md). Run browser checks with the pinned environment in [CI](../.github/workflows/ci.yml). The browser fixture is synthetic and generated in memory. Never commit local media or test recordings.
2. Test on a physical desktop with two authorized full-length tracks. Verify grid correction, hot cue persistence within a load, scratching, all four channels, echo tail, emergency stop, and output-file playback. Repeat with CPU load. Log device, OS, browser, output route, sample rate and underruns.
3. On Quest 3, open the HTTPS page, start audio by touch and enter Venue. Log support detection and permission denial before immersive entry. Confirm stereo views, seated height, floor alignment, controller handedness, left/right play and squeeze, exit, resume, recenter and loss of focus. Repeat a ten-minute set and log frame pacing, audio continuity, comfort and battery changes. Keep reduced motion available. A desktop or emulator pass cannot close B10.
4. For integration work, start with the [offline contract table](INTEGRATIONS.md). Require a separate opt-in before any live room, model or media transport is added.
