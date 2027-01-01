import {filterFrequencies} from '../classic/audio/mixer-law.js'

export const EQ_KILL_DB=-60
export const EQ_KILL_KEYS=Object.freeze({low:'killLow',mid:'killMid',high:'killHigh'})
export const FX_PRESETS=Object.freeze(['dry','echo','filter','wash','lowpass'])
export const MAX_SAMPLE_BYTES=16*1024**2
export const MAX_SAMPLE_SECONDS=8
export const MAX_SAMPLE_VOICES=12
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n))
const requireValue=(ok,msg)=>{if(!ok)throw Error(msg)}
const bounded=(n,min,max)=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max

// A shelf/peaking attenuation request, not a claim of perfect band separation.
// Web Audio implementations may have a more restrictive AudioParam range.
export function bandGain(deck,band,knob=deck[band],param={}){
  requireValue(Object.hasOwn(EQ_KILL_KEYS,band),'Unknown EQ band.')
  requireValue(bounded(knob,-24,12),'EQ value outside control range.')
  const target=deck[EQ_KILL_KEYS[band]]===true?EQ_KILL_DB:knob
  const min=Number.isFinite(param.minValue)?param.minValue:-Infinity
  const max=Number.isFinite(param.maxValue)?param.maxValue:Infinity
  return clamp(target,min,max)
}
export function validatePerformanceSetting(op,value){
  if(Object.values(EQ_KILL_KEYS).includes(op))requireValue(typeof value==='boolean','EQ cut must be true or false.')
  if(op==='fxPreset')requireValue(FX_PRESETS.includes(value),'Unsupported effect preset.')
  if(op==='fxAmount')requireValue(bounded(value,0,1),'Effect amount must be 0-1.')
}

// Overlay only narrows existing filters and raises the send to a bounded floor.
// A dry preset (or amount=0) returns the exact base knob values, never mutates them.
export function effectState(deck,{filter=deck.filter,echo=deck.echo}={}){
  const preset=deck.fxPreset??'dry',amount=deck.fxAmount??1
  requireValue(FX_PRESETS.includes(preset)&&bounded(amount,0,1)&&bounded(filter,-1,1)&&bounded(echo,0,1),'Invalid effect state.')
  const base=filterFrequencies(filter)
  const shape={dry:0,echo:0,filter:.8,wash:-.5,lowpass:-.82}[preset]*amount
  const autoEcho={dry:0,echo:.65,filter:0,wash:.55,lowpass:0}[preset]*amount
  const overlay=filterFrequencies(shape)
  return {highpassHz:Math.max(base.highpassHz,overlay.highpassHz),lowpassHz:Math.min(base.lowpassHz,overlay.lowpassHz),echo:Math.max(echo,autoEcho)}
}

// At most one bounded AudioBuffer is allocated per voice. Endpoints are exact
// for finite normal PCM; an intermediate value is a convex, peak-safe mix of
// the forward and reversed *same* slice (not phase-coherent time stretching).
export function sampleSpec(track,start,frames,rate=1,morph=0){
  requireValue(track&&Number.isSafeInteger(track.length)&&track.length>=2&&
    bounded(track.rate,3000,384000)&&Array.isArray(track.channels)&&[1,2].includes(track.channels.length)&&
    track.channels.every(ch=>ch instanceof Float32Array&&ch.length>=track.length),'Invalid sample source.')
  requireValue(Number.isSafeInteger(start)&&start>=0&&start<track.length&&
    Number.isSafeInteger(frames)&&frames>=2&&bounded(rate,.5,2)&&bounded(morph,0,1),'Invalid sample slice, rate or morph.')
  const len=Math.min(frames,track.length-start,Math.floor(track.rate*MAX_SAMPLE_SECONDS),Math.floor(MAX_SAMPLE_BYTES/(track.channels.length*4)))
  requireValue(len>=2,'Choose a longer slice.')
  return {len,rate,morph,duration:len/(track.rate*rate)}
}
export function fillMorph(destination,source,start,spec){
  const {len,morph}=spec
  requireValue(destination instanceof Float32Array&&destination.length===len&&
    source instanceof Float32Array&&start>=0&&start+len<=source.length,'Sample buffer mismatch.')
  const gain=n=>Number.isFinite(n)?clamp(n,-1,1):0
  for(let i=0;i<len;i++){
    const forward=gain(source[start+i]),reverse=gain(source[start+len-1-i])
    destination[i]=forward*(1-morph)+reverse*morph
  }
  return destination
}
