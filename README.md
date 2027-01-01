# BACKSPIN96

**Human hands. Synthetic minds. Shared rhythm.**

[Enter the booth](https://michaelwave369.github.io/Backspin96/) · [Classic v1.5.0](https://michaelwave369.github.io/Backspin96/classic/) · [Original MoreBounceLabs studio](https://michaelwave369.github.io/MoreBounceLabs/backspin.html) · [CI](https://github.com/MichaelWave369/Backspin96/actions/workflows/ci.yml)

A local-first DJ instrument for humans and scripted collaborators. Two vinyl decks, two optional layers, a battle mixer and a navigable warehouse run in one browser. This is release candidate 5. Audio stays on the device. Network performance and Quest 3 certification are open work.

## First mix

1. Press **Play** on A for Lab Break. Click a record to toggle it or drag it to scratch. Click the waveform to seek.
2. Try a **4** beat loop. Tap a numbered hot cue to store it and tap again to jump. Shift-click to clear.
3. Press **Mix to B**. Ion Relay brings in Warehouse Dub using the grid and a short echo send. Touch the mixer or hit **Take over** to reclaim it. **Esc** stops all decks and cancels scheduled actions, including while a dialog is open.
4. Use the folder icons for your own authorized tracks. Click a title to set the grid, correct BPM, add attribution and label a stem. **Sync** adjusts the pitch slider within ±16%. Check the downbeat by ear.
5. Choose **REC** for the master audio. Click it again to save. **SetLedger** exports event JSON and can rehearse a take in the current tab. Use Settings for left-handed operation, guest controls, reduced motion, soundcheck and Classic. **?** opens the keyboard guide.

## Crate96: prepare your own library

1. Open **Crate96**, then choose a folder or a batch of authorized local audio files. The index reads file metadata only. Audio is decoded on demand when you choose **Load A/B/C/D**; loading leaves the deck paused.
2. Search, filter, tag, favorite, queue and build a set. Explicitly save a tab checkpoint or export the portable set receipt. Reconnect the folder before rehearsing after reload; verify the actual recording before play.
3. Choose **Open catalog** for a versioned metadata-only JSON catalog (see [fictional example](contracts/crate96-catalog.example.json)). Song titles are tentative matches, not recording identity. Explicit IDs and known hashes can help locate local audio. Album/playlist counts are not inferred membership; groups without membership are labeled as such.
4. Only music supplied through a local file selection can play. Suno song links open the provider's own page; no streaming, download, caching, token access or private catalog publication is performed by Crate96.

The decoded cache has a 512 MiB resident limit, a 48 MiB encoded-file limit and post-decode duration/channel/per-track limits. These are application bounds, not measured browser/process peak RAM guarantees: decoding and worker copies can temporarily consume more memory. Set receipts contain opaque track references, hashes and DJ labels; share only with your consent, since these can correlate recordings. Folder handles, provider metadata and audio are not stored in the set checkpoint.

## Battle Mixer performance surface

- **Hamster / Reverse:** flips physical fader orientation without changing the audible mix or canonical A/B automation coordinates. Keyboard bracket cuts follow the visible direction.
- **EQ kills:** tap High, Mid or Low for A/B to request up to -60 dB shelf/peaking attenuation; tap again to restore the knob. This is not a mathematically perfect three-band isolator. Changing a knob while cut changes the retained value.
- **FX bank:** Dry removes the overlay (manual knobs stay intact); Echo, High-pass Filter, Low-pass and Wash use the existing bounded filter/echo path. Amount varies the overlay, not gain without a limit. Stop all clears voice/tail activity while retaining chosen controls.
- **Reverse / Morph:** capture a pad in MashLab. Select the captured pad, then trigger Reverse or a forward/reverse convex blend. Zero is forward, one is reversed. It is not pitch-preserving time stretch or a new stem generator.
- **Auto mix:** choose Profile, one-beat cut, 4-, 8- or 16-beat blend; choose destination A/B and whether to require, attempt, or disable tempo match. Preview, then explicitly Run reviewed mix once. Tempo matching is bounded to ±16%, uses nominal/estimated BPM and an estimated outgoing grid; neither phase lock nor key-lock is guaranteed. Unknown/out-of-range required sync is refused. Existing per-track consent and all-deck crossfader ownership are unchanged.

All new settings and pad effects are local host controls, not new agent or Commons capabilities. Stop all, Esc, pagehide and event termination remain global cancellation boundaries. No provider, media fetching, model or VR hardware changes.

## Phrase Lab

Choose deck A or B in the host-only Phrase Lab. Jump by 1, 4 or 16 source beats in either direction; mark a downbeat and store the nearest beat into a selected hot cue. Sculpt complete loops from 1/4 to 32 beats, halve or double without changing the loop start, or exit the loop. Tap source BPM at zero pitch and separately apply a fresh, steady estimate. Beat-grid controls are nominal rather than phase-lock certified; loop exit is not slip mode. See [RC5 details](docs/PHRASE_LAB_RC5.md).

## Beyond two decks

| Open | Try |
| --- | --- |
| MashLab | Load drums on C and vocals on D. Adjust their faders and filters. Arm capture and put a slice on one of eight pads. |
| AgentDeck | Choose a scripted DJ, grant track access, export a portable identity or build one in DJ Foundry. Imported audio starts private. |
| Battle96 | Choose two human, agent or team sides, a genre and timed challenge. Keep local audience votes distinct from optional technical metrics. |
| RaveGrid | Add sets to North and South, pick a monitored stage and launch the local rehearsal. The lineup can include human and agent slots. |
| Venue | Explore five local 3D stages including Warehouse ’96. Play a track to drive the spectrum and lights. Enter VR appears only on a capable browser. |

## Run locally

Node 22+ is used for tests and packaging. Python 3 is used only as a loopback file server. No npm install, account, model, key or music download is required.

```sh
npm test
npm run bench
npm run build
python3 -m http.server 8096 --bind 127.0.0.1 --directory dist
```

On Windows, use `py -3 -m http.server 8096 --bind 127.0.0.1 --directory dist`. Open [localhost](http://127.0.0.1:8096/) in a modern browser. Web Audio worklets require HTTPS or localhost. Opening an HTML file directly will not work. For headset testing use the HTTPS demo.

## Engineering record

- [Operation Infinite Rave369 RC2 evidence, limits and rollback](docs/INFINITE_RAVE369_RC2.md)

- [Capabilities, release ledger and hardware test checklist](docs/VERIFICATION.md)
- [Source audit, license scope, migration and rollback](docs/ORIGINS.md) · [Source manifest](PROVENANCE.json)
- [Signal path, media handling and dependency review](docs/ARCHITECTURE.md)
- [Visual system and Spatial96 venues](docs/DESIGN.md)
- [AgentDeck protocol](docs/AGENTDECK.md) · [Types](contracts/backspin96.d.ts) · [Schema](contracts/agentdeck.schema.json)
- [Ecosystem audit and network roadmap](docs/INTEGRATIONS.md)
- [Commit-pinned ecosystem compatibility and local review desk](docs/B06_B07_INTEGRATION_REVIEW.md)
- [HomeBass discovery addendum and portable doorway fixture](docs/HOMEBASS_DISCOVERY.md)

[MIT](LICENSE) for this project. The [original MIT notice](classic/LICENSE) is retained. No grant for music you import is implied.
