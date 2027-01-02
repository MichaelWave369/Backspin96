import {installCinemaDeck} from './cinemadeck/preview-ui.js'
import {createTimingReader} from './cinemadeck/timing.js'
import {installPerformanceControls} from './performance-controls.js'
import {installPhraseLab} from './phrase-ui.js'
import {logicalCross,physicalCross} from './crossfader-ui.js'
import {Crate,Mixer,decks,clamp,other,ActionEpoch,pinnedTracks} from './audio.js'
import {Console96} from './console.js'
import {$,$$,icon,clock,deckMarkup,mixerMarkup,refresh,meters,updateDials,wave} from './view.js'
import {attachCommons} from './commons.js'
import {ManualPlanReview,exampleManualPlan} from './external-plan.js'
import {installLibrary} from './crate-ui.js'
import {installPanels} from './panels.js'
const m=new Mixer(),crate=new Crate(),actions=new ActionEpoch()
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
const options={reduced:reduced.matches,mirror:false,intensity:.55,awake:false}
const modal=$('#modal')
const notice=msg=>{ $('#line').textContent=msg; $('#dialogNote').textContent=modal.open?msg:'' }
const warn=e=>notice(e.message||String(e))
function guard(fn){return (...args)=>{try{Promise.resolve(fn(...args)).catch(warn)}catch(e){warn(e)}}}
function save(file,data){
  const content=data instanceof Blob?data:new Blob([JSON.stringify(data,null,2)],{type:'application/json'})
  const a=document.createElement('a')
  a.href=URL.createObjectURL(content);a.download=file;a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
for(const i of $$('i[data-icon]'))i.innerHTML=icon(i.dataset.icon)
for(const id of ['A','B'])$('#'+id).innerHTML=deckMarkup(id)
$('#mixer').innerHTML=mixerMarkup()
const target=()=>m.decks.B.playing&&(!m.decks.A.playing||m.cross>.05)?'A':'B'
let dirty=true,ui,performanceControls,phraseLab
function paint(id,op) {
  if(!['low','mid','high','gain','filter','echo','master','cross'].includes(op)) dirty=true
  if(op==='cross'&&!s.agent.active)$('#handoff span').textContent='Mix to '+target()
  if(op==='cross'||op==='gain'||op==='echo'||op==='filter'||op==='tempo'||op==='low'||op==='mid'||op==='high'||op==='master'){
    const field=$('#cabinet input[data-id="'+id+'"][data-param="'+op+'"]')
    if(field){field.value=op===`cross`?physicalCross(m.cross,!!m.hamster):(m.decks[id]||m)[op];updateDials(field)}
  }
}
const s=new Console96(m,crate.tracks,notice,paint)
s.commons=attachCommons(s,m)
crate.protect=()=>pinnedTracks(s)
const manualDialog=$('#manualPlanDialog'),manualReview=new ManualPlanReview(s)
const manualText=$('#manualText'),manualCommit=$('#manualCommit'),manualStatus=$('#manualStatus')
let manualRevision=0
function clearManual(){manualRevision++;manualReview.clear();manualCommit.disabled=true;$('#manualSummary').textContent=''}
$('#manualPlan').onclick=()=>{clearManual();manualStatus.textContent='';manualDialog.showModal()}
$('#manualClose').onclick=()=>manualDialog.close()
manualDialog.addEventListener('close',clearManual)
manualText.oninput=clearManual
$('#manualExample').onclick=()=>{clearManual();manualText.value=exampleManualPlan}
$('#manualPreview').onclick=async()=>{
 clearManual();manualStatus.textContent=''
 try{
  const text=manualText.value,revision=manualRevision
  await enable()
  if(!manualDialog.open||revision!==manualRevision||text!==manualText.value)return
  const plan=manualReview.preview(text)
  $('#manualSummary').textContent=[
   'Source: unverified manual JSON; no live agent',
   'Requested capabilities: '+plan.caps.join(', '),
   'Declared decks: '+plan.decks.join(', '),
   ...(plan.caps.includes('cross')?['Crossfader affects all four decks. Loaded tracks must be approved.']:[]),
   ...plan.commands.map(c=>c.at+'s: '+c.deck+' '+c.op+' '+c.value+' | '+c.why)
  ].join('\n')
  manualCommit.disabled=false
  manualStatus.textContent='Exact preview valid for 30 seconds. Check the requested moves before arming.'
 }catch(e){manualStatus.textContent=e.message}
}
manualCommit.onclick=()=>{
 try{
  manualReview.commit(manualText.value)
  manualDialog.close()
  notice('Manual proposal armed once. Human takeover or Esc cancels it.')
 }catch(e){manualStatus.textContent=e.message}
 finally{clearManual()}
}
m.fault=msg=>{stop();notice(msg)}
function prefs(){
  document.body.classList.toggle('mirror',options.mirror)
  document.body.classList.toggle('reduced',options.reduced)
}
let pending=0
async function enable(){
  const epoch=actions.capture()
  if(!m.ready||m.ctx.state!=='running'){
    if(pending)throw Error('Audio is starting. Please wait or take over.')
    pending++;paint()
    try{await m.enable()}finally{if(epoch===actions.capture()){pending--;paint()}}
  }
  actions.check(epoch)
  $('#statusDot').classList.add('on')
  $('#audioState').textContent='Audio on'
  $('#engineState').textContent=(m.ctx.sampleRate/1000)+' kHz  ·  Local only'
}
let pickId='A',pickEpoch
$('#pick').oncancel=()=>{pickEpoch=undefined}
function pick(id){
 if(s.human!=='host')throw Error('Only the host imports audio.')
 pickId=id;pickEpoch=actions.capture()
 $('#pick').value=''
 $('#pick').click()
}
$('#pick').onchange=guard(async e=>{
 const file=e.target.files[0],id=pickId,opened=pickEpoch
 pickEpoch=undefined
 if(!file||s.human!=='host'||(opened!=null&&opened!==actions.capture()))return
 await enable()
 notice('Decoding locally · the current track can keep playing.')
 const epoch=actions.capture()
 const token=m.decks[id].token
 let track
 pending++;paint()
 try{track=await crate.import(file,m.ctx,{check:()=>actions.check(epoch)})}
 finally{if(epoch===actions.capture()){pending--;paint()}}
 actions.check(epoch)
 if(s.human==='host'&&token===m.decks[id].token&&!m.decks[id].playing&&!s.agent.active&&!s.live&&!s.replay&&!s.battleActive) {
   s.action(id,'select',track.id)
   notice('Loaded on '+id+' · '+track.name)
 } else notice('Added to crate. Use the track title to load it when ready.')
 ui.rerender()
})
ui=installPanels({s,m,crate,options,prefs,pick,save,notice,enable,guard,paint,stop,scopeChange})
const library=installLibrary({crate,m,s,actions,enable,notice,paint,ui,save,stop})
performanceControls=installPerformanceControls({s,m,actions,enable,paint,notice})
phraseLab=installPhraseLab({s,m,notice,paint})
const cinema=installCinemaDeck({allowed:()=>s.human==='host',readAudioCross:()=>m.cross,readTiming:createTimingReader(s,m)})
// An activation that began before a stop must not restart a deck on release.
let pointerEpoch,spaceEpoch
document.addEventListener('pointerdown',()=>{pointerEpoch=actions.capture()},true)
document.addEventListener('keydown',e=>{if(e.code==='Space'&&!e.repeat)spaceEpoch=actions.capture()},true)
document.addEventListener('keyup',e=>{
  if(e.code==='Space'&&spaceEpoch!==undefined){
    if(spaceEpoch!==actions.capture())e.preventDefault()
    spaceEpoch=undefined
  }
},true)
document.addEventListener('click',e=>{
  if(!e.detail)return
  const old=pointerEpoch
  pointerEpoch=undefined
  if(old!=null&&old!==actions.capture()){
    e.preventDefault();e.stopImmediatePropagation()
  }
},true)
// A role, approval, or event scope roundtrip must not resurrect a pending
// activation. This invalidates review/async authority without pausing decks.
function scopeChange(){
  cinema.clear()
  s.transitionRevision++;actions.invalidate();pending=0
  if(s.replay)s.replay=null
  performanceControls?.clear('Scope changed. Preview or select again.');phraseLab?.clear();library.cancel();clearManual();paint()
}
function stop(){
  cinema.clear()
  performanceControls?.clear(`All pending performance controls cancelled.`);library.cancel()
  actions.invalidate();pending=0;phraseLab?.clear();paint()
  clearManual()
  s.commons.permit(false);s.stop();ui.cancel();notice('All decks, effects and scheduled performances stopped.')
}
$('#stop').onclick=stop
$('#override').onclick=()=>{
  stop();s.human='host'
  for(const d of Object.values(m.decks))d.owner='host'
  s.fxGuest=s.padGuest=s.armed=false
  paint();notice('Host control restored. All playback and scheduled moves stopped.')
}
$('#handoff').onclick=guard(async()=>{
 const to=target()
 await enable()
 s.run(to,s.dj,8,true)
})
if(!globalThis.MediaRecorder || !globalThis.AudioContext?.prototype.createMediaStreamDestination){
 $('#rec').disabled=true;$('#rec').title='Recording unavailable in this browser'
}
$('#rec').onclick=guard(async()=>{
 if(s.human!=='host')throw Error('Host controls recording.')
 await enable()
 if(m.recorder){if(m.recorder.state==='recording')m.recorder.stop();return}
 m.record((blob,{truncated})=>{
   const ext=blob.type.includes('mp4')?'m4a':blob.type.includes('ogg')?'ogg':'webm'
   if(blob.size)save('Backspin96-'+Date.now()+'.'+ext,blob)
   $('#rec').classList.remove('live');$('#rec b').textContent='REC';$('#rec time').textContent='00:00'
   s.log.push('record',{status:'stop',bytes:blob.size,mime:blob.type})
   notice(truncated?'Recording stopped at the memory limit or encoder error; no invalid file saved.':blob.size?'Master take saved locally.':'Browser returned no audio.')
 })
 s.log.push('record',{status:'start',time:m.time})
 $('#rec').classList.add('live');$('#rec b').textContent='STOP'
 notice('Recording master audio · 30 minutes or 64 MiB maximum.')
})
const deckAction=guard(async(id,op,clear=false)=>{
 const d=m.decks[id]
 if(op==='import')return pick(id)
 if(op==='info')return ui.show('track',id)
 if(!d.track)throw Error('Wait for a track or import a local file.')
 if(op==='play'||op==='cue'){
   await enable()
   s.action(id,op,op==='play'?!d.playing:false)
   notice('Deck '+id+(d.playing?' playing.':op==='cue'?' returned to start.':' paused.'))
 } else if(op==='sync')s.sync(id)
 else if(op.startsWith('cue'))s.hot(id,+op.at(-1)-1,clear)
 else if(op.startsWith('loop'))s.loop(id,+op.at(-1))
})
$('#cabinet').onclick=e=>{
 const b=e.target.closest('[data-op]')
 if(b)deckAction(b.dataset.id,b.dataset.op,e.shiftKey)
}
function set(f){
 const {id,param}=f.dataset
 try{s.action(id,param,param===`cross`?logicalCross(+f.value,!!m.hamster):+f.value)}
 catch(e){warn(e);dirty=true}
}
$('#cabinet').oninput=e=>{if(e.target.dataset.param)set(e.target)}
$('#cabinet').ondblclick=e=>{
 const el=e.target
 if(el.dataset.home!=null&&el.dataset.param!=='seek'){el.value=el.dataset.home;set(el)}
}
for(const f of $$('.rotary input')){
  let anchor
  f.onpointerdown=e=>{
    e.preventDefault();f.focus();f.setPointerCapture(e.pointerId)
    anchor={y:e.clientY,val:+f.value}
  }
  f.onpointermove=e=>{
    if(!anchor||!f.hasPointerCapture(e.pointerId))return
    f.value=anchor.val+(anchor.y-e.clientY)*(f.max-f.min)/140
    set(f)
  }
  f.onlostpointercapture=()=>{anchor=null}
  f.onmousedown=e=>e.preventDefault()
}
for(const disc of $$('.disc')){
 const id=disc.dataset.id
 let state
 const angle=e=>{
   const r=disc.getBoundingClientRect()
   return Math.atan2(e.clientY-r.top-r.height/2,e.clientX-r.left-r.width/2)
 }
 disc.onpointerdown=e=>{
   if(e.button!==0)return
   state={theta:angle(e),time:e.timeStamp,drag:false,epoch:actions.capture()}
   disc.setPointerCapture(e.pointerId)
 }
 disc.onpointermove=guard(e=>{
   if(!state||state.epoch!==actions.capture()||!disc.hasPointerCapture(e.pointerId))return
   const theta=angle(e)
   const delta=Math.atan2(Math.sin(theta-state.theta),Math.cos(theta-state.theta))
   if(Math.abs(delta)<.018)return
   const elapsed=Math.max(4,e.timeStamp-state.time)
   state={theta,time:e.timeStamp,drag:true,epoch:state.epoch}
   const d=m.decks[id]
   if(d.playing)s.action(id,'jog',clamp(delta*1800/(elapsed*2*Math.PI),-4,4))
   else if(d.track)s.action(id,'seek',clamp((d.position/d.track.rate+delta*1.8/(2*Math.PI))/d.track.duration,0,1))
 })
 disc.onlostpointercapture=guard(e=>{
   if(state?.drag&&state.epoch===actions.capture()&&m.decks[id].playing)s.action(id,'jog',1)
   state=null
 })
 disc.onpointerup=()=>{if(state&&state.epoch===actions.capture()&&!state.drag)deckAction(id,'play')}
 disc.onclick=e=>{if(e.detail===0)deckAction(id,'play')}
}
document.addEventListener('keydown',guard(async e=>{
 if(e.code==='Escape'){e.preventDefault();stop();if(modal.open)modal.close();if(manualDialog.open)manualDialog.close();if(library.modal.open)library.modal.close();return}
 if(e.repeat||e.ctrlKey||e.metaKey||e.altKey)return
 if(e.key.toLowerCase()==='x'&&!e.target.matches('input,select,textarea,[contenteditable]')){
   $('#override').click();return
 }
 if(modal.open||manualDialog.open||library.modal.open||e.target.closest('#cinemaDeck'))return
 if(e.target.matches('input,select,textarea,[contenteditable]'))return
 const key=e.key.toLowerCase()
 if(key==='?' )return ui.show('keys')
 if(key===' '&&e.target.closest('button'))return
 if(key===' '){e.preventDefault();await enable();if(m.decks.A.playing||m.decks.B.playing)stop();else for(const id of ['A','B'])s.action(id,'play',true);return}
 if(['a','s','k','l'].includes(key))return deckAction(['a','s'].includes(key)?'A':'B',['a','k'].includes(key)?'play':'cue')
 if('12345678'.includes(key)&&key.length===1)return s.hot(+key<=4?'A':'B',(+key-1)%4,e.shiftKey)
 if(['[',']','\\'].includes(key))s.action('Mix','cross',logicalCross(key==='['?-1:key===']'?1:0,!!m.hamster))
}))
let last=0
function render(t){
 requestAnimationFrame(render)
 cinema.tick(t)
 if(dirty) {
   dirty=false
   refresh(m)
   $('#agentName').textContent=s.agent.active?.name||s.dj.name
   $('#agentLight').classList.toggle('on',!!s.agent.active)
   $('#mode').textContent=s.agent.active?.kind==='manual-proposal'?'MANUAL PLAN':s.agent.active?'MIXING':'SCRIPTED'
   $('#handoff').disabled=!!(s.agent.active||s.replay||s.human!=='host')
   $('#handoff span').textContent=s.agent.active?'Mixing…':'Mix to '+target()
   $('#override').disabled=!(pending||s.agent.active||s.replay||s.human==='guest'||s.transfer||s.battleActive||s.live||Object.values(m.decks).some(d=>d.owner==='guest'||d.playing))
   ui.update();performanceControls?.refresh();phraseLab?.refresh();cinema.refresh()
 }
 if(t-last<(options.reduced?140:28))return
 last=t
 phraseLab?.tick()
 meters(m,!options.reduced)
 if($('#count').textContent!==String(s.log.events.length)) $('#count').textContent=s.log.events.length
 if(m.recorder)$('#rec time').textContent=clock(m.time-m.recTime)
 if(m.ready) {
  m.scope.getByteFrequencyData(m.spectrum)
  const status=m.ctx.state==='running'?'Audio on':'Audio suspended'
  if($('#audioState').textContent!==status)$('#audioState').textContent=status
 }
 ui.tick()
}
setInterval(()=>{if(!s.agent.active&&!s.transfer&&!s.capture&&!s.replay)return;try{s.tick()}catch(e){s.agent.stop(m.time,'fault');s.replay=null;warn(e)}},12)
window.addEventListener('resize',()=>{for(const id of ['A','B'])wave(id,m.decks[id])})
window.addEventListener('pagehide',stop)
window.addEventListener('beforeunload',e=>{if(m.recorder||Object.values(m.decks).some(d=>d.playing)){e.preventDefault();e.returnValue=''}})
prefs()
requestAnimationFrame(render)
performance.mark('controls-ready')
document.documentElement.dataset.booth='preparing'
Promise.all(['A','B'].map(async id=>{
 const t=await crate.demo(id)
 if(!m.decks[id].track)s.action(id,'select',t.id)
 // Metadata must not wait for the next animation frame or the second worker job.
 refresh(m)
 performance.mark('deck-visible-'+id)
})).then(()=>{
 ui.refreshCrate()
 document.documentElement.dataset.booth='ready'
 performance.mark('demos-ready')
 notice('Press Play or choose a folder in Crate96.')
}).catch(e=>{document.documentElement.dataset.booth='failed';warn(e)})
