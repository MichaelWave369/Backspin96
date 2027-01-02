import {admitVisual,dimensionsAllowed,durationAllowed,inspectStillHeader,HEADER_BYTES,VISUAL_MIME} from './preview-policy.js'

import {installTiming} from './timing-ui.js'

const ids=['VA','VB'], labels={
 EMPTY:'No source selected', PICKING:'Choose one local image or video', LOADING:'Probing local source',
 READY:'Decoded preview ready', STARTING:'Starting muted preview', PLAYING:'Muted preview playing', PAUSED:'Preview paused',
 ENDED:'Preview ended', CANCELLED:'Selection cancelled', TYPE_UNSUPPORTED:'Unsupported media type',
 SIZE_REFUSED:'File size outside preview limits', FORMAT_REFUSED:'Still image header unsupported or outside limits',
 CODEC_UNSUPPORTED:'Browser reports unsupported video codec/container', DECODE_ERROR:'Browser could not decode source',
 LIMIT_REFUSED:'Decoded metadata outside preview limits', TIMEOUT:'Preview probe timed out',
 PLAY_REFUSED:'Browser refused video playback', HOST_REQUIRED:'Host control required', RELEASED:'Preview released'
}
const CAP=12_000
export function installCinemaDeck({allowed,readAudioCross=()=>null,readTiming=()=>null}){
 const panel=document.querySelector('#cinemaDeck'),toggle=document.querySelector('#cinemaToggle')
 const canvas=panel.querySelector('canvas');let ctx=null,blendCanvas=null,blendCtx=null
 try{ctx=canvas.getContext('2d',{alpha:false})}catch{}
 function allocateBlend(){if(blendCtx||!ctx)return;try{blendCanvas=document.createElement('canvas');blendCanvas.width=canvas.width;blendCanvas.height=canvas.height;blendCtx=blendCanvas.getContext('2d',{alpha:false})}catch{blendCanvas=null;blendCtx=null}}
 function discardBlend(){if(blendCanvas){blendCanvas.width=0;blendCanvas.height=0};blendCanvas=null;blendCtx=null}
 const out=panel.querySelector('#cinemaProgramStatus')
 const slots=Object.fromEntries(ids.map(id=>{const el=panel.querySelector('[data-visual-deck="'+id+'"]');return [id,{id,el,gen:0,state:'EMPTY',bytes:0,media:null,picker:null,url:null,timer:null,playTimer:null,playGen:0,seek:null,cue:null,inPoint:null,outPoint:null,loop:false,note:''}]}))
 let open=false,program=null,cross=-1,fade=null,linked=false,preset='neutral',timing=null
 const fader=panel.querySelector('#cinemaCross'),link=panel.querySelector('#cinemaLink'),effect=panel.querySelector('#cinemaEffect'),fadeMs=panel.querySelector('#cinemaFadeMs')
 const tints={neutral:null,warm:'rgba(255,120,30,0.16)',cool:'rgba(30,160,255,0.16)'}
 const validCross=v=>typeof v==='number'&&Number.isFinite(v)&&v>=-1&&v<=1
 const validSeek=(v,d)=>typeof v==='number'&&Number.isFinite(v)&&Number.isFinite(d)&&d>0&&v>=0&&v<=d
 const validLoop=(a,b,d)=>validSeek(a,d)&&validSeek(b,d)&&b-a>=.25
 const host=()=>open&&allowed()&&!document.hidden
 const clearProgram=()=>{if(ctx){ctx.globalAlpha=1;ctx.fillStyle='#0b0d10';ctx.fillRect(0,0,canvas.width,canvas.height)}}
 const hasPreview=d=>d.media&&['READY','STARTING','PLAYING','PAUSED','ENDED','PLAY_REFUSED'].includes(d.state)
 const videoReady=d=>hasPreview(d)&&d.media.tagName==='VIDEO'
 const both=()=>ids.every(id=>hasPreview(slots[id]))
 const show=v=>{if(out.textContent!==v)out.textContent=v}
 function draw(d,alpha,target=ctx){
  if(!hasPreview(d)||d.seek)return false
  const m=d.media,w=m.videoWidth||m.naturalWidth,h=m.videoHeight||m.naturalHeight
  if(!w||!h||m.tagName==='VIDEO'&&(m.readyState<2||m.seeking))return false
  const k=Math.min(canvas.width/w,canvas.height/h)
  target.globalAlpha=alpha
  try{target.drawImage(m,(canvas.width-w*k)/2,(canvas.height-h*k)/2,w*k,h*k);return true}catch{return false}finally{target.globalAlpha=1}
 }
 function paintProgram(){
  clearProgram()
  if(!ctx){show('Program preview unavailable in this browser');return}
  if(!program){show('Program: no ready source selected');return}
  if(program==='MIX'){
   if(!both()||!blendCtx||!draw(slots.VA,1)){clearProgram();show('Program blend: waiting for decoded frames');return}
   blendCtx.fillStyle='#0b0d10';blendCtx.fillRect(0,0,canvas.width,canvas.height)
   if(!draw(slots.VB,1,blendCtx)){clearProgram();show('Program blend: waiting for decoded frames');return}
   ctx.globalAlpha=(cross+1)/2;ctx.drawImage(blendCanvas,0,0);ctx.globalAlpha=1
  }else if(!draw(slots[program],1)){show('Program: waiting for decoded frame');return}
  if(tints[preset]){ctx.fillStyle=tints[preset];ctx.fillRect(0,0,canvas.width,canvas.height)}
  show(program==='MIX'?'Program blend: '+Math.round((cross+1)*50)+'% VB':'Program preview: '+program+' / '+labels[slots[program].state]);return true
 }
 function mixerControls(){
  const ok=host()&&!!ctx,duo=both()&&!!blendCtx
  fader.disabled=!ok||!duo||linked;fader.value=String(cross)
  link.disabled=!ok||!duo;link.checked=linked
  effect.disabled=!ok||!program;effect.value=preset
  fadeMs.disabled=!ok||!duo||linked
  for(const b of panel.querySelectorAll('[data-cinema-fade]'))b.disabled=!ok||!duo||linked
  for(const d of Object.values(slots))d.el.querySelector('[data-visual=program]').setAttribute('aria-pressed',String(program===d.id&&hasPreview(d)))
 }
 function chooseCross(v){
  if(!validCross(v)||v>-1&&v<1&&!both())return false
  if(v===-1&&!hasPreview(slots.VA)||v===1&&!hasPreview(slots.VB))return false
  cross=v;program=v===-1?'VA':v===1?'VB':'MIX';return true
 }
 function mixRender(){for(const d of Object.values(slots))render(d,d.state);mixerControls();return paintProgram()}
 function cancelMix(){fade=null;linked=false}
 function updateTransport(d){
  const ready=videoReady(d),m=ready?d.media:null,ok=host()&&ready&&!d.seek&&!m.seeking
  const slider=d.el.querySelector('[data-seek]')
  slider.disabled=!ok;slider.max=String(m?.duration||0)
  if(document.activeElement!==slider||!ok)slider.value=String(m?.currentTime||0)
  const status=d.el.querySelector('[data-time]')
  const detail=(m?m.currentTime.toFixed(2)+' / '+m.duration.toFixed(2)+' s':'-- / -- s')+(d.seek?' / SEEKING':d.note?' / '+d.note:'')
  if(status.textContent!==detail)status.textContent=detail
  for(const b of d.el.querySelectorAll('[data-transport]')){
   const op=b.dataset.transport
   b.disabled=!ok||(op==='recall'&&d.cue===null)||(op==='loop'&&!validLoop(d.inPoint,d.outPoint,m?.duration))
   if(op==='loop')b.setAttribute('aria-pressed',String(d.loop))
  }
  const marks='Cue '+(d.cue?.toFixed(2)??'--')+' / In '+(d.inPoint?.toFixed(2)??'--')+' / Out '+(d.outPoint?.toFixed(2)??'--')
  const field=d.el.querySelector('[data-marks]');if(field.textContent!==marks)field.textContent=marks
 }
 function render(d,state,meta=''){
  d.state=state
  d.el.dataset.state=state
  d.el.querySelector('[data-visual-status]').textContent=labels[state]
  d.el.querySelector('[data-visual-meta]').textContent=meta||d.meta||'No decoded metadata'
  const ok=host(),ready=hasPreview(d),video=ready&&d.media.tagName==='VIDEO'
  for(const b of d.el.querySelectorAll('button')){
   const op=b.dataset.visual
   b.disabled=!ok||(op==='program'&&(!ready||!ctx))||(op==='play'&&(!video||d.seek||['STARTING','PLAYING'].includes(d.state)))||
    (op==='pause'&&(!video||(!d.seek&&!['STARTING','PLAYING'].includes(d.state))))||(op==='unload'&&!d.media&&!d.picker&&!d.url)
   if(op==='program')b.setAttribute('aria-pressed',String(program===d.id&&ready))
  }
  updateTransport(d)
  mixerControls()
  if(program===d.id||program==='MIX')paintProgram()
 }
 function detach(d){
  d.gen++;d.playGen++
  if(d.seek)clearTimeout(d.seek.timer);d.seek=null;d.cue=null;d.inPoint=null;d.outPoint=null;d.loop=false;d.note=''
  clearTimeout(d.timer);d.timer=null;clearTimeout(d.playTimer);d.playTimer=null
  if(d.picker){d.picker.remove();d.picker=null}
  if(d.media){
   const m=d.media;d.media=null
   if(m.tagName==='VIDEO'){m.pause();m.removeAttribute('src');m.load()}else m.removeAttribute('src')
   m.remove()
  }
  if(d.url){URL.revokeObjectURL(d.url);d.url=null}
  d.bytes=0;d.meta=''
 }
 function release(d,state='RELEASED'){timing?.invalidate('MEDIA_CHANGED');cancelMix();if(blendCtx){blendCtx.fillStyle='#0b0d10';blendCtx.fillRect(0,0,canvas.width,canvas.height)}detach(d);if(program===d.id||program==='MIX')program=null;render(d,state);paintProgram()}
 function clear(reason='VISUAL_SCOPE_CLEARED'){if(blendCtx){blendCtx.fillStyle='#0b0d10';blendCtx.fillRect(0,0,canvas.width,canvas.height)}cancelMix();preset='neutral';cross=-1;for(const d of Object.values(slots))release(d);program=null;mixRender();timing?.clear(reason)}
 function refresh(){
  toggle.disabled=!allowed()
  if(open&&!host()){clear();discardBlend();open=false;panel.hidden=true;toggle.setAttribute('aria-expanded','false')}
  for(const d of Object.values(slots))render(d,d.state)
 }
 function current(d,g){return d.gen===g&&host()}
 function mute(m){m.defaultMuted=true;m.muted=true;m.volume=0}
 function fail(d,g,state){if(current(d,g))release(d,state)}
 async function load(d,g,file){
  if(!current(d,g))return
  if(!(file instanceof File)){release(d,'CANCELLED');return}
  const other=slots[d.id==='VA'?'VB':'VA']
  const decision=admitVisual(file.size,file.type,other.bytes)
  if(decision!=='ADMITTED'){release(d,decision);return}
  d.bytes=file.size;render(d,'LOADING');d.timer=setTimeout(()=>fail(d,g,'TIMEOUT'),CAP)
  let header=null
  try{
   if(file.type.startsWith('image/')){
    header=inspectStillHeader(new Uint8Array(await file.slice(0,HEADER_BYTES).arrayBuffer()),file.type)
    if(!current(d,g))return
    if(!header){release(d,'FORMAT_REFUSED');return}
   }
   const video=file.type.startsWith('video/')
   const m=document.createElement(video?'video':'img')
   if(video&&m.canPlayType(file.type)===''){release(d,'CODEC_UNSUPPORTED');return}
   if(!current(d,g))return
   d.media=m
   if(video){
    mute(m);m.playsInline=true;m.preload='auto';m.controls=false;m.disablePictureInPicture=true;m.disableRemotePlayback=true
    m.addEventListener('volumechange',()=>{if(!m.muted||m.volume!==0)mute(m)})
   }else{m.alt='Selected '+d.id+' still preview';m.decoding='async'}
   m.addEventListener('error',()=>fail(d,g,video&&m.error?.code===4?'CODEC_UNSUPPORTED':'DECODE_ERROR'))
   const checkVideo=()=>dimensionsAllowed(m.videoWidth,m.videoHeight)&&durationAllowed(m.duration)
   if(video){
    m.addEventListener('loadedmetadata',()=>{
     if(!current(d,g))return
     if(!checkVideo()){release(d,'LIMIT_REFUSED');return}
     d.meta=m.videoWidth+' × '+m.videoHeight+' · '+m.duration.toFixed(2)+' s · muted'
     // Metadata is not yet decoded-frame evidence. Ask for first frame.
     m.preload='auto'
    })
    m.addEventListener('loadeddata',()=>{
     if(!current(d,g)||d.state!=='LOADING')return
     if(!checkVideo()){release(d,'LIMIT_REFUSED');return}
     clearTimeout(d.timer);d.timer=null;render(d,'READY')
    })
    m.addEventListener('durationchange',()=>{if(current(d,g)&&m.readyState>=1&&!checkVideo())release(d,'LIMIT_REFUSED')})
    m.addEventListener('resize',()=>{if(current(d,g)&&m.readyState>=1&&!checkVideo())release(d,'LIMIT_REFUSED')})
    m.addEventListener('ended',()=>{if(current(d,g)&&hasPreview(d)){if(d.state==='PLAYING'&&d.loop&&validLoop(d.inPoint,d.outPoint,m.duration))seek(d,d.inPoint,true);else render(d,'ENDED')}})
    m.addEventListener('seeked',()=>{if(!current(d,g)||m.seeking)return;if(d.seek)finishSeek(d,d.seek);else render(d,d.state)})
    m.addEventListener('pause',()=>{if(current(d,g)&&d.state==='PLAYING'&&m.paused&&!m.ended)render(d,'PAUSED')})
   }else m.addEventListener('load',async()=>{
    if(!current(d,g))return
    try{if(typeof m.decode==='function')await m.decode()}catch{fail(d,g,'DECODE_ERROR');return}
    if(!current(d,g))return
    if(!dimensionsAllowed(m.naturalWidth,m.naturalHeight)||!(m.naturalWidth===header.w&&m.naturalHeight===header.h||m.naturalWidth===header.h&&m.naturalHeight===header.w)){
     release(d,'LIMIT_REFUSED');return
    }
    clearTimeout(d.timer);d.timer=null;d.meta=m.naturalWidth+' × '+m.naturalHeight+' · still';render(d,'READY')
   })
   d.el.querySelector('[data-visual-monitor]').append(m)
   d.url=URL.createObjectURL(file);m.src=d.url
  }catch{fail(d,g,'DECODE_ERROR')}
 }
 function pick(d){
  if(!host())return
  release(d,'PICKING')
  const g=d.gen,p=document.createElement('input')
  p.type='file';p.accept=VISUAL_MIME.join(',');p.hidden=true
  p.setAttribute('aria-label','Choose local '+d.id+' source')
  d.picker=p
  function finish(file){
   if(!current(d,g)||d.picker!==p)return
   d.picker=null;p.remove();load(d,g,file)
  }
  p.addEventListener('change',()=>finish(p.files?.length===1?p.files[0]:null),{once:true})
  p.addEventListener('cancel',()=>finish(null),{once:true})
  d.el.append(p);render(d,'PICKING')
  try{p.click()}catch{release(d,'CANCELLED')}
 }
 function finishSeek(d,request){
  if(d.seek!==request||!current(d,request.gen))return
  const m=d.media
  clearTimeout(request.timer);d.seek=null
  const success=m.readyState>=2&&validSeek(m.currentTime,m.duration)&&Math.abs(m.currentTime-request.target)<=.15
  d.note=success?'Readback '+m.currentTime.toFixed(2)+' s':'Seek readback refused';if(!success||request.resume&&Math.abs(m.currentTime-request.target)>.02)d.loop=false
  render(d,'PAUSED');d.el.querySelector('[data-seek]').value=String(m.currentTime)
  if(success&&request.resume&&d.loop)play(d)
 }
 function seek(d,target,resume=false){
  if(!host()||!videoReady(d)||d.seek||d.media.seeking||!validSeek(target,d.media.duration))return
  const m=d.media
  pause(d);d.note=''
  const request={gen:d.gen,target,resume,timer:null};d.seek=request
  request.timer=setTimeout(()=>{if(current(d,request.gen)&&d.seek===request){d.seek=null;d.loop=false;d.note='Seek timed out';m.pause();render(d,'PAUSED')}},CAP)
  render(d,'PAUSED')
  try{m.currentTime=target;if(!m.seeking)finishSeek(d,request)}catch{clearTimeout(request.timer);d.seek=null;d.loop=false;d.note='Seek refused';render(d,'PAUSED')}
 }
 function pause(d){
  if(!hasPreview(d)||d.media.tagName!=='VIDEO')return
  if(d.seek)d.seek.resume=false
  d.playGen++;clearTimeout(d.playTimer);d.playTimer=null;d.media.pause();render(d,'PAUSED')
 }
 async function play(d){
  if(!host()||!hasPreview(d)||d.seek||d.media.seeking||d.media.tagName!=='VIDEO'||['STARTING','PLAYING'].includes(d.state))return
  const m=d.media
  if(d.loop&&validLoop(d.inPoint,d.outPoint,m.duration)&&(m.currentTime<d.inPoint-.02||m.currentTime>=d.outPoint)){seek(d,d.inPoint,true);return}
  const g=d.gen,attempt=++d.playGen
  for(const other of Object.values(slots))if(other!==d&&other.media?.tagName==='VIDEO'&&hasPreview(other))pause(other)
  mute(m);render(d,'STARTING')
  d.playTimer=setTimeout(()=>{if(current(d,g)&&attempt===d.playGen){d.playGen++;d.playTimer=null;m.pause();render(d,'PLAY_REFUSED')}},CAP)
  try{
   if(m.ended)m.currentTime=0
   await m.play()
   if(!current(d,g)||d.media!==m){m.pause();return}
   if(attempt!==d.playGen){if(!['STARTING','PLAYING'].includes(d.state))m.pause();return}
   clearTimeout(d.playTimer);d.playTimer=null;render(d,m.ended?'ENDED':m.paused?'PAUSED':'PLAYING')
  }catch{if(current(d,g)&&attempt===d.playGen){clearTimeout(d.playTimer);d.playTimer=null;m.pause();render(d,'PLAY_REFUSED')}}
 }
 toggle.addEventListener('click',()=>{
  if(!allowed()||document.hidden)return
  if(open){clear();discardBlend();open=false}else{allocateBlend();open=true}
  panel.hidden=!open;toggle.setAttribute('aria-expanded',String(open));refresh()
 })
 panel.addEventListener('click',e=>{
  const button=e.target.closest('button[data-visual]'),d=slots[button?.closest('[data-visual-deck]')?.dataset.visualDeck]
  if(!d||!host()||button.disabled)return
  const op=button.dataset.visual
  if(op==='pick')pick(d)
  if(op==='unload')release(d)
  if(op==='play')play(d)
  if(op==='pause')pause(d)
  if(op==='program'&&hasPreview(d)){cancelMix();chooseCross(d.id==='VA'?-1:1);mixRender()}
 })
 panel.addEventListener('click',e=>{
  if(!host())return
  const b=e.target.closest('[data-transport],[data-cinema-fade]')
  if(!b||b.disabled)return
  if(b.hasAttribute('data-cinema-fade')){
   if(linked||!both())return
   const target=b.dataset.cinemaFade==='VA'?-1:1,duration=Number(fadeMs.value)
   if(![500,1000,2000,5000].includes(duration))return
   if(!program)chooseCross(target===-1?1:-1)
   fade={from:cross,to:target,start:performance.now(),duration};return
  }
  const d=slots[b.closest('[data-visual-deck]')?.dataset.visualDeck]
  if(!d||!videoReady(d)||d.seek)return
  const m=d.media,pos=m.currentTime
  if(!validSeek(pos,m.duration))return
  switch(b.dataset.transport){
   case 'cue':d.cue=pos;break
   case 'recall':if(d.cue!==null)seek(d,d.cue);break
   case 'in':d.inPoint=pos;d.loop=false;break
   case 'out':d.outPoint=pos;d.loop=false;break
   case 'loop':if(validLoop(d.inPoint,d.outPoint,m.duration)){d.loop=!d.loop;if(d.loop&&(pos<d.inPoint||pos>=d.outPoint))seek(d,d.inPoint,d.state==='PLAYING')}break
  }
  updateTransport(d)
 })
 panel.addEventListener('input',e=>{
  if(!host()||e.target.disabled)return
  if(e.target===fader&&!linked){fade=null;if(chooseCross(Number(fader.value)))mixRender()}
 })
 panel.addEventListener('change',e=>{
  if(!host()||e.target.disabled)return
  if(e.target===link){fade=null;const value=readAudioCross();linked=!!link.checked&&both()&&validCross(value);if(linked)chooseCross(value);mixRender();return}
  if(e.target===effect){if(Object.hasOwn(tints,effect.value))preset=effect.value;paintProgram();return}
  if(e.target.matches('[data-seek]')){
   const d=slots[e.target.closest('[data-visual-deck]')?.dataset.visualDeck]
   if(d&&videoReady(d)){d.loop=false;seek(d,Number(e.target.value))}
  }
 })
 function tick(t){
  if(!host())return
  let repaint=false
  if(linked){
   const value=readAudioCross()
   if(!both()||!validCross(value)){cancelMix();mixerControls()}
   else if(value!==cross){chooseCross(value);repaint=true;mixerControls()}
  }
  if(fade){
   if(!both()){cancelMix();program=null;repaint=true}
   else{const f=fade;chooseCross(f.from+(f.to-f.from)*Math.max(0,Math.min(1,(t-f.start)/f.duration)));if(t-f.start>=f.duration)fade=null;repaint=true}
   mixerControls()
  }
  for(const d of Object.values(slots)){
   if(videoReady(d)&&d.state==='PLAYING'&&!d.seek){
    if(d.loop&&validLoop(d.inPoint,d.outPoint,d.media.duration)&&d.media.currentTime>=d.outPoint)seek(d,d.inPoint,true)
    repaint=true
   }
   if(videoReady(d))updateTransport(d)
  }
  if(repaint)paintProgram()
  timing?.step()
 }
 function visualToken(id){
  const d=slots[id],m=d?.media
  if(!host()||!ctx||linked||fade||!d||!hasPreview(d)||d.seek||program===id||
    m.tagName==='VIDEO'&&(m.seeking||m.readyState<2))return null
  return d.gen
 }
 function applyTimingCut(id){
  if(visualToken(id)===null)return false
  const before=program,previous=cross
  if(!chooseCross(id==='VA'?-1:1))return false
  if(mixRender()===true)return true
  program=before;cross=previous;mixRender();return false
 }
 timing=installTiming({panel,host,read:readTiming,visualToken,applyCut:applyTimingCut})
 document.addEventListener('visibilitychange',()=>{if(document.hidden)clear('BACKGROUND');else refresh()})
 clearProgram();refresh()
 return {clear,refresh,tick}
}
