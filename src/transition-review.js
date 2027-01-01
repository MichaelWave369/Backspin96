import {handover} from './agent.js'
import {effective} from './audio.js'

// A proposal describes the moves. The host click recomputes the next beat
// against the live clock. A changed track, mix, profile or grant needs review.
function preview(s,to){
  if(s.live||s.battleActive||s.commons?.enabled)throw Error('Finish the event or shared control first.')
  const {from,a,b}=s.checkHandoff(to)
  if(s.dj.role!=='agent')throw Error('Choose a scripted DJ.')
  const moves=handover({...a,playing:true},b,s.dj,s.now,8)
  const signature=JSON.stringify([s.dj,s.m.cross,Object.values(s.m.decks).map(d=>
    [d.id,d.owner,d.token,d.track?.id,d.track?.approved,d.playing,d.grid,d.bpm,d.tempo,d.loop,d.gain,d.low,d.filter,d.echo]),
    moves.map(c=>[c.op,c.value])])
  const bpm=d=>effective(d)?effective(d).toFixed(1)+' BPM':'tempo unknown'
  const tempo=moves.find(c=>c.op==='tempo')
  const summary=[
    s.dj.name+' · local scripted '+s.dj.strategy+' · '+(s.dj.strategy==='cut'?1:8)+' beats',
    from+' '+bpm(a)+' → '+to+' '+bpm(b)+' · '+(tempo?'incoming pitch '+tempo.value.toFixed(2)+'%':'keep incoming pitch'),
    (a.playing?'Keep '+from+' running.':'Start '+from+'.')+(b.playing?' Keep '+to+' running.':' Cue '+to+' on the next beat.'),
    'Bass swap and '+s.dj.fx+'. Crossfade also affects C and D. Both main decks keep playing.',
    'One grant · '+s.dj.needs.join(', ')+' · no file selection. Review expires in 30 seconds.'
  ].join(' ')
  return {signature,summary}
}
export class TransitionReview {
  constructor(s,now=()=>performance.now()){this.s=s;this.now=now}
  clear(){this.pending=null}
  propose(to){
    this.clear()
    const {signature,summary}=preview(this.s,to)
    this.pending=Object.freeze({to,signature,expires:this.now()+30000})
    return summary
  }
  async commit(enable){
    const pending=this.pending
    if(!pending||this.busy)throw Error('Review a transition first.')
    this.busy=true
    try{
      await enable()
      if(this.pending!==pending||this.now()>=pending.expires||preview(this.s,pending.to).signature!==pending.signature)
        throw Error('Review expired or state changed. Propose again.')
      this.s.run(pending.to,this.s.dj,8,true)
    }finally{
      if(this.pending===pending)this.clear()
      this.busy=false
    }
  }
}
