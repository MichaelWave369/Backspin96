import test from 'node:test'
import assert from 'node:assert/strict'
import {beatJump,gridCue,phraseLoop,resizedLoop,TapTempo,phraseAction,phraseDeck,JUMPS,LENGTHS} from '../src/phrase-lab.js'
import {Mixer} from '../src/audio.js'
import {Console96} from '../src/console.js'
import {Transport} from '../src/transport.js'
const track={id:'fixture',rate:48000,length:480000,bpm:120,confidence:1,channels:[new Float32Array(480000)]}
const fixture=(position=100000,grid=0)=>({track,bpm:120,grid,position,owner:'host'})
test('source-frame jump and nearest-grid cue for all directions, fractional phase and edge refusal',()=>{
 const d=fixture()
 for(const n of JUMPS){const f=100000+n*24000;if(f>=0&&f<track.length)assert.equal(beatJump(d,n),f);else assert.throws(()=>beatJump(d,n))}
 assert.equal(gridCue(d),96000);assert.equal(gridCue(fixture(110000,3000)),99000)
 assert.throws(()=>gridCue(fixture(479999)));assert.throws(()=>beatJump(fixture(0),-1))
 for(const v of [0,2,NaN,Infinity,'4',.5])assert.throws(()=>beatJump(d,v))
 for(const bad of [{...d,bpm:0},{...d,bpm:NaN},{...d,grid:Infinity},{...d,position:track.length},{...d,track:null}])assert.throws(()=>gridCue(bad))
})
test('all full loop lengths fit or refuse at edges; anchored half/double preserves start',()=>{
 const d=fixture(101000,1000)
 for(const beats of LENGTHS){
   const start=97000,end=start+24000*beats
   if(end<=track.length)assert.deepEqual(phraseLoop(d,beats),{start,end,beats})
   else assert.throws(()=>phraseLoop(d,beats))
 }
 d.loop=phraseLoop(d,4);d.position=160000
 assert.deepEqual(resizedLoop(d,-1),{start:97000,end:145000,beats:2})
 assert.deepEqual(resizedLoop(d,1),{start:97000,end:289000,beats:8})
 assert.throws(()=>phraseLoop(fixture(0,1000),4));assert.throws(()=>phraseLoop(fixture(track.length-1),4))
 assert.throws(()=>resizedLoop({...d,loop:{start:0,beats:.25}},-1))
 assert.throws(()=>resizedLoop({...d,loop:{start:0,beats:32}},1))
})
test('tap BPM requires four taps, bounded interval consistency, expiry and reset',()=>{
 const t=new TapTempo()
 for(const ms of [0,500,1000])assert.equal(t.tap(ms),null)
 assert.equal(t.tap(1500),120)
 assert.equal(t.tap(2005),120)
 assert.equal(t.preview(17006),null);assert.equal(t.tap(20000),null)
 assert.throws(()=>t.tap(19999))
 t.clear();for(const ms of [0,500,1000,1700])t.tap(ms)
 assert.equal(t.preview(1700),null)
 t.clear();for(const ms of [0,350,700,1050])t.tap(ms)
 assert.equal(t.preview(1050),171.4)
 for(let i=1;i<30;i++)t.tap(1050+i*350)
 assert.equal(t.times.length,8);assert.equal(t.preview(11200),171.4)
})
test('phrase host gate refuses guest, assigned deck, Commons, automation, replay and handover without dispatch',()=>{
 const d=fixture(),calls=[],s={m:{decks:{A:d}},human:'host',action:(...args)=>calls.push(args)}
 assert.equal(phraseDeck(s,'A'),d)
 for(const state of [{human:'guest'},{commons:{enabled:true}},{agent:{active:{}}},{replay:{}},{transfer:{}}]){
   assert.throws(()=>phraseAction({...s,...state},'A','jump',1))
 }
 d.owner='guest';assert.throws(()=>phraseAction(s,'A','loop',1));d.owner='host'
 assert.throws(()=>phraseAction(s,'C','jump',1));assert.throws(()=>phraseAction(s,'A','cue',4));assert.equal(calls.length,0)
})
test('real console reuses exact seek, hot cue, loop and grid records and take replay',()=>{
 const m=new Mixer();m.load('A',track);m.decks.A.position=100000;m.ctx={currentTime:1}
 const s=new Console96(m,new Map([[track.id,track]]),()=>{},()=>{})
 const d=m.decks.A;s.takeStart();m.ctx.currentTime=1.1
 assert.equal(phraseAction(s,'A','cue',2),96000);assert.equal(d.cues[2],96000)
 assert.equal(phraseAction(s,'A','jump',1),124000);assert.equal(d.position,124000)
 const l=phraseAction(s,'A','loop',2);assert.deepEqual(d.loop,l)
 d.position=l.start+1000;assert.equal(phraseAction(s,'A','resize',-1).start,l.start)
 phraseAction(s,'A','exit');assert.equal(d.loop,null)
 phraseAction(s,'A','downbeat');assert.equal(d.grid,d.position)
 m.ctx.currentTime=2;s.takeEnd();assert.deepEqual(s.take.moves.map(m=>m.op),['hot','seek','loop','loop','loop','grid'])
 const grid=d.grid;s.playTake();m.ctx.currentTime=2.2;s.tick()
 assert.equal(d.cues[2],96000);assert.equal(d.loop,null);assert.equal(d.grid,grid);assert.equal(d.playing,false)
})
test('rendered loop never reads outside exact interval and release resumes normal source',()=>{
 const tr=new Transport(),pcm=Float32Array.from({length:1000},(_,i)=>i/1000)
 const cmd=(op,value)=>tr.command({op,value,token:1})
 cmd('load',[pcm]);cmd('seek',110);cmd('loop',[100,120]);cmd('play',true)
 const l=new Float32Array(32),r=new Float32Array(32);tr.render(l,r,0)
 assert.equal(Math.round(l[0]*1000),110);assert.equal(Math.round(l[10]*1000),100)
 cmd('loop',null);tr.render(l,r,32);assert.ok(l[31]>l[0])
 cmd('play',false);tr.render(l,r,64);assert.ok(l.every(x=>x===0))
})
