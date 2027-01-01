import {equalPowerGains} from '../classic/audio/mixer-law.js'
import {EQ_KILL_KEYS,bandGain,effectState,validatePerformanceSetting,sampleSpec,fillMorph,MAX_SAMPLE_VOICES} from './performance-dsp.js'
export const decks = ['A','B','C','D']
export const clamp = (n,lo,hi) => Math.min(hi,Math.max(lo,n))
export const other = id => ({A:'B', B:'A', C:'D', D:'C'})[id]
export const left = id => id==='A'||id==='C'
export const RECORD_LIMIT_BYTES=64*1024**2
export class ActionEpoch {
  generation=0
  capture(){return this.generation}
  invalidate(){this.generation++}
  check(captured){if(captured!==this.generation) throw Error('Pending action cancelled by human control.')}
}
export function validateFile(file) {
  if (!file || !file.size || file.size>48*1024**2 || !/\.(mp3|wav|m4a|ogg|aac|opus|flac|webm|aiff?)$/i.test(file.name))
    throw Error('Choose an audio file up to 48 MiB.')
}
export const PCM_BUDGET=512*1024**2
export const pcmBytes=t=>t.length*t.channels.length*4
export function releaseCandidates(tracks,protect,needed,budget=PCM_BUDGET) {
  let size=needed
  const remove=[]
  for(const t of tracks.values())size+=pcmBytes(t)
  for(const t of tracks.values()){
    if(size<=budget && tracks.size-remove.length<64)break
    if(t.demo||protect.has(t.id))continue
    size-=pcmBytes(t);remove.push(t.id)
  }
  if(size>budget||tracks.size-remove.length>=64)throw Error('Decoded cache full. Release paused decks, pads or the saved take.')
  return remove
}
export function pinnedTracks(s){
  const ids=new Set()
  for(const d of Object.values(s.m.decks))if(d.track)ids.add(d.track.id)
  const pins=items=>{for(const item of items||[])if(item)ids.add(item.id)}
  pins(s.pads)
  for(const take of [s.capture,s.take]){
    if(!take)continue
    pins(take.initial.pads)
    for(const d of Object.values(take.initial.decks))if(d.track)ids.add(d.track)
    for(const move of take.moves){
      if(move.op==='select')ids.add(move.v)
      if(move.op==='slice')ids.add(move.v.sample.id)
    }
  }
  return ids
}
export class Crate {
  constructor(){
    this.tracks=new Map()
    this.jobs=new Map()
    this.protect=()=>new Set(this.tracks.keys())
    this.openWorker()
  }
  usedBytes(){return [...this.tracks.values()].reduce((n,t)=>n+pcmBytes(t),0)}
  openWorker(){
    const w=this.worker=new Worker(new URL('analyze.js',import.meta.url),{type:'module'})
    const failed=()=>{
      if(w!==this.worker)return
      this.worker=null;w.terminate()
      for(const job of this.jobs.values())job.reject(Error('Analysis worker failed. Select a file to retry.'))
      this.jobs.clear()
    }
    w.onmessageerror=w.onerror=failed
    w.onmessage=({data})=>{
      if(w!==this.worker)return
      if(data.ready){performance.mark('crate-worker-ready');return}
      const job=this.jobs.get(data.id)
      if(!job)return
      this.jobs.delete(data.id)
      if(data.error){job.reject(Error('Unable to analyze this track.'));return}
      job.resolve({...job.meta,...data,duration:data.length/data.rate})
    }
  }
  analyze(meta,pcm) {
    return new Promise((resolve,reject)=>{
      if(this.jobs.size>=3||this.jobs.has(meta.id))throw Error('Analysis slots full.')
      if(!this.worker)this.openWorker()
      const timer=setTimeout(()=>this.worker?.onerror(),30000)
      this.jobs.set(meta.id,{meta,resolve:t=>{clearTimeout(timer);resolve(t)},reject:e=>{clearTimeout(timer);reject(e)}})
      try{this.worker.postMessage({id:meta.id,rate:meta.rate,demo:meta.demo,pcm},pcm?.map(x=>x.buffer)||[])}
      catch(e){clearTimeout(timer);this.jobs.delete(meta.id);reject(e)}
    })
  }
  async demo(id) {
    const t=await this.analyze({id:'demo-'+id,demo:id,rate:44100,artist:'Backspin Lab',name:id==='A'?'Lab Break':'Warehouse Dub',genre:'Breaks',key:'—',approved:true})
    this.tracks.set(t.id,t)
    performance.mark('demo-ready-'+id)
    return t
  }
  async import(file,context,{buffer,check=()=>{},localRef=null,cue=0}={}) {
    validateFile(file)
    if(this.busy)throw Error('Wait for the current import.')
    this.busy=true
    try{
      check()
      const bytes=buffer||await file.arrayBuffer()
      check()
      if(!bytes.byteLength||bytes.byteLength!==file.size)throw Error('Short read. Reselect the file.')
      const decoded=await context.decodeAudioData(bytes)
      check()
      const amount=decoded.length*decoded.numberOfChannels*4
      if(!Number.isFinite(decoded.duration)||decoded.duration<.1||decoded.duration>600||
        ![1,2].includes(decoded.numberOfChannels)||!Number.isSafeInteger(amount)||amount<1||amount>240*1024**2)
        throw Error('Use mono/stereo, 0.1–600 seconds and at most 240 MiB of decoded audio per track.')
      if(!Number.isFinite(cue)||cue<0||cue>=decoded.duration)throw Error('Cue is past the end. Correct the cue before loading.')
      releaseCandidates(this.tracks,this.protect(),amount)
      const t=await this.analyze({id:crypto.randomUUID(),localRef,name:file.name.replace(/\.[^.]+$/,'').slice(0,100),rate:decoded.sampleRate,genre:'',artist:'Local import',key:'',approved:false},
        Array.from({length:decoded.numberOfChannels},(_,i)=>decoded.getChannelData(i).slice()))
      check()
      // A deck, pad or take may have acquired a reference during analysis.
      const stale=releaseCandidates(this.tracks,this.protect(),pcmBytes(t))
      for(const id of stale)this.tracks.delete(id)
      this.tracks.set(t.id,t)
      return t
    } finally {this.busy=false}
  }
}

export function makeDeck(id){
  return {id,owner:'host',track:null,playing:false,position:0,level:0,tempo:0,
    low:0,mid:0,high:0,killLow:false,killMid:false,killHigh:false,fxPreset:'dry',fxAmount:1,
    filter:0,echo:0,gain:.86,grid:0,cues:Array(4).fill(null),loop:null,token:0}
}
export const effective = d => d.bpm ? d.bpm*(1+d.tempo/100) : 0
export const beatLength = d => d.bpm ? d.track.rate*60/d.bpm : 0
export function loopAt(d,beats){
  const unit=beatLength(d)
  if(!unit) throw Error('Set the source BPM before looping.')
  const start=clamp(Math.round(d.grid+Math.floor((d.position-d.grid)/unit)*unit),0,d.track.length-2)
  const end=Math.min(d.track.length,start+Math.round(beats*unit))
  if(end-start<32) throw Error('Move the playhead away from the end.')
  return {start,end,beats}
}
export class Mixer {
  constructor(){
    this.decks=Object.fromEntries(decks.map(id=>[id,makeDeck(id)]))
    this.cross=0
    this.master=.76
    this.hits=0
    this.voices=new Set()
  }
  get time(){return this.ctx?.currentTime || 0}
  async enable() {
    if (this.ready) {
      if (this.ctx.state!=='running') await this.ctx.resume()
      return
    }
    if(!this.opening) this.opening=this.open().catch(async err=>{
      await this.ctx?.close().catch(()=>{})
      this.ctx=null
      this.ready=false
      for(const key of ['nodes','bus','volume','scope','spectrum','delay','feedback','echoReturn','pads','rec'])this[key]=null
      this.opening=null
      throw err
    })
    await this.opening
  }
  async open(){
    if(!globalThis.AudioContext || !globalThis.isSecureContext) throw Error('Use HTTPS or localhost with Web Audio.')
    const c=this.ctx=new AudioContext({latencyHint:'interactive'})
    let timer
    try {
      await Promise.race([c.resume(), new Promise((_, reject)=>{
        timer=setTimeout(()=>reject(Error('Audio output timed out. Check your output device and try Play again.')),7000)
      })])
    } finally {clearTimeout(timer)}
    if(!c.audioWorklet) throw Error('This browser lacks AudioWorklet. Try current Chrome.')
    await c.audioWorklet.addModule(new URL('processor.js',import.meta.url))
    const gain=(value=1)=>new GainNode(c,{gain:value})
    this.bus=gain()
    this.volume=gain(this.master)
    this.scope=new AnalyserNode(c,{fftSize:512,smoothingTimeConstant:.72})
    this.spectrum=new Uint8Array(this.scope.frequencyBinCount)
    this.delay=new DelayNode(c,{delayTime:.3125,maxDelayTime:1})
    this.feedback=gain(.39)
    this.delay.connect(this.feedback).connect(this.delay)
    this.echoReturn=gain(.52)
    this.echoReturn.connect(this.bus)
    this.delay.connect(this.echoReturn)
    this.pads=gain(.65)
    this.pads.connect(this.bus)
    const compressor=new DynamicsCompressorNode(c,{threshold:-5,ratio:16,knee:3,attack:.003,release:.14})
    const ceiling=new AudioWorkletNode(c,'ceiling96',{outputChannelCount:[2]})
    ceiling.port.onmessage = e => { this.hits += e.data }
    this.bus.connect(this.volume).connect(compressor).connect(ceiling).connect(this.scope).connect(c.destination)
    if(c.createMediaStreamDestination && globalThis.MediaRecorder) {
      this.rec=c.createMediaStreamDestination()
      this.scope.connect(this.rec)
    }
    this.nodes={}
    for(const id of decks) {
      const d=this.decks[id]
      const player=new AudioWorkletNode(c,'vinyl96',{numberOfInputs:0,outputChannelCount:[2]})
      const eq=(type,frequency)=>new BiquadFilterNode(c,{type,frequency,Q:.75})
      const low=eq('lowshelf',220),mid=eq('peaking',1150),high=eq('highshelf',5200),hp=eq('highpass',20),lp=eq('lowpass',20000)
      const fader=gain(), x=gain(), send=gain(0)
      player.connect(low).connect(mid).connect(high).connect(hp).connect(lp).connect(fader).connect(x).connect(this.bus)
      x.connect(send).connect(this.delay)
      this.nodes[id]={player,low,mid,high,hp,lp,fader,x,send}
      player.port.onmessage=({data:m})=>{
        if(m.token!==d.token) return
        d.position=m.position
        d.level=m.peak
        d.reportAt=m.frame/c.sampleRate
        d.reportPlaying=m.playing
        if(m.playing && !this.firstFrame){
          this.firstFrame=true
          performance.mark('first-playing-report')
        }
      }
      player.onprocessorerror=()=>{d.playing=false;this.fault?.('Deck '+id+' audio fault. Reload to restore.')}
      if(d.track) this.upload(d)
      for(const key of ['gain','filter','echo','low','mid','high']) this.adjust(id,key,d[key])
    }
    this.fade(this.cross)
    this.ready=true
    performance.mark('graph-ready')
  }
  post(d,op,value,at) {
    this.nodes?.[d.id]?.player?.port?.postMessage({op,value,at,token:d.token})
  }
  upload(d) {
    this.post(d,'load',d.track.channels)
    this.post(d,'speed',d.track.rate/this.ctx.sampleRate*(1+d.tempo/100))
    this.post(d,'seek',d.position)
    if(d.loop) this.post(d,'loop',[d.loop.start,d.loop.end])
  }
  load(id,track){
    const d=this.decks[id]
    Object.assign(d,{track,reportAt:null,manual:false,token:d.token+1,position:0,playing:false,level:0,bpm:track.bpm,
      confidence:track.confidence,grid:0,tempo:0,loop:null,cues:Array(4).fill(null)})
    if(this.ready) this.upload(d)
  }
  unload(id){
    const d=this.decks[id]
    Object.assign(d,{track:null,reportAt:null,manual:false,token:d.token+1,position:0,playing:false,level:0,bpm:null,confidence:0,grid:0,loop:null,cues:Array(4).fill(null)})
    this.post(d,'unload')
  }
  smooth(param,value) { param.setTargetAtTime(value,this.time,.009) }
  // Only the host dispatches a validated, finite built-in transition.
  // Use actual AudioParam automation instead of racing display callbacks.
  armParameter(c){
    const n=this.nodes[c.deck]
    const arm=(param,value)=>{
      if(!this.automated)this.automated=new Set()
      this.automated.add(param)
      param.setTargetAtTime(value,c.at,.009)
    }
    if(c.op==='cross'){
      const {a,b}=equalPowerGains(c.value)
      for(const id of decks)arm(this.nodes[id].x.gain,left(id)?a:b)
    }else if(c.op==='low')arm(n.low.gain,bandGain(this.decks[c.deck],'low',c.value,n.low.gain))
    else if(c.op==='echo')arm(n.send.gain,effectState(this.decks[c.deck],{echo:c.value}).echo*.86)
    else if(c.op==='filter'){
      const hz=effectState(this.decks[c.deck],{filter:c.value})
      arm(n.hp.frequency,hz.highpassHz);arm(n.lp.frequency,hz.lowpassHz)
    }else throw Error('Unsupported audio-clock operation.')
  }
  clearParameters(){
    if(!this.automated?.size)return
    for(const param of this.automated)param.cancelScheduledValues(this.time)
    this.automated.clear()
    this.fade(this.cross)
    for(const id of decks)for(const op of ['low','filter','echo'])this.adjust(id,op,this.decks[id][op])
  }
  fade(value) {
    this.cross=clamp(value,-1,1)
    const {a,b}=equalPowerGains(this.cross)
    if(this.nodes) for(const id of decks) this.smooth(this.nodes[id].x.gain,left(id)?a:b)
  }
  adjust(id,op,v){
    const d=this.decks[id],n=this.nodes?.[id]
    if(!d)throw Error('Unknown deck.')
    validatePerformanceSetting(op,v)
    d[op]=v
    if(!n) return
    if(op==='tempo' && d.track) this.post(d,'speed',d.track.rate/this.ctx.sampleRate*(1+v/100))
    if(op==='gain') this.smooth(n.fader.gain,v*v)
    const band=Object.hasOwn(EQ_KILL_KEYS,op)?op:Object.keys(EQ_KILL_KEYS).find(k=>EQ_KILL_KEYS[k]===op)
    if(band)this.smooth(n[band].gain,bandGain(d,band,d[band],n[band].gain))
    if(['filter','echo','fxPreset','fxAmount'].includes(op)) {
      const f=effectState(d)
      this.smooth(n.hp.frequency,f.highpassHz)
      this.smooth(n.lp.frequency,f.lowpassHz)
      this.smooth(n.send.gain,f.echo*.86)
    }
  }
  setMaster(value) {
    this.master=clamp(value,0,1)
    if(this.volume) this.smooth(this.volume.gain,this.master)
  }
  play(id,value,seconds) {
    const d=this.decks[id]
    if(!d.track || !this.ready) throw Error('Load a track and enable audio first.')
    d.playing=value
    this.post(d,'play',value,seconds==null?undefined:Math.round(seconds*this.ctx.sampleRate))
  }
  loop(id,value) {
    const d=this.decks[id]
    d.loop=value
    this.post(d,'loop',value?[value.start,value.end]:null)
  }
  seek(id,frame){
    const d=this.decks[id]
    this.loop(id,null)
    d.position=clamp(Math.round(frame),0,d.track.length-1)
    this.post(d,'seek',d.position)
  }
  stop(){
    this.clearParameters()
    for(const d of Object.values(this.decks)) {
      if(this.ready&&d.track) this.play(d.id,false)
      d.playing=false;d.level=0
      this.post(d,'jog',1)
    }
    for(const v of [...this.voices]) this.releaseVoice(v)
    if(this.ready){
      this.delay.disconnect()
      this.feedback.disconnect()
      const old=this.delay
      this.delay=new DelayNode(this.ctx,{delayTime:.3125,maxDelayTime:1})
      this.delay.connect(this.feedback).connect(this.delay)
      this.delay.connect(this.echoReturn)
      for(const {send} of Object.values(this.nodes)) {send.disconnect(old);send.connect(this.delay)}
    }
  }
  sample(track,start,frames,rate=1,morph=0){
    if(!this.ready || this.voices.size>=MAX_SAMPLE_VOICES) throw Error('Pad voice limit reached or audio unavailable.')
    const spec=sampleSpec(track,start,frames,rate,morph)
    const buffer=this.ctx.createBuffer(track.channels.length,spec.len,track.rate)
    track.channels.forEach((ch,i)=>fillMorph(buffer.getChannelData(i),ch,start,spec))
    const v=new AudioBufferSourceNode(this.ctx,{buffer,playbackRate:rate})
    const env=this.ctx.createGain(),t=this.time
    env.gain.setValueAtTime(0,t)
    env.gain.linearRampToValueAtTime(.85,t+Math.min(.004,spec.duration*.25))
    env.gain.linearRampToValueAtTime(0,t+spec.duration)
    this.voices.add(v)
    v.onended=()=>this.releaseVoice(v,false)
    v.cleanup=()=>{v.disconnect();env.disconnect()}
    try{v.connect(env).connect(this.pads);v.start()}catch(err){this.releaseVoice(v,false);throw err}
  }
  releaseVoice(v,stop=true){
    if(!this.voices.delete(v))return
    if(stop){try{v.stop()}catch{}}
    v.cleanup?.()
  }
  record(done){
    if(!this.rec) throw Error('Recording is unavailable in this browser.')
    if(this.recorder)throw Error('Finish the current recording first.')
    const parts=[]
    let bytes=0,truncated=false
    const type=['audio/webm;codecs=opus','audio/ogg;codecs=opus','audio/mp4'].find(t=>MediaRecorder.isTypeSupported(t))
    const r=new MediaRecorder(this.rec.stream,type?{mimeType:type}:{})
    r.ondataavailable=e=>{
      if(truncated||!e.data.size)return
      if(bytes+e.data.size>RECORD_LIMIT_BYTES){
        truncated=true
        if(r.state==='recording')r.stop()
        return
      }
      bytes+=e.data.size;parts.push(e.data)
    }
    // Do not offer a possibly malformed/truncated container as a valid recording.
    r.onstop=()=>{ clearTimeout(this.recTimer); this.recorder=null; done(new Blob(truncated?[]:parts,{type:r.mimeType}),{truncated}) }
    r.onerror=()=>{truncated=true;if(r.state==='recording')r.stop()}
    r.start(1000)
    this.recorder=r
    this.recTime=this.time
    this.recTimer=setTimeout(()=>{ if(r.state==='recording') r.stop() },30*60*1000)
  }
}
