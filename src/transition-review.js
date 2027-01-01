import {AUTO_MIX_MODES,AUTO_SYNC_MODES,describeTransition,normalizeAutoMix} from './agent.js'
import {effective} from './audio.js'

// A proposal describes the moves. The host click recomputes the next beat
// against the live clock. A changed track, mix, profile or grant needs review.
function preview(s,to,options){
  if(s.live||s.battleActive||s.commons?.enabled)throw Error('Finish the event or shared control first.')
  const {from,a,b}=s.checkHandoff(to)
  if(s.dj.role!=='agent')throw Error('Choose a scripted DJ.')
  const detail=describeTransition({...a,playing:true},b,s.dj,s.now,options)
  const signature=JSON.stringify([options,s.transitionRevision,s.dj,s.m.cross,s.m.master,Object.values(s.m.decks).map(d=>
    [d.id,d.owner,d.token,d.track?.id,d.track?.approved,d.playing,d.playing?null:d.position,d.grid,d.bpm,d.tempo,d.loop,d.gain,d.low,d.mid,d.high,d.killLow,d.killMid,d.killHigh,d.filter,d.echo,d.fxPreset,d.fxAmount]),
    detail.beats,detail.tempoStatus,detail.gridStatus,detail.plan.map(c=>[c.op,c.value])])
  const bpm=d=>Number.isFinite(effective(d))&&effective(d)>0?effective(d).toFixed(1)+' BPM':'tempo unknown'
  const syncNotice={
    matched:'nominal tempo match; incoming pitch '+(detail.pitch??0).toFixed(2)+'%',
    off:'auto-sync off; keep incoming pitch',
    unknown:'auto-sync unavailable (unknown BPM); keep incoming pitch',
    'out-of-range':'auto-sync unavailable (outside ±16%); keep incoming pitch'
  }[detail.tempoStatus]
  const timing=detail.gridStatus==='estimated'?'Estimated outgoing beat grid; cue by ear. No phase or key-lock guarantee.':'Unknown outgoing grid; fallback 96 BPM clock. Not beat-synced.'
  const summary=[
    s.dj.name+' · local scripted '+AUTO_MIX_MODES[detail.mode]+(detail.mode==='profile'?' / '+s.dj.strategy:'')+' · '+detail.beats+' beat'+(detail.beats===1?'':'s')+' · '+AUTO_SYNC_MODES[detail.sync]+'.',
    from+' '+bpm(a)+' → '+to+' '+bpm(b)+' · '+syncNotice+'.',
    (a.playing?'Keep '+from+' running.':'Start '+from+'.')+(b.playing?' Keep '+to+' running.':' Start '+to+' at planned entry.'),
    timing,
    'Bass swap and '+s.dj.fx+'. Crossfade also affects C and D. Both main decks keep playing.',
    'One grant · '+s.dj.needs.join(', ')+' · no file selection. Review expires in 30 seconds.'
  ].join(' ')
  return {signature,summary}
}
export class TransitionReview {
  constructor(s,now=()=>performance.now()){this.s=s;this.now=now}
  clear(){this.pending=null}
  propose(to,input){
    this.clear()
    const options=normalizeAutoMix(input)
    const {signature,summary}=preview(this.s,to,options)
    this.pending=Object.freeze({to,options,signature,expires:this.now()+30000})
    return summary
  }
  async commit(enable){
    const pending=this.pending
    if(!pending||this.busy)throw Error('Review a transition first.')
    this.busy=true
    try{
      await enable()
      if(this.pending!==pending||this.now()>=pending.expires||preview(this.s,pending.to,pending.options).signature!==pending.signature)
        throw Error('Review expired or state changed. Propose again.')
      this.s.run(pending.to,this.s.dj,8,true,pending.options)
    }finally{
      if(this.pending===pending)this.clear()
      this.busy=false
    }
  }
}
