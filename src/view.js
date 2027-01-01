import {physicalCross} from './crossfader-ui.js'
import {left,effective,beatLength,clamp} from './audio.js'
export const $=s=>document.querySelector(s)
export const $$=s=>[...document.querySelectorAll(s)]
export function esc(v){return String(v).replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[k])}
const symbols={
  levels:'M3 9v6m4-10v14m5-17v20m5-16v12m4-9v6',
  pads:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  battle:'M3 3l5 1 12 13-3 3L4 8zM14 19l5-5m0 5 2 2M3 21l5-5M6 14l4 4M14 8l3-4 4-1-1 4-4 4',
  grid:'M2 18V8l6-4 8 4 6-4v12l-6 4-8-4-6 4v-2zm6-14v12m8-8v12',
  cube:'M12 2 2 7v10l10 5 10-5V7zM2 7l10 5 10-5M12 12v10',
  keyboard:'M2 5h20v14H2zM6 9h.2m3.8 0h.2m3.8 0h.2m3.8 0h.2M6 12h.2m3.8 0h.2m3.8 0h.2m3.8 0h.2M8 15h8',
  settings:'m10 2-.6 2.6-2 .9L5 4.3 2.5 8l2.1 1.8v4.1l-2 1.7 2.4 4 2.6-1.2 1.9 1 .5 2.6h4l.6-2.6 2-.9 2.4 1.2 2.5-3.7-2.1-1.9v-4l2-1.7-2.4-4-2.6 1.2-1.9-1L14 2zM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0',
  folder:'M2 18V5h7l2 3h10v3M2 19l3-8h18l-4 8H2z',
  plus:'M4 12h16M12 4v16',more:'M5 12h.3m6.5 0h.4m6.5 0h.3',
  play:'M6 4v16l14-8Z',pause:'M6 4h4v16H6zM14 4h4v16h-4z',
  bot:'M4 8h16v12H4zM12 8V4M10 3h4m-6 10v2m8-2v2M1 12v4m22-4v4',
  swap:'M2 7h18l-4-4M22 17H4l4 4',stop:'M5 5h14v14H5z',
  list:'M8 5h13M8 12h13M8 19h13M3 5h.2M3 12h.2M3 19h.2',
  sync:'M3 11a9 9 0 0 1 16-5l2 3m0-5v5h-5m5 4a9 9 0 0 1-16 5l-2-3m0 5v-5h5',
  repeat:'M4 11V6h16l-3-3m3 10v5H4l3 3',
  load:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  edit:'M3 21l5-1L21 7l-4-4L4 16zM14 6l4 4'
}
export const icon=k=>'<svg viewBox="0 0 24 24" aria-hidden="true" fill="'+(['play','pause','stop'].includes(k)?'currentColor':'none')+'" stroke="currentColor" stroke-width="'+(k==='more'?3.6:1.8)+'" stroke-linejoin="round" stroke-linecap="round"><path d="'+symbols[k]+'"/></svg>'
export const clock=s=>[Math.floor(s/60),Math.floor(s%60)].map(v=>String(v).padStart(2,'0')).join(':')
export function slider(id,key,label,min,max,value,step=.01,cls=''){
  return '<input aria-label="'+id+' '+label+'" class="'+cls+'" type="range" min="'+min+'" max="'+max+'" step="'+step+'" value="'+value+'" data-id="'+id+'" data-param="'+key+'" data-home="'+value+'">'
}
export function dial(id,key,label,min,max,home){
  return '<label class="rotary" title="'+id+' '+label+' · drag vertically or use arrows · double-click to reset"><span class="ring"><span class="grip"></span>'+slider(id,key,label,min,max,home,key==='echo'||key==='filter' ? .01 : .5)+'</span><output></output></label>'
}
function arm(id) {
  return `<svg class="arm" viewBox="0 0 110 330" aria-hidden="true">
  <defs><linearGradient id="steel${id}"><stop stop-color="#53535a"/><stop offset=".25" stop-color="#f7f6e9"/><stop offset=".43" stop-color="#abaeb3"/><stop offset=".75" stop-color="#686972"/><stop offset="1" stop-color="#121316"/></linearGradient>
  <radialGradient id="cap${id}"><stop stop-color="#83878b"/><stop offset=".5" stop-color="#27292c"/><stop offset=".68" stop-color="#191a1e"/><stop offset=".75" stop-color="#a8a8aa"/><stop offset=".82" stop-color="#444449"/><stop offset="1" stop-color="#09090b"/></radialGradient></defs>
  <circle cx="72" cy="70" r="36" fill="url(#cap${id})" stroke="#222"/>
  <g transform="rotate(9 72 70)">
  <rect x="58" y="9" width="28" height="37" rx="4" fill="url(#steel${id})" stroke="#222"/><path d="M58 17h28m-28 5h28m-28 17h28" stroke="#222" stroke-width="3"/>
  <path d="M72 38v154q0 18-14 34l-19 26" stroke="#101114" stroke-width="15" fill="none"/>
  <path d="M72 38v154q0 18-14 34l-19 26" stroke="url(#steel${id})" stroke-width="11" fill="none"/>
  <path d="M70 38v154q0 18-14 34l-19 26" stroke="#fbfaff" stroke-width="2.6" fill="none"/>
  <path d="M75 91v100q0 18-14 34l-19 26" stroke="#63636e" stroke-width="3.6" fill="none"/>
  <rect x="57" y="52" width="30" height="38" rx="5" fill="url(#steel${id})" stroke="#050506"/>
  <circle cx="72" cy="71" r="11" fill="url(#cap${id})"/>
  <path d="M64 157h16m-16 6h16m-16 6h16" stroke="#151618" stroke-width="4"/>
  <g transform="rotate(36 39 250)"><rect x="28" y="242" width="22" height="43" rx="3" fill="#222327" stroke="#848486"/>
  <rect x="30" y="272" width="18" height="12" fill="currentColor"/><path d="M47 246h22" stroke="silver" stroke-width="3"/>
  <path d="M34 250h11m-11 6h11" stroke="#101113" stroke-width="3"/></g></g></svg>`
}
function label(id){
  return `<svg viewBox="0 0 100 100" class="label-art" aria-hidden="true">
    <defs><path id="type${id}" d="M10,50 a40,40 0 1,1 80,0 a40,40 0 1,1 -80,0"/></defs>
    <circle cx="50" cy="50" r="48" stroke="currentColor" fill="none" stroke-width=".7"/>
    <text fill="currentColor" font-size="6.4" font-weight="900" letter-spacing="1.45"><textPath href="#type${id}">BACKSPIN 96  •  SIDE ${id}  •  33⅓ RPM  •  BACKSPIN 96  •  SIDE ${id}  •</textPath></text>
    ${id==='A'?'<path fill="currentColor" d="M17 56 74 17 53 45 85 40 25 84 45 53Z"/><path d="M21 43 49 25M51 73 80 53" stroke="currentColor" stroke-width="3"/>':'<g fill="none" stroke="currentColor" stroke-width="3" transform="rotate(-34 50 50)">'+[0,30,60,90,120,150].map(n=>'<ellipse cx="50" cy="50" rx="32" ry="13" transform="rotate('+n+' 50 50)"/>').join('')+'</g>'}
  </svg>`
}
export function deckMarkup(id){
 const btn=(action,title,inner,cls='')=>`<button data-op="${action}" data-id="${id}" class="${cls}" aria-label="${id} ${title}" title="${title}">${inner}</button>`
 return `<div class="deck-top"><b class="badge">${id}</b>
  <button class="meta" data-op="info" data-id="${id}" title="Track details, beat grid and library"><strong>Loading…</strong><small></small></button>
  ${btn('import','Import local audio',icon('folder'),'load icon')}</div>
  <div class="glass"><div class="lcd"><button data-op="info" data-id="${id}" class="bpm" title="Edit source BPM and beat grid">—</button><span>BPM</span><span class="confidence"></span><time>00:00.0</time><small class="duration"></small></div>
  <div class="wave"><canvas aria-hidden="true"></canvas>${slider(id,'seek','seek through waveform',0,1,0,.0001)}<div class="head"></div></div></div>
  <div class="plinth">
    <div class="jog-zone">
    <button class="disc" data-id="${id}" aria-label="${id} scratch platter, click to toggle playback" title="Drag to scratch during playback · click to toggle">
      <span class="vinyl"><span class="ridges"></span><span class="vinyl-label">${label(id)}</span><span class="pin"></span></span>
    </button>
    ${arm(id)}<span class="led"></span></div>
    <div class="speed"><div class="micro">Pitch</div>
      <div class="speed-track"><span>−16</span>${slider(id,'tempo','pitch and tempo',-16,16,0,.1,'vertical')}<span>+16</span></div>
      <output>0.0%</output></div>
  </div>
  <div class="controls"><div class="transport">
  ${btn('play','Play',icon('play')+'<span>Play</span>','play')}
  ${btn('cue','Cue to start','CUE','cue')}${btn('sync','Match tempo',icon('sync')+'SYNC','sync')}
  </div>
  <div class="banks"><div><span class="micro">Hot cues</span><div class="bank">${[1,2,3,4].map(i=>btn('cue'+i,'Hot cue '+i+' · shift-click to clear',i)).join('')}</div></div>
  <div><span class="micro">Loop <span> / beats</span></span><div class="bank">${[1,2,4,8].map(i=>btn('loop'+i,'Loop '+i+' beats',i)).join('')}</div></div></div></div>`
}
export function mixerMarkup(){
 const knobs=[['high','High',-24,12,0],['mid','Mid',-24,12,0],['low','Low',-24,12,0],['filter','Filter',-1,1,0],['echo','Echo',0,1,0]]
 return `<div class="mix-top"><b class="left">A</b><span>MIXER</span><b class="right">B</b></div>
 <div class="mix-controls">${knobs.map(([key,label,...range])=>'<div class="knobrow">'+dial('A',key,label,...range)+'<span>'+label+'</span>'+dial('B',key,label,...range)+'</div>').join('')}</div>
 <div class="levels"><label class="fader left">${slider('A','gain','channel volume',0,1,.86,.01,'vertical')}<span>A</span></label>
 <div class="meters"><div class="meter left"><div></div></div><div class="scale">+3<br>0<br>−6<br>−12<br>−24<br>−∞</div><div class="meter right"><div></div></div></div>
 <label class="fader right">${slider('B','gain','channel volume',0,1,.86,.01,'vertical')}<span>B</span></label></div>
 <div class="master"><label>Master ${slider('Mix','master','master output',0,1,.76)}<output>76%</output></label></div>
 <div class="xf"><div><b>A</b><span>Crossfader</span><b>B</b></div>${slider('Mix','cross','crossfader',-1,1,0,.005,'cross')}</div>`
}
export function updateDials(input){
 const k=input.dataset.param, v=+input.value
 const rotary=input.closest('.rotary')
 if(rotary){
  const scale=(v-input.min)/(input.max-input.min)
  const bipolar=k!=='echo',p=bipolar ? (v<0 ? .5-.5*(v/input.min):.5+.5*v/input.max) : scale
  const turn=270*p,home=bipolar?135:0
  rotary.style.setProperty('--rot',(turn-135)+'deg')
  rotary.style.setProperty('--from',Math.min(turn,home)+'deg')
  rotary.style.setProperty('--to',Math.max(turn,home)+'deg')
  rotary.querySelector('output').textContent=['filter','echo'].includes(k)?Math.round(v*100)+'%':(v>0?'+':'')+v+' dB'
 }
 if(k==='tempo'&&input.closest('.speed')) input.closest('.speed').querySelector('output').textContent=(v>0?'+':'')+v.toFixed(1)+'%'
 if(k==='master') input.nextElementSibling.textContent=Math.round(100*v)+'%'
}
export function wave(id,d) {
  if(!d.track)return
  const canvas=$('#'+id+' canvas'), w=canvas.width=Math.round(canvas.clientWidth*2),h=canvas.height=Math.round(canvas.clientHeight*2)
  if(!w||!h)return
  const ctx=canvas.getContext('2d'), {min,max,length}=d.track
  const accent=left(id)?'#bdff3c':'#bd90ff'
  const grad=ctx.createLinearGradient(0,0,0,h)
  for(const [n,c] of [[0,accent],[.36,accent],[.5,'#f6ffe7'],[.64,accent],[1,accent]]) grad.addColorStop(n,c)
  const unit=beatLength(d)
  if(unit){
    const px=unit*w/length
    for(let i=-Math.floor(d.grid/unit);i<(length-d.grid)/unit;i++) {
      const x=Math.floor((d.grid+i*unit)/length*w)
      ctx.fillStyle=i%4===0?'#ffffff44':'#ffffff15'
      if(px>6||i%4===0)ctx.fillRect(x,0,1,h)
      if(i%4===0 && px>8)ctx.fillRect(x-2,0,5,6)
    }
  }
  if(d.loop){ctx.fillStyle=accent+'37';ctx.fillRect(d.loop.start/length*w,0,(d.loop.end-d.loop.start)/length*w,h)}
  ctx.fillStyle=grad
  for(let i=0;i<w;i+=3) {
    const begin=Math.floor(i*min.length/w),end=Math.min(min.length,Math.ceil((i+3)*min.length/w))
    let lo=0,hi=0
    for(let j=begin;j<end;j++){lo=Math.min(lo,min[j]);hi=Math.max(hi,max[j])}
    ctx.fillRect(i,h/2-hi*h*.61,2,Math.max(2,(hi-lo)*h*.61))
  }
  ctx.fillStyle='#ffbd50'
  d.cues.forEach((cue,i)=>{if(cue!=null){const x=cue*w/length;ctx.fillRect(x,0,2,h);ctx.fillRect(x,0,19,20);ctx.fillStyle='#080808';ctx.font='bold 17px monospace';ctx.fillText(i+1,x+4,16);ctx.fillStyle='#ffbd50'}})
}
export function refresh(mix){
 for(const id of ['A','B']) {
  const d=mix.decks[id],el=$('#'+id),t=d.track
  if(!t)continue
  el.querySelector('strong').textContent=t.name
  el.querySelector('.meta small').textContent=t.artist+(t.demo?'  /  Demo':'')+(t.key&&t.key!=='—'?'  ·  '+t.key:'')
  el.querySelector('.bpm').textContent=d.bpm?effective(d).toFixed(1):'—'
  el.querySelector('.confidence').textContent=d.manual?'Manual':t.demo?'':d.bpm?Math.round(d.confidence*100)+'% est.':'Set BPM'
  el.querySelector('.duration').textContent='/ '+clock(t.duration)
  const p=el.querySelector('.play')
  p.setAttribute('aria-label',id+(d.playing?' Pause':' Play'));p.title=d.playing?'Pause':'Play'
  p.innerHTML=icon(d.playing?'pause':'play')+(d.playing?'Pause':'Play')
  el.classList.toggle('playing',d.playing)
  for(const b of el.querySelectorAll('.bank button')) {
    const k=b.dataset.op
    b.setAttribute('aria-pressed',String(k.startsWith('cue')?d.cues[k.at(-1)-1]!=null:d.loop?.beats===+k.at(-1)))
  }
  const waveform=el.querySelector('canvas')
  const key=[d.token,d.bpm,d.grid,d.loop?.start,d.loop?.end,...d.cues].join('/')
  if(waveform.dataset.shape!==key) {
    wave(id,d)
    waveform.dataset.shape=key
  }
 }
 for(const f of $$('#cabinet input[data-param]')){
   if(f.dataset.param==='seek')continue
   const m=mix.decks[f.dataset.id]||mix
   f.value=f.dataset.param===`cross`?physicalCross(mix.cross,!!mix.hamster):m[f.dataset.param]
   updateDials(f)
 }
}
export function meters(mix,animate){
 for(const id of ['A','B']){
  const el=$('#'+id),d=mix.decks[id]
  if(!d.track)continue
  const measured=d.position+':'+d.level+':'+d.gain+':'+animate+':'+d.token
  const amount=d.position/d.track.length
  const seek=el.querySelector('[data-param=seek]')
  if((seek!==document.activeElement||!seek.matches(':active'))&&Math.abs(Number(seek.value)-amount)>=.00005)seek.value=amount
  if(el.dataset.measured===measured) continue
  el.dataset.measured=measured
  const s=d.position/d.track.rate
  const time=el.querySelector('time'),v=clock(s)+'.'+Math.floor(10*(s%1))
  if(time.textContent!==v)time.textContent=v
  el.querySelector('.head').style.left=100*amount+'%'
  el.querySelector('.vinyl-label').style.transform=animate?'rotate('+(s*200)+'deg)':'none'
  const level=d.level*d.gain*d.gain
  $('.meter.'+(left(id)?'left':'right')+' div').style.height=clamp((1+20*Math.log10(level||.00001)/42)*90,0,100)+'%'
 }
}
