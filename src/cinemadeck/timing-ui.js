import {TimingWitness} from './timing.js'

// Volatile local UI; offers never call the mixer or write a take. Actual
// application is delegated only to the existing host visual cut.
export function installTiming({panel,host,read,visualToken,applyCut}){
 const root=panel.querySelector('#cinemaTiming'),q=id=>root.querySelector('#'+id)
 const witness=new TimingWitness()
 let origin=null,locked=null,armGesture=null
 const now=()=>Math.round(performance.now()*1000)
 const tickUs=()=>origin===null?0:now()-origin
 const mode=()=>q('cinemaTimingMode').value
 const deck=()=>q('cinemaTimingDeck').value
 const cue=()=>Number(q('cinemaTimingCue').value)
 const target=()=>q('cinemaTimingTarget').value
 const output=q('cinemaTimingStatus')
 const detail=q('cinemaTimingDetail')
 function render(){
  const active=host(),plan=witness.plan,receipt=witness.receipt,code=witness.code
  root.dataset.status=code;root.dataset.ready=String(witness.ready)
  if(output.textContent!==code)output.textContent=code
  const desc=receipt?'Last observation: nominal target '+receipt.targetTickUs+' us; observation bracket '+receipt.observedWindowStartUs+' to '+receipt.observedTickUs+' us; applied '+(receipt.appliedTickUs??'none')+' us; presentation deviation '+(receipt.deviationUs??'unknown')+' us; canvas submission deviation range '+(receipt.submissionDeviationRangeUs?.join(' to ')??'unknown')+' us; source estimate deviation '+receipt.sourceDeviationUs+' us; sampled clock deviation '+receipt.audioDeviationUs+' us; report age '+receipt.reportAgeUs+' us; maximum tick gap '+receipt.maxTickGapUs+' us. Canvas submission, not displayed frame or audio phase.':
   plan?'Nominal '+plan.mode+' from audio '+plan.source+' / '+plan.gridKind+'; source frame '+plan.targetFrame+'; target presentation '+plan.targetTickUs+' us; '+plan.target+' cut. Confirm this exact one-use proposal.':
   'Wait for fresh, steady playback reports; no reliable grid or clock means no cut. Cue uses a future stored audio cue; bar means four estimated beats. No phase lock.'
  if(detail.textContent!==desc)detail.textContent=desc
  for(const id of ['cinemaTimingDeck','cinemaTimingMode','cinemaTimingTarget'])q(id).disabled=!active
  q('cinemaTimingCue').disabled=!active||mode()!=='cue'
  q('cinemaTimingPropose').disabled=!active||!witness.ready||!!plan||visualToken(target())===null
  q('cinemaTimingArm').disabled=!active||!plan||witness.armed
  q('cinemaTimingCancel').disabled=!active||!plan
 }
 function invalidate(reason){
  const wasPending=!!witness.plan
  witness.invalidate(reason);locked=null;armGesture=null
  if(wasPending)render()
 }
 function clear(reason='VISUAL_SCOPE_CLEARED'){
  witness.reset();witness.code=reason;locked=null;armGesture=null;origin=null;render()
 }
 function sample(){
  if(origin===null)origin=now()
  return read(deck(),cue(),tickUs())
 }
 function step(){
  if(!host())return
  if(witness.plan&&(!locked||visualToken(locked.id)!==locked.token))invalidate('VISUAL_TARGET_CHANGED')
  const due=witness.observe(sample())
  if(due){
   const began=tickUs()
   const drawn=!!locked&&locked.id===due.target&&visualToken(locked.id)===locked.token&&applyCut(due.target)===true
   witness.complete(due,tickUs(),drawn,began);locked=null
  }
  render()
 }
 const armButton=q('cinemaTimingArm')
 const captureArm=()=>{armGesture=host()&&!armButton.disabled?witness.plan?.request??null:null}
 armButton.addEventListener('pointerdown',captureArm)
 armButton.addEventListener('pointercancel',()=>{armGesture=null})
 armButton.addEventListener('keydown',e=>{if(!e.repeat&&['Enter',' '].includes(e.key))captureArm()})
 root.addEventListener('change',()=>{invalidate('TIMING_SELECTION_CHANGED');render()})
 root.addEventListener('click',e=>{
  if(!host())return
  const b=e.target.closest('button');if(!b||b.disabled)return
  if(b.id==='cinemaTimingCancel'){witness.cancel();locked=null;armGesture=null}
  if(b.id==='cinemaTimingPropose'){
   step()
   const id=target(),token=visualToken(id)
   if(token!==null){const plan=witness.propose(mode(),id);locked=plan?{id,token}:null;armGesture=null}
  }
  if(b.id==='cinemaTimingArm'){
   const requested=armGesture;armGesture=null
   step()
   const plan=witness.plan
   if(plan&&(!e.isTrusted||requested!==plan.request)){invalidate('STALE_ARM_GESTURE')}
   else if(!plan||!locked||visualToken(locked.id)!==locked.token){invalidate('VISUAL_TARGET_CHANGED')}
   else if(!witness.arm(plan.request,tickUs()))locked=null
  }
  render()
 })
 // Any other manual visual control cancels a pending cut. No surprise
 // takeover after clicking fade, moving fader, picking, or seeking.
 for(const name of ['click','input','change'])panel.addEventListener(name,e=>{
  if(!root.contains(e.target)&&witness.plan)invalidate('MANUAL_VISUAL_OVERRIDE')
 },true)
 render()
 return {step,clear,invalidate}
}
