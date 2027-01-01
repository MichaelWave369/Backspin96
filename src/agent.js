import {decks, effective, beatLength, clamp} from './audio.js'

export const DJs=[
  {name:'Ion Relay',color:'#c1ff42',genre:'Breaks',range:[80,180],philosophy:'Leave room for the incoming kick.',strategy:'blend',fx:'echo',role:'agent',needs:['inspect','transport','mix','effects','cross']},
  {name:'Violet Static',color:'#bd93ff',genre:'Garage',range:[90,155],philosophy:'Snap to the new groove on the downbeat.',strategy:'cut',fx:'filter',role:'agent',needs:['inspect','transport','mix','effects','cross']}
]
export const limits={tempo:[-16,16],gain:[0,1],filter:[-1,1],low:[-24,12],mid:[-24,12],high:[-24,12],echo:[0,1],cross:[-1,1],seek:[0,1],pad:[0,7]}
const caps={play:'transport',seek:'transport',select:'library',echo:'effects',filter:'effects',pad:'pads',cross:'cross',gain:'mix',low:'mix',mid:'mix',high:'mix',tempo:'mix'}
const keys=['v','id','deck','op','value','at','deadline','why']
const finite=Number.isFinite
// Single-line approval labels exclude control characters and directional overrides.
export const safeApprovalText=(value,max)=>typeof value==='string'&&!!value.trim()&&value.length<=max&&!/[\x00-\x1f\x7f-\x9f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/u.test(value)
export function validate(c) {
  if (!c||typeof c!=='object'||Array.isArray(c)||Object.keys(c).length!==keys.length||!keys.every(k=>Object.hasOwn(c,k))) return 'shape'
  if(c.v!==1 || typeof c.id!=='string' || !/^[a-zA-Z0-9_-]{1,48}$/.test(c.id) || !decks.includes(c.deck)) return 'identity'
  if(typeof c.op!=='string'||!Object.hasOwn(caps,c.op)) return 'operation'
  if(!safeApprovalText(c.why,160)) return 'explanation'
  if(!finite(c.at)||!finite(c.deadline)||c.at<0||c.deadline<c.at||c.deadline-c.at>0.5) return 'deadline'
  if(c.op==='select') return typeof c.value==='string' && /^[a-zA-Z0-9-]{1,64}$/.test(c.value)?null:'track'
  if(c.op==='play') return typeof c.value==='boolean'?null:'boolean'
  const [lo,hi]=limits[c.op]
  return finite(c.value) && c.value>=lo && c.value<=hi && (c.op!=='pad'||Number.isInteger(c.value)) ? null : 'range'
}
export function catalog(tracks) {
  return [...tracks.values()].filter(t=>t.approved).map(({id,name,artist,genre,key,bpm,duration})=>({id,name,artist,genre,key,bpm,duration}))
}
export class AgentDeck {
  constructor({apply,receipt,tracks,decks:state}){
    this.apply=apply;this.receipt=receipt;this.tracks=tracks;this.state=state
    this.queue=[];this.seen=new Set();this.active=null
  }
  inspect(){
    if(!this.active?.caps.includes('inspect')) return null
    return {tracks:catalog(this.tracks),decks:this.active.decks.map(id=>{
      const d=this.state[id]
      if(!d.track?.approved)return {id,track:null}
      return {id,playing:d.playing,position:d.position,bpm:effective(d),gain:d.gain,track:d.track.id}
    })}
  }
  grant(dj,ids,caps,now) {
    if(!Array.isArray(ids)||!ids.length||ids.length>4||new Set(ids).size!==ids.length||!ids.every(id=>decks.includes(id))||
       !Array.isArray(caps)||!caps.length||new Set(caps).size!==caps.length||!caps.every(cap=>['inspect','transport','library','mix','effects','cross','pads'].includes(cap))||
       !safeApprovalText(dj?.name,96)||!Number.isFinite(now)||now<0)throw Error('Invalid scoped grant')
    // Reject ownership escalation before replacing a valid outstanding grant.
    const hostOwned=id=>{const owner=this.state[id].owner
      return owner==='host'||(owner==='agent'&&this.active?.previous[this.active.decks.indexOf(id)]==='host')
    }
    if(ids.some(id=>!hostOwned(id)))throw Error('Host-owned decks required')
    if(caps.includes('cross')&&caps.includes('library'))throw Error('Track selection and crossfader need separate grants.')
    const crossScope=caps.includes('cross')?decks.map(id=>{
      const d=this.state[id]
      if(!hostOwned(id)||(d.track&&!d.track.approved))throw Error('Crossfader requires approved tracks and host ownership on all four decks.')
      return {id,token:d.token,track:d.track?.id??null}
    }):null
    this.stop(now,'replaced')
    this.active={name:dj.name,decks:[...ids],caps:[...caps],end:now+60,previous:ids.map(id=>this.state[id].owner),crossScope}
    for (const id of ids) this.state[id].owner='agent'
    this.seen.clear()
    this.receipt({status:'granted',time:now,dj:dj.name,decks:[...ids],caps:[...caps]})
  }
  allowed(c,now) {
    const a=this.active
    if(!a || !a.decks.includes(c.deck) || this.state[c.deck].owner!=='agent') return 'owner'
    if(c.op==='pad' && !a.caps.includes('library'))return 'capability'
    if(!a.caps.includes(caps[c.op])) return 'capability'
    if(!Number.isFinite(now)||now>c.deadline || now>=a.end) return 'late'
    if(c.at>now+32 || c.deadline>a.end) return 'horizon'
    if(a.crossScope||a.trackScope)for(const bound of a.crossScope||a.trackScope){
      const d=this.state[bound.id]
      if(d.owner!==(a.decks.includes(bound.id)?'agent':'host'))return 'owner'
      if(d.track&&!d.track.approved)return 'unapproved'
      if(d.token!==bound.token||(d.track?.id??null)!==bound.track)return 'changed-track'
    }
    if(c.op==='select'&&!this.tracks.get(c.value)?.approved) return 'unapproved'
    if(c.op!=='select'&&!this.state[c.deck].track?.approved) return 'unapproved'
    return null
  }
  submit(input,now) {
    let cause, c
    try {
      cause=validate(input)
      if(!cause){
        c=Object.freeze({...input})
        cause=this.allowed(c,now) || (this.seen.has(c.id)?'duplicate':null)
        if(this.queue.length>=128||this.seen.size>=256) cause='capacity'
      }
    } catch { cause='shape' }
    if(cause) {this.receipt({id:c?.id,status:'refused',reason:cause,time:now});return false}
    this.seen.add(c.id)
    this.queue.push(c)
    this.queue.sort((a,b)=>a.at-b.at)
    this.receipt({status:'scheduled',time:now,command:c})
    return true
  }
  // Unlike arbitrary or imported proposals, a built-in transition can be sent
  // to Web Audio in advance. Only the host can mark the frozen queue objects.
  dispatchAudio(clock,send){
    const a=this.active
    if(!a?.crossScope||a.kind==='manual-proposal'||a.dispatched)throw Error('No built-in plan.')
    a.dispatched=new Set()
    for(const c of this.queue){
      const now=clock()
      if(this.allowed(c,now)||now>=c.at)throw Error('Cannot schedule a stale handoff.')
      send(c)
      a.dispatched.add(c)
      this.receipt({status:'audio-dispatched',time:now,id:c.id,at:c.at})
    }
  }
  tick(now) {
    if(!this.active) return
    if(now>=this.active.end) return this.stop(now,'expired')
    while(this.queue.length && this.queue[0].at<=now) {
      const c=this.queue.shift()
      const sent=this.active.dispatched?.has(c)
      // No late command is sent. For dispatched events, reconcile the
      // display only, rechecking the binding and grant before each readback.
      let reason=this.allowed(c,sent?c.at:now)
      if(!reason) {
        try {
          if(sent)this.reflect(c,this.active.name)
          else this.apply(c,this.active.name)
        }catch { reason='execution' }
      }
      this.receipt({id:c.id,status:reason?'missed':sent?'clock-elapsed':'executed',reason,time:now,deltaMs:Math.round((now-c.at)*1000)})
      if(reason) {this.stop(now,reason);return}
    }
    if(!this.queue.length) this.stop(now,'complete')
  }
  stop(now,reason='override'){
    if(!this.active) return
    const a=this.active
    this.active=null
    a.decks.forEach((id,i)=>{if(this.state[id].owner==='agent') this.state[id].owner=a.previous[i]})
    for(const c of this.queue) this.receipt({id:c.id,status:'cancelled',reason,time:now})
    this.queue=[]
    this.receipt({status:'released',reason,time:now,dj:a.name})
  }
}
export function nextBeat(d,now) {
  if(!d.playing||!effective(d)) return now+.12
  const elapsed = Math.max(0,Math.min(.2,now-(d.reportAt??now)))
  const period=60/effective(d)
  const beats=(d.position-d.grid)/beatLength(d)+(elapsed+.1)/period
  return now+.1+(Math.ceil(beats)-beats)*period
}
// All choices describe one bounded local transition. They are not grants.
export const AUTO_MIX_MODES=Object.freeze({
  profile:'DJ profile (default)',cut:'Beat cut (1 beat)',
  'blend-4':'Short blend (4 beats)','blend-8':'Standard blend (8 beats)','blend-16':'Long blend (16 beats)'
})
export const AUTO_SYNC_MODES=Object.freeze({
  'if-in-range':'Match tempo if supported','required':'Require tempo match','off':'Keep incoming pitch'
})
export function normalizeAutoMix(input){
  if(input===undefined)return Object.freeze({mode:'profile',sync:'if-in-range'})
  if(!input||typeof input!=='object'||Array.isArray(input)||![Object.prototype,null].includes(Object.getPrototypeOf(input))||!Object.keys(input).every(k=>k==='mode'||k==='sync'))
    throw Error('Choose a valid auto-mix and auto-sync mode.')
  const mode=Object.hasOwn(input,'mode')?input.mode:'profile',sync=Object.hasOwn(input,'sync')?input.sync:'if-in-range'
  if(typeof mode!=='string'||!Object.hasOwn(AUTO_MIX_MODES,mode)||typeof sync!=='string'||!Object.hasOwn(AUTO_SYNC_MODES,sync))
    throw Error('Choose a valid auto-mix and auto-sync mode.')
  return Object.freeze({mode,sync})
}
const lawfulBpm=n=>finite(n)&&n>=40&&n<=260
const lawfulPitch=n=>finite(n)&&n>=-16&&n<=16
function sourceGrid(d,now){
  return lawfulBpm(d.bpm)&&lawfulPitch(d.tempo)&&finite(d.position)&&d.position>=0&&
    finite(d.grid)&&d.grid>=0&&finite(d.track?.rate)&&d.track.rate>0&&
    (d.reportAt==null||(finite(d.reportAt)&&d.reportAt>=0&&d.reportAt<=now))
}
// Scripts return proposals only. The host grants a short-lived capability separately.
export function describeTransition(from,to,dj,now,options,legacySpan=8) {
  if(!from?.track||!to?.track||!to.track.approved) throw Error('Approve the incoming track in AgentDeck first.')
  if(!['A','B'].includes(from.id)||!['A','B'].includes(to.id)||from.id===to.id||
     !finite(now)||now<0||!['cut','blend'].includes(dj?.strategy)||!['echo','filter'].includes(dj?.fx)||
     !safeApprovalText(dj?.philosophy,160))throw Error('Invalid transition inputs.')
  const {mode,sync}=normalizeAutoMix(options)
  if(mode==='profile'&&(!Number.isInteger(legacySpan)||legacySpan<1||legacySpan>16))throw Error('Choose 1–16 beats.')
  const beats=mode==='profile'?(dj.strategy==='cut'?1:legacySpan):mode==='cut'?1:Number(mode.slice(6))
  const steps=mode==='cut'||(mode==='profile'&&dj.strategy==='cut')?1:32
  const gridKnown=sourceGrid(from,now)
  if(!gridKnown&&(mode!=='profile'||sync==='required'))throw Error('Outgoing tempo or beat grid unknown. Set/correct BPM before this beat-timed mix.')
  const sourceKnown=lawfulBpm(from.bpm)&&lawfulPitch(from.tempo),incomingKnown=lawfulBpm(to.bpm)
  const at=gridKnown?nextBeat(from,now):now+.12
  const period=60/(gridKnown?effective(from):96)
  let tempoStatus='off',pitch=null
  if(sync!=='off'){
    if(!sourceKnown||!incomingKnown)tempoStatus='unknown'
    else {
      const pct=(effective(from)/to.bpm-1)*100
      // Tolerate round-off at the exact +/-16% limit only.
      if(Math.abs(pct)<=16+1e-10){pitch=clamp(pct,-16,16);tempoStatus='matched'}
      else tempoStatus='out-of-range'
    }
    if(sync==='required'&&tempoStatus!=='matched')
      throw Error(tempoStatus==='unknown'?'Tempo match required but one deck BPM is unknown.':'Tempo match required but outside the supported ±16% pitch range.')
  }
  const plan=[]
  function add(op,value,time,why){
    plan.push({v:1,id:'h'+plan.length,deck:to.id,op,value,at:time,deadline:time+.12,why})
  }
  const target=to.id==='B'?1:-1
  if(pitch!==null)add('tempo',pitch,now,'Match nominal tempos within the pitch range.')
  add('cross',-target,now,'Hold the outgoing side until the beat.')
  add('low',-9,now,'Keep the bass lines apart.')
  if(dj.fx==='filter') add('filter',.36,now,'Open with less low end.')
  else add('echo',.2,now,'Give the incoming attack a short tail.')
  if(!to.playing) add('play',true,at,gridKnown?'Enter on the next estimated grid beat.':'Enter using the fallback clock; no beat match is established.')
  for(let i=1;i<=steps;i++) {
    const part=i/steps,t=at+period*beats*part
    add('cross',clamp(target*(part*2-1),-1,1),t,dj.philosophy)
    if(i===Math.ceil(steps/2)) add('low',0,t,'Restore incoming bass at the crossover.')
  }
  add(dj.fx,0,at+period*beats,'Leave the incoming deck dry.')
  if(plan.length>128||plan.some(c=>validate(c)||c.at>now+32||c.deadline>now+60))
    throw Error('Transition exceeds the bounded command or timing horizon.')
  return {mode,sync,beats,steps,tempoStatus,pitch,gridStatus:gridKnown?'estimated':'fallback-96',plan}
}
// Legacy callers retain the profile-selected blend/cut and optional sync.
export function handover(from,to,dj,now,span=8,options){
  return describeTransition(from,to,dj,now,options,span).plan
}
