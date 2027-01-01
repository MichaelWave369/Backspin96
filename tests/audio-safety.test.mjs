import test from 'node:test'
import assert from 'node:assert/strict'
import {Transport} from '../src/transport.js'
import {ActionEpoch, Mixer, RECORD_LIMIT_BYTES} from '../src/audio.js'

test('stale worklet generation cannot start, seek, load or unload replacement media',()=>{
 const p=new Transport(), pcm=[Float32Array.from([.1,.2,.3,.4])]
 p.command({op:'load',value:pcm,token:2})
 for (const op of ['play','load','unload','seek','jog','loop','speed','abort'])
   p.command({op,value:op==='load'?[new Float32Array(7)]:true,token:1})
 assert.equal(p.token,2);assert.equal(p.buffer,pcm);assert.equal(p.position,0)
 assert.equal(p.playing,false);assert.equal(p.target,1)
 p.command({op:'play',value:true,at:5,token:2})
 p.command({op:'unload',token:3})
 const l=new Float32Array(12),r=l.slice()
 assert.equal(p.render(l,r,0),0)
 assert.deepEqual([...l],Array(12).fill(0))
 assert.equal(p.pending.length,0);assert.equal(p.frames,0);assert.equal(p.buffer.length,0)
 p.command({op:'play',value:true,token:2})
 assert.equal(p.playing,false)
})
test('human cancellation invalidates every action awaiting enable; new actions remain possible',()=>{
 const e=new ActionEpoch(),a=e.capture(),b=e.capture()
 e.invalidate()
 assert.throws(()=>e.check(a),/cancelled/)
 assert.throws(()=>e.check(b),/cancelled/)
 const c=e.capture();assert.doesNotThrow(()=>e.check(c))
 e.invalidate();assert.throws(()=>e.check(c),/cancelled/)
})
test('voice cleanup is immediate and idempotent even before ended event',()=>{
 const m=new Mixer();let stop=0,clean=0
 const voice={stop(){stop++},cleanup(){clean++}}
 m.voices.add(voice)
 m.stop();m.stop();m.releaseVoice(voice,false)
 assert.equal(stop,1);assert.equal(clean,1);assert.equal(m.voices.size,0)
})
test('unloading clears state and posts a new generation',()=>{
 const m=new Mixer();m.decks.C.track={id:'fixture'};m.decks.C.playing=true
 const messages=[];m.post=(...args)=>messages.push([args[0].token,args[1]])
 m.unload('C')
 assert.equal(m.decks.C.track,null);assert.equal(m.decks.C.playing,false)
 assert.deepEqual(messages,[[1,'unload']])
})
test('recording cap stops the encoder and refuses truncated output',()=>{
 const previous=globalThis.MediaRecorder
 let stopped=0,got
 class Recorder {
  static isTypeSupported(){return true}
  constructor(){this.state='inactive';this.mimeType='audio/webm'}
  start(){this.state='recording'}
  stop(){this.state='inactive';stopped++;this.onstop()}
 }
 globalThis.MediaRecorder=Recorder
 try{
  const m=new Mixer();m.rec={stream:{}}
  m.record((blob,status)=>got={size:blob.size,...status})
  const r=m.recorder
  r.ondataavailable({data:{size:RECORD_LIMIT_BYTES+1}})
  assert.equal(stopped,1);assert.equal(m.recorder,null)
  assert.deepEqual(got,{size:0,truncated:true})
 }finally{globalThis.MediaRecorder=previous}
})

test('encoder start failure leaves no recorder slot or timer and allows a fresh attempt',()=>{
 const previous=globalThis.MediaRecorder
 class Recorder {
  static isTypeSupported(){return true}
  constructor(){this.state='inactive';this.mimeType='audio/webm'}
  start(){throw Error('unsupported encoder')}
 }
 globalThis.MediaRecorder=Recorder
 try{
  const m=new Mixer();m.rec={stream:{}}
  assert.throws(()=>m.record(()=>{}),/unsupported/)
  assert.equal(m.recorder,undefined);assert.equal(m.recTimer,undefined)
  assert.throws(()=>m.record(()=>{}),/unsupported/)
 }finally{globalThis.MediaRecorder=previous}
})

test('stop works for a partially constructed worklet graph',()=>{
 const m=new Mixer();m.nodes={A:{player:{port:{postMessage(){}}}}}
 m.decks.A.playing=true
 assert.doesNotThrow(()=>m.stop())
 assert.ok(Object.values(m.decks).every(d=>!d.playing))
})
test('failed audio open clears partial graph and permits explicit retry',async()=>{
 const m=new Mixer()
 m.open=async()=>{m.nodes={A:{}};m.volume={};m.rec={};m.ctx={close:async()=>{}};throw Error('fixture construction failure')}
 await assert.rejects(()=>m.enable(),/fixture/)
 for(const key of ['ctx','nodes','volume','rec','opening'])assert.equal(m[key],null)
 assert.equal(m.ready,false);assert.doesNotThrow(()=>m.stop())
 let attempts=0
 m.open=async()=>{attempts++;m.ready=true};await m.enable();assert.equal(attempts,1)
})
