import test from 'node:test'
import assert from 'node:assert/strict'
import {AUTO_MIX_MODES,AUTO_SYNC_MODES,normalizeAutoMix,describeTransition,handover,validate,DJs,nextBeat} from '../src/agent.js'
import {Mixer,effective} from '../src/audio.js'
import {Console96} from '../src/console.js'
import {TransitionReview} from '../src/transition-review.js'

function booth(bpmA=96,bpmB=96){
 const mix=new Mixer()
 const tracks=new Map([['a',bpmA],['b',bpmB]].map(([id,bpm])=>[id,{id,name:id,rate:48000,bpm,approved:true,length:960000,channels:[new Float32Array(16)]}]))
 mix.load('A',tracks.get('a'));mix.load('B',tracks.get('b'))
 const s=new Console96(mix,tracks,()=>{},()=>{})
 return {mix,s,a:mix.decks.A,b:mix.decks.B,tracks}
}
const opts=(mode,sync='if-in-range')=>({mode,sync})
const finalCross=plan=>plan.filter(c=>c.op==='cross').at(-1)
const near=(a,b,epsilon=1e-9)=>assert.ok(Math.abs(a-b)<epsilon,a+' vs '+b)

test('explicit mode and sync labels are finite and normalize immutably',()=>{
 assert.deepEqual(Object.keys(AUTO_MIX_MODES),['profile','cut','blend-4','blend-8','blend-16'])
 assert.deepEqual(Object.keys(AUTO_SYNC_MODES),['if-in-range','required','off'])
 assert.ok(Object.isFrozen(AUTO_MIX_MODES))
 assert.deepEqual(normalizeAutoMix(),opts('profile'))
 assert.deepEqual(normalizeAutoMix({mode:'cut'}),opts('cut'))
 assert.ok(Object.isFrozen(normalizeAutoMix({sync:'off'})))
 for(const x of [null,[],{}, {mode:'blend-64'}, {mode:'__proto__'}, {sync:'auto'}, {authority:'GRANTED'}, {mode:undefined}, Object.create({mode:'cut'})]) {
  if(x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).length===0)continue
  assert.throws(()=>normalizeAutoMix(x))
 }
})

test('all explicit cut/blend beat durations and directions honor time horizon and command contract',()=>{
 for(const [mode,beats] of [['cut',1],['blend-4',4],['blend-8',8],['blend-16',16]])for(const outgoing of ['A','B']){
   const {mix}=booth(96,96)
   const from=mix.decks[outgoing],to=mix.decks[outgoing==='A'?'B':'A']
   from.playing=true
   for(const dj of DJs){
    const d=describeTransition(from,to,dj,20,opts(mode,'required'))
    const start=d.plan.find(c=>c.op==='play').at
    near(start,nextBeat(from,20)); near(finalCross(d.plan).at-start,beats*60/effective(from))
    assert.equal(d.beats,beats);assert.equal(d.steps,mode==='cut'?1:32)
    assert.equal(finalCross(d.plan).value,to.id==='B'?1:-1)
    assert.equal(d.tempoStatus,'matched');assert.equal(d.pitch,0);assert.equal(d.gridStatus,'estimated')
    assert.ok(d.plan.length<50&&d.plan.every(c=>!validate(c)&&c.at>=20&&c.at<=52&&c.deadline<=80))
   }
 }
})

test('legacy profile keeps cut and 8/4-beat blend defaults, explicit style overrides profile',()=>{
 const {a,b}=booth();a.playing=true
 assert.equal(describeTransition(a,b,DJs[0],0).beats,8)
 assert.equal(describeTransition(a,b,DJs[0],0,undefined,4).beats,4)
 assert.equal(describeTransition(a,b,DJs[1],0).beats,1)
 assert.deepEqual(handover(a,b,DJs[0],0,8),describeTransition(a,b,DJs[0],0).plan)
 assert.equal(describeTransition(a,b,DJs[1],0,opts('blend-16')).beats,16)
 for(const span of [0,17,NaN,Infinity,1.5])assert.throws(()=>handover(a,b,DJs[0],0,span))
})

test('auto-sync uses effective outgoing BPM and respects exact ±16% boundaries',()=>{
 for(const [source,incoming,expected] of [[116,100,16],[84,100,-16],[96,100,-4]]){
  const {a,b}=booth(source,incoming);a.playing=true
  const detail=describeTransition(a,b,DJs[0],0,opts('blend-8','required'))
  assert.equal(detail.tempoStatus,'matched');near(detail.pitch,expected)
  near(detail.plan.find(c=>c.op==='tempo').value,expected)
 }
 const {a,b}=booth(100,100);a.playing=true;a.tempo=10;b.tempo=-5
 near(describeTransition(a,b,DJs[0],0,opts('cut','required')).pitch,10)
 for(const [source,incoming] of [[116.01,100],[83.99,100],[170,96]]){
  const {a,b}=booth(source,incoming)
  const optional=describeTransition(a,b,DJs[0],0,opts('blend-4'))
  assert.equal(optional.tempoStatus,'out-of-range');assert.equal(optional.pitch,null)
  assert.equal(optional.plan.some(c=>c.op==='tempo'),false)
  assert.throws(()=>describeTransition(a,b,DJs[0],0,opts('blend-4','required')),/outside/)
 }
})

test('unknown BPM or grid is labeled, optional/default fallback distinct from beat-timed refusal',()=>{
 const {a,b}=booth(null,96)
 const fallback=describeTransition(a,b,DJs[0],0)
 assert.equal(fallback.gridStatus,'fallback-96');assert.equal(fallback.tempoStatus,'unknown')
 assert.throws(()=>describeTransition(a,b,DJs[0],0,opts('blend-4','off')),/grid unknown/)
 assert.throws(()=>describeTransition(a,b,DJs[0],0,opts('profile','required')),/grid unknown/)
 a.bpm=96;b.bpm=null
 const partial=describeTransition(a,b,DJs[0],0,opts('blend-4'))
 assert.equal(partial.gridStatus,'estimated');assert.equal(partial.tempoStatus,'unknown')
 assert.throws(()=>describeTransition(a,b,DJs[0],0,opts('cut','required')),/BPM is unknown/)
 b.bpm=96;a.position=NaN
 assert.throws(()=>describeTransition(a,b,DJs[0],0,opts('blend-16')),/grid unknown/)
})

test('auto-sync off never edits pitch, slowest supported grid fits 32s plan horizon',()=>{
 const {a,b}=booth(40,80);a.playing=true;a.tempo=-16;b.tempo=4
 const d=describeTransition(a,b,DJs[0],40,opts('blend-16','off'))
 assert.equal(d.tempoStatus,'off');assert.equal(d.pitch,null)
 assert.equal(d.plan.some(c=>c.op==='tempo'),false)
 assert.ok(d.plan.every(c=>c.at<=72&&c.deadline<=100))
})

test('exact review freezes selected modes and never starts a track before explicit host commit',async()=>{
 const {s,mix}=booth(100,100),choice=opts('blend-4','off'),review=new TransitionReview(s)
 mix.ready=true;mix.ctx={currentTime:0,sampleRate:48000}
 const summary=review.propose('B',choice)
 assert.match(summary,/4 beats/);assert.match(summary,/auto-sync off/);assert.match(summary,/No phase or key-lock guarantee/)
 assert.equal(mix.decks.A.playing,false);assert.equal(s.agent.active,null)
 choice.mode='blend-16';choice.sync='required'
 await review.commit(async()=>{})
 assert.equal(mix.decks.A.playing,true)
 assert.ok(s.agent.active)
 const record=s.log.events.find(e=>e.type==='transition-plan')
 assert.deepEqual([record.mode,record.sync,record.beats,record.tempoStatus],['blend-4','off',4,'off'])
 assert.equal(s.log.events.filter(e=>e.status==='granted').length,1)
 await assert.rejects(review.commit(async()=>{}))
})

test('review rejects manual seek/revert, master, tone, kill, preset, revoked consent and mode changes',async()=>{
 const mutations=[
  ({s})=>{s.action('A','seek',.5);s.action('A','seek',0)},
  ({mix})=>{mix.master=.4},
  ({mix})=>{mix.decks.C.mid=-3},
  ({mix})=>{mix.decks.B.killLow=true},
  ({mix})=>{mix.decks.B.fxPreset='echo'},
  ({mix})=>{mix.decks.B.fxAmount=.4},
  ({tracks})=>{tracks.get('a').approved=false}
 ]
 for(const change of mutations){
  const f=booth(),review=new TransitionReview(f.s)
  review.propose('B',opts('blend-8','required'))
  await assert.rejects(review.commit(async()=>change(f)),/Review expired or state changed|approve/i)
  assert.equal(f.s.agent.active,null)
  assert.equal(f.a.playing,false);assert.equal(f.b.playing,false)
 }
 const f=booth(),r=new TransitionReview(f.s)
 r.propose('B',opts('cut','off'))
 await assert.rejects(r.commit(async()=>{r.propose('A',opts('blend-16','off'))}),/Review expired or state changed/)
 assert.equal(f.s.agent.active,null);assert.equal(f.a.playing,false)
})

test('review exposes unsupported optional sync; required mode refusal leaves no playback/grant',async()=>{
 const {s,a,b}=booth(170,96),r=new TransitionReview(s)
 assert.match(r.propose('B',opts('blend-4')),/outside ±16%/)
 assert.throws(()=>r.propose('B',opts('blend-4','required')),/outside/)
 assert.equal(r.pending,null);assert.equal(s.agent.active,null)
 assert.equal(a.playing,false);assert.equal(b.playing,false)
 await assert.rejects(r.commit(async()=>{}))
})

test('bounded explicit sync-off plan does not transfer authority on malformed or out-of-scope request',()=>{
 const {s,a,b,mix}=booth()
 for(const invalid of [opts('blend-64'),opts('blend-8','force')]){
  assert.throws(()=>s.run('B',s.dj,8,true,invalid))
  assert.equal(s.agent.active,null);assert.equal(a.playing,false);assert.equal(b.playing,false)
 }
 mix.decks.D.owner='guest'
 assert.throws(()=>s.run('B',s.dj,8,true,opts('cut','off')),/all four decks/)
 assert.equal(s.agent.active,null);assert.equal(a.playing,false);assert.equal(mix.decks.D.owner,'guest')
})
