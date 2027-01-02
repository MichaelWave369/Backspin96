// CinemaDeck96 R01: bounded data contracts only. No media, DOM, dispatch,
// network, legacy SetLedger mutation or permission grant belongs here.
export const TAKE_FORMAT='backspin96.cinemadeck.take/1'
export const ASSET_FORMAT='backspin96.cinemadeck.asset/1'
export const EDIT_PLAN_FORMAT='backspin96.cinemadeck.edit-plan/1'
export const LIMITS=Object.freeze({
 jsonBytes:1024**2,depth:12,nodes:50000,string:128,fields:32,array:2048,
 assets:9,visuals:8,events:2048,segments:2048,issues:16,
 videoBytes:32*1024**2,imageBytes:8*1024**2,audioBytes:48*1024**2,totalBytes:128*1024**2,
 mediaUs:600_000_000,takeUs:180_000_000,fadeUs:5_000_000,
 maxDimension:1920,shortDimension:1080,pixels:1920*1080,generation:65535,clockUs:86_400_000_000
})
const encoder=new TextEncoder()
const required=(ok,message)=>{if(!ok)throw Error(message)}
const forbidden=new Set(['__proto__','prototype','constructor'])
const HASH=/^[0-9a-f]{64}$/,ASSET_ID=/^asset-[a-z0-9]{1,24}$/,EPOCH=/^epoch-[a-z0-9]{1,24}$/
const MIME=Object.freeze({
 video:Object.freeze(['video/mp4','video/webm']),
 image:Object.freeze(['image/png','image/jpeg','image/webp']),
 audio:Object.freeze(['audio/wav','audio/mpeg','audio/mp4','audio/ogg','audio/flac','audio/webm','audio/aac','audio/opus','audio/x-aiff'])
})
const RIGHTS=['synthetic-original','owner-supplied-cleared','unknown']
const ISSUE=['CAP_REACHED','DROPPED_EVENTS','CLOCK_DISCONTINUITY','SOURCE_UNBOUND','HASH_MISMATCH','CODEC_UNSUPPORTED','DECODE_ERROR','USER_CANCELLED','UNSUPPORTED_EFFECT','UNSUPPORTED_RATE','MISSING_COVERAGE','RIGHTS_UNCONFIRMED','INTERRUPTED_FADE']
const DISCONTINUITY=['audio-seek','rate-change','suspend-resume','context-rollover','no-grid','background','media-replaced','clock-stale','uncertain']
const CANCEL=['host-stop','escape','pagehide','replacement','error','scope-change']
const PRESETS=['neutral','monochrome','warm','cool']
const FRAME_RATES=new Set(['24/1','25/1','30/1','50/1','60/1','24000/1001','30000/1001','60000/1001'])
const decks=['VA','VB']

// Bounded strict lexical pass BEFORE JSON.parse. All numbers are ordinary
// safe base-ten integer tokens; fractions, exponents and -0 are not aliases.
function strictInput(input){
 let text
 if(typeof input==='string'){
  required(input.length<=LIMITS.jsonBytes,'JSON byte limit')
  required(encoder.encode(input).byteLength<=LIMITS.jsonBytes,'JSON byte limit')
  text=input
 }else{
  required(input instanceof Uint8Array,'Use a UTF-8 text or byte array')
  required(input.byteLength>0&&input.byteLength<=LIMITS.jsonBytes,'JSON byte limit')
  try{text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(input)}catch{throw Error('Invalid UTF-8')}
 }
 required(text.length>0&&!text.startsWith('\uFEFF'),'Empty or BOM input')
 let i=0,nodes=0
 const count=()=>required(++nodes<=LIMITS.nodes,'JSON node limit')
 const ws=()=>{while(i<text.length&&(/[ \t\r\n]/).test(text[i]))i++}
 const consume=c=>{ws();required(text[i]===c,'Invalid JSON syntax');i++}
 function quoted(){
  const start=i++
  required(text[start]==='"','Expected JSON string')
  while(i<text.length){
   required(i-start<=LIMITS.string*6+2,'JSON string limit')
   const c=text[i++]
   if(c==='"'){
    const decoded=JSON.parse(text.slice(start,i))
    required(decoded.length<=LIMITS.string,'JSON string limit')
    required(/^[\x20-\x7e]*$/.test(decoded),'Only printable ASCII contract strings')
    return decoded
   }
   if(c==='\\'){required(i<text.length,'Invalid escape');i++}
  }
  throw Error('Unterminated JSON string')
 }
 const number=/-?(?:0|[1-9][0-9]*)/y
 function value(depth){
  required(depth<=LIMITS.depth,'JSON depth limit');count();ws()
  let c=text[i]
  if(c==='"'){quoted();return}
  if(c==='{'){
   i++;ws();const keys=new Set()
   if(text[i]==='}'){i++;return}
   for(;;){
    ws();count();const key=quoted()
    required(!forbidden.has(key)&&!keys.has(key),'Forbidden or duplicate JSON key')
    keys.add(key);required(keys.size<=LIMITS.fields,'JSON field limit')
    consume(':');value(depth+1);ws();if(text[i]==='}'){i++;return}consume(',')
   }
  }
  if(c==='['){
   i++;ws();let n=0
   if(text[i]===']'){i++;return}
   for(;;){
    required(++n<=LIMITS.array,'JSON array limit');value(depth+1);ws()
    if(text[i]===']'){i++;return}consume(',')
   }
  }
  for(const keyword of ['true','false','null'])if(text.startsWith(keyword,i)){i+=keyword.length;return}
  number.lastIndex=i;const m=number.exec(text)
  required(m&&m[0].length<=17&&m[0]!=='-0'&&Number.isSafeInteger(Number(m[0])),'Only safe base-ten integer JSON numbers')
  i=number.lastIndex
  required(!/[.eE]/.test(text[i]??'X'),'Fractions and exponents are not contract integers')
 }
 value(0);ws();required(i===text.length,'Trailing JSON input')
 return JSON.parse(text)
}
const exact=(x,keys,where)=>{
 required(x!==null&&typeof x==='object'&&!Array.isArray(x)&&
   Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k)),where+' fields')
}
const oneOf=(v,allowed,label)=>required(allowed.includes(v),label)
const int=(v,lo,hi,label)=>required(Number.isSafeInteger(v)&&!Object.is(v,-0)&&v>=lo&&v<=hi,label)
const boolean=(v,label)=>required(typeof v==='boolean',label)
const hash=(v,label)=>required(typeof v==='string'&&HASH.test(v),label)
const optionalHash=(v,label)=>{if(v!==null)hash(v,label)}
const asArray=(v,max,label)=>required(Array.isArray(v)&&v.length<=max,label)
function freeze(value){
 if(value&&typeof value==='object'){for(const v of Object.values(value))freeze(v);Object.freeze(value)}
 return value
}
const sortAscii=(a,b)=>a<b?-1:a>b?1:0
function canonical(value){
 if(value===null||typeof value!=='object')return JSON.stringify(value)
 if(Array.isArray(value))return '['+value.map(canonical).join(',')+']'
 return '{'+Object.keys(value).sort(sortAscii).map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}'
}
function duration(v){int(v,1,LIMITS.takeUs,'Presentation duration')}
function fps(v){
 exact(v,['numerator','denominator'],'Frame rate')
 int(v.numerator,1,60000,'Frame rate numerator');int(v.denominator,1,1001,'Frame rate denominator')
 required(FRAME_RATES.has(v.numerator+'/'+v.denominator),'Unsupported nominal frame rate')
}
function issues(v){
 asArray(v,LIMITS.issues,'Issue limit')
 const seen=new Set()
 for(const item of v){oneOf(item,ISSUE,'Unknown issue');required(!seen.has(item),'Duplicate issue');seen.add(item)}
 return [...v].sort(sortAscii)
}
function asset(value){
 exact(value,['format','id','kind','sha256','sizeBytes','mime','durationUs','widthPx','heightPx','rights'],'Asset')
 required(value.format===ASSET_FORMAT,'Asset format')
 required(typeof value.id==='string'&&ASSET_ID.test(value.id),'Opaque asset ID')
 oneOf(value.kind,['video','image','audio'],'Asset kind')
 hash(value.sha256,'Asset digest')
 int(value.sizeBytes,1,LIMITS[value.kind+'Bytes'],'Asset size')
 oneOf(value.mime,MIME[value.kind],'Media type declaration')
 oneOf(value.rights,RIGHTS,'Rights declaration')
 if(value.kind==='image')required(value.durationUs===null,'Still image has no media duration')
 else int(value.durationUs,1,LIMITS.mediaUs,'Declared media duration')
 if(value.kind==='audio')required(value.widthPx===null&&value.heightPx===null,'Audio has no visual dimensions')
 else{
  int(value.widthPx,1,LIMITS.maxDimension,'Visual width');int(value.heightPx,1,LIMITS.maxDimension,'Visual height')
  required(Math.min(value.widthPx,value.heightPx)<=LIMITS.shortDimension&&value.widthPx*value.heightPx<=LIMITS.pixels,'Visual dimensions limit')
 }
 return value
}
function assets(values){
 asArray(values,LIMITS.assets,'Asset count')
 const map=new Map(),hashes=new Set();let bytes=0,visual=0,audio=0
 for(const a of values){
  asset(a);required(!map.has(a.id)&&!hashes.has(a.sha256),'Duplicate asset ID or digest')
  map.set(a.id,a);hashes.add(a.sha256);bytes+=a.sizeBytes
  if(a.kind==='audio')audio++;else visual++
 }
 required(audio<=1&&visual<=LIMITS.visuals&&bytes<=LIMITS.totalBytes,'Declared aggregate asset cap')
 return map
}
function ref(map,id){
 required(typeof id==='string'&&ASSET_ID.test(id)&&map.has(id),'Unresolved asset reference')
 return map.get(id)
}
function range(v,lo,hi,label){
 exact(v,['startUs','endUs'],label)
 int(v.startUs,lo,hi-1,label+' start');int(v.endUs,v.startUs+1,hi,label+' end')
}
function master(v,map,durationUs){
 if(v===null)return
 exact(v,['assetId','source'],'Audio master')
 const a=ref(map,v.assetId);required(a.kind==='audio','Master must be audio')
 range(v.source,0,a.durationUs,'Master source')
 required(v.source.endUs-v.source.startUs===durationUs,'Master range must cover presentation duration at rate one')
}
function clip(v,map){
 exact(v,['assetId','source','stillDurationUs'],'Visual clip')
 const a=ref(map,v.assetId);required(a.kind!=='audio','Visual clip cannot be audio')
 if(a.kind==='image'){
  required(v.source===null,'Still image has no timed source')
  int(v.stillDurationUs,1,LIMITS.takeUs,'Still duration')
  return {kind:'image',start:0,end:v.stillDurationUs,length:v.stillDurationUs}
 }
 required(v.stillDurationUs===null,'Video has no still hold')
 range(v.source,0,a.durationUs,'Clip source')
 return {kind:'video',start:v.source.startUs,end:v.source.endUs,length:v.source.endUs-v.source.startUs}
}
function effect(v){
 exact(v,['preset','amountBp'],'Visual effect')
 oneOf(v.preset,PRESETS,'Unknown visual effect');int(v.amountBp,0,10000,'Visual effect basis points')
 if(v.preset==='neutral')required(v.amountBp===0,'Neutral effect amount must be zero')
}
function cross(v){int(v,-10000,10000,'Canonical visual crossfader basis points')}
function position(v,shape,label){int(v,shape.start,shape.end-1,label)}
function loop(v,shape){
 if(v===null)return
 required(shape.kind==='video','Only timed video clips can loop');range(v,shape.start,shape.end,'Video loop')
}
function deckState(v,map){
 exact(v,['generation','clip','positionUs','playing','loop','cuesUs','effect'],'Deck state')
 int(v.generation,0,LIMITS.generation,'Deck generation');boolean(v.playing,'Playing flag');effect(v.effect)
 required(Array.isArray(v.cuesUs)&&v.cuesUs.length===4,'Exactly four visual cues')
 if(v.clip===null){
  required(v.positionUs===null&&!v.playing&&v.loop===null&&v.cuesUs.every(x=>x===null)&&v.effect.preset==='neutral','Unloaded deck state')
 }else{
  required(v.generation>0,'Loaded deck generation')
  const shape=clip(v.clip,map);position(v.positionUs,shape,'Deck position');loop(v.loop,shape)
  for(const c of v.cuesUs)if(c!==null)position(c,shape,'Cue position')
 }
 return {...v,cuesUs:[...v.cuesUs]}
}
function clockSample(v){
 if(v===null)return
 exact(v,['contextGeneration','audioContextUs','state'],'Sampled audio clock')
 int(v.contextGeneration,1,LIMITS.generation,'Audio context generation')
 int(v.audioContextUs,0,LIMITS.clockUs,'Sampled audio clock tick')
 oneOf(v.state,['running','suspended','closed'],'Audio context state')
}
function newDeck(generation,clipValue=null,shape=null){
 return {generation,clip:clipValue,positionUs:shape?.start??null,playing:false,loop:null,cuesUs:[null,null,null,null],effect:{preset:'neutral',amountBp:0}}
}
const eventFields={
 select:['deck','generation','clip'],unload:['deck','generation'],
 play:['deck','generation','playing'],seek:['deck','generation','positionUs'],
 cue:['deck','generation','slot','positionUs'],loop:['deck','generation','range'],
 effect:['deck','generation','effect'],cross:['valueBp'],cut:['side'],
 fade:['fromBp','toBp','durationUs'],link:['enabled'],cancel:['reason'],discontinuity:['reason']
}
const baseEvent=['seq','tickUs','epoch','scopeGeneration','actor','provenance','clockSample','kind']
function events(values,state,map,epoch,durationUs,anchor){
 asArray(values,LIMITS.events,'Event count')
 let lastTick=0,scope=0,lastAudio=anchor,pending=null
 const reasons=new Set()
 if(anchor!==null&&anchor.state!=='running')reasons.add('CLOCK_DISCONTINUITY')
 const advance=tick=>{if(pending&&tick>=pending.end){state.crossBp=pending.to;pending=null}}
 for(let i=0;i<values.length;i++){
  const e=values[i]
  required(e&&typeof e==='object'&&!Array.isArray(e)&&typeof e.kind==='string'&&Object.hasOwn(eventFields,e.kind),'Unknown visual event')
  exact(e,[...baseEvent,...eventFields[e.kind]],'Visual event')
  int(e.seq,i+1,i+1,'Contiguous event sequence');int(e.tickUs,lastTick,durationUs,'Monotonic presentation tick')
  required(e.epoch===epoch&&e.actor==='host','Epoch and recorded host label required')
  oneOf(e.provenance,['host-observed','synthetic-fixture'],'Event provenance');clockSample(e.clockSample)
  if(e.clockSample!==null){
   if(lastAudio!==null){
    required(e.clockSample.contextGeneration>=lastAudio.contextGeneration,'Stale audio context observation')
    if(e.clockSample.contextGeneration===lastAudio.contextGeneration){
     required(e.clockSample.audioContextUs>=lastAudio.audioContextUs,'Regressed sampled audio clock')
     required(lastAudio.state!=='closed'||e.clockSample.state==='closed','Closed audio context cannot resume same generation')
     if(e.clockSample.state!==lastAudio.state)reasons.add('CLOCK_DISCONTINUITY')
    }else required(e.kind==='discontinuity'&&e.reason==='context-rollover','Audio context rollover needs discontinuity')
   }
   if(e.clockSample.state!=='running')reasons.add('CLOCK_DISCONTINUITY')
   lastAudio=e.clockSample
  }
  advance(e.tickUs);lastTick=e.tickUs
  const cancelling=e.kind==='cancel'||e.kind==='discontinuity'
  int(e.scopeGeneration,scope+(cancelling?1:0),scope+(cancelling?1:0),'Stale or skipped scope generation')
  if(cancelling)scope++
  if(Object.hasOwn(e,'deck')){
   oneOf(e.deck,decks,'Visual deck');const d=state[e.deck]
   const replacement=e.kind==='select'||e.kind==='unload'
   if(replacement)required(!pending,'Cancel or finish active visual fade before replacing a clip')
   int(e.generation,d.generation+(replacement?1:0),d.generation+(replacement?1:0),'Stale or skipped deck generation')
   int(e.generation,1,LIMITS.generation,'Visual generation cap')
   if(e.kind==='select'){const shape=clip(e.clip,map);state[e.deck]=newDeck(e.generation,e.clip,shape);continue}
   if(e.kind==='unload'){state[e.deck]=newDeck(e.generation);continue}
   required(d.clip!==null,'Visual deck has no selected clip');const shape=clip(d.clip,map)
   switch(e.kind){
    case 'play':boolean(e.playing,'Playing flag');d.playing=e.playing;break
    case 'seek':position(e.positionUs,shape,'Seek position');d.positionUs=e.positionUs;break
    case 'cue':int(e.slot,0,3,'Cue slot');if(e.positionUs!==null)position(e.positionUs,shape,'Cue position');d.cuesUs[e.slot]=e.positionUs;break
    case 'loop':loop(e.range,shape);d.loop=e.range;break
    case 'effect':effect(e.effect);d.effect=e.effect;break
   }
   continue
  }
  switch(e.kind){
   case 'cross':required(!pending,'Unsettled visual fade');cross(e.valueBp);state.crossBp=e.valueBp;break
   case 'cut':required(!pending,'Unsettled visual fade');oneOf(e.side,decks,'Cut side');required(state[e.side].clip!==null,'Cut side has no selected clip');state.crossBp=e.side==='VA'?-10000:10000;break
   case 'fade':
    required(!pending,'Overlapping visual fades');cross(e.fromBp);cross(e.toBp)
    required(e.fromBp===state.crossBp&&e.fromBp!==e.toBp,'Fade starts at committed visual value')
    int(e.durationUs,1,LIMITS.fadeUs,'Fade duration');required(e.tickUs+e.durationUs<=durationUs,'Fade exceeds take')
    pending={end:e.tickUs+e.durationUs,to:e.toBp};break
   case 'link':boolean(e.enabled,'Explicit visual link flag');state.linkAudio=e.enabled;break
   case 'cancel':
    oneOf(e.reason,CANCEL,'Cancel reason');for(const id of decks)state[id].playing=false
    if(pending){reasons.add('INTERRUPTED_FADE');pending=null}break
   case 'discontinuity':
    oneOf(e.reason,DISCONTINUITY,'Discontinuity reason');reasons.add('CLOCK_DISCONTINUITY')
    for(const id of decks)state[id].playing=false
    if(pending){reasons.add('INTERRUPTED_FADE');pending=null}break
  }
 }
 advance(durationUs)
 return reasons
}
function review(value,map,extra=[]){
 const reasons=new Set(extra)
 if(value.status==='incomplete')reasons.add('CAPTURE_INCOMPLETE')
 if(value.audioMaster===null)reasons.add('MASTER_MISSING')
 if(![...map.values()].some(a=>a.kind!=='audio'))reasons.add('VISUAL_SOURCE_MISSING')
 if([...map.values()].some(a=>a.rights==='unknown'))reasons.add('RIGHTS_UNCONFIRMED')
 for(const issue of value.issues)reasons.add(issue)
 return freeze({classification:reasons.size?'INCOMPLETE_REVIEW_ONLY':'STRUCTURALLY_COMPLETE',
  reasons:[...reasons].sort(sortAscii),binding:'DECLARED_BYTES_UNVERIFIED',authority:'none',
  replay:'HELD_LOCAL_RESELECTION',certifiedExport:'HELD',timing:'PRESENTATION_ESTIMATE_ONLY'})
}
function result(value,map,extra=[]){
 value.assets=[...map.values()].sort((a,b)=>sortAscii(a.id,b.id))
 value.issues=issues(value.issues)
 const disposition=review(value,map,extra),canonicalText=canonical(value)
 return freeze({value:freeze(value),review:disposition,canonicalText})
}
export function inspectAsset(input){
 return freeze(asset(strictInput(input)))
}
export function inspectTake(input){
 const value=strictInput(input)
 exact(value,['format','authority','epoch','presentation','assets','audioMaster','initial','events','status','droppedCount','issues','legacyLedgerSha256'],'CinemaDeck take')
 required(value.format===TAKE_FORMAT&&value.authority==='none','Take format or authority')
 required(typeof value.epoch==='string'&&EPOCH.test(value.epoch),'Opaque session epoch')
 exact(value.presentation,['unit','clock','durationUs','fps','audioAnchor'],'Presentation')
 const p=value.presentation
 required(p.unit==='us'&&p.clock==='monotonic-performance','Presentation clock contract')
 duration(p.durationUs);fps(p.fps);clockSample(p.audioAnchor)
 const map=assets(value.assets);master(value.audioMaster,map,p.durationUs);optionalHash(value.legacyLedgerSha256,'Declared legacy exported-byte digest')
 oneOf(value.status,['complete','incomplete'],'Capture status');int(value.droppedCount,0,1_000_000,'Dropped count')
 required(value.status!=='complete'||value.droppedCount===0,'Complete capture cannot have dropped events')
 issues(value.issues)
 exact(value.initial,['VA','VB','crossBp','linkAudio'],'Initial visual state')
 const state={VA:deckState(value.initial.VA,map),VB:deckState(value.initial.VB,map),crossBp:value.initial.crossBp,linkAudio:value.initial.linkAudio}
 cross(state.crossBp);boolean(state.linkAudio,'Initial explicit link flag')
 const reasons=events(value.events,state,map,value.epoch,p.durationUs,p.audioAnchor)
 if(value.droppedCount)reasons.add('DROPPED_EVENTS')
 if(!value.initial.VA.clip&&!value.initial.VB.clip&&!value.events.some(e=>e.kind==='select'))reasons.add('NO_SELECTED_VISUAL')
 return result(value,map,reasons)
}
function planSegments(values,map,durationUs,status){
 asArray(values,LIMITS.segments,'Segment count');let end=0;const reasons=new Set()
 for(const s of values){
  required(s&&typeof s==='object'&&!Array.isArray(s),'Plan segment')
  oneOf(s.kind,['cut','fade','gap'],'Unsupported plan segment')
  const extra=s.kind==='cut'?['clip','effect']:s.kind==='fade'?['from','to']:[]
  exact(s,['kind','startUs','endUs',...extra],'Plan segment')
  int(s.startUs,end,end,'Contiguous half-open segment start')
  int(s.endUs,s.startUs+1,durationUs,'Segment end')
  const span=s.endUs-s.startUs
  if(s.kind==='gap')reasons.add('MISSING_COVERAGE')
  else if(s.kind==='cut'){
   required(clip(s.clip,map).length===span,'Cut source and presentation duration mismatch')
   effect(s.effect)
  }else{
   int(span,1,LIMITS.fadeUs,'Fade segment duration')
   for(const side of ['from','to']){
    exact(s[side],['clip','effect'],'Fade source');required(clip(s[side].clip,map).length===span,'Fade source and presentation duration mismatch');effect(s[side].effect)
   }
  }
  end=s.endUs
 }
 if(end!==durationUs)reasons.add('MISSING_COVERAGE')
 required(status!=='complete'||!reasons.size,'Complete plan requires full explicit non-gap coverage')
 return reasons
}
export function inspectEditPlan(input){
 const value=strictInput(input)
 exact(value,['format','authority','takeSha256','presentation','assets','audioMaster','segments','status','issues'],'CinemaDeck edit plan')
 required(value.format===EDIT_PLAN_FORMAT&&value.authority==='none','Edit plan format or authority')
 hash(value.takeSha256,'Declared canonical take digest')
 exact(value.presentation,['unit','durationUs','fps'],'Plan presentation')
 required(value.presentation.unit==='us','Plan presentation unit');duration(value.presentation.durationUs);fps(value.presentation.fps)
 const map=assets(value.assets);master(value.audioMaster,map,value.presentation.durationUs)
 oneOf(value.status,['complete','incomplete'],'Plan status');issues(value.issues)
 return result(value,map,planSegments(value.segments,map,value.presentation.durationUs,value.status))
}
async function digest(inspected){
 required(globalThis.crypto?.subtle,'WebCrypto digest unavailable')
 const bytes=await crypto.subtle.digest('SHA-256',encoder.encode(inspected.canonicalText))
 return Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('')
}
export const hashTake=input=>digest(inspectTake(input))
export const hashEditPlan=input=>digest(inspectEditPlan(input))
// Compare only declared canonical bytes. A matching digest does not bind
// local media, prove rights, validate a compiler, or authorize execution.
export async function compareTakeDigest(input,expectedSha256){
 hash(expectedSha256,'Expected canonical take digest')
 const sha256=await hashTake(input)
 return freeze({status:sha256===expectedSha256?'DIGEST_MATCH':'HELD_HASH_MISMATCH',sha256,authority:'none'})
}
export async function comparePlanTakeDigest(planInput,takeInput){
 const plan=inspectEditPlan(planInput)
 return compareTakeDigest(takeInput,plan.value.takeSha256)
}
