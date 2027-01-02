// R04 sampled, read-only timing. No renderer, DOM, audio command, or grant.
export const TIMING_LIMITS=Object.freeze({
 clockUs:86_400_000_000, reportAgeUs:100_000, reportLeadUs:10_000, tickGapUs:100_000,
 clockDriftUs:35_000, sourceDriftUs:25_000, settleUs:100_000, leadUs:750_000,
 armLeadUs:100_000,horizonUs:8_000_000, lateUs:80_000
})
const L=TIMING_LIMITS
const finite=n=>typeof n==='number'&&Number.isFinite(n)
const int=(n,min=0,max=L.clockUs)=>Number.isSafeInteger(n)&&n>=min&&n<=max
const inRange=(n,min,max)=>finite(n)&&n>=min&&n<=max
const rate=s=>s.sampleRate*(1+s.pitch/100)
const age=s=>s.audioUs-s.reportUs
const project=s=>s.position+age(s)*rate(s)/1e6
const signature=s=>JSON.stringify([s.deck,s.contextGeneration,s.contextStateRevision,s.scope,s.token,s.sampleRate,s.length,s.bpm,s.grid,s.pitch,s.cueFrame,s.confidence,s.manual])
export function sampleStatus(s){
 if(!s||!int(s.tickUs)||!int(s.contextGeneration,1,65535)||!int(s.contextStateRevision)||!int(s.scope)||!int(s.token)||!['A','B'].includes(s.deck))return 'CLOCK_UNAVAILABLE'
 if(s.permitted!==true)return 'LOCAL_HOST_REQUIRED'
 if(s.state!=='running'||!int(s.audioUs))return 'AUDIO_CLOCK_NOT_RUNNING'
 if(s.playing!==true||s.reportPlaying!==true)return 'WAIT_PLAYING_REPORT'
 if(s.loop!==false)return 'LOOP_HELD'
 if(!int(s.sampleRate,8000,384000)||!int(s.length,32,230400000)||!inRange(s.position,0,s.length)||s.position>=s.length||
   !inRange(s.bpm,40,260)||!inRange(s.pitch,-16,16)||!int(s.grid,0,s.length-1)||!inRange(s.confidence,0,1)||
   typeof s.manual!=='boolean'||(!s.manual&&s.confidence<.6))return 'GRID_UNRELIABLE'
 if(s.cueFrame!==null&&!int(s.cueFrame,0,s.length-1))return 'CUE_INVALID'
 if(!int(s.reportUs)||age(s)>L.reportAgeUs||age(s)<-L.reportLeadUs)return 'STALE_REPORT'
 const projected=project(s)
 if(projected<0||projected>=s.length)return 'SOURCE_EDGE_HELD'
 return 'VALID'
}
export function quantize(s,mode,target){
 if(sampleStatus(s)!=='VALID'||!['beat','bar','cue'].includes(mode)||!['VA','VB'].includes(target))return null
 const framesPerBeat=s.sampleRate*60/s.bpm, speed=rate(s)
 const minimum=project(s)+speed*L.leadUs/1e6
 let frame,index=null
 if(mode==='cue'){
  if(s.cueFrame===null||s.cueFrame<minimum)return null
  frame=s.cueFrame
 }else{
  const span=(mode==='bar'?4:1)*framesPerBeat
  index=Math.ceil((minimum-s.grid)/span)
  frame=Math.ceil(s.grid+index*span)
 }
 if(!int(frame,0,s.length-1))return null
 const delayUs=Math.ceil((frame-project(s))*1e6/speed)
 if(!int(delayUs,L.leadUs,L.horizonUs)||!int(s.tickUs+delayUs)||!int(s.audioUs+delayUs))return null
 return Object.freeze({mode,target,source:s.deck,targetFrame:frame,nominalIndex:index,targetTickUs:s.tickUs+delayUs,targetAudioUs:s.audioUs+delayUs,
  plannedAtUs:s.tickUs,contextGeneration:s.contextGeneration,gridKind:s.manual?'owner-bpm-corrected':'estimated',classification:'NOMINAL_PROPOSAL'})
}
// Adapter passes detached numeric snapshots only. Strict host/automation scope,
// no track name/path/PCM, no command methods, no AudioWorklet changes.
export function createTimingReader(s,m){
 let last=null,contextGeneration=0,contextStateRevision=0,listener=null
 return (deck,cue,tickUs)=>{
  const c=m.ctx??null
  if(c!==last){
   if(listener)last?.removeEventListener?.('statechange',listener)
   last=c;contextGeneration++;contextStateRevision=0
   listener=c?()=>{if(last===c)contextStateRevision++}:null
   if(listener)c.addEventListener?.('statechange',listener)
  }
  const d=m.decks[deck]
  const us=x=>finite(x)&&x>=0?Math.round(x*1e6):null
  return Object.freeze({deck,tickUs,contextGeneration,contextStateRevision,scope:s.transitionRevision,token:d?.token,
   permitted:s.human==='host'&&!s.commons?.enabled&&!s.agent?.active&&!s.replay&&!s.transfer&&d?.owner==='host',
   state:c?.state??'unavailable',audioUs:us(c?.currentTime),reportUs:us(d?.reportAt),position:d?.position,playing:d?.playing,reportPlaying:d?.reportPlaying,
   sampleRate:d?.track?.rate,length:d?.track?.length,bpm:d?.bpm,grid:d?.grid,pitch:d?.tempo,
   cueFrame:d?.cues?.[cue]??null,confidence:d?.confidence,manual:d?.manual===true,loop:!!d?.loop})
 }
}
export class TimingWitness{
 constructor(){this.reset()}
 reset(){this.previous=null;this.since=null;this.reports=0;this.ready=false;this.plan=null;this.armed=false;this.code='WAIT_CLOCK';this.receipt=null;this.terminal=false;this.maxGapUs=0;this.serial=this.serial??0;this.due=null}
 cancel(reason='CANCELLED'){
  const existed=!!this.plan
  this.plan=null;this.armed=false;this.due=null
  if(existed){this.terminal=true;this.code=reason}else if(!this.receipt&&!this.terminal)this.code=reason
  return existed
 }
 invalidate(reason,s=null){
  this.cancel(reason);this.ready=false;this.previous=s;this.since=s?.tickUs??null;this.reports=0;this.maxGapUs=0;if(!this.terminal)this.code=reason
 }
 observe(s){
  // A scheduling gap is known from presentation time even if the oldest
  // post-stall audio report is also stale. Preserve first terminal cause.
  if(this.previous&&int(s?.tickUs)&&s.tickUs-this.previous.tickUs>L.tickGapUs){
   this.invalidate('PRESENTATION_STALL');return null
  }
  const status=sampleStatus(s)
  if(status!=='VALID'){this.invalidate(status);return null}
  const prev=this.previous
  if(prev){
   const gap=s.tickUs-prev.tickUs,ac=s.audioUs-prev.audioUs,rc=s.reportUs-prev.reportUs
   if(signature(s)!==signature(prev)){this.invalidate('SCOPE_OR_GRID_CHANGED',s);return null}
   if(gap<0||ac<0||rc<0){this.invalidate('CLOCK_REGRESSION',s);return null}
   if(gap===0){
    if(ac!==0||rc!==0||s.position!==prev.position)this.invalidate('CLOCK_REGRESSION',s)
    return null
   }
   if(gap>L.tickGapUs){this.invalidate('PRESENTATION_STALL',s);return null}
   if(Math.abs(ac-gap)>L.clockDriftUs){this.invalidate('CLOCK_DRIFT',s);return null}
   if(Math.abs(s.position-prev.position-rc*rate(s)/1e6)>L.sourceDriftUs*rate(s)/1e6||
       (rc===0&&s.position!==prev.position)){this.invalidate('SOURCE_DISCONTINUITY',s);return null}
   this.maxGapUs=Math.max(this.maxGapUs,gap)
   if(rc>0)this.reports++
  }else{this.since=s.tickUs;this.reports=0}
  this.previous=s;this.ready=this.reports>=2&&s.tickUs-this.since>=L.settleUs
  if(!this.plan){if(!this.receipt&&!this.terminal)this.code=this.ready?'READY_ESTIMATE':'SETTLING';return null}
  const p=this.plan
  if(!this.armed){
   if(p.targetTickUs-s.tickUs<L.armLeadUs||p.targetAudioUs-s.audioUs<L.armLeadUs)this.cancel('PROPOSAL_EXPIRED')
   return null
  }
  const presentationDeviationUs=s.tickUs-p.targetTickUs,audioDeviationUs=s.audioUs-p.targetAudioUs
  const sourceDeviationUs=Math.round((project(s)-p.targetFrame)*1e6/rate(s))
  if(presentationDeviationUs>L.lateUs||audioDeviationUs>L.lateUs||sourceDeviationUs>L.lateUs||
      Math.abs(presentationDeviationUs-audioDeviationUs)>L.clockDriftUs){
   this.cancel('LATE_OR_DRIFT_HELD');return null
  }
  // Do not execute from a timer/beat label alone. Require the sampled clocks
  // and projected source to cross the frozen target, then consume exactly once.
  if(presentationDeviationUs<0||audioDeviationUs<0||sourceDeviationUs<0)return null
  this.plan=null;this.armed=false
  this.code='DUE_OBSERVED'
  this.due=Object.freeze({...p,observedTickUs:s.tickUs,observedAudioUs:s.audioUs,observedWindowStartUs:prev?.tickUs??s.tickUs,sourceDeviationUs,audioDeviationUs,
   reportAgeUs:age(s),maxTickGapUs:this.maxGapUs});return this.due
 }
 propose(mode,target){
  if(this.plan){this.cancel('REPEATED_PROPOSAL_HELD');return null}
  this.receipt=null;this.terminal=false
  if(!this.ready||!this.previous){this.code='WAIT_STABLE_REPORTS';return null}
  const p=quantize(this.previous,mode,target)
  if(!p){this.code='NO_BOUNDED_TARGET';return null}
  if(this.serial>=1_000_000){this.code='REQUEST_CAP_HELD';return null}
  this.plan=Object.freeze({...p,request:++this.serial})
  this.armed=false;this.code='PROPOSAL_READY';this.maxGapUs=0
  return this.plan
 }
 arm(request,nowUs){
  if(!this.plan||this.armed||request!==this.plan.request||!this.ready||!int(nowUs)||!this.previous||
    nowUs<this.previous.tickUs||nowUs-this.previous.tickUs>L.tickGapUs||
    this.plan.targetTickUs-nowUs<L.armLeadUs||this.plan.targetAudioUs-this.previous.audioUs<L.armLeadUs){
   this.cancel('ARM_REFUSED');return false
  }
  this.armed=true;this.code='ARMED';return true
 }
 complete(due,applyUs,drawn,applyStartUs=due?.observedTickUs){
  if(this.code!=='DUE_OBSERVED'||!due||due!==this.due||due.request!==this.serial||!int(applyUs)||!int(applyStartUs)||applyStartUs<due.observedTickUs||applyUs<applyStartUs)return false
  const deviationUs=applyUs-due.targetTickUs
  this.code=drawn?(deviationUs<=L.lateUs?'APPLIED_OBSERVED':'APPLIED_LATE_UNQUALIFIED'):'FRAME_HELD'
  this.receipt=Object.freeze({...due,appliedTickUs:drawn?applyUs:null,deviationUs:drawn?deviationUs:null,submissionDeviationRangeUs:drawn?Object.freeze([applyStartUs-due.targetTickUs,deviationUs]):null,classification:this.code});this.due=null
  return true
 }
}
