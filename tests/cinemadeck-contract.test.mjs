import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {Ledger} from '../src/session.js'
import {TAKE_FORMAT,ASSET_FORMAT,EDIT_PLAN_FORMAT,LIMITS,inspectAsset,inspectTake,inspectEditPlan,hashTake,hashEditPlan,compareTakeDigest,comparePlanTakeDigest} from '../src/cinemadeck/contracts.js'

// Descriptors are fictional contract fixtures. Digests identify fixture labels,
// not actual decoded/selected media; no recording or external media is read.
const sha=s=>createHash('sha256').update(s).digest('hex')
const json=v=>JSON.stringify(v),clone=v=>structuredClone(v)
const fx={preset:'neutral',amountBp:0}
const fps={numerator:30,denominator:1}
const clip=(assetId,startUs=0,endUs=30_000_000)=>({assetId,source:{startUs,endUs},stillDurationUs:null})
const still=(assetId,stillDurationUs)=>({assetId,source:null,stillDurationUs})
const asset=(id,kind='video',patch={})=>({
 format:ASSET_FORMAT,id,kind,sha256:sha('fictional contract '+id),sizeBytes:8192,
 mime:kind==='video'?'video/mp4':kind==='image'?'image/png':'audio/wav',
 durationUs:kind==='image'?null:60_000_000,widthPx:kind==='audio'?null:1280,
 heightPx:kind==='audio'?null:720,rights:'synthetic-original',...patch
})
const blank=()=>({generation:0,clip:null,positionUs:null,playing:false,loop:null,cuesUs:[null,null,null,null],effect:clone(fx)})
const deck=(ref)=>({generation:1,clip:ref,positionUs:ref.source?.startUs??0,playing:false,loop:null,cuesUs:[null,null,null,null],effect:clone(fx)})
const sample=(audioContextUs=0,contextGeneration=1,state='running')=>({contextGeneration,audioContextUs,state})
const event=(seq,tickUs,kind,patch={})=>({seq,tickUs,epoch:'epoch-fixture',scopeGeneration:0,actor:'host',
 provenance:'synthetic-fixture',clockSample:null,kind,...patch})
function take(){
 return {format:TAKE_FORMAT,authority:'none',epoch:'epoch-fixture',
  presentation:{unit:'us',clock:'monotonic-performance',durationUs:30_000_000,fps:clone(fps),audioAnchor:sample()},
  assets:[asset('asset-b'),asset('asset-master','audio'),asset('asset-a'),asset('asset-still','image')],
  audioMaster:{assetId:'asset-master',source:{startUs:0,endUs:30_000_000}},
  initial:{VA:deck(clip('asset-a')),VB:blank(),crossBp:-10000,linkAudio:false},
  events:[
   event(1,0,'select',{deck:'VB',generation:1,clip:clip('asset-b')}),
   event(2,0,'play',{deck:'VA',generation:1,playing:true,clockSample:sample()}),
   event(3,1_000_000,'cue',{deck:'VA',generation:1,slot:0,positionUs:2_000_000}),
   event(4,2_000_000,'loop',{deck:'VA',generation:1,range:{startUs:0,endUs:4_000_000}}),
   event(5,3_000_000,'play',{deck:'VB',generation:1,playing:true,clockSample:sample(3_000_000)}),
   event(6,4_000_000,'fade',{fromBp:-10000,toBp:10000,durationUs:2_000_000}),
   event(7,6_000_000,'cut',{side:'VB'}),
   event(8,7_000_000,'seek',{deck:'VB',generation:1,positionUs:9_000_000}),
   event(9,8_000_000,'effect',{deck:'VB',generation:1,effect:{preset:'monochrome',amountBp:5000}}),
   event(10,8_000_000,'link',{enabled:true}),
   event(11,9_000_000,'select',{deck:'VA',generation:2,clip:still('asset-still',5_000_000)}),
   event(12,10_000_000,'cut',{side:'VA'}),
   event(13,11_000_000,'unload',{deck:'VB',generation:2}),
   event(14,30_000_000,'cancel',{scopeGeneration:1,reason:'host-stop'})
  ],status:'complete',droppedCount:0,issues:[],legacyLedgerSha256:sha('exact legacy fixture bytes') }
}
const edit=()=>({format:EDIT_PLAN_FORMAT,authority:'none',takeSha256:sha('fictional take bytes'),
 presentation:{unit:'us',durationUs:30_000_000,fps:clone(fps)},assets:[asset('asset-a'),asset('asset-b'),asset('asset-master','audio'),asset('asset-still','image')],
 audioMaster:{assetId:'asset-master',source:{startUs:0,endUs:30_000_000}},
 segments:[
  {kind:'cut',startUs:0,endUs:10_000_000,clip:clip('asset-a',0,10_000_000),effect:clone(fx)},
  {kind:'fade',startUs:10_000_000,endUs:12_000_000,from:{clip:clip('asset-a',10_000_000,12_000_000),effect:clone(fx)},
   to:{clip:clip('asset-b',0,2_000_000),effect:clone(fx)}},
  {kind:'cut',startUs:12_000_000,endUs:25_000_000,clip:clip('asset-b',2_000_000,15_000_000),effect:clone(fx)},
  {kind:'cut',startUs:25_000_000,endUs:30_000_000,clip:still('asset-still',5_000_000),effect:clone(fx)}
 ],status:'complete',issues:[]})
const refusal=(fn,raw,pattern)=>assert.throws(()=>fn(typeof raw==='string'||raw instanceof Uint8Array?raw:json(raw)),pattern)
function changed(factory,fn){const v=factory();fn(v);return v}
function reverseKeys(x){
 if(Array.isArray(x))return x.map(reverseKeys)
 if(x!==null&&typeof x==='object')return Object.fromEntries(Object.keys(x).reverse().map(key=>[key,reverseKeys(x[key])]))
 return x
}
// Independent deterministic serialization oracle: enumerate pre-sorted pairs
// using a replacer, never rely on the production canonical serializer.
const oracle=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?
 Object.fromEntries(Object.entries(v).sort(([a],[b])=>a<b?-1:a>b?1:0)):v)
test('fictional asset types and exact declared media metadata, never verified byte identity',()=>{
 for(const k of ['video','image','audio']){
  const a=asset('asset-fixture',k);assert.deepEqual(inspectAsset(json(a)),a);assert.ok(Object.isFrozen(inspectAsset(json(a))))
 }
 for(const patch of [{format:'asset/2'},{id:'C:/private'},{id:'asset-good/file'},{sha256:'a'.repeat(63)},{sha256:'A'.repeat(64)},{sizeBytes:0},
  {sizeBytes:LIMITS.videoBytes+1},{widthPx:1920,heightPx:1920},{durationUs:0},{durationUs:LIMITS.mediaUs+1},{mime:'text/html'},{rights:'granted'},
  {url:'https://example.invalid/file'},{path:'D:/private/file'},{name:'private filename'},{authority:'execute'}])
  refusal(inspectAsset,{...asset('asset-a'),...patch})
 refusal(inspectAsset,{...asset('asset-a','image'),durationUs:1})
 refusal(inspectAsset,{...asset('asset-a','audio'),widthPx:1})
 assert.equal(inspectAsset(json(asset('asset-edge','video',{sizeBytes:LIMITS.videoBytes,durationUs:LIMITS.mediaUs,widthPx:1080,heightPx:1920}))).widthPx,1080)
})
test('strict JSON rejects duplicate escaped keys, reserved names, BOM, UTF-8 and numeric syntax/overflow',()=>{
 const raw=json(take())
 for(const bad of [
  raw.replace('"authority":"none"','"authority":"none","authority":"none"'),
  raw.replace('"authority":"none"','"authority":"none","\\u0061uthority":"none"'),
  raw.replace('"authority":"none"','"authority":"none","__proto__":{}'),
  raw.replace('"authority":"none"','"authority":"none","\\u005f_proto__":{}'),
  raw.replace('"authority":"none"','"authority":"none","constructor":{}'),
  raw.replace('"authority":"none"','"authority":"none","prototype":{}'),
  '\uFEFF'+raw, raw+'{}', raw.slice(0,-1), raw.replace('"seq":1,','"seq":1.0,'),
  raw.replace('"seq":1,','"seq":1e0,'),raw.replace('"tickUs":0,','"tickUs":-0,'),
  raw.replace('"seq":1,','"seq":9007199254740993,'),raw.replace('"seq":1,','"seq":1e999,'),
  raw.replace('"seq":1,','"seq":null,'),raw.replace('"seq":1,','"seq":NaN,')
 ])refusal(inspectTake,bad)
 refusal(inspectTake,new Uint8Array([0xc0,0xaf]))
 refusal(inspectTake,new Uint8Array([0xef,0xbb,0xbf,...new TextEncoder().encode(raw)]))
 const utf8=new TextEncoder().encode(raw)
 assert.equal(inspectTake(utf8).canonicalText,inspectTake(raw).canonicalText)
 assert.throws(()=>inspectTake({format:TAKE_FORMAT}),/UTF-8/)
})
test('bounded input, depth, strings, arrays and nodes; cap edge canonical equivalence',()=>{
 const raw=json(take()),padding=' '.repeat(LIMITS.jsonBytes-raw.length)
 assert.equal(inspectTake(raw+padding).canonicalText,inspectTake(raw).canonicalText)
 refusal(inspectTake,raw+padding+' ',/byte limit/)
 refusal(inspectTake,new Uint8Array(LIMITS.jsonBytes+1),/byte limit/)
 refusal(inspectTake,'['.repeat(LIMITS.depth+2)+'null'+']'.repeat(LIMITS.depth+2),/depth limit/)
 refusal(inspectTake,'{"'+('x'.repeat(129))+'":0}',/string limit/)
 refusal(inspectTake,json(Array(LIMITS.array+1).fill(0)),/array limit/)
 refusal(inspectTake,json(Array.from({length:LIMITS.array},()=>Array(30).fill(0))),/node limit/)
 refusal(inspectTake,json(Object.fromEntries(Array.from({length:LIMITS.fields+1},(_,i)=>['x'+i,0]))),/field limit/)
})
test('take canonical semantic digest independent oracle, immutable data and no replay authority',async()=>{
 const v=take(),a=inspectTake(json(v)),b=reverseKeys(v)
 b.assets.reverse()
 assert.equal(a.review.classification,'STRUCTURALLY_COMPLETE')
 assert.equal(a.review.authority,'none');assert.equal(a.review.binding,'DECLARED_BYTES_UNVERIFIED')
 assert.equal(a.review.replay,'HELD_LOCAL_RESELECTION');assert.equal(a.review.certifiedExport,'HELD')
 assert.equal(a.canonicalText,inspectTake(json(b)).canonicalText)
 const oracleValue={...clone(v),assets:[...v.assets].sort((x,y)=>x.id<y.id?-1:1)}
 assert.equal(a.canonicalText,oracle(oracleValue))
 const digest=sha(oracle(oracleValue));assert.equal(await hashTake(json(v)),digest)
 assert.equal(await hashTake(json(b)),digest)
 const changedTake=changed(take,t=>t.events[7].positionUs+=1)
 assert.notEqual(await hashTake(json(changedTake)),digest)
 assert.deepEqual(await compareTakeDigest(json(v),digest),{status:'DIGEST_MATCH',sha256:digest,authority:'none'})
 assert.equal((await compareTakeDigest(json(changedTake),digest)).status,'HELD_HASH_MISMATCH')
 await assert.rejects(()=>compareTakeDigest(json(v),'not-a-hash'))
 assert.ok(Object.isFrozen(a.value.events[0]));assert.ok(Object.isFrozen(a.value.initial.VA.cuesUs))
 assert.throws(()=>{a.value.events[0].tickUs=5},TypeError)
 assert.deepEqual(a.value.initial.VA.cuesUs,[null,null,null,null]) // validator never replays onto captured state
})
test('unknown keys, authorizing labels, invalid epoch/fps and timebase refuse',()=>{
 const mutations=[
  t=>t.format='backspin96.cinemadeck.take/2',t=>t.authority='execute',
  t=>t.epoch='epoch/secret',t=>t.presentation.unit='ms',t=>t.presentation.clock='sample-accurate',
  t=>t.presentation.durationUs=0,t=>t.presentation.durationUs=LIMITS.takeUs+1,
  t=>t.presentation.fps={numerator:30000,denominator:1000},
  t=>t.presentation.audioAnchor.contextGeneration=0,t=>t.presentation.audioAnchor.audioContextUs=-1,
  t=>t.legacyLedgerSha256='bad-digest',t=>t.legacyLedgerSha256='https://example.invalid',
  t=>t.command='launch',t=>t.initial.VA.path='D:/private',t=>t.events[0].url='https://example.invalid',
  t=>t.events[0].actor='agent',t=>t.events[0].provenance='commons',t=>t.events[0].epoch='epoch-other',
  t=>t.events[0].kind='exec',t=>t.events[1].kind=['play'],t=>delete t.events[0].clockSample,t=>t.events[0].seq=0,
  t=>t.events[1].seq=1,t=>t.events[1].seq=3,t=>t.events[2].tickUs=-1,
  t=>t.events[3].tickUs=0,t=>t.events.at(-1).tickUs=t.presentation.durationUs+1
 ]
 for(const change of mutations)refusal(inspectTake,changed(take,change))
})
test('aggregate and duplicate assets, unresolved refs and reversed ranges refused',()=>{
 for(const change of [
  t=>t.assets.push(clone(t.assets[0])),
  t=>t.assets.push({...t.assets[0],id:'asset-other'}),
  t=>t.assets.push(asset('asset-extraaudio','audio')),
  t=>t.assets=Array.from({length:10},(_,i)=>asset('asset-'+i)),
  t=>{t.assets=[...Array.from({length:4},(_,i)=>asset('asset-'+i,'video',{sizeBytes:LIMITS.videoBytes})),asset('asset-master','audio',{sizeBytes:1})]},
  t=>t.audioMaster.assetId='asset-a',t=>t.audioMaster.assetId='asset-missing',
  t=>t.audioMaster.source.endUs=0,t=>t.audioMaster.source.endUs=60_000_001,
  t=>t.audioMaster.source.endUs=29_999_999,t=>t.initial.VA.clip.assetId='asset-missing',
  t=>t.initial.VA.clip.assetId='asset-master',t=>t.initial.VA.clip.source.endUs=0,
  t=>t.initial.VA.clip.source.startUs=-1,t=>t.initial.VA.clip.source.endUs=60_000_001,
  t=>t.initial.VA.clip.stillDurationUs=5,t=>t.events[10].clip.source={startUs:0,endUs:1},
 ])refusal(inspectTake,changed(take,change))
})
test('deck and scope generation, loaded state, cues, loop and fade overlap exact refusals',()=>{
 for(const change of [
  t=>t.initial.VA.generation=0,t=>t.initial.VB.playing=true,t=>t.initial.VA.positionUs=30_000_000,
  t=>t.initial.VA.cuesUs=[null],t=>t.initial.VA.cuesUs[0]=30_000_000,
  t=>t.initial.VA.loop={startUs:0,endUs:31_000_000},t=>t.initial.VA.effect.amountBp=1,
  t=>t.initial.crossBp=-10001,t=>t.initial.linkAudio=1,t=>t.events[0].generation=2,
  t=>t.events[7].generation=0,t=>t.events[10].generation=1,t=>t.events[11].scopeGeneration=1,
  t=>t.events[12].deck='C',t=>t.events[12].generation=1,t=>t.events[13].scopeGeneration=0,
  t=>t.events[2].slot=4,t=>t.events[2].positionUs=30_000_000,t=>t.events[3].range.endUs=0,
  t=>t.events[3].range.endUs=31_000_000,t=>t.events[7].positionUs=30_000_000,
  t=>t.events[8].effect.preset='javascript:fetch',t=>t.events[8].effect.amountBp=10001,
  t=>t.events[5].fromBp=0,t=>t.events[5].toBp=10001,t=>t.events[5].durationUs=5_000_001,
  t=>t.events[6].tickUs=5_999_999,t=>t.events[6].side='C',t=>t.events[9].enabled=1,
  t=>t.events[13].reason='execute'
 ])refusal(inspectTake,changed(take,change))
 const v=take();v.events=[event(1,0,'cut',{side:'VB'})];refusal(inspectTake,v,/no selected clip/)
 const image=take();image.initial.VA=deck(still('asset-still',10_000_000));image.events=[event(1,1,'loop',{deck:'VA',generation:1,range:{startUs:0,endUs:3}})];refusal(inspectTake,image,/timed video/)
})
test('sample clock generations and discontinuities never confer timing lock or replay',()=>{
 const v=take()
 v.events[4].clockSample=sample(1,2);refusal(inspectTake,v,/rollover/)
 v.events[4].clockSample=sample(-1);refusal(inspectTake,v)
 const backwards=take();backwards.events[1].clockSample=sample(500);backwards.events[4].clockSample=sample(499);refusal(inspectTake,backwards,/Regressed/)
 const valid=take();valid.events=[event(1,100,'discontinuity',{scopeGeneration:1,reason:'context-rollover',clockSample:sample(0,2)})]
 const observed=inspectTake(json(valid))
 assert.equal(observed.review.classification,'INCOMPLETE_REVIEW_ONLY');assert.ok(observed.review.reasons.includes('CLOCK_DISCONTINUITY'))
 assert.equal(observed.review.timing,'PRESENTATION_ESTIMATE_ONLY')
 const stale=clone(valid);stale.events.push(event(2,200,'link',{scopeGeneration:1,enabled:false,clockSample:sample(0,1)}));refusal(inspectTake,stale,/Stale audio/)
 const suspended=take();suspended.events[1].clockSample=sample(0,1,'suspended');assert.ok(inspectTake(json(suspended)).review.reasons.includes('CLOCK_DISCONTINUITY'))
 const closed=take();closed.events[1].clockSample=sample(0,1,'closed');refusal(inspectTake,closed,/Closed audio context/)
 const oldScope=clone(valid);oldScope.events.push(event(2,200,'link',{enabled:false}));refusal(inspectTake,oldScope,/scope generation/)
 const replaceDuringFade=take();replaceDuringFade.events=replaceDuringFade.events.slice(0,6);replaceDuringFade.events.push(event(7,5_000_000,'unload',{deck:'VA',generation:2}));refusal(inspectTake,replaceDuringFade,/active visual fade/)
 const interrupted=take();interrupted.events=interrupted.events.slice(0,6);interrupted.events.push(event(7,5_000_000,'cancel',{scopeGeneration:1,reason:'escape'}))
 assert.ok(inspectTake(json(interrupted)).review.reasons.includes('INTERRUPTED_FADE'))
})
test('well formed incomplete, rights, source/anchor and dropped records review-only; contradictions refuse',()=>{
 const v=take();v.status='incomplete';v.droppedCount=2;v.issues=['HASH_MISMATCH','CAP_REACHED']
 const r=inspectTake(json(v));assert.equal(r.review.classification,'INCOMPLETE_REVIEW_ONLY')
 for(const code of ['CAPTURE_INCOMPLETE','DROPPED_EVENTS','HASH_MISMATCH','CAP_REACHED'])assert.ok(r.review.reasons.includes(code))
 assert.deepEqual(r.value.issues,['CAP_REACHED','HASH_MISMATCH']);assert.equal(r.review.certifiedExport,'HELD')
 const reversed=clone(v);reversed.issues.reverse();assert.equal(inspectTake(json(reversed)).canonicalText,r.canonicalText)
 const unknown=take();unknown.assets[0].rights='unknown';unknown.audioMaster=null
 assert.deepEqual(inspectTake(json(unknown)).review.reasons,['MASTER_MISSING','RIGHTS_UNCONFIRMED'])
 const noVisual=take();noVisual.assets=[asset('asset-master','audio')];noVisual.events=[];noVisual.initial.VA=blank();noVisual.initial.VB=blank()
 assert.ok(inspectTake(json(noVisual)).review.reasons.includes('VISUAL_SOURCE_MISSING'))
 for(const change of [t=>t.droppedCount=1,t=>t.droppedCount=-1,t=>t.issues=['execute'],t=>t.issues=['HASH_MISMATCH','HASH_MISMATCH']])refusal(inspectTake,changed(take,change))
})
test('2048 ordered same-tick event cap and 180s safe boundary; overflow, duplicate and over-cap refused',()=>{
 const v=take();v.events=Array.from({length:LIMITS.events},(_,i)=>event(i+1,0,'cross',{valueBp:i%2?-10000:10000}))
 const result=inspectTake(json(v));assert.equal(result.value.events.length,LIMITS.events)
 assert.ok(new TextEncoder().encode(result.canonicalText).byteLength< LIMITS.jsonBytes)
 refusal(inspectTake,changed(()=>v,t=>t.events.push(event(LIMITS.events+1,0,'link',{enabled:false}))))
 const edge=take();edge.presentation.durationUs=LIMITS.takeUs;edge.assets.find(x=>x.kind==='audio').durationUs=LIMITS.takeUs;edge.audioMaster.source.endUs=LIMITS.takeUs;edge.events.at(-1).tickUs=LIMITS.takeUs
 assert.equal(inspectTake(json(edge)).value.presentation.durationUs,LIMITS.takeUs)
})
test('edit plan half-open cut/fade/still mapping, exact duration, canonical and declared take digest comparison',async()=>{
 const e=edit(),t=take();e.takeSha256=await hashTake(json(t))
 const parsed=inspectEditPlan(json(e));assert.equal(parsed.review.classification,'STRUCTURALLY_COMPLETE');assert.equal(parsed.review.certifiedExport,'HELD')
 const reorder=reverseKeys(e);reorder.assets.reverse()
 const oracleValue={...clone(e),assets:[...e.assets].sort((x,y)=>x.id<y.id?-1:1)}
 assert.equal(parsed.canonicalText,oracle(oracleValue));assert.equal(await hashEditPlan(json(reorder)),sha(oracle(oracleValue)))
 assert.equal((await comparePlanTakeDigest(json(e),json(t))).status,'DIGEST_MATCH')
 t.events[7].positionUs+=1
 assert.equal((await comparePlanTakeDigest(json(e),json(t))).status,'HELD_HASH_MISMATCH')
})
test('edit plan coverage, spans, provenance fields and execution refusal',()=>{
 for(const change of [
  e=>e.format='edit-plan/2',e=>e.authority='render',e=>e.takeSha256='bad',e=>e.presentation.durationUs=0,
  e=>e.segments[0].startUs=1,e=>e.segments[0].endUs=0,e=>e.segments[0].clip.source.endUs=1,
  e=>e.segments[1].startUs=9_999_999,e=>e.segments[1].endUs=16_000_000,
  e=>e.segments[1].from.clip.source.endUs=11_000_000,e=>e.segments[1].to.clip.assetId='asset-master',
  e=>e.segments[3].clip.stillDurationUs=1,e=>e.segments.pop(),e=>e.segments[0]={kind:'gap',startUs:0,endUs:10_000_000},
  e=>e.segments[0].kind='ffmpeg',e=>e.segments[0].args=['-i','secret'],e=>e.segments[0].url='https://example.invalid',
  e=>e.segments[0].clip.path='D:/private',e=>e.audioMaster.assetId='asset-missing'
 ])refusal(inspectEditPlan,changed(edit,change))
 const incomplete=edit();incomplete.status='incomplete';incomplete.segments.pop();incomplete.issues=['MISSING_COVERAGE']
 assert.ok(inspectEditPlan(json(incomplete)).review.reasons.includes('MISSING_COVERAGE'))
 const gap=edit();gap.status='incomplete';gap.segments[0]={kind:'gap',startUs:0,endUs:10_000_000}
 assert.equal(inspectEditPlan(json(gap)).review.classification,'INCOMPLETE_REVIEW_ONLY')
})
test('legacy exact setledger96/1 JSON bytes and original source blobs remain unchanged',()=>{
 const ledger=new Ledger();ledger.date='2027-01-02T00:00:00.000Z';ledger.dropped=1000
 ledger.events=[{ms:17,type:'command',id:'A',op:'play',value:true,actor:'host',owner:'host',time:1,frame:0,track:'demo-A'}]
 const mix={ctx:{sampleRate:48000},decks:{A:{owner:'host'},B:{owner:'guest'},C:{owner:'host'},D:{owner:'agent'}}}
 const tracks=new Map([['demo-A',{id:'demo-A',name:'Synthetic label',artist:'Fixture',genre:'',key:'-',bpm:120,duration:2,approved:true}],['local-x',{id:'local-x',name:'Private fixture label',localRef:'opaque',bpm:null,duration:3,approved:false}]])
 const exported=JSON.stringify(ledger.export(mix,tracks,{hamster:false}))
 const expected='{"format":"setledger96/1","version":"2.0.0-rc.5","started":"2027-01-02T00:00:00.000Z","sampleRate":48000,"configuration":{"hamster":false},"ownership":{"A":"host","B":"guest","C":"host","D":"agent"},"tracks":[{"id":"demo-A","name":"Synthetic label","artist":"Fixture","genre":"","key":"-","bpm":120,"duration":2,"approved":true},{"id":"local-x","name":"Local cut","bpm":null,"duration":3,"approved":false}],"dropped":1000,"events":[{"ms":17,"type":"command","id":"A","op":"play","value":true,"actor":"host","owner":"host","time":1,"frame":0,"track":"demo-A"}]}'
 assert.equal(exported,expected);assert.equal(sha(exported),sha(expected))
 assert.deepEqual(Object.keys(JSON.parse(exported)),['format','version','started','sampleRate','configuration','ownership','tracks','dropped','events'])
 for(const [file,blob]of [['../src/session.js','fe72667d068984320ed473b1d7305e497a828c7c'],['../contracts/backspin96.d.ts','6006167497ebc87dc835ae371400688ff0df10fe']]){
  const raw=readFileSync(new URL(file,import.meta.url));assert.equal(createHash('sha1').update(Buffer.concat([Buffer.from('blob '+raw.length+'\0'),raw])).digest('hex'),blob)
 }
 const v=take();v.legacyLedgerSha256=sha(exported);assert.equal(inspectTake(json(v)).value.legacyLedgerSha256,sha(expected))
 assert.equal(JSON.stringify(ledger.export(mix,tracks,{hamster:false})),expected)
})
