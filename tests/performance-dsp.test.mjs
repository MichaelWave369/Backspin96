import test from 'node:test'
import assert from 'node:assert/strict'
import {Mixer} from '../src/audio.js'
import {EQ_KILL_DB,FX_PRESETS,MAX_SAMPLE_BYTES,MAX_SAMPLE_VOICES,bandGain,effectState,sampleSpec,fillMorph} from '../src/performance-dsp.js'
import {filterFrequencies} from '../classic/audio/mixer-law.js'
const fakeParam=(minValue=-Infinity,maxValue=Infinity)=>{
 const p={value:0,minValue,maxValue,events:[],
  setTargetAtTime(value,time,constant){this.value=value;this.events.push({value,time,constant})},
  cancelScheduledValues(time){this.cancelledAt=time}}
 return p
}
const graph=()=>{
 const m=new Mixer()
 for(const d of Object.values(m.decks))assert.equal(d.fxPreset,'dry')
 const n={low:{gain:fakeParam(-40,40)},mid:{gain:fakeParam(-80,80)},high:{gain:fakeParam(-80,80)},
  hp:{frequency:fakeParam()},lp:{frequency:fakeParam()},send:{gain:fakeParam()},fader:{gain:fakeParam()},x:{gain:fakeParam()}}
 m.nodes={A:n,B:structuredClone({}),C:{},D:{}}
 m.ctx={currentTime:10}
 return {m,n}
}
test('tap EQ cuts obey actual parameter range, preserve base knob and independently restore on release',()=>{
 const {m,n}=graph()
 m.adjust('A','low',5)
 m.adjust('A','killLow',true);assert.equal(n.low.gain.value,-40)
 m.adjust('A','low',-11);assert.equal(n.low.gain.value,-40);assert.equal(m.decks.A.low,-11)
 m.adjust('A','mid',3);m.adjust('A','killMid',true);assert.equal(n.mid.gain.value,EQ_KILL_DB)
 m.adjust('A','high',-9);m.adjust('A','killHigh',true);assert.equal(n.high.gain.value,EQ_KILL_DB)
 m.adjust('A','killLow',false);assert.equal(n.low.gain.value,-11)
 m.adjust('A','killMid',false);assert.equal(n.mid.gain.value,3)
 m.adjust('A','killHigh',false);assert.equal(n.high.gain.value,-9)
 assert.equal(m.decks.B.killLow,false)
 assert.throws(()=>m.adjust('A','killLow',1));assert.equal(m.decks.A.killLow,false)
})
test('scheduled low automation stays attenuated while kill is active and arm does not mutate base knob',()=>{
 const {m,n}=graph();m.adjust('A','low',2);m.adjust('A','killLow',true)
 m.armParameter({op:'low',deck:'A',value:12,at:10.5})
 assert.deepEqual(n.low.gain.events.at(-1),{value:-40,time:10.5,constant:.009})
 assert.equal(m.decks.A.low,2)
 // Mimic Console96 reflect on corresponding audio-clock receipt.
 m.decks.A.low=12
 m.adjust('A','killLow',false);assert.equal(n.low.gain.value,12)
})
test('preset overlays are bounded and dry restores manual filter/echo exactly',()=>{
 const {m,n}=graph(),d=m.decks.A
 m.adjust('A','filter',.2);m.adjust('A','echo',.1)
 const dry=effectState(d);assert.deepEqual(dry,{...filterFrequencies(.2),echo:.1})
 const states=new Set()
 for(const preset of FX_PRESETS){
  m.adjust('A','fxPreset',preset)
  const f=effectState(d);states.add(JSON.stringify(f))
  assert.ok(f.highpassHz>=20&&f.highpassHz<=5000)
  assert.ok(f.lowpassHz>=120&&f.lowpassHz<=20000)
  assert.ok(f.echo>=.1&&f.echo<=1)
  assert.equal(d.filter,.2);assert.equal(d.echo,.1)
  assert.equal(n.hp.frequency.value,f.highpassHz);assert.equal(n.lp.frequency.value,f.lowpassHz);assert.equal(n.send.gain.value,f.echo*.86)
 }
 assert.equal(states.size,5)
 m.adjust('A','fxPreset','wash');m.adjust('A','fxAmount',0)
 assert.deepEqual(effectState(d),dry)
 m.adjust('A','fxAmount',1);m.adjust('A','fxPreset','dry')
 assert.deepEqual(effectState(d),dry)
 for(const x of ['other',null,0])assert.throws(()=>m.adjust('A','fxPreset',x))
 for(const x of [-1,2,Infinity,NaN,'0.5'])assert.throws(()=>m.adjust('A','fxAmount',x))
})
test('scheduled filter and echo retain the overlay without modifying base state',()=>{
 const {m,n}=graph(),d=m.decks.A
 m.adjust('A','fxPreset','wash')
 m.armParameter({op:'filter',deck:'A',value:.3,at:11})
 const hz=effectState(d,{filter:.3})
 assert.deepEqual(n.hp.frequency.events.at(-1),{value:hz.highpassHz,time:11,constant:.009})
 assert.deepEqual(n.lp.frequency.events.at(-1),{value:hz.lowpassHz,time:11,constant:.009})
 m.armParameter({op:'echo',deck:'A',value:.1,at:11.1})
 assert.deepEqual(n.send.gain.events.at(-1),{value:effectState(d,{echo:.1}).echo*.86,time:11.1,constant:.009})
 assert.equal(d.filter,0);assert.equal(d.echo,0)
})
test('forward / reverse / blend are exact on normal PCM, sanitize extremes and retain source',()=>{
 const raw=Float32Array.from([.1,.2,.3,.4,.7,.8,-.5])
 const track={rate:8000,length:raw.length,channels:[raw]}
 for(const morph of [0,.25,.5,.75,1]){
  const spec=sampleSpec(track,1,4,1,morph),out=new Float32Array(spec.len)
  fillMorph(out,raw,1,spec)
  for(let i=0;i<spec.len;i++)assert.ok(Math.abs(out[i]-((1-morph)*raw[i+1]+morph*raw[4-i]))<1e-6)
  assert.equal(raw[0],Float32Array.from([.1])[0])
 }
 assert.deepEqual([...fillMorph(new Float32Array(4),Float32Array.from([Infinity,5,NaN,-5]),0,{len:4,morph:0})],[0,1,0,-1])
})
test('sample spec bounds bytes/duration and rejects malformed sources/ranges prior to allocation',()=>{
 const track={rate:384000,length:384000*8,channels:[new Float32Array(384000*8),new Float32Array(384000*8)]}
 const spec=sampleSpec(track,0,track.length,.5,1)
 assert.ok(spec.len*8<=MAX_SAMPLE_BYTES);assert.ok(spec.duration<=16)
 assert.equal(sampleSpec({rate:8000,length:5,channels:[new Float32Array(5)]},3,4,1,0).len,2)
 for(const bad of [[-1,3,1,0],[.5,3,1,0],[1,1,1,0],[1,4,0,0],[1,4,1,1.1],[1,4,1,NaN]])assert.throws(()=>sampleSpec(track,...bad))
 assert.throws(()=>sampleSpec({rate:1,length:5,channels:[new Float32Array(5)]},0,4,1,0))
 assert.throws(()=>sampleSpec({rate:8000,length:5,channels:[new Float32Array(4)]},0,4,1,0))
})
test('Mixer sample graph applies one bounded morph buffer, immediate stop releases all voices, no allocation on invalid input',()=>{
 const m=new Mixer(),previous=globalThis.AudioBufferSourceNode
 let allocate=0,disconnects=0,stops=0,starts=0
 const voices=[]
 class Source{
  constructor(ctx,opts){this.buffer=opts.buffer;this.rate=opts.playbackRate;voices.push(this)}
  connect(n){return n}
  start(){starts++}
  stop(){stops++}
  disconnect(){disconnects++}
 }
 globalThis.AudioBufferSourceNode=Source
 try{
  m.ready=true;m.pads={};m.ctx={currentTime:0,
   createBuffer(channels,frames,rate){allocate++;const pcm=Array.from({length:channels},()=>new Float32Array(frames));return {pcm,getChannelData:i=>pcm[i]}},
   createGain(){return {gain:{setValueAtTime(){},linearRampToValueAtTime(){}},connect:n=>n,disconnect(){disconnects++}}}}
  // releaseVoice is also called by Mixer.stop(); readiness remains true in the actual graph.
  m.delay={disconnect(){}};m.feedback={disconnect(){}};m.nodes={}
  const track={rate:8000,length:4,channels:[Float32Array.from([.1,.2,.3,.4])]}
  assert.throws(()=>m.sample(track,0,4,1,2));assert.equal(allocate,0)
  for(let i=0;i<MAX_SAMPLE_VOICES;i++)m.sample(track,0,4,1,1)
  assert.equal(allocate,MAX_SAMPLE_VOICES);assert.equal(starts,MAX_SAMPLE_VOICES);assert.deepEqual([...voices[0].buffer.pcm[0]],[...track.channels[0]].reverse())
  assert.throws(()=>m.sample(track,0,4));assert.equal(allocate,MAX_SAMPLE_VOICES)
  m.ready=false;m.stop();m.stop()
  assert.equal(stops,MAX_SAMPLE_VOICES);assert.equal(disconnects,MAX_SAMPLE_VOICES*2);assert.equal(m.voices.size,0)
 }finally{globalThis.AudioBufferSourceNode=previous}
})
