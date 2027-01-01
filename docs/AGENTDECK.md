# AgentDeck v1

A DJ is invited for one bounded action or one transition. The booth owns the transport and the clock. There is no network listener, public scripting console, LLM credential or agent auto-start.

## Try it

With the synthetic crate loaded, select **Mix to B**. The host starts A if needed. Ion Relay proposes tempo correction when it fits the pitch range, brings down B’s bass, sets a short echo send and moves the crossfader over eight beats. **AgentDeck** lets you choose Violet Static’s shorter filter cut. Both scripts return the EQ and effect to neutral on completion. Click **Take over** or touch a controlled deck to cancel. Stop all silences the decks and clears scheduled events.

The track title opens its local crate. Imported tracks are unapproved by default. The host can check each in **AgentDeck**. **Pick for A** or **Pick for B** selects a different approved track on a paused deck, ranking genre and nominal tempo range. Metadata is advisory and may be wrong. Export the two [built-in](../contracts/ion-relay.json) [identities](../contracts/violet-static.json) or build and import a custom one in DJ Foundry. Imports cannot assign their own permissions.

## Contract

Read [the types](../contracts/backspin96.d.ts), [JSON Schema](../contracts/agentdeck.schema.json) and [the runtime validator](../src/agent.js). The schema validates packet fields. Authorization, timing relationships and bounds tied to session state are runtime checks. A proposal contains exactly eight fields. This example assumes a host-owned grant on B and a running audio clock near 12 seconds.

```json
{"v":1,"id":"bridge_7","deck":"B","op":"low","value":-9,"at":12.5,"deadline":12.62,"why":"Leave space for the outgoing bass."}
```

| Grant | Allowed moves | Value |
| --- | --- | --- |
| inspect | Read via inspect() | Approved metadata and granted decks only. No buffers or paths. |
| library | select | Approved track ID |
| transport | play, seek | Boolean, normalized 0…1 |
| mix | tempo, gain | −16…16 percent with pitch coupled, 0…1 channel fader |
| mix | low, mid, high | −24…12 dB |
| effects | filter, echo | −1…1 bipolar, 0…1 send |
| cross | cross | −1…1 between A/C and B/D |
| pads + library | pad | Integer 0…7. Disabled for built-in performers. |

1. The host creates a scoped grant with a 60-second upper bound. The provider cannot submit an owner field. A fresh grant cancels outstanding work. Deck ownership and track consent are checked at admission and dispatch. A crossfader grant binds all four deck identities and approval states; any changed track, guest owner or unapproved loaded track refuses or cancels the plan. A track-selection grant is separate from crossfader authority.
2. The clock is AudioContext time in seconds. Commands may be scheduled at most 32 seconds ahead. Deadlines are inclusive, no more than 0.5 seconds after the target and within the grant. IDs are unique per grant. The queue holds at most 128 pending commands and 256 accepted IDs. The built-in scripts use a 120 ms grace interval. Stage changes use absolute offsets.
3. Admission yields scheduled or refused receipts. A running plan produces executed, missed or cancelled receipts and a release reason. The incoming play edge is placed on the worklet timeline in advance. The dispatch receipt measures host time, not the acoustic edge. Parameter moves use a bounded host queue and short Web Audio smoothing. The grid is an estimate. No phase lock, latency SLA or sample-exact transition is claimed.
4. A missed command cancels the remaining plan. An armed start is cancelled, the temporary transition controls are restored on timing or execution failure and the human regains authority. Manual takeover preserves the live mix. If the incoming downbeat has already sounded, cancellation cannot retract it. Human changes, takeovers and scheduled handovers are recorded.
5. The command path excludes file picking, unlocking audio, granting permissions, microphone, recording, exports, provider selection and device settings. Local roles are for cooperation on a trusted device. Code running in the same JS realm is trusted. Do not load untrusted scripts into it.

## Future providers

An opt-in adapter may receive a redacted inspection snapshot and return plain proposals to the host. Keep inference outside the render graph, map the provider clock at receipt, limit batch size and time, reject unknown fields and revalidate at dispatch. For Ollama or PhiStream, first pin the provider’s own schema and endpoint, use mock responses, and test offline cancellation and timeout. No external runtime is required or contacted. Never send track bytes or local titles without specific consent.

## Manual proposal adapter

Select Manual plan in the footer, paste a JSON envelope with format
`backspin96.manual-plan/1`, name and commands, then review. The example button
shows the exact shape. The command fields are the existing eight-field proposal,
but `at` and `deadline` are **relative seconds** from the future local start.
This is an original local adapter, not a remote agent API or model connection.
The preview is inert, expires after 30 seconds and is bound to the exact input,
host ownership, track identity/generation and consent. The explicit second
host click consumes the review and submits a single bounded plan (32 commands,
30 seconds, no select or pad). A crossfader proposal checks every affected deck,
including auxiliary decks. No file, network, model, or arbitrary code access.
Unverified plan authorship is not authenticated identity. Take over or Esc
cancels remaining work. Timing remains subject to host scheduling.
