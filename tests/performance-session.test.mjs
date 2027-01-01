import test from 'node:test'
import assert from 'node:assert/strict'
import {Mixer} from '../src/audio.js'
import {Console96} from '../src/console.js'
import {validate} from '../src/agent.js'
const booth=()=>{
 const m=new Mixer(),samples=[],t={id:'track',rate:48000,length:48000,bpm:96,confidence:1,channels:[new Float32Array(48000)],approved:false}
 m.load('A',t);m.ctx={currentTime:1};m.sample=(...args)=>samples.push(args)
 const s=new Console96(m,new Map([[t.id,t]]),()=>{},()=>{});s.pads[0]={id:t.id,start:0,length:1024,rate:1}
 return {m,s,t,samples}
}
test('console dispatches real performance controls under the local host only',()=>{
 const {s,m,t,samples}=booth();s.action('A','low',6);s.action('A','killLow',true);s.action('A','fxPreset','wash');s.action('A','fxAmount',.45)
 assert.equal(m.decks.A.low,6);assert.equal(m.decks.A.killLow,true);assert.equal(m.decks.A.fxPreset,'wash');assert.equal(m.decks.A.fxAmount,.45)
 s.action('Mix','sampleMorph',{index:0,morph:.7});assert.deepEqual(samples[0],[t,0,1024,1,.7])
 assert.throws(()=>s.action('A','fxPreset','echo','agent',true));assert.throws(()=>s.action('Mix','sampleMorph',{index:0,morph:1},'agent',true))
 for(const op of ['killLow','fxPreset','fxAmount','sampleMorph'])assert.equal(validate({v:1,id:'deny',deck:'A',op,value:1,at:1,deadline:1.1,why:'test'}),'operation')
 s.human='guest';assert.throws(()=>s.action('A','killLow',false));assert.equal(m.decks.A.killLow,true)
})
test('take replay retains underlying knob, cut/FX state and sample morph recipe',()=>{
 const {s,m,samples}=booth();s.action('A','low',5);s.action('A','killLow',true);s.action('A','fxPreset','filter');s.takeStart();m.ctx.currentTime=1.1
 s.action('A','killLow',false);s.action('A','fxAmount',.2);s.action('Mix','sampleMorph',{index:0,morph:1});m.ctx.currentTime=2;s.takeEnd()
 assert.equal(s.take.initial.decks.A.killLow,true);assert.equal(s.take.initial.decks.A.fxPreset,'filter');assert.equal(s.take.moves[2].v.morph,1)
 s.action('A','low',-9);s.action('A','fxPreset','dry');s.playTake();assert.equal(m.decks.A.low,5);assert.equal(m.decks.A.killLow,true);assert.equal(m.decks.A.fxPreset,'filter')
 m.ctx.currentTime=2.2;s.tick();assert.equal(m.decks.A.killLow,false);assert.equal(m.decks.A.fxAmount,.2);assert.equal(samples.at(-1)[4],1)
})


test('a take begun with an unloaded deck restores its captured cut and FX before later selection',()=>{
 const {s,m,t}=booth();m.unload('A');s.action('A','killLow',false);s.action('A','fxPreset','dry');s.takeStart();m.ctx.currentTime=1.1;s.action('A','select',t.id);m.ctx.currentTime=2;s.takeEnd()
 s.action('A','killLow',true);s.action('A','fxPreset','wash');s.playTake();assert.equal(m.decks.A.track,null);assert.equal(m.decks.A.killLow,false);assert.equal(m.decks.A.fxPreset,'dry')
 m.ctx.currentTime=2.2;s.tick();assert.equal(m.decks.A.track,t);assert.equal(m.decks.A.killLow,false);assert.equal(m.decks.A.fxPreset,'dry')
})

test('host guest host roundtrip changes the transition revision on each explicit role change',()=>{
 const {s}=booth(),initial=s.transitionRevision;s.setHuman('guest');s.setHuman('host');assert.equal(s.human,'host');assert.equal(s.transitionRevision,initial+2)
})