import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync as read} from 'node:fs'
import {createHash} from 'node:crypto'
import {Transport} from '../src/transport.js'
import {Mixer,validateFile,loopAt} from '../src/audio.js'
import {buildDemoTrack} from '../classic/audio/track-provider.js'
import {detectBpmFromMono} from '../classic/analysis/bpm-core.js'
const channels = [Float32Array.from({length:32},(_,i)=>i)]
function load(){
  const p=new Transport()
  p.command({op:'load',value:channels})
  p.command({op:'play',value:true})
  return p
}
function render(p,n=5,now=0){
  const l=new Float32Array(n),r=new Float32Array(n)
  p.render(l,r,now)
  assert.deepEqual(l,r)
  return [...l]
}
test('45 original files including the grant remain byte exact',()=>{
 const src=JSON.parse(read('PROVENANCE.json'))
 const included=src.members.filter(m=>m.included)
 assert.equal(included.length,45)
 for(const m of included) assert.equal(createHash('sha256').update(read('classic/'+m.path)).digest('hex'),m.sha256,m.path)
})
test('four independent timelines, exact start inside a block, no channel bleed',()=>{
 const players=Array.from({length:4},load)
 for(const [i,p] of players.entries()) {p.command({op:'play',value:false});p.command({op:'play',value:true,at:100+i})}
 for(const [i,p] of players.entries()) assert.deepEqual(render(p,5,100),[0,1,2,3,4].map(v=>Math.max(0,v-i)))
})
test('pause cancels an armed start and load clears scratch and speed',()=>{
 const p=load()
 p.command({op:'play',value:true,at:4})
 p.command({op:'play',value:false})
 assert.deepEqual(render(p,8),Array(8).fill(0))
 p.command({op:'jog',value:-3})
 p.command({op:'speed',value:1.1})
 p.command({op:'load',value:channels})
 assert.equal(p.target,1);assert.equal(p.speed,1)
})
test('fractional resampling, seek, loop interpolation and wrap',()=>{
 const p=load()
 p.command({op:'speed',value:.5})
 p.command({op:'seek',value:5})
 p.command({op:'loop',value:[4,7]})
 assert.deepEqual(render(p,6),[5,5.5,6,5,4,4.5])
})
test('reverse vinyl remains in loop across quantum boundaries',()=>{
 const p=load()
 p.command({op:'loop',value:[4,7]})
 p.command({op:'jog',value:-4})
 assert.ok(render(p,2400).every(v=>v>=4&&v<=6))
 assert.ok(p.drag<-3.9)
})
test('existing synthetic fixtures stay deterministic and audible',()=>{
 for(const id of ['A','B']){
  const a=buildDemoTrack(16000,4,id),b=buildDemoTrack(16000,4,id)
  assert.deepEqual(a.channels,b.channels)
  assert.ok(a.channels[0].some(x=>x>.2))
 }
})
test('BPM worker core handles silence and known 120 BPM pulses',()=>{
 const samples=new Float32Array(240000)
 assert.equal(detectBpmFromMono(samples,16000).bpm,null)
 for(let i=0;i<samples.length;i+=8000) samples.fill(1,i,i+420)
 assert.equal(detectBpmFromMono(samples,16000).bpm,120)
})
test('manual grid correction quantizes loop start',()=>{
 const m=new Mixer()
 m.load('C',{length:200000,rate:44100,bpm:120})
 m.decks.C.grid=800;m.decks.C.position=22900
 assert.deepEqual(loopAt(m.decks.C,2),{start:22850,end:66950,beats:2})
})
test('media guard bounds local file selection',()=>{
 for(const bad of [{name:'no.js',size:3},{name:'yes.wav',size:5e8},{name:'zero.ogg',size:0}]) assert.throws(()=>validateFile(bad))
 validateFile({size:50,name:'ok.WAV'})
})
test('processor hard ceiling guards both channels and counts overs',async()=>{
 const worklets={}
 globalThis.AudioWorkletProcessor=class{port={postMessage(){}}}
 globalThis.registerProcessor=(k,v)=>worklets[k]=v
 await import('../src/processor.js')
 const c=new worklets.ceiling96(),a=new Float32Array(4),b=a.slice()
 c.process([[[1.2,-5,NaN,.5]]],[[a,b]])
 assert.deepEqual(a,b); assert.deepEqual(a,Float32Array.from([.98,-.98,0,.5]));assert.equal(c.hits,4)
})
