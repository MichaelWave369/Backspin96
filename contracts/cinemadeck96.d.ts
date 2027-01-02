/** CinemaDeck96 v1 portable, declarative review data. Nothing here authorizes playback, file access or dispatch. */
export type UInt = number // safe base-ten integer; see runtime caps
export type Sha256 = string // lowercase 64 hex, declared, not verified media identity
export type AssetId = string // asset- plus bounded lowercase alphanumeric opaque ID
export type Epoch = string // epoch- plus bounded lowercase alphanumeric opaque ID
export type DeckId = 'VA'|'VB'
export type Rights = 'synthetic-original'|'owner-supplied-cleared'|'unknown'
export type Issue = 'CAP_REACHED'|'DROPPED_EVENTS'|'CLOCK_DISCONTINUITY'|'SOURCE_UNBOUND'|'HASH_MISMATCH'|'CODEC_UNSUPPORTED'|'DECODE_ERROR'|'USER_CANCELLED'|'UNSUPPORTED_EFFECT'|'UNSUPPORTED_RATE'|'MISSING_COVERAGE'|'RIGHTS_UNCONFIRMED'|'INTERRUPTED_FADE'
export type Asset = Readonly<{
 format:'backspin96.cinemadeck.asset/1',id:AssetId,sha256:Sha256,sizeBytes:UInt,rights:Rights
} & (
 | {kind:'video',mime:'video/mp4'|'video/webm',durationUs:UInt,widthPx:UInt,heightPx:UInt}
 | {kind:'image',mime:'image/png'|'image/jpeg'|'image/webp',durationUs:null,widthPx:UInt,heightPx:UInt}
 | {kind:'audio',mime:'audio/wav'|'audio/mpeg'|'audio/mp4'|'audio/ogg'|'audio/flac'|'audio/webm'|'audio/aac'|'audio/opus'|'audio/x-aiff',durationUs:UInt,widthPx:null,heightPx:null}
)>
export type SourceRange = Readonly<{startUs:UInt,endUs:UInt}> // half-open
export type Clip = Readonly<{assetId:AssetId} & (
 | {source:SourceRange,stillDurationUs:null}
 | {source:null,stillDurationUs:UInt}
)>
export type AudioMaster = Readonly<{assetId:AssetId,source:SourceRange}>
export type Fx = Readonly<{preset:'neutral'|'monochrome'|'warm'|'cool',amountBp:UInt}>
export type FrameRate = Readonly<{numerator:UInt,denominator:UInt}> // allowlisted nominal ratios
export type AudioSample = Readonly<{contextGeneration:UInt,audioContextUs:UInt,state:'running'|'suspended'|'closed'}>
export type DeckState = Readonly<{
 generation:UInt,clip:Clip|null,positionUs:UInt|null,playing:boolean,loop:SourceRange|null,
 cuesUs:readonly [UInt|null,UInt|null,UInt|null,UInt|null],effect:Fx
}>
type DeckTarget = {deck:DeckId,generation:UInt}
type EventChoice =
 | ({kind:'select',clip:Clip}&DeckTarget)
 | ({kind:'unload'}&DeckTarget)
 | ({kind:'play',playing:boolean}&DeckTarget)
 | ({kind:'seek',positionUs:UInt}&DeckTarget)
 | ({kind:'cue',slot:UInt,positionUs:UInt|null}&DeckTarget)
 | ({kind:'loop',range:SourceRange|null}&DeckTarget)
 | ({kind:'effect',effect:Fx}&DeckTarget)
 | {kind:'cross',valueBp:number}
 | {kind:'cut',side:DeckId}
 | {kind:'fade',fromBp:number,toBp:number,durationUs:UInt}
 | {kind:'link',enabled:boolean}
 | {kind:'cancel',reason:'host-stop'|'escape'|'pagehide'|'replacement'|'error'|'scope-change'}
 | {kind:'discontinuity',reason:'audio-seek'|'rate-change'|'suspend-resume'|'context-rollover'|'no-grid'|'background'|'media-replaced'|'clock-stale'|'uncertain'}
export type VisualEvent = Readonly<{
 seq:UInt,tickUs:UInt,epoch:Epoch,scopeGeneration:UInt,actor:'host',
 provenance:'host-observed'|'synthetic-fixture',clockSample:AudioSample|null
} & EventChoice>
export type CinemaTake = Readonly<{
 format:'backspin96.cinemadeck.take/1',authority:'none',epoch:Epoch,
 presentation:{unit:'us',clock:'monotonic-performance',durationUs:UInt,fps:FrameRate,audioAnchor:AudioSample|null},
 assets:readonly Asset[],audioMaster:AudioMaster|null,
 initial:{VA:DeckState,VB:DeckState,crossBp:number,linkAudio:boolean},
 events:readonly VisualEvent[],status:'complete'|'incomplete',droppedCount:UInt,
 issues:readonly Issue[],legacyLedgerSha256:Sha256|null
}>
export type Segment = Readonly<{startUs:UInt,endUs:UInt} & (
 | {kind:'cut',clip:Clip,effect:Fx}
 | {kind:'fade',from:{clip:Clip,effect:Fx},to:{clip:Clip,effect:Fx}}
 | {kind:'gap'}
)>
export type CinemaEditPlan = Readonly<{
 format:'backspin96.cinemadeck.edit-plan/1',authority:'none',takeSha256:Sha256,
 presentation:{unit:'us',durationUs:UInt,fps:FrameRate},assets:readonly Asset[],
 audioMaster:AudioMaster|null,segments:readonly Segment[],
 status:'complete'|'incomplete',issues:readonly Issue[]
}>
export type Review = Readonly<{
 classification:'STRUCTURALLY_COMPLETE'|'INCOMPLETE_REVIEW_ONLY',reasons:readonly string[],
 binding:'DECLARED_BYTES_UNVERIFIED',authority:'none',replay:'HELD_LOCAL_RESELECTION',
 certifiedExport:'HELD',timing:'PRESENTATION_ESTIMATE_ONLY'
}>
export type Inspection<T> = Readonly<{value:T,review:Review,canonicalText:string}>
