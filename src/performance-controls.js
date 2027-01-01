import {TransitionReview} from './transition-review.js'
import {physicalCross} from './crossfader-ui.js'

// The performance surface does not grant agent capabilities. Only the local
// host can review a transition or alter these human-only mixer settings.
export function installPerformanceControls({s,m,actions,enable,paint,notice}){
 const root=document.querySelector('#performanceMix')
 if(!root)throw Error('Performance mixer controls missing.')
 const q=id=>root.querySelector('#'+id)
 const review=new TransitionReview(s)
 let previewed=false,busy=false,revision=0
 const status=msg=>{q('mixStatus').textContent=msg;notice(msg)}
 const host=()=>{if(s.human!=='host'||s.commons?.enabled)throw Error('Local host control required. Take over before using performance controls.')}
 const selectedDeck=()=>q('mixFxDeck').value
 const killName=band=>'kill'+band[0].toUpperCase()+band.slice(1)
 function clear(message='Review cleared. Select a mode to preview.'){revision++;review.clear();previewed=false;q('mixStatus').textContent=message;q('mixPreviewSummary').textContent='Select a mode and preview one transition.';refresh()}
 function refresh(){
   const allowed=s.human==='host'&&!s.commons?.enabled
   q('mixControls').disabled=!allowed
   for(const el of root.querySelectorAll('[data-mix-op]'))el.disabled=!allowed||busy
   const reverse=!!m.hamster
   q('mixHamster').setAttribute('aria-pressed',String(reverse))
   q('mixDirection').textContent=reverse?'LEFT B · RIGHT A':'LEFT A · RIGHT B'
   const cross=document.querySelector('#cabinet input[data-param=cross]')
   if(cross){cross.value=physicalCross(m.cross,reverse);cross.setAttribute('aria-label',reverse?'Crossfader reverse: left B, right A':'Crossfader: left A, right B')}
   const xf=document.querySelector('#mixer .xf>div')
   if(xf){const tags=xf.querySelectorAll('b');if(tags.length===2){tags[0].textContent=reverse?'B':'A';tags[1].textContent=reverse?'A':'B'}}
   for(const b of root.querySelectorAll('[data-mix-op=kill]')){
     const d=m.decks[b.dataset.deck];b.setAttribute('aria-pressed',String(!!d[killName(b.dataset.band)]));b.disabled||=d.owner==='guest'
   }
   const d=m.decks[selectedDeck()]
   for(const b of root.querySelectorAll('[data-mix-op=fx]')){
     b.setAttribute('aria-pressed',String(d?.fxPreset===b.dataset.preset));b.disabled||=!d||d.owner==='guest'
   }
   const amount=q('mixFxAmount');if(amount){amount.disabled=!allowed||busy||!d||d.owner==='guest';if(d)amount.value=d.fxAmount??1}
   const pad=Number(q('mixSamplePad').value)
   for(const b of root.querySelectorAll('[data-mix-op=sample]'))b.disabled||=!s.pads[pad]
   q('mixPreview').disabled=!allowed||busy||!!s.agent.active
   q('mixArm').disabled=!allowed||busy||!!s.agent.active||!previewed||!review.pending
   q('mixCancel').disabled=!allowed||(!previewed&&!s.agent.active&&!busy)
   for(const id of ['mixTransition','mixAutoSync','mixSyncDeck','mixFxDeck','mixSamplePad','mixMorph'])q(id).disabled=!allowed||busy
 }
 root.addEventListener('change',e=>{
   if(['mixTransition','mixAutoSync','mixSyncDeck'].includes(e.target.id)){clear();return}
   if(['mixFxDeck','mixSamplePad'].includes(e.target.id))refresh()
 })
 root.addEventListener('input',e=>{
   if(e.target.id!=='mixFxAmount')return
   try{const value=Number(e.target.value);host();clear();s.action(selectedDeck(),'fxAmount',value);paint();refresh()}catch(err){status(String(err.message||err));refresh()}
 })
 root.addEventListener('click',async e=>{
   const button=e.target.closest('[data-mix-op]');if(!button||button.disabled)return
   const {mixOp,deck,band,preset,effect}=button.dataset
   try{
     host()
     if(mixOp==='preview'){
       clear();q('mixPreviewSummary').textContent=review.propose(q('mixSyncDeck').value,{mode:q('mixTransition').value,sync:q('mixAutoSync').value});previewed=true
       status('Review the exact local transition. Run once to execute.');refresh();return
     }
     if(mixOp==='arm'){
       busy=true;refresh()
       try{await review.commit(enable);q('mixPreviewSummary').textContent='Review consumed. One local transition dispatched.';status('Reviewed mix started. Manual control or Stop all cancels automation.')}
       finally{busy=false;previewed=false;refresh()}
       return
     }
     if(mixOp==='cancel'){
       clear();s.agent.stop(s.now,'override');paint();status('Review or active automation cancelled. Playback stays under your control.');return
     }
     clear()
     if(mixOp==='hamster'){
       m.hamster=!m.hamster
       s.log.push('mixer-presentation',{hamster:m.hamster,time:s.now})
       paint();refresh();status('Crossfader direction changed; audible mix unchanged.');return
     }
     if(mixOp==='kill'){
       const op=killName(band);s.action(deck,op,!m.decks[deck][op]);status(deck+' '+band+' cut '+(m.decks[deck][op]?'on':'off')+'. Knob setting retained.');paint();refresh();return
     }
     if(mixOp==='fx'){
       s.action(selectedDeck(),'fxPreset',preset);status('FX bank: '+preset+'.');paint();refresh();return
     }
     if(mixOp==='sample'){
       const index=Number(q('mixSamplePad').value),pad=s.pads[index]
       if(!pad)throw Error('Capture a pad in MashLab first.')
       const morph=effect==='reverse'?1:Number(q('mixMorph')?.value??.5)
       const epoch=actions.capture(),version=revision,scope=s.transitionRevision;busy=true;refresh()
       try{await enable();actions.check(epoch);host();if(version!==revision||scope!==s.transitionRevision||s.pads[index]!==pad||Number(q('mixSamplePad').value)!==index||(effect!=='reverse'&&Number(q('mixMorph')?.value??.5)!==morph))throw Error('Pad changed. Select again.');s.action('Mix','sampleMorph',{index,morph});status(effect==='reverse'?'Reverse pad triggered.':'Forward/reverse morph pad triggered.')}
       finally{busy=false;paint();refresh()}
     }
   }catch(err){status(String(err.message||err));refresh()}
 })
 refresh()
 q('mixStatus').textContent='Host-only controls ready. Preview a mix or play an existing pad.'
 return {clear,refresh}
}
