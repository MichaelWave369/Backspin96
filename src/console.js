import {isPerformanceAction,authorizePerformance} from './performance-action.js'
import {decks,beatLength,effective,other,loopAt,clamp} from './audio.js'
import {AgentDeck,describeTransition,limits,nextBeat} from './agent.js'
import {Ledger} from './session.js'
import {roster} from './foundry.js'
export class Console96 {
  constructor(mix,tracks,notice,paint) {
    this.m=mix;this.tracks=tracks;this.notice=notice;this.paint=paint
    this.log=new Ledger()
    this.djs=roster()
    this.dj=this.djs[0]
    this.pads=Array(8).fill(null)
    this.human='host'
    this.transitionRevision=0
    this.agent=new AgentDeck({decks:mix.decks,tracks,
      apply:(c,name)=>{
        if (c.op==='play'&&this.armedStart?.id===c.id) {
          this.armedStart=null
          // Acknowledgment follows the intended frame. Reissuing play would move it.
          const d=mix.decks[c.deck]
          d.playing=true
          this.onStarted?.(d.id,d.track)
          this.log.push('command',{id:c.deck,op:'play',value:true,actor:name,owner:d.owner,time:c.at,track:d.track.id,frame:Math.floor(d.position)})
          if(this.capture)this.capture.moves.push({at:c.at-this.capture.start,id:c.deck,op:'play',v:true})
          this.paint()
        } else this.action(c.deck,c.op,c.value,name,true)
      },
      receipt:r=>{
        this.log.push('receipt',r)
        if(r.status==='released'){
          mix.clearParameters()
          if(this.armedStart){
            const d=mix.decks[this.armedStart.deck]
            mix.post(d,'abort')
            mix.post(d,'play',false)
            d.playing=false
            this.armedStart=null
          }
          if(['late','execution','expired'].includes(r.reason) && this.recovery) {
            const {id,low,filter,echo,tempo,cross}=this.recovery
            for(const [op,v] of Object.entries({low,filter,echo,tempo}))this.action(id,op,v,'recovery',true)
            this.action('Mix','cross',cross,'recovery',true)
          }
          this.recovery=null
          this.notice(r.reason==='complete'?'Handoff complete. The decks are yours.':'Agent released · '+r.reason)
          this.paint()
        }
      }})
    this.agent.reflect=(c,name)=>{
      const d=mix.decks[c.deck]
      if(c.op==='play'){
        this.armedStart=null
        d.playing=true
        this.onStarted?.(d.id,d.track)
      }else if(c.op==='cross')mix.cross=c.value
      else d[c.op]=c.value
      const id=c.op==='cross'?'Mix':c.deck
      this.log.push('command',{id,op:c.op,value:c.value,actor:name,time:c.at,owner:'agent',clock:'audio',track:d.track?.id})
      if(this.capture&&c.at>=this.capture.start){
        this.capture.moves.push({at:c.at-this.capture.start,id,op:c.op,v:c.value})
        if(this.capture.moves.length>=4096)this.takeEnd()
      }
      this.paint(id,c.op)
    }
  }
  get now(){return this.m.time}
  snapshot(){
    const result={}
    for(const id of decks){
      const {track,...state}=this.m.decks[id]
      result[id]={...structuredClone(state),track:track?.id||null}
    }
    return {decks:result,cross:this.m.cross,master:this.m.master,pads:structuredClone(this.pads)}
  }
  takeStart(){
    if(this.replay||this.capture) throw Error('Finish the active rehearsal first.')
    this.capture={start:this.now,initial:this.snapshot(),moves:[]}
  }
  takeEnd(){
    if(!this.capture)return
    this.take={...this.capture,duration:this.now-this.capture.start}
    this.capture=null
  }
  playTake(){
    if(!this.take||this.capture||this.replay) throw Error('Finish a take first.')
    const {initial}=this.take
    this.stop()
    this.m.fade(initial.cross);this.m.setMaster(initial.master)
    this.pads=structuredClone(initial.pads)
    for(const [id,state] of Object.entries(initial.decks)){
      const d=this.m.decks[id]
      if(!state.track)this.m.unload(id)
      else this.m.load(id,this.tracks.get(state.track))
      const {track,token,playing,...rest}=structuredClone(state)
      Object.assign(d,{killLow:false,killMid:false,killHigh:false,fxPreset:`dry`,fxAmount:1},rest)
      d.owner='host'
      for(const k of ['low','mid','high','gain','filter','echo','tempo']) this.m.adjust(id,k,d[k])
      if(!state.track)continue
      this.m.post(d,'seek',d.position)
      this.m.loop(id,d.loop)
      if(playing)this.m.play(id,true)
    }
    this.replay={at:this.now,index:0}
    this.log.push('replay',{status:'start'})
    this.paint()
  }
  setHuman(role){
    if(!['host','guest'].includes(role))throw Error('Invalid local role.')
    this.transitionRevision++
    this.agent.stop(this.now,'scope change')
    this.commons?.permit(false)
    this.replay=null
    this.human=role
    this.paint()
  }
  assign(id,owner,delay=0){
    if(!decks.includes(id)||!['host','guest'].includes(owner))throw Error('Bad handover')
    if(delay&&this.agent.active)throw Error('Wait for the active handoff or take over first.')
    this.transitionRevision++
    if(delay){this.transfer={at:this.now+delay,id,owner};this.log.push('scheduled-owner',this.transfer);return}
    this.transfer=null
    this.agent.stop(this.now)
    if(this.commons?.enabled)this.commons.permit(false)
    this.m.decks[id].owner=owner
    this.log.push('owner',{id,owner})
    this.paint()
  }
  authorize(id,op) {
    const d=this.m.decks[id]
    if(this.human!=='host' && (op==='cross'||op==='master'||(op==='pad'?this.padGuest!==true:
      ['filter','echo'].includes(op)&&this.fxGuest?false:d?.owner!=='guest'))) throw Error('Guest lacks control. Pass the deck or enable guest FX in Settings.')
    this.transitionRevision++
    if(this.replay){this.replay=null;this.notice('Rehearsal interrupted. Live controls restored.')}
    if(this.agent.active && (id==='Mix'||this.agent.active.decks.includes(id)||['select','seek','cue','tempo','grid','bpm','play','loop','jog'].includes(op)))
      this.agent.stop(this.now)
    if(this.human==='host' && d?.owner==='guest' && !(this.fxGuest&&['filter','echo'].includes(op))) this.assign(id,'host')
  }
  action(id,op,v,actor=this.human,automated=false){
    const performanceOp=isPerformanceAction(op)
    if(performanceOp)authorizePerformance(this,id,op,v,actor,automated)
    else if(!automated)this.authorize(id,op)
    if(this.human==='guest' && !automated && op==='select')throw Error('Only the host can load crate tracks.')
    const m=this.m,d=m.decks[id]
    if(limits[op] && (typeof v!=='number'||!Number.isFinite(v)||v<limits[op][0]||v>limits[op][1])) throw Error('Value outside control range.')
    if(op==='cross')m.fade(v)
    else if(op==='master')m.setMaster(v)
    else if(op==='sampleMorph'){
      const pad=this.pads[v.index],track=this.tracks.get(pad?.id)
      if(!pad||!track)throw Error('Capture a current pad first.')
      m.sample(track,pad.start,pad.length,pad.rate,v.morph)
    }
    else if(performanceOp)m.adjust(id,op,v)
    else if(op==='pad'){
      const s=this.pads[v]
      if(automated && actor!=='replay' && !this.tracks.get(s?.id)?.approved)throw Error('Pad source is unapproved.')
      if(!s)throw Error('Capture a slice first.')
      m.sample(this.tracks.get(s.id),s.start,s.length,s.rate)
    }
    else if(op==='select'){
      const t=this.tracks.get(v)
      if(!t)throw Error('Unknown track.')
      if(this.battleActive && this.battle?.genre && this.battle.side(this.now)<2 && t.genre.toLowerCase()!==this.battle.genre.toLowerCase())throw Error('This battle requires '+this.battle.genre+'.')
      m.load(id,t);d.manual=false
    }
    else if(['gain','high','mid','low','echo','filter','tempo'].includes(op))m.adjust(id,op,v)
    else if(!d?.track)throw Error('Load a track on '+id+' first.')
    else switch(op){
      case 'play': m.play(id,v); if(v)this.onStarted?.(id,d.track); break
      case 'cue': m.play(id,false); m.seek(id,0); break
      case 'seek': m.seek(id,v*d.track.length);break
      case 'jog': m.post(d,'jog',clamp(v,-4,4));break
      case 'grid': d.grid=Math.round(v);break
      case 'bpm':
        if(!Number.isFinite(v)||v<40||v>260)throw Error('Source BPM must be between 40 and 260.')
        d.bpm=v;d.manual=true;d.confidence=1;break
      case 'hot':
        if(v.frame==null) d.cues[v.index]=null
        else if(v.store)d.cues[v.index]=v.frame
        else m.seek(id,v.frame)
        break
      case 'loop': m.loop(id,v);break
      case 'slice': this.pads[v.index]=v.sample;break
      default: throw Error('Unknown command.')
    }
    const event={id,op,value:v,actor,owner:d?.owner||'host',time:m.time,frame:d?Math.round(d.position):null,track:d?.track?.id}
    this.log.push('command',event)
    if(this.capture){
      this.capture.moves.push({at:m.time-this.capture.start,id,op,v:structuredClone(v)})
      if(this.capture.moves.length>=4096){this.takeEnd();this.notice('Take saved at the 4,096 move limit.')}
    }
    if(this.battleActive && this.battle && ['play','hot','pad','sampleMorph','loop','cross'].includes(op) && !(op==='play'&&!v)){
      const ref=m.decks.A.playing?m.decks.A:m.decks.B
      if(beatLength(ref) && ref.playing && ref.reportAt!=null){
        const beats=(ref.position-ref.grid)/beatLength(ref)
        this.battle.observe(m.time,m.hits,(beats-Math.round(beats))*60000/effective(ref))
      }
    }
    if(op!=='jog') this.paint(id,op)
  }
  sync(id){
    const source=effective(this.m.decks[other(id)]),d=this.m.decks[id]
    if(!source || !d.bpm)throw Error('Set both source tempos first.')
    const delta=(source/d.bpm-1)*100
    if(Math.abs(delta)>16) throw Error('Outside ±16% pitch range. Check half or double BPM.')
    this.action(id,'tempo',delta)
    this.notice('Tempo matched. Cue the downbeat by ear.')
  }
  hot(id,index,clear=false){
    const d=this.m.decks[id],pos=d.cues[index]
    this.action(id,'hot',{index,store:pos===null,frame:clear?null:pos??Math.floor(d.position)})
    this.notice(clear?'Cue cleared.':pos===null?'Cue stored · press again to jump.':'Jumped to cue '+(index+1)+'.')
  }
  loop(id,beats) {
    const d=this.m.decks[id]
    this.action(id,'loop',d.loop?.beats===beats?null:loopAt(d,beats))
  }
  slice(id,index,beats) {
    const d=this.m.decks[id]
    if(!d.track||!d.bpm)throw Error('Choose a loaded deck with a BPM.')
    const l=loopAt(d,beats)
    this.action(id,'slice',{index,sample:{id:d.track.id,start:l.start,length:Math.min(l.end-l.start,d.track.rate*8),rate:1+d.tempo/100}})
  }
  checkHandoff(to){
    if(this.human!=='host'||this.replay||this.agent.active||this.transfer)throw Error('Host only. Finish or cancel the current automation.')
    if(!['A','B'].includes(to))throw Error('Choose a main deck.')
    const from=other(to),a=this.m.decks[from],b=this.m.decks[to]
    if(!a.track?.approved||!b.track?.approved)throw Error('Open AgentDeck and approve both tracks for this session.')
    if(Object.values(this.m.decks).some(d=>d.owner!=='host'||(d.track&&!d.track.approved)))throw Error('Approve loaded tracks and return all four decks to the host first.')
    return {from,a,b}
  }
  run(to,dj=this.dj,beats=8,startOutgoing=false,options) {
    const {from,a,b}=this.checkHandoff(to)
    if(dj?.role!=='agent')throw Error('Select a scripted DJ profile.')
    if(!a.playing&&!startOutgoing)throw Error('Start deck '+from+' before handing off.')
    const start=!a.playing
    // Plan against the intended outgoing clock, but do not play before every
    // capability, ownership, consent and queued-command check succeeds.
    const detail=describeTransition(start?{...a,playing:true}:a,b,dj,this.now,options,beats)
    const {plan,mode,sync,beats:durationBeats,tempoStatus,pitch,gridStatus}=detail
    if(this.commons?.enabled)this.commons.permit(false)
    this.agent.grant(dj,[from,to],dj.needs,this.now)
    if(!plan.every(c=>this.agent.submit(c,this.now))){this.agent.stop(this.now,'invalid plan');throw Error('Plan refused.')}
    this.log.push('transition-plan',{mode,sync,beats:durationBeats,tempoStatus,pitch,gridStatus,from,to,profile:dj.name,classification:'planned-estimate'})
    this.recovery={id:to,low:b.low,filter:b.filter,echo:b.echo,tempo:b.tempo,cross:this.m.cross}
    // Apply initial commands first. tick records and releases on an execution
    // fault instead of throwing; a released grant must never start a deck.
    this.agent.tick(this.now)
    if(!this.agent.active)throw Error('Initial handoff commands refused.')
    const entry=plan.find(c=>c.op==='play')
    if(this.agent.active&&this.m.ready&&this.m.nodes){
      try{
        this.agent.dispatchAudio(()=>this.now,c=>{
          if(c.op==='play'){
            this.armedStart=c
            this.m.post(b,'play',true,Math.round(c.at*this.m.ctx.sampleRate))
          }else this.m.armParameter(c)
        })
      }catch(e){
        this.agent.stop(this.now,'execution')
        if(start)this.m.play(from,false)
        throw e
      }
    }else if(entry&&this.agent.active&&this.m.ready&&entry.at>this.now){
      this.armedStart=entry
      this.m.post(b,'play',true,Math.round(entry.at*this.m.ctx.sampleRate))
    }
    if(start && this.agent.active){
      try{this.action(from,'play',true,'host-approved scripted start',true)}
      catch(err){try{this.agent.stop(this.now,'execution')}finally{if(a.playing)this.m.play(from,false)}throw err}
    }
    if(this.agent.active)this.notice(dj.name+' · '+dj.philosophy)
    this.paint()
  }
  stop(){
    this.transitionRevision++
    this.agent.stop(this.now)
    this.replay=this.transfer=null
    this.m.stop()
    this.takeEnd()
    this.log.push('stop',{time:this.now})
    this.paint()
  }
  tick(){
    this.agent.tick(this.now)
    if(this.transfer && this.now>=this.transfer.at){this.assign(this.transfer.id,this.transfer.owner);this.notice('Scheduled handover complete.')}
    if(this.capture&&this.now-this.capture.start>=180)this.takeEnd()
    if(this.replay){
      const r=this.replay,t=this.now-r.at
      let budget=64
      while(this.take.moves[r.index]?.at<=t && budget-->0){
        const {id,op,v}=this.take.moves[r.index++]
        this.action(id,op,v,'replay',true)
      }
      if(t>=this.take.duration&&r.index>=this.take.moves.length){this.stop();this.notice('Rehearsal finished.')}
    }
  }
}
