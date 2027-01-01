import { $,esc,clock } from './view.js'
import { scanFolder,catalogFile,fingerprint,metadata,browse,windowOf,parseCatalog,catalogMatches,planned,planText,parsePlan,estimatedTime,transitions,SET_LIMIT,MAX_JSON,MAX_FILES } from './crate96.js'

const tabNames={local:'Local',queue:'Queue',set:'Set planner',played:'History',songs:'Songs',albums:'Albums',playlists:'Playlists'}
const option=(x,label=x)=>`<option value="${esc(x)}">${esc(label)}</option>`
const limit=128*1024
const stateKey='backspin96.private-plan.v1'
const idle=(s,id)=>s.human==='host'&&!s.replay&&!s.agent.active&&!s.live&&!s.battleActive&&!s.transfer&&!s.commons?.enabled&&
  !s.m.decks[id].playing&&s.m.decks[id].owner==='host'

export function installLibrary({crate,m,s,actions,enable,notice,paint,ui,save,stop}) {
  const modal=$('#crate96')
  const q=id=>modal.querySelector('#'+id)
  const selectedValue=id=>q(id).value
  const line=msg=>q('crateMsg').textContent=msg
  const announce=msg=>{line(msg);notice(msg)}
  const safely=fn=>async(...args)=>{
    try {await fn(...args)}
    catch(e){
      const msg=e.name==='AbortError'?'Selection cancelled.':e.name==='NotAllowedError'?'Read access denied. Reconnect the folder.':
        e.name==='NotFoundError'||e.name==='NotReadableError'?'File unavailable. Reconnect to refresh the index.':
        e.name==='EncodingError'?'The browser could not decode that file.':e.message||'Could not complete request.'
      announce(msg)
    }
  }
  modal.innerHTML=`
    <div class="shelf-title">
      <h2 id="crateHeading">CRATE<em>96</em></h2><span id="indexed">No folder</span>
      <button id="chooseFolder" class="primary">Choose folder</button>
      <button id="chooseFiles">Files</button><button id="reconnect" disabled>Reconnect</button>
      <button id="readCatalog">Open catalog</button>
      <button id="crateClose" aria-label="Close Crate96">✕</button>
    </div>
    <div id="crateTabs" class="shelf-tabs">${Object.entries(tabNames).map(([k,v])=>`<button data-tab="${k}">${v}</button>`).join('')}</div>
    <div id="crateTools">
      <input type="search" id="crateQuery" aria-label="Search crate" placeholder="Search track, artist, tag or note" maxlength="120" autocomplete="off">
      <select id="crateSort" aria-label="Sort tracks"><option value="title">Title</option><option value="artist">Artist</option><option value="bpm">BPM ↑</option><option value="energy">Energy ↓</option><option value="next">Suggested next</option></select>
      <select id="crateFilter" aria-label="Filter crates"></select>
      <select id="crateGenre" aria-label="Filter genre"></select>
      <span id="crateTotal"></span>
    </div>
    <div class="shelf-grid">
      <div id="recordList" role="region" aria-label="Matching records" tabindex="0"><div id="recordSpace"></div></div>
      <aside id="recordInfo"></aside>
    </div>
    <div id="planTools" class="row" hidden>
      <button id="checkpoint">Save in tab</button><button id="recover">Recover</button><button id="undoPlan">Undo</button>
      <button id="forgetPlan">Forget saved</button><button id="writeSet">Export set</button><button id="readSet">Import set</button>
    </div>
    <div class="shelf-status">
      <span id="crateMsg" role="status">Local to this tab. Audio is read only when you choose a deck.</span>
      <button id="cancelRead" hidden>Cancel</button><button id="crateStop">Stop all</button>
    </div>
    <input type="file" id="audioFolder" webkitdirectory multiple hidden>
    <input type="file" id="audioBatch" accept="audio/*" multiple hidden>
    <input type="file" id="metaFile" accept=".json,application/json" hidden>
    <input type="file" id="setFile" accept=".json,application/json" hidden>`
  let rows=new Map(),directory=null,tab='local',visible=[],selected=0,queue=[],history=[]
  let cat=null,match=null,members=null,plan=[],revision=0,cursor=0,undo=[],saved=false
  let pending=null,generation=0,loading=false,sourceType='audioFolder'
  const list=q('recordList'),space=q('recordSpace'),detail=q('recordInfo')
  const entry=()=>visible[selected]
  const rowFor=step=>rows.get(step.ref)||(step.sha256?[...rows.values()].find(r=>r.sha256===step.sha256):null)
  const remember=()=>{
    if(plan.length)undo.push(planText(plan,cursor,revision))
    else undo.push(null)
    if(undo.length>12)undo.shift()
  }
  function snapshot(){
    try {
      if(plan.length)sessionStorage.setItem(stateKey,planText(plan,cursor,revision))
      else sessionStorage.removeItem(stateKey)
      saved=true
    } catch {saved=false;line('Tab storage unavailable. Export a set to keep it.')}
  }
  const revised=()=>{revision=revision%1e9+1;cursor=Math.min(Math.max(0,cursor),Math.max(0,plan.length-1));if(saved)snapshot()}
  function restore(raw){
    if(!raw){plan=[];cursor=0}
    else{const p=parsePlan(raw);plan=p.steps;cursor=p.cursor;revision=Math.max(revision,p.revision)}
    revised();showTab('set');line('Restored as a paused plan. Reconnect local files and review before loading.')
  }
  function cancel(){
    generation++
    pending?.abort();pending=null
    q('cancelRead').hidden=true
  }
  function begin(){
    cancel()
    pending=new AbortController()
    q('cancelRead').hidden=false
    return pending.signal
  }
  function finish(signal){if(!signal.aborted){pending=null;q('cancelRead').hidden=true}}
  const columns=()=> {
    for(const [key,id,initial] of [['genre','crateGenre',option('','All genres')],['bin','crateFilter',option('','All crates')+option('star','★ Favorites')]]){
      const old=selectedValue(id)
      const names=Array.from(new Set(Array.from(rows.values(),r=>r[key]).filter(Boolean))).sort()
      q(id).innerHTML=initial+names.map(n=>option(key==='bin'?'bin:'+n:n,n)).join('')
      q(id).value=old
      if(q(id).selectedIndex<0)q(id).selectedIndex=0
    }
  }
  function showTab(key,group=null){
    tab=key;members=group;q('crateQuery').value=''
    for(const el of modal.querySelectorAll('[data-tab]'))el.setAttribute('aria-pressed',String(el.dataset.tab===tab))
    for(const f of ['crateSort','crateFilter','crateGenre'])q(f).hidden=tab!=='local'
    q('crateQuery').hidden=['set','queue'].includes(tab)
    q('planTools').hidden=tab!=='set'
    update()
  }
  function update(keep=false){
    const prev=keep&&tab==='local'?entry()?.ref:null
    const opts={query:selectedValue('crateQuery'),sort:selectedValue('crateSort'),filter:selectedValue('crateFilter'),
      genre:selectedValue('crateGenre'),deck:m.decks[m.cross>.05?'B':'A']}
    if(tab==='local')visible=browse(rows.values(),opts)
    else if(tab==='set')visible=plan.map((step,i)=>{
      const r=rowFor(step)
      return {...r,title:r?.title||'Reconnect local audio',...step,step,i,local:r}
    })
    else if(tab==='queue')visible=queue.map(ref=>rows.get(ref)).filter(Boolean)
    else if(tab==='played')visible=history.filter(r=>r.title.toLowerCase().includes(opts.query.toLowerCase()))
    else visible=browse(members||cat?.[tab]||[],{query:opts.query})
    if(!keep){selected=tab==='set'?cursor:0;list.scrollTop=0}
    if(prev)selected=visible.findIndex(x=>x.ref===prev)
    selected=Math.max(0,Math.min(visible.length-1,selected))
    q('indexed').textContent=rows.size+' local · '+Math.round(crate.usedBytes()/1048576)+' MiB decoded'
    q('reconnect').disabled=!directory&&!rows.size
    q('undoPlan').disabled=!undo.length
    q('writeSet').disabled=!plan.length
    q('checkpoint').disabled=!plan.length
    const {seconds,unknown}=estimatedTime(plan)
    q('crateTotal').textContent=tab==='set'?`v${revision} · ${plan.length} cuts · ${clock(seconds)}${unknown?' + '+unknown+' unknown':''}`:`${visible.length} results`
    space.style.height=visible.length?visible.length*56+'px':'100%'
    if(!keep||prev)list.scrollTop=Math.max(0,selected*56-112)
    draw();inspect()
  }
  function draw(){
    if(!visible.length){
      const hints={local:rows.size?'Try another filter.':'Choose a folder or a batch of audio files. Your music stays on this device.',
        played:'Played folder tracks appear here.',queue:'Select a local track and choose Queue +.',set:'Select Add to set on a local track, or recover a saved plan.'}
      space.innerHTML=`<p class="shelf-empty">${hints[tab]||(cat?'No matching records.':'Open a versioned catalog to browse its metadata.')}</p>`
      return
    }
    const [start,end]=windowOf(visible.length,list.scrollTop,list.clientHeight||360)
    space.innerHTML=visible.slice(start,end).map((r,i)=>{
      const pos=i+start, tag=tab==='songs'?match(r).status:r.members?(r.membershipKnown?r.members.length+' refs':r.reportedCount==null?'Membership unavailable':r.reportedCount+' reported'):r.step?r.transition:r.key||r.genre||'—'
      return `<button class="record-line" style="top:${pos*56}px" data-pos="${pos}" aria-pressed="${pos===selected}" tabindex="${pos===selected?0:-1}">
        <span>${r.star?'★':String(pos+1).padStart(2,'0')}</span>
        <span><b>${esc(r.title)}</b><small>${esc(r.step?r.dj:r.artist||r.bin||r.genre||(r.ref?'Local file':'Metadata'))}</small></span>
        <span>${esc(tag)}</span><span>${r.bpm?Number(r.bpm.toFixed(1))+' BPM':r.duration?clock(r.duration):''}</span></button>`
    }).join('')
  }
  function choose(pos){
    if(!visible[pos])return
    selected=pos
    if(tab==='set'){cursor=pos;if(saved)snapshot()}
    if(pos*56<list.scrollTop)list.scrollTop=pos*56
    if((pos+1)*56>list.scrollTop+list.clientHeight)list.scrollTop=(pos+1)*56-list.clientHeight
    draw();inspect()
  }
  list.onscroll=draw
  list.onclick=e=>{const hit=e.target.closest('[data-pos]');if(hit){choose(+hit.dataset.pos);list.focus({preventScroll:true})}}
  list.onkeydown=e=>{
    const dest={ArrowDown:selected+1,ArrowUp:selected-1,PageDown:selected+6,PageUp:selected-6,Home:0,End:visible.length-1}
    if(Object.hasOwn(dest,e.key)){e.preventDefault();list.focus({preventScroll:true});choose(Math.max(0,Math.min(visible.length-1,dest[e.key])))}
  }

  const btn=(cmd,label,disabled=false)=>`<button data-do="${cmd}" ${disabled?'disabled':''}>${esc(label)}</button>`
  const input=(id,label,value,extra='')=>`<label>${label}<input id="${id}" autocomplete="off" value="${esc(value??'')}" ${extra}></label>`
  const moves=i=>btn('up','↑ Earlier',i===0)+btn('down','↓ Later',i===visible.length-1)+btn('remove','Remove')
  function inspect(){
    const r=entry()
    if(!r){
      detail.innerHTML=`<span class="shelf-kicker">${tab==='set'?'Rehearsal':'Source'}</span><h3>${esc(tabNames[tab])}</h3><p>${tab==='set'?
        'Plan transitions and load a paused cue for each rehearsal step. Exports exclude names of tracks, paths, notes and audio.':
        'The local index is separate from the metadata catalog. Only a local audio file can enter a deck.'}</p>`
      return
    }
    const header=`<span class="shelf-kicker">${esc(tabNames[tab])} / ${selected+1}</span><h3>${esc(r.title)}</h3>`
    if(r.members){
      if(!r.membershipKnown){
        detail.innerHTML=header+`<p>${r.reportedCount==null?'Track count unavailable.':r.reportedCount+' tracks reported.'} Membership was not included in this catalog. No song identities inferred.</p>`
        return
      }
      const known=r.members.filter(id=>cat.byId.has(id))
      detail.innerHTML=header+`<p>${known.length} song references in this catalog. ${r.members.length-known.length} unresolved.</p>`+btn('members','View songs',!known.length)
      return
    }
    if(tab==='songs'){
      const link=match(r)
      detail.innerHTML=header+`<p>${esc(r.artist)} · ${esc(r.genre)} · ${esc(link.status)}</p><p>Metadata only. Title matches need confirmation. Audio comes from your folder.</p>
      <p>Song ID <code>${esc(r.id)}</code></p>`+
        (link.row?btn('locate','Show local file'):link.count&&link.status==='Title candidate'?btn('titles','Find by title'):'')+
        (/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(r.id)?` <a href="https://suno.com/song/${r.id}" rel="noopener noreferrer" target="_blank">Open on Suno ↗</a>`:'')
      return
    }
    if(tab==='played'){
      detail.innerHTML=header+`<p>Deck ${r.deck} · ${esc(r.when)}</p>`+btn('locate','Show local file',!rows.has(r.ref));return
    }
    const load=`<div class="load-bank">${[...'ABCD'].map(id=>btn('deck'+id,'Load '+id,!!r.step&&!r.local)).join('')}</div>`
    if(r.step){
      const profiles=[...new Set(['Host',...s.djs.map(d=>d.name),r.dj])]
      detail.innerHTML=header+load+`<p>Paused rehearsal · ${r.sha256?'verify audio hash':'recheck local file'} · ${r.duration?clock(r.duration):'length pending'}</p>
        <div class="prep"><label>DJ label<select id="prepDJ">${profiles.map(n=>option(n)).join('')}</select></label>
        <label>Transition<select id="prepStyle">${transitions.map(n=>option(n)).join('')}</select></label>
        ${prep(r)}</div><div class="row">${btn('editStep','Save step')+moves(selected)}</div><p>Load the cue, return to the booth and press Play. DJ and transition labels never start playback.</p>`
      q('prepDJ').value=r.dj;q('prepStyle').value=r.transition
      return
    }
    detail.innerHTML=header+load+`<p>${(r.size/1048576).toFixed(1)} MiB · ${r.duration?clock(r.duration):'Not decoded'} · ${r.sha256?'Hashed':'Local only'}</p>
      <div class="row">${btn('star',r.star?'★ Saved':'☆ Favorite')+btn('enqueue','Queue +',queue.includes(r.ref))+btn('plan','Add to set')}</div>
      ${tab==='queue'?`<div class="row">${moves(selected)}</div>`:''}
      <div class="prep">${prep(r)}
        ${input('prepGenre','Genre',r.genre,'maxlength="40"')}
        ${input('prepBin','Crate',r.bin,'maxlength="40"')}
        ${input('prepNote','Cue note',r.notes,'maxlength="240"')}
        ${input('prepId','Suno song ID',r.providerId,'maxlength="96"')}
      </div><div class="row">${btn('edit','Save prep')}</div>`
  }
  const prep=r=>input('prepBpm','BPM',r.bpm,'type="number" min="40" max="260" step="0.1"')+
    input('prepKey','Key',r.key,'maxlength="12"')+input('prepEnergy','Energy · 1–5',r.energy,'type="number" min="1" max="5"')+
    input('prepCue','Cue · seconds',r.cue,'type="number" min="0" step=".01"')

  async function index(source,signal,reconnect=false,sourceId='audioFolder'){
    try{
      line('Reading local index…')
      const result=await scanFolder(source,{signal,progress:n=>line(n+' tracks indexed…')})
      if(signal.aborted)return
      for(const [k,r] of result.rows){
        const prev=reconnect&&rows.get(k)
        if(prev){
          Object.assign(r,metadata(prev,prev),{star:prev.star,corrected:prev.corrected,expected:prev.sha256||prev.expected||''})
          if(r.expected){r.confirmId=r.providerId||prev.confirmId;r.providerId=''}
        }
      }
      rows=result.rows
      directory=source.kind==='directory'?source:null
      sourceType=sourceId
      if(!reconnect)history=[]
      queue=reconnect?queue.filter(id=>rows.has(id)):[]
      match=catalogMatches(rows.values());columns()
      q('crateGenre').value='';q('crateFilter').value=''
      showTab('local')
      line(rows.size+' tracks indexed · '+result.skipped+' skipped. Select a row and load a paused deck.')
    } finally{finish(signal)}
  }
  const request=async(reconnect=false)=>{
    if(s.human!=='host')throw Error('Host access required.')
    const signal=begin()
    try{
      let dir
      if(reconnect&&!directory){picker(sourceType,true);return}
      if(reconnect&&directory){
        dir=directory
        if(dir.requestPermission&&await dir.requestPermission({mode:'read'})!=='granted')throw new DOMException('Denied','NotAllowedError')
      }else if(typeof globalThis.showDirectoryPicker==='function'){
        dir=await globalThis.showDirectoryPicker({mode:'read'})
      }else{picker('audioFolder');return}
      if(!signal.aborted)await index(dir,signal,reconnect)
    }finally{finish(signal)}
  }
  function picker(id,reconnect=false){
    if(s.human!=='host')throw Error('Host access required.')
    cancel()
    const input=q(id)
    input.value='';input.dataset.epoch=String(generation);input.dataset.reconnect=String(reconnect);input.click()
  }
  for(const id of ['audioFolder','audioBatch','metaFile','setFile']){
    const el=q(id)
    el.oncancel=()=>line('Selection cancelled. No changes.')
    el.onchange=safely(async()=>{
      if(el.files.length>MAX_FILES*3){el.value='';throw Error('Too many entries. Select a smaller folder.')}
      const files=Array.from(el.files)
      el.value=''
      if(+el.dataset.epoch!==generation||!modal.open||s.human!=='host'||!files.length)return
      const signal=begin()
      if(id.startsWith('audio'))return index(files,signal,el.dataset.reconnect==='true',id)
      try{
        const file=files[0],isSet=id==='setFile'
        if(file.size>(isSet?limit:MAX_JSON)||!file.size)throw Error('Empty or oversized metadata file.')
        const text=await file.text()
        if(signal.aborted)return
        if(isSet){parsePlan(text);remember();restore(text);return}
        const next=parseCatalog(text)
        cat=next;match=catalogMatches(rows.values());showTab('songs')
        line(`${cat.songs.length} songs · ${cat.albums.length} albums · ${cat.playlists.length} playlists. Metadata only.`)
      }finally{finish(signal)}
    })
  }
  q('chooseFolder').onclick=safely(()=>request())
  q('reconnect').onclick=safely(()=>request(true))
  q('chooseFiles').onclick=safely(()=>picker('audioBatch'))
  q('readCatalog').onclick=safely(()=>picker('metaFile'))
  q('readSet').onclick=safely(()=>picker('setFile'))
  q('cancelRead').onclick=()=>{cancel();line('Cancelled. No deck activation.')}
  q('crateStop').onclick=()=>{stop();line('Stopped all decks and pending actions.')}
  q('crateClose').onclick=()=>modal.close()
  modal.addEventListener('close',cancel)
  q('crateTabs').onclick=e=>{if(e.target.dataset.tab)showTab(e.target.dataset.tab)}
  q('crateQuery').oninput=()=>update()
  for(const id of ['crateFilter','crateGenre','crateSort'])q(id).onchange=()=>{
    if(id==='crateSort'&&selectedValue(id)==='next')line('Advisory ranking by the lead deck’s BPM, key, genre and your favorites. Select a track to proceed.')
    update()
  }
  q('checkpoint').onclick=()=>{snapshot();if(saved)line('Plan checkpoints enabled for this tab. Reload and choose Recover. No audio or handles stored.')}
  q('forgetPlan').onclick=safely(()=>{sessionStorage.removeItem(stateKey);saved=false;line('Saved checkpoint cleared. The current in-memory plan remains.')})
  q('recover').onclick=safely(()=>{const raw=sessionStorage.getItem(stateKey);if(!raw)throw Error('No saved plan in this tab.');parsePlan(raw);remember();saved=true;restore(raw)})
  q('undoPlan').onclick=safely(()=>{if(undo.length)restore(undo.pop())})
  q('writeSet').onclick=safely(()=>{
    const p=parsePlan(planText(plan,cursor,revision))
    save('crate96-set-v'+revision+'.json',p)
    line('Export requested. Keep the plan until the file is saved. DJ labels and track references are included.')
  })

  async function loadDeck(id,r,step){
    if(loading||!r||!idle(s,id))throw Error('Choose a paused host deck with no automation or load pending.')
    const signal=begin(),epoch=actions.capture(),token=m.decks[id].token,version=revision
    const check=()=>{
      actions.check(epoch)
      if(signal.aborted||!modal.open||(step&&(!plan.includes(step)||version!==revision))||rows.get(r.ref)!==r||m.decks[id].token!==token||!idle(s,id))
        throw new DOMException('Cancelled','AbortError')
    }
    loading=true
    try{
      line('Checking local file…')
      // A real click unlocks the existing graph. Loading never calls Play.
      await enable();check()
      const file=await catalogFile(r,signal);check()
      const buffer=await file.arrayBuffer();check()
      const hash=await fingerprint(buffer);check()
      if(r.expected&&r.expected!==hash||r.sha256&&r.sha256!==hash||step?.sha256&&step.sha256!==hash)
        throw Error('Audio fingerprint changed. Re-index and review the track.')
      const existing=crate.tracks.get(r.trackId)
      line('Preparing deck '+id+'…')
      const cue=step?.cue??r.cue
      const t=existing?.digest===hash?existing:await crate.import(file,m.ctx,{buffer,check,localRef:r.ref,cue})
      check()
      if(cue>=t.duration)throw Error('Cue is past the end. Correct the cue before loading.')
      Object.assign(t,{digest:hash,localRef:r.ref,name:r.title,artist:r.artist||'Local file',genre:r.genre,key:r.key})
      if(r.confirmId&&!r.providerId)r.providerId=r.confirmId
      r.confirmId=''
      Object.assign(r,{sha256:hash,trackId:t.id,duration:t.duration,bpm:r.bpm||t.bpm||null})
      match=catalogMatches(rows.values())
      s.action(id,'select',t.id)
      if(step?.bpm||r.corrected)s.action(id,'bpm',step?.bpm||r.bpm)
      if(cue)s.action(id,'seek',cue/t.duration)
      if(step&&plan.includes(step)){
        Object.assign(step,{duration:t.duration,sha256:hash,bpm:step.bpm||r.bpm})
        cursor=plan.indexOf(step);revised()
      }
      ui.refreshCrate();paint()
      if($('#panels [id^=lib]'))ui.rerender()
      update(true);announce('Deck '+id+' ready and paused. Close Crate96 to play.')
    }finally{loading=false;finish(signal)}
  }
  detail.onclick=safely(async e=>{
    const cmd=e.target.closest('button')?.dataset.do,r=entry()
    if(!cmd||!r)return
    if(loading)throw Error("Finish or cancel the current load first.")
    if(s.human!=='host')throw Error('Only the host can prepare tracks.')
    if(cmd.startsWith('deck'))return loadDeck(cmd.at(-1),r.step?r.local:r,r.step)
    if(cmd==='members'){showTab('songs',r.members.map(id=>cat.byId.get(id)).filter(Boolean));return}
    if(cmd==='locate'||cmd==='titles'){
      const row=tab==='played'?rows.get(r.ref):match(r).row
      q('crateFilter').value=q('crateGenre').value=''
      showTab('local')
      if(row)choose(visible.indexOf(row))
      else{q('crateQuery').value=r.title;update()}
      return
    }
    if(cmd==='up'||cmd==='down'||cmd==='remove'){
      const target=tab==='set'?plan:queue
      if(target===plan)remember()
      const item=target.splice(selected,1)[0]
      if(cmd!=='remove'){
        selected+=cmd==='up'?-1:1
        target.splice(selected,0,item)
      }
      if(target===plan){cursor=selected;revised()}
    }
    if(cmd==='star')r.star=!r.star
    if(cmd==='enqueue'){
      if(queue.length>=SET_LIMIT)throw Error('Queue full. Remove an entry.')
      if(!queue.includes(r.ref))queue.push(r.ref)
      line('Queued · '+queue.length+' tracks')
    }
    if(cmd==='plan'){
      if(plan.length>=SET_LIMIT)throw Error('Set full. Remove a step.')
      remember();plan.push(planned(r));revised();line('Set updated · '+plan.length+' steps')
    }
    if(cmd==='edit'||cmd==='editStep'){
      const fields=metadata(r,Object.fromEntries(['bpm','energy','cue','key','genre','bin','notes','providerId'].map(k=>
        [k,q(k==='providerId'?'prepId':k==='notes'?'prepNote':'prep'+k[0].toUpperCase()+k.slice(1))?.value])))
      if(cmd==='editStep'){
        remember()
        const {bpm,key,energy,cue}=fields
        Object.assign(r.step,{bpm,key,energy,cue,transition:selectedValue('prepStyle'),dj:selectedValue('prepDJ')})
        cursor=selected;revised()
      }else{
        Object.assign(r,fields,{corrected:fields.bpm!=null,confirmId:''})
        columns();match=catalogMatches(rows.values())
      }
      line('Saved in this tab. Load again to apply a cue or tempo correction.')
    }
    update(true)
  })
  s.onStarted=(deck,t)=>{
    if(!t?.localRef)return
    history.unshift({ref:t.localRef,title:t.name,artist:t.artist,deck,when:new Date().toLocaleTimeString()})
    history.length=Math.min(256,history.length)
  }
  $('#crateButton').onclick=safely(()=>{
    if(s.human!=='host'){notice('Switch to the local host before opening Crate96.');return}
    modal.showModal();columns();showTab(tab,members)
  })
  return {cancel,modal}
}
