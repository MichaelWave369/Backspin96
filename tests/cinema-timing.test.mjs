import test from 'node:test'
import assert from 'node:assert/strict'
import {TimingWitness,quantize,sampleStatus,createTimingReader,TIMING_LIMITS} from '../src/cinemadeck/timing.js'

const base=Object.freeze({deck:'A',tickUs:0,contextGeneration:1,contextStateRevision:0,scope:1,token:2,permitted:true,state:'running',
 audioUs:2_000_000,reportUs:2_000_000,position:48000,sampleRate:48000,length:4800000,bpm:120,grid:0,pitch:0,
 cueFrame:192000,confidence:.9,manual:false,loop:false,playing:true,reportPlaying:true})
function sample(t,patch={}){
 const audioUs=base.audioUs+t,reportUs=audioUs-(t%20000)
 return {...base,tickUs:t,audioUs,reportUs,position:base.position+(reportUs-base.reportUs)*.048,...patch}
}
function stable(clock=new TimingWitness()){
 for(let t=0;t<=120000;t+=20000)assert.equal(clock.observe(sample(t)),null)
 assert.equal(clock.ready,true)
 return clock
}
test('integer nominal beat/bar/cue targets use source frames, pitch, lead and horizon without fallback',()=>{
 const b=quantize(base,'beat','VA'),bar=quantize(base,'bar','VB'),cue=quantize(base,'cue','VA')
 assert.deepEqual([b.targetFrame,b.targetTickUs,b.targetAudioUs],[96000,1000000,3000000])
 assert.equal(bar.targetFrame,96000)
 assert.equal(cue.targetFrame,192000);assert.equal(cue.targetTickUs,3000000)
 assert.equal(quantize({...base,cueFrame:48001},'cue','VA'),null)
 const faster=quantize({...base,pitch:16},'beat','VA')
 assert.equal(faster.targetFrame,96000);assert.equal(faster.targetTickUs,Math.ceil(1e6/1.16))
 assert.equal(quantize({...base,bpm:null},'beat','VA'),null)
 assert.equal(quantize({...base,confidence:.1},'beat','VA'),null)
 assert.ok(quantize({...base,confidence:0,manual:true},'beat','VA'))
 assert.equal(quantize({...base,loop:true},'beat','VA'),null)
 assert.equal(quantize({...base,cueFrame:base.length-1},'cue','VA'),null)
 assert.equal(quantize(base,'unknown','VA'),null)
 assert.equal(quantize(base,'beat','audio'),null)
})
test('read-only numeric adapter, context rollover and no token/private track identity exposure',()=>{
 const track=Object.freeze({rate:48000,length:4800000,name:'private',id:'private'})
 const deck=Object.freeze({track,token:2,owner:'host',position:48000,bpm:120,grid:0,tempo:0,manual:false,confidence:.9,cues:Object.freeze([192000]),loop:null,playing:true,reportPlaying:true,reportAt:2})
 const s={human:'host',transitionRevision:1,m:null}
 const m={ctx:{currentTime:2,state:'running'},decks:Object.freeze({A:deck})}
 const read=createTimingReader(s,m),snap=read('A',0,0)
 assert.equal(sampleStatus(snap),'VALID')
 assert.equal(snap.contextGeneration,1)
 assert.ok(!JSON.stringify(snap).includes('private'))
 assert.equal(read('A',0,20).contextGeneration,1)
 m.ctx=Object.assign(new EventTarget(),{currentTime:2,state:'running'});assert.equal(read('A',0,40).contextGeneration,2)
 m.ctx.dispatchEvent(new Event('statechange'));assert.equal(read('A',0,50).contextStateRevision,1)
 s.agent={active:{}};assert.equal(sampleStatus(read('A',0,60)),'LOCAL_HOST_REQUIRED')
 s.agent=null;m.ctx.state='suspended';assert.equal(sampleStatus(read('A',0,80)),'AUDIO_CLOCK_NOT_RUNNING')
})
test('proposal never applies until explicit exact arm; one due and exact completion only',()=>{
 const w=stable(),p=w.propose('beat','VB')
 assert.ok(p)
 for(let t=140000;t<=p.targetTickUs+120000;t+=20000)assert.equal(w.observe(sample(t)),null)
 assert.equal(w.plan,null)
 const w2=stable(),p2=w2.propose('beat','VB')
 assert.equal(w2.arm(p2.request,125000),true)
 let due
 for(let t=140000;t<=p2.targetTickUs;t+=20000){const v=w2.observe(sample(t));if(v){assert.equal(due,undefined);due=v}}
 assert.ok(due);assert.equal(due.observedTickUs,p2.targetTickUs)
 assert.equal(w2.complete({...due},due.observedTickUs,true),false)
 assert.equal(w2.complete(due,due.observedTickUs+1700,true),true)
 assert.equal(w2.receipt.deviationUs,1700);assert.deepEqual(w2.receipt.submissionDeviationRangeUs,[0,1700]);assert.equal(w2.receipt.observedWindowStartUs,p2.targetTickUs-20000)
 assert.equal(w2.complete(due,due.observedTickUs+2000,true),false)
 assert.equal(w2.observe(sample(p2.targetTickUs+40000)),null)
})
test('refuse repeated proposal and repeated arm; stale arm and explicit cancel do not apply',()=>{
 for(const kind of ['repeat-propose','repeat-arm','old-arm','cancel']){
  const w=stable(),p=w.propose('beat','VB')
  if(kind==='repeat-propose'){assert.equal(w.propose('bar','VA'),null)}
  if(kind==='repeat-arm'){assert.ok(w.arm(p.request,125000));assert.equal(w.arm(p.request,126000),false)}
  if(kind==='old-arm')assert.equal(w.arm(p.request+1,126000),false)
  if(kind==='cancel'){assert.ok(w.arm(p.request,125000));assert.ok(w.cancel())}
  assert.equal(w.plan,null)
  for(let t=140000;t<=p.targetTickUs+20000;t+=20000)assert.equal(w.observe(sample(t)),null)
 }
})
test('BPM/grid/pitch, replacement, context and scope changes, pause, loop, stale/seek reports cancel and require settling',()=>{
 const mutations=[
  {bpm:121},{grid:1},{pitch:1},{token:3},{contextGeneration:2},{contextStateRevision:1},{scope:2},{playing:false},
  {reportPlaying:false},{state:'suspended'},{loop:true},{reportUs:2000000},{position:70000},
  {permitted:false},{cueFrame:190000},{confidence:.5},{manual:true}
 ]
 for(const mutation of mutations){
  const w=stable(),p=w.propose('beat','VB');assert.ok(w.arm(p.request,125000))
  assert.equal(w.observe(sample(140000,mutation)),null,JSON.stringify(mutation))
  assert.equal(w.plan,null,JSON.stringify(mutation));assert.equal(w.ready,false)
  assert.equal(w.arm(p.request,141000),false)
 }
})
test('skipped frames may yield measured deviation; long stall and drift refuse, never catch up',()=>{
 const w=stable(),p=w.propose('beat','VB');assert.ok(w.arm(p.request,125000))
 for(let t=140000;t<p.targetTickUs;t+=20000)assert.equal(w.observe(sample(t)),null)
 const due=w.observe(sample(p.targetTickUs+40000))
 assert.ok(due);assert.equal(due.observedTickUs-p.targetTickUs,40000);assert.equal(due.maxTickGapUs,60000)
 assert.equal(w.complete(due,due.observedTickUs+2000,true),true)
 assert.equal(w.receipt.deviationUs,42000)
 const stalled=stable(),p2=stalled.propose('beat','VB');assert.ok(stalled.arm(p2.request,125000))
 assert.equal(stalled.observe(sample(230000)),null);assert.equal(stalled.code,'PRESENTATION_STALL')
 assert.equal(stalled.plan,null)
 const drift=stable(),p3=drift.propose('beat','VB');assert.ok(drift.arm(p3.request,125000))
 assert.equal(drift.observe(sample(140000,{audioUs:base.audioUs+190000,reportUs:base.audioUs+140000})),null)
 assert.equal(drift.code,'CLOCK_DRIFT');assert.equal(drift.plan,null)
})
test('late display submission is recorded as unqualified and false drawing has no application',()=>{
 for(const drawn of [true,false]){
  const w=stable(),p=w.propose('beat','VB');assert.ok(w.arm(p.request,125000))
  let due
  for(let t=140000;t<=p.targetTickUs;t+=20000)due=w.observe(sample(t))
  assert.ok(due);assert.ok(w.complete(due,due.observedTickUs+TIMING_LIMITS.lateUs+1,drawn))
  assert.equal(w.receipt.classification,drawn?'APPLIED_LATE_UNQUALIFIED':'FRAME_HELD')
  assert.equal(w.receipt.appliedTickUs,drawn?due.observedTickUs+TIMING_LIMITS.lateUs+1:null)
 }
})
