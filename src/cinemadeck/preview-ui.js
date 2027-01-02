import {admitVisual,dimensionsAllowed,durationAllowed,inspectStillHeader,HEADER_BYTES,VISUAL_MIME} from './preview-policy.js'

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
export function installCinemaDeck({allowed}){
 const panel=document.querySelector('#cinemaDeck'),toggle=document.querySelector('#cinemaToggle')
 const canvas=panel.querySelector('canvas');let ctx=null
 try{ctx=canvas.getContext('2d',{alpha:false})}catch{}
 const out=panel.querySelector('#cinemaProgramStatus')
 const slots=Object.fromEntries(ids.map(id=>{const el=panel.querySelector('[data-visual-deck="'+id+'"]');return [id,{id,el,gen:0,state:'EMPTY',bytes:0,media:null,picker:null,url:null,timer:null,playTimer:null,playGen:0}]}))
 let open=false,program=null,raf=0
 const host=()=>open&&allowed()&&!document.hidden
 const clearProgram=()=>{if(raf)cancelAnimationFrame(raf);raf=0;if(ctx){ctx.fillStyle='#0b0d10';ctx.fillRect(0,0,canvas.width,canvas.height)}}
 const hasPreview=d=>d.media&&['READY','STARTING','PLAYING','PAUSED','ENDED','PLAY_REFUSED'].includes(d.state)
 function paintProgram(){
  clearProgram()
  const d=slots[program]
  if(!ctx){out.textContent='Program preview unavailable in this browser';return}
  if(!d||!hasPreview(d)){out.textContent='Program: no ready source selected';return}
  const m=d.media,w=m.videoWidth||m.naturalWidth,h=m.videoHeight||m.naturalHeight
  if(w&&h){const k=Math.min(canvas.width/w,canvas.height/h);try{ctx.drawImage(m,(canvas.width-w*k)/2,(canvas.height-h*k)/2,w*k,h*k)}catch{out.textContent='Program frame unavailable';return}}
  out.textContent='Program preview: '+d.id+' · '+labels[d.state]
  if(d.state==='PLAYING'&&host())raf=requestAnimationFrame(paintProgram)
 }
 function render(d,state,meta=''){
  d.state=state
  d.el.dataset.state=state
  d.el.querySelector('[data-visual-status]').textContent=labels[state]
  d.el.querySelector('[data-visual-meta]').textContent=meta||d.meta||'No decoded metadata'
  const ok=host(),ready=hasPreview(d),video=ready&&d.media.tagName==='VIDEO'
  for(const b of d.el.querySelectorAll('button')){
   const op=b.dataset.visual
   b.disabled=!ok||(op==='program'&&(!ready||!ctx))||(op==='play'&&(!video||['STARTING','PLAYING'].includes(d.state)))||
    (op==='pause'&&(!video||!['STARTING','PLAYING'].includes(d.state)))||(op==='unload'&&!d.media&&!d.picker&&!d.url)
   if(op==='program')b.setAttribute('aria-pressed',String(program===d.id&&ready))
  }
  if(program===d.id)paintProgram()
 }
 function detach(d){
  d.gen++;d.playGen++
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
 function release(d,state='RELEASED'){detach(d);if(program===d.id)program=null;render(d,state);paintProgram()}
 function clear(){for(const d of Object.values(slots))release(d);program=null;paintProgram()}
 function refresh(){
  toggle.disabled=!allowed()
  if(open&&!host()){clear();open=false;panel.hidden=true;toggle.setAttribute('aria-expanded','false')}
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
    m.addEventListener('ended',()=>{if(current(d,g)&&hasPreview(d))render(d,'ENDED')})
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
 function pause(d){
  if(!hasPreview(d)||d.media.tagName!=='VIDEO')return
  d.playGen++;clearTimeout(d.playTimer);d.playTimer=null;d.media.pause();render(d,'PAUSED')
 }
 async function play(d){
  if(!host()||!hasPreview(d)||d.media.tagName!=='VIDEO'||['STARTING','PLAYING'].includes(d.state))return
  const g=d.gen,m=d.media,attempt=++d.playGen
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
  if(open){clear();open=false}else open=true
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
  if(op==='program'&&hasPreview(d)){program=d.id;for(const x of Object.values(slots))render(x,x.state);paintProgram()}
 })
 document.addEventListener('visibilitychange',()=>{if(document.hidden)clear();else refresh()})
 clearProgram();refresh()
 return {clear,refresh}
}
