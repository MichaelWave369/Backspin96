import {buildDemoTrack} from '../classic/audio/track-provider.js'
import {buildPeakModel} from '../classic/visual/waveform-view.js'
import {detectBpmFromMono} from '../classic/analysis/bpm-core.js'
self.postMessage({ready:true})
self.onmessage=({data:{id,demo,rate,pcm}})=>{
  try {
    const channels = demo ? buildDemoTrack(rate,20,demo).channels : pcm
    const {overviewMin:min,overviewMax:max} = buildPeakModel(channels[0],rate,64,1800)
    const {bpm,confidence} = demo ? {bpm:96,confidence:1} : detectBpmFromMono(channels[0],rate)
    const result={id,bpm,confidence,min,max,channels,rate,length:channels[0].length}
    self.postMessage(result,[min.buffer,max.buffer,...channels.map(x=>x.buffer)])
  } catch(err) { self.postMessage({id,error:err.message}) }
}
