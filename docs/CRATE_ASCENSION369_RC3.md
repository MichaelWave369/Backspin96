# CrateAscension369 RC3 acceptance ledger

Astra candidate e75f476ceda64ba001f0296e9610eaa31380b0ca, based on 7acdd01a7f3ba3e2fccc94e3da6dde0bbd1ef59e. Original hosted validation run 53071441455: validate passed, original Chromium/Firefox/WebKit tests passed; the new acceptance suite failed on all three because it expected `Title candidate` before explicitly selecting the matching fixture. The sorted first song was correctly `Catalog only`. This negative result is retained. Corrected test now checks both identities, their classifications and absent load controls, rather than skipping or loosening the assertion.

Independent source review also found inconsistent catalog aliases and a failed initial scripted command could leave a newly started outgoing deck playing. The continuation explicitly refuses conflicting version/identity/membership/hash aliases and checks that initial commands retain a live grant before starting an outgoing deck. Unknown group membership is distinguished from known-empty membership; reported counts never create track IDs.

Scope: public source, synthetic fixtures and an isolated local test workspace. No private audio, catalog, filenames, account identifiers, external repository modifications, authorized-service media fetching or remote transport. Agent roles are local scripts, not model connectivity. Venue and resource limits are browser-local; headset/device latency, native Home integration, direct Suno streaming and aggregate peak RAM remain unqualified. Test evidence for the exact candidate is recorded in GitHub Actions and the PR, not inferred from this document.

End Event and pagehide share the global cancellation path; queue-release receipts are not proof that already-sent audio never reached output. Retained PCM accounting excludes worklet copies, decoder allocations and recordings.

Archive export filename suffixes of the form ` [12 hexadecimal digits]` are treated only as display/search hints; full filenames and opaque locators are preserved and the suffix is never accepted as identity evidence.
