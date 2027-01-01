# The booth

The central object is the mixer. Two black records carry different pressings of a fictional warehouse label. The A lightning mark and the B orbital pattern preserve deck identity when color or rotation is difficult to see. Both graphics and the turntable hardware are original vector and CSS drawings.

| Material | Use |
| --- | --- |
| #0B0C0E and #202125 | Rack, deep vinyl, brushed metal and recessed displays |
| #BAFF3E | A, C, primary actions and the selected workspace |
| #BB90FF | B and D |
| #FFBE59 | Cue, markers and corrective messages |
| #FF9393 | Stop, recording and safety controls |

Use system sans for names, monospace for scale marks and transport values. Draw actual decoded peaks, channel peaks and playheads. Keep the mixer in the center on wide screens, below the paired decks on tablets and between stacked decks on phones. Use the mirror setting to move pitch controls and flip the mixer and deck order. Numeric labels stay upright. On narrow screens, handedness also reverses the stack order. The graphite surface, phosphor-tinted local displays, visible keyboard focus and narrow-screen transport/pad targets are CSS; no new textures, fonts or render loops are required.

Every knob is a labeled range control. Drag vertically or use its arrow keys. Select a waveform to seek. Shift with a cue clears it, and track details offer equivalent clear buttons. Motion reduction follows the OS on first load and is adjustable. No strobe mode is present. Keep lighting local to the venue. The desktop booth is usable with WebGL disabled.

## Spatial96

The venue selector loads five original procedurally generated desktop scenes. They share the same local stereo booth, worklets, deck state, input affordances, bounded movement volume and static/dynamic render batches. Switching scenes replaces the static GPU mesh, resets the desktop camera and keeps playback and controls unchanged; the scene selector is disabled during immersive session entry or use.

| Runnable environment | Architecture |
| --- | --- |
| Warehouse '96 | Original concrete speaker wall, trusses and simulated crowd |
| Underground Reactor | Containment rings, conduits and ribbed industrial beams |
| Neon Rooftop | Neon railings, stage and generated distant skyline |
| Infinite Home Rave Chamber | Radial floor, columns and luminous canopy; not connected to native Home |
| Outdoor Festival | Open-air stage, banners and perimeter tents |

All meshes are deterministic, distinct, finite and no larger than the original Warehouse geometry; the unit tests assert these bounds. Desktop rendering remains rate-limited, reduced motion suppresses reactive lighting, and WebGL failure leaves the desktop mixer available. No networked audience, binaural audio or live venue integration is implied. The graph and stereo output are not changed by scene selection. Physical XR qualification remains open.

Before certifying immersive operation, test seated reach, comfort, text, controller mappings, audio continuity, loss of focus and exit on Quest 3. Hand tracking, immersive AR, passthrough, binaural monitoring and remote avatars require separate capability and consent paths. They are not advertised by the control surface.
