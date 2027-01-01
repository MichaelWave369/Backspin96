# Audio and session architecture

## Signal path

One user gesture opens a shared AudioContext. A Web Worker creates the two deterministic demo buffers using Classic’s original code. A file picker grants access only to a file the performer chooses. The browser decodes it and the worker computes peaks and estimates tempo. Manual BPM and a movable grid anchor take precedence on the active deck.

Each deck has its own AudioWorkletNode, sample cursor, rate, jog envelope, region and bounded transport queue. The renderer reads resident PCM and linearly interpolates samples, including across a loop boundary. It resamples from the track rate to the context rate. Tempo alters pitch. Repeat at the end of a track is intentional, as in Classic. A and C feed the left side of the crossfader. B and D feed the right.

1. Three biquads shape the low, middle and high bands. A pair of filters sweeps high-pass or low-pass with a neutral center.
2. A squared channel fader feeds an equal-power crossfader. Each side routes to the master and an echo send. Feedback is fixed at 0.39 and delay at 312.5 ms. Eight non-destructive sample references feed a separate bus, capped at 12 concurrent voices and eight seconds of source per slice.
3. A master gain feeds a compressor and a final worklet ceiling at ±0.98. The overs counter counts channel samples reaching ±1 before the ceiling. Inter-sample peaks and speaker distortion are outside this metric. The channel LEDs use dry deck peaks scaled by fader gain. Venue light and spectrum bars use the master analyser. Crowd movement is an estimate driven by low-frequency energy. It has no route to the vote counter.
4. A MediaStream destination taps the same master for MediaRecorder. The user starts and stops the take. The app collects chunks in memory for at most 30 minutes and retains at most 64 MiB, then saves browser-supported WebM, Ogg or MP4 audio. A recording that exceeds the byte limit or encounters an encoder error is discarded, rather than offered as a valid partial container. No microphone or loopback capture is requested.

The UI owns playback intent, permissions and scheduling. The worklet owns sample progress and scheduled start frames. Worklet position reports are periodic and asynchronous. Meter and waveform paint, analysis, role changes, XR, ledger, local simulations and provider logic execute outside the audio callback. A host stall can delay control updates while PCM playback continues. Emergency stop cancels pending work (including asynchronous UI actions awaiting audio activation), pauses every deck, releases scratches, stops and disconnects sampler voices and replaces the echo delay. The existing echo return node is reused. The worklet rejects stale track-generation messages; unloading clears its resident PCM. Stop recording separately if you want the file immediately.

## What was reused and changed

Classic keeps its region provider, watchdog, scratch mode, CRT, MIDI controls, diagnostics, cue monitor, persistent crate and playback path. The new shell reuses the fixture generator, mix laws, waveform builder and BPM estimator from that pinned source. Its independent renderer removes the two-deck identifier constraint and main-thread region refill dependency. Adding channels requires new IDs, side mapping, grants, UI and load testing. The current release creates four renderers.

The tradeoff is memory. Local imports allow 48 MiB of compressed input per file. After decode, only mono/stereo with duration 0.1–600 s fits the 320 MiB aggregate crate budget. The budget excludes decoding overhead, buffers copied to each worklet and recordings. A compressed file may expand substantially before its decoded size is known. Use trusted files and shorter stems on low-memory devices. The application loads one file at a time. The primary crate, identity edits and live receipts are in memory until refresh. Exports include filenames, credits and settings. Review them before sharing. The GitHub Pages deployment shares the owner’s browser origin with other projects. Use a dedicated localhost origin for sensitive sessions.

## Session model

- Every transport or mix gesture enters Console96. Local guest control is a pass-the-device mode. Owners can delegate one deck, guest effects or pads. A later scheduled handover replaces the previous pending handover. The host can reclaim control. A local participant can choose the host role in Settings. This is unsuitable for adversarial competition.
- SetLedger is an in-memory ring of up to 16,000 entries with disclosed eviction. It records session-relative milliseconds, AudioContext time for moves, track identifiers, ownership, actors, parameters, rounds and agent receipts. The take recorder stores a snapshot and relative commands. A local take reuses existing media in the same running tab. Rehearsal is approximate, stops at its recorded duration and never runs imported JSON. A ledger comparison reads only aggregate event counts. Recording the master preserves actual audio.
- A battle has two timed turns, genre labels enforced against loaded tracks and pads, host-provided team names, and human/agent choices. Local voter aliases deduplicate only within that battle. Save the result after voting. Timing and over-range indicators describe the shared output during the turn. They cannot judge taste or isolate who caused a transient.
- RaveGrid keeps two stage calendars with absolute offsets on the local audio clock. Late UI updates advance to the current set. Only one monitored stage uses the booth. Each supported agent slot cues one transition. A human slot announces the next DJ. Hosts can mute local cheers. Public/private choices are rehearsal metadata. No room is discoverable online.

## Engineering decisions and references

| Candidate | Decision and next measurement |
| --- | --- |
| [Web Audio and AudioWorklet](https://developer.mozilla.org/en-US/docs/Web/API/AudioWorklet) | Native routing plus a small processor module fits static HTTPS hosting. Test physical input-to-output delay and device dropouts separately. |
| [WASM worklets](https://developer.chrome.com/blog/audio-worklet-design-pattern/) | Deferred. Prototype a fixed-memory kernel beside the JS transport, include startup and copy overhead and compare worst-case render time under load. |
| [Signalsmith Stretch](https://github.com/Signalsmith-Audio/signalsmith-stretch) | MIT C++ stretch candidate. No new dependency here. Evaluate alignment, transients, quality, reset cost, memory and licensing of the complete build before enabling independent key lock. |
| [Demucs](https://github.com/facebookresearch/demucs) | Original research repository archived. A future local separation step needs its own dependency and model review, explicit media rights, resource limits and cancellation. Import pre-separated stems now. |
| [WebXR session support](https://developer.mozilla.org/en-US/docs/Web/API/XRSystem/isSessionSupported) and [reference spaces](https://developer.mozilla.org/en-US/docs/Web/API/XRSession/requestReferenceSpace) | Query immersive VR, request it from a gesture, prefer local-floor and use an offset local space as fallback. The WebGL desktop view works without XR. |

The runtime has zero installed npm dependencies. Tests use Node built-ins and a separate Playwright environment in CI. Python and Playwright are testing or serving tools only. No model weights, networked audio, fonts, DSP binaries, remote modules or media files ship with the booth.
