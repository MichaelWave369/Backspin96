import {$,$$,esc,icon,clock,slider} from './view.js'
import {decks,other} from './audio.js'
import {Battle, Festival, version} from './session.js'
import {appendIdentity,portableIdentity,parsePortableIdentity,turnSelection,genreMatches} from './foundry.js'
import {createVenue,VENUES} from './venue.js'
import {TransitionReview} from './transition-review.js'
const checked=v=>v?'checked':''
const selected=v=>v?'selected':''
const disabled=v=>v?'disabled':''
const choices=(list,value)=>list.map(x=>'<option '+selected(x===value)+'>'+esc(x)+'</option>').join('')
const field=(label,id,v='',n=50)=>`<label>${label} <input id="${id}" value="${esc(v)}" maxlength="${n}" size="14"></label>`
const check=(label,id,state)=>`<label><input type="checkbox" id="${id}" ${checked(state)}> ${label}</label>`
const action=(key,text,attr='')=>`<button data-action="${key}" ${attr}>${text}</button>`
const val=id=>$('#'+id).value.trim()
const listIds=decks.map(k=>'<option>'+k+'</option>').join('')
const rules='Audience votes and optional technical points are separate, never added. Technical points require at least 80% of the turn covered by counter samples no more than 500 ms apart: one for zero observed overs with no ambiguous counter deltas, one for mean sampled grid error of 60 ms or less. These are approximate shared-output indicators, not artistry or professional audio certification.'
export function installPanels({s,m,crate,options,prefs,pick,save,notice,enable,guard,paint,stop,scopeChange}){
  const modal=$('#modal'),body=$('#dialogBody'),panel=$('#panels')
  let view='booth',trackId='A',wake=null,room=null,festival=new Festival(),team=['Host','Guest']
  let sides=[],round=-1,kind='Human vs agent',startTime=0,watch='North',access='Private',moderated=false
  let source='A',beats=1,panelMsg='',previousTick=0
  const review=new TransitionReview(s)
  const stageRoom={North:'warehouse',South:'rooftop'}
  let stage='North'
  function clearProposal(){
    review.clear()
    const grant=$('[data-action=grant]')
    if(grant){grant.disabled=true;$('#proposal').textContent=''}
  }
  modal.addEventListener('close',clearProposal)
  const activeTrack=id=>m.decks[id].track
  const host=()=>{if(s.human!=='host')throw Error('Switch back to the host in Settings.')}
  const crateMenu=(id)=>`<select aria-label="Track for deck ${id}" id="lib${id}">${[...crate.tracks.values()].map(t=>`<option value="${t.id}" ${selected(activeTrack(id)?.id===t.id)}>${esc(t.name)}</option>`).join('')}</select>${action('load'+id,'Load '+id,disabled(!crate.tracks.size))}`
  function info(id){
    const d=m.decks[id],t=d.track
    return `<div class="row">${crateMenu(id)}${action('import'+id,'Import file')}</div>
    <p>Use music you have permission to mix. Files stay in this tab. To keep the crate after closing, use the Classic booth’s separate library.</p>
    ${t?`<div class="block"><h3>${esc(t.name)}</h3><div class="row">
     <label>Source BPM <input id="rate" type="number" min="40" max="260" step=".1" value="${d.bpm||''}"></label>
     ${action('grid','Set downbeat here')}${action('resetGrid','Reset grid')}</div>
     <p>Grid starts at ${(d.grid/t.rate).toFixed(2)}s · ${d.manual?'Manually corrected':t.demo?'Synthetic fixture':'Estimated confidence '+Math.round(d.confidence*100)+'%'}</p>
     <div class="row">${field('Credit','artist',t.artist,80)}${field('Key','keynote',t.key,12)}${field('Genre','genre',t.genre,30)}</div>
     <div class="row"><label>Stem <select id="stem">${choices(['Full mix','Drums','Bass','Vocals','Other'],t.stem)}</select></label>${action('metadata','Save details','class="primary"')}</div></div>
     <div class="row">${[0,1,2,3].map(i=>action('clear'+i,'Clear '+(i+1),disabled(d.cues[i]==null))).join('')}</div>`:''}`
  }
  function settings(){
    return `<div class="row">${check('Left-handed layout','mirror',options.mirror)}${check('Reduced motion','reduced',options.reduced)}</div>
    <div class="row"><label>Venue light intensity <input id="intensity" type="range" min="0" max="1" step=".05" value="${options.intensity}"></label></div>
    <p>Strobes are disabled. Reduced motion stops record rotation and reactive lighting.</p>
    <div class="row">${action('awake',wake?'Release screen lock':navigator.wakeLock?'Keep screen awake':'Wake lock unavailable',disabled(!navigator.wakeLock))}${action('soundcheck','Soundcheck')}</div>
    ${s.commons.eligible()?'<div class="block">'+check('Allow Infinite Commons controls this session','allowXR',s.commons.enabled)+'<p>Allow the same-origin parent to inspect playback, play, cue, scratch and crossfade. Stop all revokes access.</p></div>':''}
    <div class="block"><h3>BounceTogether · shared device</h3>
    <p>Pass the controls to a guest. The host can reclaim a deck by touching it. Roles are local controls on a trusted device.</p>
    <div class="row">${['host','guest'].map(k=>action('user'+k,k==='host'?'Use host controls':'Use guest controls','aria-pressed="'+(s.human===k)+'"')).join('')}</div>
    <p>${decks.map(id=>id+' · '+m.decks[id].owner).join(' &nbsp; ')} </p>
    <div class="row"><label>Deck <select id="shareDeck">${listIds}</select></label><label>To <select id="owner">${choices(['guest','host'])}</select></label><label>Delay (s) <input type="number" id="delay" min="0" max="600" value="0"></label>${action('pass','Pass deck',disabled(s.human!=='host'))}</div>
    <div class="row">${check('Guest FX on all decks','fxGuest',s.fxGuest)}${check('Guest pad access','padGuest',s.padGuest)}</div></div>
    <div class="row"><a href="./classic/" target="_blank" rel="noopener">Classic booth</a><a href="https://michaelwave369.github.io/MoreBounceLabs/backspin.html" target="_blank" rel="noopener noreferrer">Original studio</a><a href="https://github.com/MichaelWave369/Backspin96" target="_blank" rel="noopener noreferrer">Source</a></div>
    <p>Backspin96 ${version} · Human hands. Synthetic minds. Shared rhythm.</p>`
  }
  function agents(){
    return `<p>Mix to A or B grants a scripted DJ one transition on those decks. Adjust a deck to interrupt, or use Take over. No network or model provider is connected.</p>
    <div class="block"><h3>Review a handoff · ${esc(s.dj.name)}</h3>
    <p>Local profiles are fictional or user-defined. No attendance or live connection is implied.</p>
    <div class="row">${action('proposeB','Propose A → B')}${action('proposeA','Propose B → A')}</div>
    <p id="proposal" role="status"></p>${action('grant','Host · run once','class="primary" disabled')}</div>
    ${s.djs.map((d,i)=>`<div class="block"><div class="title"><h3 style="color:${d.color}">${esc(d.name)} · ${d.role==='agent'?'Scripted DJ profile':'Human profile'}</h3><div class="row">${d.role==='agent'?action('dj'+i,s.dj===d?'Selected':'Select','aria-pressed="'+(s.dj===d)+'"'):''}${action('exportDJ'+i,'Export')}</div></div><p>${esc(d.genre)} · ${d.range.join('–')} BPM · ${d.strategy} · ${d.fx}<br>${esc(d.philosophy)}</p></div>`).join('')}
    <h3>Approved crate</h3><p>Opt in per track. Withdrawing permission cancels any current plan.</p>
    ${[...crate.tracks.values()].map(t=>`<div class="row">${check(esc(t.name),'approve-'+t.id,t.approved)}</div>`).join('')}
    <div class="row">${action('autoA','Pick for A')}${action('autoB','Pick for B')}${action('foundry','DJ Foundry')}</div>
    <p>Pick selects an approved alternative for a paused deck, preferring the DJ’s BPM range and genre.</p>`
  }
  function foundry(){
    return `<div class="row">${field('Name','djName','',40)}<label>Role <select id="djRole">${choices(['agent','human'])}</select></label>
    <label>Color <input type="color" id="djColor" value="#baff3e"></label></div><div class="row">${field('Genre','djGenre','Breaks',80)}
    <label>BPM <input type="number" id="min" value="80"> to <input type="number" id="max" value="180"></label></div>
    <div class="row"><label>Strategy <select id="strategy">${choices(['blend','cut'])}</select></label><label>FX <select id="effect">${choices(['echo','filter'])}</select></label></div>
    <div class="row">${field('Philosophy','philo','Keep the groove moving.',80)}${action('create','Add DJ','class="primary"')}</div>
    <p>Creative profiles describe style, not live identity or attendance. Scripts use bounded local transitions. Imports cannot grant capabilities.</p><h3>Import a DJ manifest (dj96/1 or legacy)</h3><div class="row"><input aria-label="DJ manifest" type="file" accept=".json" id="importDJ"></div>`
  }
  function ledger(){
    return `<p>${s.log.events.length} events · ${s.log.dropped} dropped · ${m.hits} master over-range samples · local only</p>
      <div class="row">${action('download','Export JSON','class="primary"')}${action('marker','Mark transition')}${action('compare','Compare two sets')}</div>
      <p>JSON contains track names, credits, session details and receipts. It contains no audio. REC captures the master separately.</p>
      <div class="block"><h3>Rehearsal · same session</h3>
      <p>Capture up to 3 minutes or 4,096 actions. Replay replaces live deck settings and uses the same crate. A new capture replaces the last take.</p>
      <div class="row">${action('take',s.capture?'Finish take':'Start take')}${action('replay','Replay take',disabled(!s.take||s.capture))}</div></div>
      <h3>Latest events</h3><div class="eventlist">${s.log.events.slice(-18).reverse().map(e=>`<p>${clock(e.ms/1000)} · ${esc([e.actor,e.type,e.op||e.status||e.reason,e.id,e.reason,e.deltaMs!=null?e.deltaMs+'ms':''].filter(Boolean).join(' '))}</p>`).join('')}</div>`
  }
  const keys=`<div class="block"><p><kbd>A</kbd> / <kbd>K</kbd> &nbsp; Play or pause A / B</p><p><kbd>S</kbd> / <kbd>L</kbd> &nbsp; Cue to start A / B</p><p><kbd>Space</kbd> &nbsp; Start both or stop from the page background</p><p><kbd>1–4</kbd> / <kbd>5–8</kbd> &nbsp; Set or trigger hot cues. Shift clears.</p><p><kbd>[</kbd> / <kbd>\\</kbd> / <kbd>]</kbd> &nbsp; Cut physical left, center or right (Hamster follows direction)</p><p><kbd>X</kbd> &nbsp; Take over &nbsp; <kbd>Esc</kbd> &nbsp; Stop all and dismiss an open dialog</p></div>
    <p>Drag a spinning record to scratch, or cue a paused record by dragging. Drag knobs vertically. Use arrow keys on sliders or double-click to reset. Click a track title to edit its BPM or move the beat grid.</p>`
  function show(type,id=trackId){
    clearProposal();trackId=id
    const labels={settings:'Settings',agent:'AgentDeck',ledger:'SetLedger',track:'Deck '+id+' · crate and grid',keys:'Keyboard and controls',foundry:'DJ Foundry',compare:'Compare exported sets'}
    $('#modal h2').textContent=labels[type]
    body.innerHTML={settings,agent:agents,ledger,track:()=>info(id),keys:()=>keys,foundry,compare:()=>'<p>Select two Backspin96 v2 ledger JSON files (up to 8 MiB each). Only aggregate counts are compared.</p><input aria-label="Two set ledgers" type="file" multiple accept=".json" id="compareFiles"><div id="comparison"></div>'}[type]()
    $('#dialogNote').textContent=''
    if(!modal.open)modal.showModal()
    modal.scrollTop=0
    if(type==='agent'&&s.human!=='host')for(const n of body.querySelectorAll('input'))n.disabled=true
    if(type==='settings'&&s.human!=='host')for(const n of ['#fxGuest','#padGuest'])$(n).disabled=true
  }
  $('#close').onclick=()=>modal.close()
  for(const b of $$('[data-dialog]'))b.onclick=()=>show(b.dataset.dialog)
  function addDJ(raw){
    host()
    const dj=appendIdentity(s.djs,raw)
    if(dj.role==='agent'){scopeChange();s.dj=dj}
    show('agent');paint()
  }
  body.onchange=guard(async e=>{
    const f=e.target,k=f.id
    if(['reduced','mirror','intensity'].includes(k)){options[k]=k==='intensity'?+f.value:f.checked;prefs()}
    if(['fxGuest','padGuest'].includes(k)){host();s[k]=f.checked}
    if(k==='allowXR'){host();scopeChange();s.commons.permit(f.checked)}
    if(k.startsWith('approve-')){
      host();scopeChange();clearProposal()
      const t=crate.tracks.get(k.slice(8))
      t.approved=f.checked
      if(!t.approved)s.agent.stop(s.now,'revoked')
      s.log.push('permission',{id:t.id,approved:t.approved})
    }
    if(k==='importDJ'&&f.files.length){
      if(f.files[0].size>16384)throw Error('Manifest exceeds 16 KiB.')
      const file=f.files[0],bytes=await file.arrayBuffer()
      if(!modal.open||!f.isConnected||f.files[0]!==file)return
      addDJ(parsePortableIdentity(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes)))
    }
    if(k==='compareFiles'){
      const files=[...f.files]
      if(files.length!==2||files.some(x=>x.size>8*1024*1024))throw Error('Select two files under 8 MiB.')
      const rows=[]
      for(const x of files){
        const data=JSON.parse(await x.text())
        if(data.format!=='setledger96/1'||!Array.isArray(data.events)||data.events.length>16000)throw Error('Incompatible set.')
        rows.push(`<div class="block"><h3>${esc(x.name)}</h3>${['command','receipt','transition','battle-result'].map(t=>'<p>'+t+' · '+data.events.filter(x=>x?.type===t).length+'</p>').join('')}</div>`)
      }
      $('#comparison').innerHTML=rows.join('')
    }
  })
  body.onclick=guard(async e=>{
    const k=e.target.closest('[data-action]')?.dataset.action
    if(!k)return
    const id=trackId,d=m.decks[id]
    if(k==='proposeA'||k==='proposeB'){
      clearProposal()
      $('#proposal').textContent=review.propose(k.at(-1))
      $('[data-action=grant]').disabled=false
      return
    }
    if(k==='grant'){
      host()
      $('[data-action=grant]').disabled=true
      await review.commit(enable);modal.close();return
    }
    if(k==='userhost'||k==='userguest'){scopeChange();s.setHuman(k.slice(4));show('settings');paint();return}
    if(k.startsWith('load')){s.action(id,'select',val('lib'+id));modal.close();rerender();return}
    if(k.startsWith('import')){modal.close();pick(id);return}
    if(k.startsWith('clear')){s.hot(id,+k.at(-1),true);show('track');return}
    if(k==='grid'||k==='resetGrid'){s.action(id,'grid',k==='grid'?d.position:0);show('track');return}
    if(k==='metadata'){
      host()
      if(val('rate')&&+val('rate')!==d.bpm)s.action(id,'bpm',+val('rate'))
      if(s.battleActive&&val('genre')!==d.track.genre)throw Error('Genre locked during a battle.')
      Object.assign(d.track,{artist:val('artist'),genre:val('genre'),key:val('keynote'),stem:val('stem')})
      paint();modal.close();rerender();return
    }
    if(k==='awake'){
      if(wake)await wake.release()
      else {wake=await navigator.wakeLock.request('screen');wake.addEventListener('release',()=>{wake=null})}
      show('settings');return
    }
    if(k==='soundcheck'){
      await enable()
      notice('Context '+m.ctx.state+' · '+m.ctx.sampleRate+' Hz · 4 worklets · '+(m.rec?'recorder available':'no recorder')+' · '+m.hits+' overs. Check your output by ear.')
      return
    }
    if(k==='pass'){
      host();await enable()
      const delay=+val('delay')
      if(!Number.isFinite(delay)||delay<0||delay>600)throw Error('Delay must be 0–600 seconds.')
      s.assign(val('shareDeck'),val('owner'),delay);show('settings');notice(delay?'Handover scheduled.':'Deck assigned.');return
    }
    if(k==='download'){
      host()
      const data=s.log.export(m,crate.tracks,{...options,identity:s.dj,lineup:festival.slots,access,watch,hamster:!!m.hamster,fxGuest:!!s.fxGuest,padGuest:!!s.padGuest})
      data.take=s.take
      save('SetLedger96-'+Date.now()+'.json',data);return
    }
    if(k==='compare'||k==='foundry'){show(k);return}
    if(k==='marker'){s.log.push('transition',{time:m.time,cross:m.cross});show('ledger');return}
    if(k==='take'||k==='replay'){
      host();await enable()
      if(k==='take')s.capture?s.takeEnd():s.takeStart()
      else {cancel();s.playTake()}
      modal.close();paint();notice(s.capture?'Take running · finish in SetLedger.':s.replay?'Replaying take.':'Take saved for this session.');return
    }
    if(k.startsWith('exportDJ')){save('DJ96.json',portableIdentity(s.djs[+k.slice(8)]));return}
    if(k.startsWith('dj')){host();const dj=s.djs[+k.slice(2)];if(dj?.role!=='agent')throw Error('Choose a scripted profile.');scopeChange();s.dj=dj;paint();show('agent');return}
    if(k.startsWith('auto')){
      host(); await enable()
      const dest=k.at(-1),d=m.decks[dest]
      if(s.agent.active||d.playing||d.owner!=='host')throw Error('Use an idle host deck.')
      s.agent.grant(s.dj,[dest],['inspect','library'],s.now)
      const rank=t=>Number(genreMatches(s.dj.genre,t.genre))+Number(t.bpm>=s.dj.range[0]&&t.bpm<=s.dj.range[1])
      const choice=s.agent.inspect().tracks.filter(t=>t.id!==d.track?.id).sort((a,b)=>rank(b)-rank(a))[0]
      if(!choice){s.agent.stop(s.now,'no candidate');throw Error('Approve another track first.')}
      s.agent.submit({v:1,id:'pick',deck:dest,op:'select',value:choice.id,at:s.now,deadline:s.now+.25,why:'Prefer an approved alternative in my tempo range and genre.'},s.now)
      s.agent.tick(s.now)
      modal.close();return
    }
    if(k==='create')addDJ({name:val('djName'),color:val('djColor'),role:val('djRole'),genre:val('djGenre'),philosophy:val('philo'),range:[+val('min'),+val('max')],strategy:val('strategy'),fx:val('effect')})
  })
  function lab(){
    return `<div class="title"><h2>MashLab</h2><span class="tag">C + D · AUXILIARY DECKS</span></div>
    <p>Layer your own stems. C follows A on the crossfader, D follows B. Original files stay intact. Choose the credit, key, genre and stem type in Details.</p>
    <div class="pair">${['C','D'].map(id=>{
      const d=m.decks[id]
      return `<div class="mini ${id==='C'?'left':'right'}"><div class="title"><h3>${id} · ${esc(d.track?.name||'Empty')}</h3><span class="tag">${esc(d.track?.stem||'Full mix')}</span></div>
      <div class="row">${crateMenu(id)}${action('import'+id,'Import')}${action('details'+id,'Details')}</div>
      <div class="row">${action('play'+id,d.playing?'Pause':'Play','class="primary" '+disabled(!d.track))}${action('cue'+id,'Cue',disabled(!d.track))}${action('loop'+id,d.loop?'Exit loop':'4-beat loop',disabled(!d.bpm))}</div>
      ${[['gain','Volume',0,1],['tempo','Pitch',-16,16],['filter','Filter',-1,1],['echo','Echo',0,1]].map(([key,name,lo,hi])=>`<label class="layer">${name}${slider(id,key,name,lo,hi,d[key])}<output>${d[key].toFixed(2)}</output></label>`).join('')}</div>`
    }).join('')}</div>
    <div class="row"><h3>Sample bank</h3><label>Source <select id="sampleSource">${choices(decks,source)}</select></label><label>Beats <select id="beatCount">${choices([1,2,4,8],beats)}</select></label>
    ${action('arm',s.armed?'Cancel capture':'Capture next pad','aria-pressed="'+!!s.armed+'"')}${action('session','Rehearse')}</div>
    <div class="slices">${s.pads.map((p,i)=>action('pad'+i,(i+1)+' · '+(p?esc(crate.tracks.get(p.id).name):'Empty'),disabled(!p&&!s.armed))).join('')}</div>
    <p>Arm capture and press a pad to store up to eight seconds from the current beat. Press again to play the slice. Use Battle Mixer for reverse or forward/reverse morph.</p>`
  }
  function djMenu(id,preferred){
    return `<select id="${id}"><option value="human">Human performer</option>${s.djs.map((dj,i)=>dj.role==='agent'?`<option value="dj:${i}" ${selected(dj===preferred)}>${esc(dj.name)} (scripted)</option>`:'').join('')}</select>`
  }
  function battle(){
    const b=s.battle
    return `<div class="title"><h2>Battle96</h2><output id="timer"></output></div><p>${rules}</p>
    ${!b?`<div class="row"><label>Format <select id="kind">${choices(['Human vs human','Human vs agent','Agent vs agent','Team vs team','Cooperative B2B'],kind)}</select></label>
    <label>Challenge <select id="challenge">${choices(['Open set','Mashup','Transition'])}</select></label>
    <label>Seconds per side <input type="number" min="10" max="900" id="seconds" value="30"></label>
    ${field('Genre lock','lock','',30)}</div><div class="row">${field('Side A','sideA',team[0],32)}${field('Side B','sideB',team[1],32)}
    ${check('Technical points','tech',false)}${action('battleStart','Start rounds','class="primary"')}</div>
    <div class="row"><label>Side A profile ${djMenu('sideProfileA',s.djs.find(d=>d.role==='agent'&&d!==s.dj))}</label><label>Side B profile ${djMenu('sideProfileB',s.dj)}</label></div>
    <p>Fixed human sides ignore profile selectors. Agent sides require distinct scripted profiles. Cooperative B2B allows either local humans (choose Human performer) or scripts and has no competitive score. Hand the device to the announced performer. No remote participants are connected.</p>`:
    `<h3>${esc(kind)} &middot; ${esc(b.challenge)} &middot; ${esc(b.genre||'All genres')} &middot; Technical points ${b.technical?'on':'off'}</h3>
    <p>${b.mode==='cooperative'?'Take turns and preserve the mix. No votes or competitive score.':b.challenge==='Mashup'?'Blend two layers using MashLab.':b.challenge==='Transition'?'Move between both main decks.':'Free choice of technique.'}</p>
    <div id="scores" class="pair"></div>
    <div class="row">${!s.battleActive&&b.mode==='battle'?field('Local voter alias','alias','',40)+[0,1].map(i=>action('vote'+i,'Vote '+(i?'B':'A'))).join(''):''}${action('finish',s.battleActive?'End early':'Save result and reset')}</div>
    <p>${b.mode==='cooperative'?'Manual takeover ends this planned sequence and preserves its partial record.':'Voting opens after the turns finish. One unverified vote per alias on this device. Simulated reactions never count.'}</p>`}`
  }

  const lineup=()=>festival.slots.map(x=>`<div class="slot"><b>${esc(x.stage)} · ${esc(x.name)}</b> <span class="tag">${x.role==='agent'?'Scripted profile':'Human'}</span> &nbsp; ${x.genre?esc(x.genre)+' &nbsp; ':''} ${clock(x.at)} – ${clock(x.end)}</div>`).join('')
  function rave(){
    return `<div class="title"><h2>RaveGrid · ${esc(watch)} monitor</h2><span class="tag">LOCAL SIMULATION</span></div>
      <p>Two stages share a clock. Only the monitored stage drives the booth. Room visibility is a simulation. No broadcast or remote guests.</p>
      ${s.live?'':`<div class="row"><label>Stage <select id="stage">${choices(['North','South'],stage)}</select></label>
      <label>Performer <select id="guestDJ">${choices(['Local host','Local guest',...s.djs.map(d=>d.name)])}</select></label>
      <label>Seconds <input type="number" min="10" max="7200" id="length" value="60"></label>${field('Genre (optional)','slotGenre','',80)}${action('append','Add set')}${action('remove','Undo last',disabled(!festival.slots.length))}${action('foundry','DJ Foundry')}</div>`}
      <div class="pair">${lineup()}</div>
      <div class="row"><label>Monitor <select id="monitor" ${disabled(s.live)}>${choices(['North','South'],watch)}</select></label>
      <label>Venue on entry <select id="stageRoom" ${disabled(s.live)}>${VENUES.map(v=>`<option value="${v.id}" ${selected(v.id===stageRoom[watch])}>${esc(v.name)}</option>`).join('')}</select></label>
      <label>Room <select id="access" ${disabled(s.live)}>${choices(['Private','Public'],access)}</select></label>
      ${s.live?action('eventStop','End event'):`<label>Starts in (s) <input id="wait" type="number" min="0" max="3600" value="0"></label>${action('eventStart','Start event','class="primary" '+disabled(!festival.slots.length))}`}
      ${action('clap','Cheer · '+(s.cheers||0),disabled(moderated||!s.live))}${action('moderate',moderated?'Allow cheers':'Mute cheers')}</div><output id="lineupStatus"></output>
      <p>Human slots announce the next performer. Agent slots launch one controlled mix. Enable REC to save the master and use SetLedger for a rehearsal take.</p>`
  }
  function rerender(){
    room?.dispose();room=null
    panelMsg=''
    panel.hidden=view==='booth'
    if(panel.hidden){panel.innerHTML='';return}
    if(view==='room'){
      panel.innerHTML='<div id="venue"></div>'
      room=createVenue($('#venue'),{m,s,options,enable,guard,notice,initial:stageRoom[watch],monitor:watch})
    }else panel.innerHTML={lab,battle,rave}[view]()+'<div class="panelMsg" role="status"></div>'
    previousTick=0
  }
  function open(next){
    view=next
    for(const b of $$('nav button'))b.setAttribute('aria-pressed',String(view===b.dataset.view))
    rerender()
  }
  for(const b of $$('nav button'))b.onclick=guard(()=>open(b.dataset.view))
  function perform(dj,side) {
    if(s.human!=='host')throw Error('Agent slot held while guest controls are active.')
    const from=side?'B':'A',to=other(from)
    s.agent.stop(s.now,'slot')
    s.run(to,dj,4,true)
  }
  function cancel(){
    clearProposal()
    if(view==='room')open('booth')
    if(s.battleActive){const status=s.battle.finish('interrupted',s.now);s.log.push('battle-cancelled',{status,results:s.battle.results()})}
    if(s.live)s.log.push('event-end',{time:s.now})
    s.live=s.battleActive=false;round=-1
    if(view==='battle'||view==='rave')rerender()
    paint()
  }
  const readyForGuests=()=>{
    host()
    if(s.live||s.battleActive||s.replay||s.agent.active||s.transfer)throw Error('Finish the current performance first.')
    if(!activeTrack('A')||!activeTrack('B'))throw Error('Load A and B first.')
  }
  function checkAgents(){
    s.checkHandoff('B')
  }
  panel.onchange=guard(e=>{
    const f=e.target
    if(f.id==='sampleSource')source=f.value
    if(f.id==='beatCount')beats=+f.value
    if(f.id==='stage'){host();stage=f.value}
    if(f.id==='monitor'&&!s.live){
      host();watch=f.value;$('#stageRoom').value=stageRoom[watch]
      panel.querySelector('h2').textContent='RaveGrid · '+watch+' monitor'
    }
    if(f.id==='stageRoom'&&!s.live&&VENUES.some(v=>v.id===f.value)){host();stageRoom[watch]=f.value}
    if(f.id==='access'){host();access=f.value}
  })
  panel.oninput=guard(e=>{
    const f=e.target
    if(f.dataset.param){
      try{s.action(f.dataset.id,f.dataset.param,+f.value)}
      finally{f.value=m.decks[f.dataset.id][f.dataset.param];f.nextElementSibling.textContent=(+f.value).toFixed(2)}
    }
  })
  panel.onclick=async e=>{
    const k=e.target.closest('[data-action]')?.dataset.action
    if(!k)return
    try{
      const id=k.at(-1)
      if(k.startsWith('import')){pick(id);return}
      if(k.startsWith('details')){show('track',id);return}
      if(k==='session'){show('ledger');return}
      if(k==='foundry'){show('foundry');return}
      if(k==='arm')s.armed=!s.armed
      if(k.startsWith('pad')){
        if(s.armed){s.slice(source,+id,beats);s.armed=false}
        else{await enable();s.action(source,'pad',+id);return}
      }
      if(k.startsWith('play')){await enable();s.action(id,'play',!m.decks[id].playing)}
      if(k.startsWith('cue')){await enable();s.action(id,'cue',false)}
      if(k.startsWith('load'))s.action(id,'select',val('lib'+id))
      if(k.startsWith('loop'))s.loop(id,4)
      if(k==='battleStart'){
        readyForGuests()
        const plannedKind=val('kind'),plannedTeam=[val('sideA')||'A',val('sideB')||'B']
        const genre=val('lock')
        if(genre&&(decks.some(id=>activeTrack(id)&&activeTrack(id).genre.toLowerCase()!==genre.toLowerCase())||s.pads.some(p=>p&&crate.tracks.get(p.id).genre.toLowerCase()!==genre.toLowerCase())))throw Error('Loaded tracks and pads must match the genre lock.')
        const plannedSides=turnSelection(s.djs,plannedKind,[val('sideProfileA'),val('sideProfileB')])
        if(plannedSides.some(Boolean))checkAgents()
        const params={names:plannedSides.map((dj,i)=>dj?.name||plannedTeam[i]),genre,challenge:val('challenge'),seconds:+val('seconds'),technical:$('#tech').checked,mode:plannedKind==='Cooperative B2B'?'cooperative':'battle'}
        await enable()
        readyForGuests()
        if(plannedSides.some(Boolean))checkAgents()
        const battle=new Battle({...params,now:s.now,hits:m.hits});scopeChange()
        kind=plannedKind;team=plannedTeam;sides=plannedSides;s.battle=battle
        round=-1;s.battleActive=true
        s.log.push('battle-start',params)
      }
      if(k.startsWith('vote')){
        if(!s.battle.vote(val('alias'),+id))throw Error('Use a unique local voter alias.')
        s.log.push('vote',{side:+id});$('#alias').value='';return
      }
      if(k==='finish'){
        host()
        s.agent.stop(s.now)
        if(s.battleActive){s.battleActive=false;round=2;s.log.push('battle-ended',{status:s.battle.finish('ended early',s.now),results:s.battle.results()})}
        else{s.log.push('battle-result',{status:s.battle.finished,results:s.battle.results()});s.battle=null}
      }
      if(k==='append'){
        host()
        const name=val('guestDJ'),profile=s.djs.find(d=>d.name===name),role=profile?.role||'human'
        if(!profile&&!['Local host','Local guest'].includes(name))throw Error('Choose a local performer.')
        festival.add(val('stage'),name,role,+val('length'),0,val('slotGenre')||profile?.genre||'')
      }
      if(k==='remove'){host();festival.slots.pop()}
      if(k==='eventStart'){
        readyForGuests()
        if(!festival.slots.some(x=>x.stage===watch))throw Error('Add a performer to the monitored stage first.')
        if(festival.slots.some(x=>x.stage===watch&&x.role==='agent'))checkAgents()
        const wait=+val('wait')
        if(wait<0||wait>3600||!Number.isFinite(wait))throw Error('Delay must be 0–3600 seconds.')
        const schedule=JSON.stringify([watch,stageRoom,access,festival.slots])
        await enable()
        if(view!=='rave'||JSON.stringify([watch,stageRoom,access,festival.slots])!==schedule)throw Error('Lineup changed. Review and start again.')
        readyForGuests()
        if(!festival.slots.some(x=>x.stage===watch))throw Error('Add a performer to the monitored stage first.')
        if(festival.slots.some(x=>x.stage===watch&&x.role==='agent'))checkAgents()
        if(!festival.slots.length)throw Error('Add a set before starting the lineup.')
        scopeChange();festival.reset();startTime=s.now+wait;s.live=true;s.cheers=0
        s.log.push('event-start',{startTime,watch,access,venues:{...stageRoom},slots:structuredClone(festival.slots)})
      }
      if(k==='eventStop'){host();stop();notice('Event ended and all decks stopped.')}
      if(k==='moderate'){host();moderated=!moderated;s.log.push('moderation',{moderated})}
      if(k==='clap'&&!moderated&&s.live){s.cheers++;s.log.push('cheer',{time:s.now})}
      rerender();paint()
    }catch(error){panelMsg=error.message;notice(panelMsg);if($('.panelMsg'))$('.panelMsg').textContent=panelMsg}
  }
  function tick(){
    if(performance.now()-previousTick<120)return
    previousTick=performance.now()
    const b=s.battle
    if(b&&s.battleActive){
      b.observe(s.now,m.hits)
      const next=b.side(s.now)
      if(round!==next){
        round=next
        s.log.push('round',{round,time:s.now})
        s.agent.stop(s.now,'round')
        if(round===2){
          s.battleActive=false;s.log.push('battle-score',{status:b.finish('complete',s.now),results:b.results()})
          if(view==='battle')rerender();paint()
        }else if(sides[round]){try{perform(sides[round],round)}catch(e){s.log.push('battle-turn-held',{round,reason:e.message});notice(e.message)}}
        else notice('Local turn: '+b.names[round]+'. Hand the controls to this performer.')
      }
    }
    if(view==='battle'&&b){
      $('#timer').textContent=s.battleActive?b.names[round]+' / '+clock(Math.ceil(b.now+(round+1)*b.seconds-s.now)):(b.finished?.reason||'Finished')+(b.mode==='battle'?' / Voting open':'')
      $('#scores').innerHTML=b.results().map((r,i)=>`<div class="slot"><b>${i?'B':'A'} &middot; ${esc(r.name)}</b><p>${b.mode==='battle'?r.votes+' local votes / '+(r.tech===null?'Technical points unavailable':r.tech+' technical points')+' / ':''}${r.over} attributed overs / ${r.coverage}% sampled-turn coverage / ${r.unattributedOvers} unassigned overs (shared counter) / ${r.timingMs==null?'No timing samples':r.timingMs+' ms mean error ('+r.samples+')'}</p></div>`).join('')

    }
    if(s.live){
      const t=s.now-startTime
      for(const {stage,next} of festival.changes(t)){
        s.log.push('slot',{stage,next,time:s.now})
        if(stage!==watch)continue
        s.agent.stop(s.now,'slot')
        if(next?.role==='agent') {try{perform(s.djs.find(d=>d.name===next.name),m.cross>.05?1:0)}catch(e){s.log.push('slot-held',{stage,reason:e.message,time:s.now});notice(e.message)}}
        else notice(stage+' · '+(next?.name||'Stage closed'))
      }
      if(view==='rave'){
        const slot=festival.current.get(watch), next=festival.slots.find(x=>x.stage===watch&&x.at>t)
        $('#lineupStatus').textContent=watch+' · '+(slot?slot.name+' · '+clock(Math.ceil(slot.end-t))+' left':'Off air')+
          (next?' · Next '+next.name+' in '+clock(Math.ceil(next.at-t)):' · End of lineup')
      }
      if(t>=Math.max(...festival.slots.map(x=>x.end))){s.agent.stop(s.now,'event end');cancel();notice('Lineup complete. Playback stays under your control.')}
    }
  }
  function update(){
    if(view==='lab')for(const id of ['C','D']){
      const b=$('[data-action=play'+id+']')
      if(b){
        const d=m.decks[id]
        b.textContent=d.playing?'Pause':'Play'
        b.disabled=!d.track
        for(const f of panel.querySelectorAll('input[data-id="'+id+'"]')){
          f.value=d[f.dataset.param]
          f.nextElementSibling.textContent=(+f.value).toFixed(2)
        }
      }
    }
  }
  function refreshCrate(){
    for(const menu of $$('select[id^=lib]')){
      const id=menu.id.at(-1)
      const before=menu.value||m.decks[id]?.track?.id
      menu.innerHTML=[...crate.tracks.values()].map(t=>'<option value="'+t.id+'" '+selected(t.id===before)+'>'+esc(t.name)+'</option>').join('')
      for(const b of $$('[data-action=load'+id+']'))b.disabled=!crate.tracks.size
    }
  }
  return {show,rerender,tick,cancel,update,refreshCrate}
}
