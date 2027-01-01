import {Transport} from '../src/transport.js'
import {buildDemoTrack} from '../classic/audio/track-provider.js'
import {performance} from 'node:perf_hooks'
import assert from 'node:assert/strict'
const rate=48000, block=128, seconds=30, decks=4
const states=Array.from({length:decks},(_,i)=>{
 const p=new Transport()
 p.command({op:'load',value:buildDemoTrack(rate,2,i%2?'B':'A').channels})
 p.command({op:'play',value:true})
 p.command({op:'speed',value:.93+i*.04})
 return p
})
const left=new Float32Array(block),right=left.slice(),samples=[]
let maxPeak=0, squareSum=0, measuredSamples=0, overs=0
for(let i=-512;i<seconds*rate/block;i++) {
 const t=performance.now()
 for(const p of states) maxPeak=Math.max(maxPeak,p.render(left,right,(i+512)*block))
 if(i>=0)samples.push(performance.now()-t)
}
// Separate untimed pass: measure source transport samples without instrumenting the timing loop.
for(let i=0;i<seconds*rate/block;i++)for(const p of states){
 p.render(left,right,(i+512)*block)
 for(const channel of [left,right])for(const v of channel){
  squareSum+=v*v;measuredSamples++;if(Math.abs(v)>=1)overs++
 }
}
samples.sort((a,b)=>a-b)
assert.ok(maxPeak>0&&maxPeak<=1)
const result={node:process.version,decks,rate,block,seconds,blocks:samples.length,blockDurationMs:block/rate*1000,maxPeak,perTransportRms:Math.sqrt(squareSum/measuredSamples),transportOverSamples:overs,measuredSamples}
for (const pct of [50,95,99,100]) result['p'+pct+'Ms']=+samples[Math.ceil(samples.length*pct/100)-1].toFixed(5)
console.log(JSON.stringify(result,null,2))
