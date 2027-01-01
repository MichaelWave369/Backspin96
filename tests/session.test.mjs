import test from 'node:test'
import assert from 'node:assert/strict'
import {AgentDeck,DJs,validate,nextBeat,handover} from '../src/agent.js'
import {Mixer} from '../src/audio.js'
import {Ledger,Battle,Festival,identity} from '../src/session.js'
import {Console96} from '../src/console.js'
import {warehouse,camera,projection} from '../src/venue.js'
function booth(){
 const mix=new Mixer()
 const tracks=new Map(['a','b','local'].map(id=>[id,{id,name:id,rate:48000,bpm:96,approved:id!=='local',length:960000,channels:[new Float32Array(16)]}]))
 mix.load('A',tracks.get('a'));mix.load('B',tracks.get('b'))
 const s=new Console96(mix,tracks,()=>{},()=>{})
 return {s,mix,tracks,agent:s.agent}
}
const command={v:1,id:'cut',op:'cross',deck:'A',value:.75,at:5,deadline:5.12,why:'Transition'}
test('strict AgentDeck packet',()=>{
 assert.equal(validate(command),null)
 for(const patch of [{op:'record'},{id:''},{op:'__proto__'},{v:2},{value:NaN},{deck:'E'},{why:' '},{at:-1},{deadline:4.1},{deadline:20},{extra:true},{op:'pad',value:1.5},{value:2},{op:'play',value:1},{op:'select',value:'https://bad'}])assert.ok(validate({...command,...patch}))
 for(const x of [[],false,null,NaN,'hello']) assert.ok(validate(x))
})
test('default deny and grants do not reveal PCM or unapproved files',()=>{
 const {agent}=booth()
 assert.equal(agent.inspect(),null);assert.equal(agent.submit(command,1),false)
 agent.grant(DJs[0],['A'],['inspect'],1)
 const state=agent.inspect()
 assert.equal(state.tracks.length,2);assert.equal(state.decks.length,1);assert.equal(state.tracks[0].channels,undefined)
 assert.equal(agent.submit(command,1),false)
})
test('select only approved library tracks',()=>{
 const {mix,agent}=booth()
 agent.grant(DJs[0],['A'],['library'],1)
 assert.equal(agent.submit({...command,op:'select',value:'local'},1),false)
 assert.equal(agent.submit({...command,op:'select',value:'b'},1),true)
 agent.tick(5)
 assert.equal(mix.decks.A.track.id,'b')
})
test('scheduled execution rechecks permission at dispatch and deduplicates',()=>{
 const {mix,agent,s}=booth()
 agent.grant(DJs[0],['A'],DJs[0].needs,0)
 assert.equal(agent.submit({...command,deck:'B'},0),false)
 assert.equal(agent.submit(command,0),true)
 assert.equal(agent.submit(command,0),false)
 agent.tick(4.9)
 assert.equal(mix.cross,0)
 mix.decks.A.track.approved=false
 agent.tick(5)
 assert.equal(mix.cross,0);assert.equal(agent.active,null)
 assert.equal(s.log.events.at(-1).reason,'unapproved')
})
test('missed deadline releases control with no burst',()=>{
 const {mix,agent,s}=booth()
 agent.grant(DJs[0],['A'],DJs[0].needs,0)
 agent.submit(command,0)
 agent.submit({...command,id:'again',at:6,deadline:6.2},0)
 agent.tick(5.3);agent.tick(6)
 assert.deepEqual(s.log.events.slice(-3).map(e=>e.status),['missed','cancelled','released'])
 assert.equal(mix.cross,0)
})
test('bounded queue and thrown agent operation fail closed',()=>{
 const {agent,mix}=booth()
 agent.grant(DJs[0],['A'],DJs[0].needs,0)
 for(let i=0;i<128;i++)assert.ok(agent.submit({...command,id:'c'+i},0))
 assert.equal(agent.submit(command,0),false)
 agent.apply=()=>{throw Error('fault')}
 assert.doesNotThrow(()=>agent.tick(5))
 assert.equal(mix.decks.A.owner,'host');assert.equal(agent.queue.length,0)
})
test('manual input overrides a scripted handover and releases both decks',()=>{
 const {mix,agent,s}=booth()
 mix.decks.A.playing=true
 s.run('B');agent.tick(0)
 s.action('A','filter',.1);s.action('Mix','cross',-.25)
 agent.tick(2)
 assert.equal(mix.cross,-.25)
 assert.equal(agent.active,null);assert.equal(mix.decks.B.owner,'host')
})
test('two scripted DJs perform bounded, distinct transitions',()=>{
 for(const dj of DJs){
  const {mix,s,agent}=booth()
  mix.decks.A.playing=true;mix.decks.B.playing=true
  const plan=handover(mix.decks.A,mix.decks.B,dj,0)
  assert.ok(plan.length<50&&plan.every(c=>validate(c)===null))
  assert.equal(nextBeat(mix.decks.A,0),.625)
  s.run('B',dj)
  for(let ms=0;ms<6500;ms+=10)agent.tick(ms/1000)
  assert.equal(mix.cross,1);assert.equal(mix.decks.B.low,0);assert.equal(mix.decks.B.echo,0);assert.equal(agent.active,null)
  assert.equal(s.log.events.filter(e=>e.status==='missed').length,0)
 }
})
test('guest deck scope, scheduled pass and host override',()=>{
 const {s,mix}=booth()
 s.human='guest'
 assert.throws(()=>s.action('A','filter',.4))
 assert.throws(()=>s.action('Mix','cross',0))
 s.fxGuest=true;s.action('A','filter',.3)
 s.assign('B','guest',3);assert.throws(()=>s.action('B','gain',1))
 mix.ctx={currentTime:3};s.tick()
 s.action('B','gain',.6)
 assert.equal(mix.decks.B.gain,.6)
 s.human='host';s.action('B','tempo',3);assert.equal(mix.decks.B.owner,'host')
})
test('capture preserves source metadata and emits media-free JSON',()=>{
 const {s,mix,tracks}=booth()
 s.takeStart();s.action('A','filter',.4);s.slice('A',1,1);s.takeEnd()
 assert.equal(s.take.initial.decks.A.filter,0);assert.equal(s.take.moves.length,2)
 assert.equal(s.pads[1].length,30000)
 const exported=s.log.export(mix,tracks,{})
 assert.equal(exported.tracks.length,3)
 assert.ok(!JSON.stringify(exported).includes('channels'))
})
test('JSON event log is bounded',()=>{
 const log=new Ledger()
 for(let i=0;i<16001;i++)log.push('command',{i})
 assert.equal(log.dropped,1000);assert.equal(log.events.length,15001)
})
test('battle timing, observed overs and distinct local votes',()=>{
 const b=new Battle({names:['a','b'],seconds:10,now:5,hits:0,technical:true})
 for(let t=5.25;t<15;t+=.25)b.observe(t,0,50)
 b.observe(15,0)
 for(let t=15.25;t<25;t+=.25)b.observe(t,2,-70)
 b.observe(25,2)
 assert.equal(b.side(25),2)
 assert.equal(b.vote('Guest',1),false)
 b.finish('complete',25)
 assert.equal(b.vote('Guest',1),true);assert.equal(b.vote(' guest ',0),false)
 assert.deepEqual(b.results().map(r=>[r.tech,r.votes,r.over]),[[2,0,0],[0,1,2]])
 assert.ok(b.results().every(r=>!Object.hasOwn(r,'score')))
})
test('genre enforcement blocks a different crate entry',()=>{
 const {mix,s}=booth()
 s.battleActive=true
 s.battle=new Battle({names:['a','b'],seconds:30,genre:'Garage',now:0,hits:0})
 mix.decks.B.track.genre='Breaks'
 assert.throws(()=>s.action('A','select','b'))
})
test('simultaneous stages advance on an absolute clock without replaying stale slots',()=>{
 const f=new Festival()
 f.add('South','a','human',10,0);f.add('North','b','human',12,0);f.add('South','c','agent',30,0)
 assert.equal(f.changes(0).length,2);assert.equal(f.changes(2).length,0)
 assert.deepEqual(f.changes(13).map(c=>c.next?.name),[undefined,'c'])
 assert.equal(f.changes(41)[0].next,null)
 assert.throws(()=>f.add('North','d','agent',Infinity,12))
})
test('foundry derives capability requirements and validates identity',()=>{
 assert.deepEqual(identity({...DJs[0],needs:['microphone']}),DJs[0])
 assert.throws(()=>identity({...DJs[0],range:[200,100]}))
 assert.throws(()=>identity({...DJs[0],color:'invalid'}))
})
test('venue uses finite triangles and a bounded mesh',()=>{
 const {verts}=warehouse()
 assert.equal(verts.length%21,0)
 assert.ok(verts.length/21<20000 && verts.length>1024)
 assert.ok([...verts,...camera(0,1,2,.2,.4),...projection(1.3)].every(Number.isFinite))
})
test('incoming beat arms a worklet frame, human takeover cancels before playback',()=>{
 const {s,mix}=booth(),ops=[]
 mix.ctx={sampleRate:48000,currentTime:0}
 mix.ready=true;mix.decks.A.playing=true
 mix.post=(d,op,v,at)=>ops.push([d.id,op,v,at])
 s.run('B')
 assert.deepEqual(ops.at(-1),['B','play',true,30000])
 s.agent.stop(.12)
 assert.deepEqual(ops.slice(-2).map(r=>r[1]),['abort','play'])
 assert.equal(mix.decks.B.playing,false)
})
test('late handoff restores previous tone and crossfader',()=>{
 const {s,mix}=booth()
 mix.decks.A.playing=true
 mix.fade(-.8)
 s.run('B')
 assert.equal(mix.decks.B.low,-9)
 s.agent.tick(3)
 assert.equal(mix.decks.B.low,0);assert.equal(mix.decks.B.echo,0)
 assert.equal(mix.cross,-.8)
})

test('scripted or scheduled auto-start never plays or reclaims decks before full grant',()=>{
 for(const fault of ['main owner','layer owner','layer consent','guest role','transfer','invalid profile']){
  const {mix,s,agent,tracks}=booth()
  mix.ready=true;mix.ctx={currentTime:0,sampleRate:48000}
  if(fault==='main owner')mix.decks.A.owner='guest'
  if(fault==='layer owner')mix.decks.C.owner='guest'
  if(fault==='layer consent')mix.load('C',tracks.get('local'))
  if(fault==='guest role')s.human='guest'
  if(fault==='transfer')s.transfer={id:'A'}
  const before=Object.values(mix.decks).map(d=>d.owner)
  assert.throws(()=>s.run('B',fault==='invalid profile'?{...DJs[0],role:'human'}:DJs[0],4,true),undefined,fault)
  assert.equal(mix.decks.A.playing,false);assert.equal(agent.active,null)
  assert.deepEqual(Object.values(mix.decks).map(d=>d.owner),before)
 }
 const {mix,s,agent}=booth()
 mix.ready=true;mix.ctx={currentTime:0,sampleRate:48000}
 s.run('B',DJs[0],4,true)
 assert.equal(mix.decks.A.playing,true);assert.ok(agent.active)
})

import {TransitionReview} from '../src/transition-review.js'
test('script preview has no side effects and a host grant is single use',async()=>{
 const {s,mix,agent}=booth()
 mix.ready=true;mix.ctx={currentTime:0,sampleRate:48000}
 const review=new TransitionReview(s)
 assert.match(review.propose('B'),/A 96.0 BPM → B 96.0 BPM/)
 assert.equal(agent.active,null);assert.equal(mix.decks.A.playing,false)
 await review.commit(async()=>{})
 assert.equal(agent.active.name,s.dj.name);assert.equal(mix.decks.A.playing,true)
 await assert.rejects(review.commit(async()=>{}))
})
test('changed scope, tempo, consent, time, pending cancellation and guest state void a review',async()=>{
 for(const change of ['guest','replace','revoked','tempo','clock','closed','lineup','owner','profile']){
   const {s,mix,tracks,agent}=booth()
   let time=0
   const review=new TransitionReview(s,()=>time)
   review.propose('A')
   await assert.rejects(review.commit(async()=>{
     if(change==='guest')s.human='guest'
     if(change==='replace')mix.load('B',tracks.get('b'))
     if(change==='revoked')tracks.get('a').approved=false
     if(change==='tempo')mix.decks.B.tempo=1
     if(change==='clock')time=30000
     if(change==='closed')review.clear()
     if(change==='lineup')s.live=true
     if(change==='owner')mix.decks.D.owner='guest'
     if(change==='profile')s.dj=s.djs[1]
   }))
   assert.equal(agent.active,null);assert.equal(review.pending,null)
 }
})
function audioClock(){
 const {s,mix,agent,tracks}=booth(),scheduled=[],cancelled=[],messages=[]
 const param=()=>({setTargetAtTime:(v,t)=>scheduled.push({v,t}),cancelScheduledValues:t=>cancelled.push(t)})
 const gain=()=>({gain:param()})
 mix.ready=true;mix.ctx={currentTime:1,sampleRate:48000}
 mix.nodes=Object.fromEntries([...'ABCD'].map(id=>[id,{low:gain(),x:gain(),send:gain(),hp:{frequency:param()},lp:{frequency:param()}}]))
 mix.post=(d,op,value,at)=>messages.push({op,value,at})
 s.run('B',s.dj,8,true)
 return {s,mix,agent,tracks,scheduled,cancelled,messages}
}
test('an actual transition dispatches one frame start and finite native ramps before their deadlines',()=>{
 const {mix,agent,messages,scheduled,cancelled}=audioClock()
 assert.equal(messages.filter(m=>m.op==='play'&&m.at>48000).length,1)
 assert.equal(scheduled.filter(e=>e.t>1).length,130)
 assert.ok(scheduled.every(e=>Number.isFinite(e.v)&&e.t<=7))
 mix.ctx.currentTime=8;agent.tick(8)
 assert.equal(agent.active,null)
 assert.equal(mix.cross,1)
 assert.equal(mix.decks.B.playing,true)
 assert.ok(cancelled.length>=6)
 assert.equal(messages.filter(m=>m.op==='play'&&m.at).length,1)
})
test('revoked consent and a human crossfade cancel staged automation before entry',()=>{
 for(const revoke of [true,false]){
   const {s,mix,agent,tracks,cancelled,messages}=audioClock()
   if(revoke){tracks.get('b').approved=false;agent.tick(2)}
   else s.action('Mix','cross',.3)
   assert.equal(agent.active,null)
   assert.equal(mix.decks.B.playing,false)
   assert.ok(cancelled.length>=6)
   assert.ok(messages.some(m=>m.op==='abort'))
   if(!revoke)assert.equal(mix.cross,.3)
 }
})


test('initial command execution failure releases grant without starting the outgoing deck',()=>{
 const {s,mix,agent}=booth()
 mix.ready=true;mix.ctx={currentTime:0,sampleRate:48000}
 const original=mix.adjust.bind(mix)
 let once=true
 mix.adjust=(id,op,v)=>{if(once){once=false;throw Error('synthetic initial audio fault')}return original(id,op,v)}
 assert.throws(()=>s.run('B',s.dj,8,true),/Initial handoff commands refused/)
 assert.equal(agent.active,null)
 assert.equal(mix.decks.A.playing,false);assert.equal(mix.decks.B.playing,false)
 assert.equal(mix.decks.A.owner,'host');assert.equal(mix.decks.B.owner,'host')
})