
import {validate} from './agent.js'
const format='backspin96.manual-plan/1'
const permissions={play:'transport',seek:'transport',tempo:'mix',gain:'mix',low:'mix',mid:'mix',high:'mix',filter:'effects',echo:'effects',cross:'cross'}
const keys=(o,w)=>!!o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===w.length&&w.every(k=>Object.hasOwn(o,k))
const reject=msg=>{throw Error(msg)}
// An external provider may write JSON. Import is review only; no provider is connected.
export function parseManualPlan(text){
 if(typeof text!=='string'||new TextEncoder().encode(text).length>16384)reject('Plan must be JSON, at most 16 KiB.')
 const raw=JSON.parse(text)
 if(!keys(raw,['format','name','commands'])||raw.format!==format||typeof raw.name!=='string'||!raw.name.trim()||raw.name.length>48||/[\x00-\x1f\x7f]/.test(raw.name)||!Array.isArray(raw.commands)||!raw.commands.length||raw.commands.length>32)reject('Invalid manual plan envelope.')
 const ids=new Set(),caps=new Set(),decks=new Set()
 let previous=0
 const commands=raw.commands.map(c=>{
  if(validate(c)||!Object.hasOwn(permissions,c.op)||c.at<previous||c.at>30||c.deadline>30.5||ids.has(c.id))reject('Invalid, duplicate, unordered or unsupported proposal.')
  previous=c.at;ids.add(c.id);caps.add(permissions[c.op]);decks.add(c.deck)
  return Object.freeze({...c})
 })
 return Object.freeze({format,name:raw.name,commands:Object.freeze(commands),caps:Object.freeze([...caps]),decks:Object.freeze([...decks])})
}
export const exampleManualPlan=JSON.stringify({format,name:'Guest proposal (manual)',commands:[
 {v:1,id:'hold',deck:'B',op:'low',value:-6,at:0,deadline:.25,why:'Leave bass space.'},
 {v:1,id:'fade',deck:'B',op:'cross',value:.5,at:1,deadline:1.25,why:'Move toward B.'},
 {v:1,id:'restore',deck:'B',op:'low',value:0,at:2,deadline:2.25,why:'Restore B bass.'}
]},null,2)
function scope(s,plan){
 if(s.human!=='host'||s.agent.active||s.replay||s.battleActive||s.live||s.transfer||s.commons?.enabled)reject('Return to idle host control before reviewing a plan.')
 if(!s.m.ready||s.m.ctx?.state!=='running')reject('Enable audio before reviewing a plan.')
 const affected=plan.commands.some(c=>c.op==='cross')?Object.keys(s.m.decks):plan.decks
 return affected.map(id=>{
  const d=s.m.decks[id]
  if(d.owner!=='host'||(d.track&&!d.track.approved)||(!d.track&&plan.decks.includes(id)))reject('All affected decks must be host-owned; loaded tracks must be approved.')
  return [id,d.track?.id??null,d.token]
 })
}
// Each instance owns one preview. The app creates it only from explicit host UI actions.
export class ManualPlanReview {
 constructor(s,clock=()=>performance.now()){this.s=s;this.clock=clock;this.pending=null}
 clear(){this.pending=null}
 preview(text){
  this.clear()
  const plan=parseManualPlan(text),bound=scope(this.s,plan),expires=this.clock()+30000
  this.pending={plan,bound,expires,text}
  return plan
 }
 commit(text){
  const selected=this.pending;this.clear()
  if(!selected||selected.text!==text||this.clock()>selected.expires)reject('Preview this exact plan again (30 second review limit).')
  const s=this.s,plan=selected.plan
  if(JSON.stringify(scope(s,plan))!==JSON.stringify(selected.bound))reject('Deck or consent changed; review again.')
  const base=s.now+.25
  // No downloaded file or helper can grant itself authority. This is called only by the separate host confirmation.
  s.agent.grant({name:'Manual proposal: '+plan.name},plan.decks,plan.caps,s.now)
  s.agent.active.kind='manual-proposal'
  try{
   for(const c of plan.commands)if(!s.agent.submit({...c,at:base+c.at,deadline:base+c.deadline},s.now))reject('Proposal rejected; no plan executed.')
  }catch(err){s.agent.stop(s.now,'manual plan refused');throw err}
  s.log.push('manual-plan',{name:plan.name,decks:[...plan.decks],commands:plan.commands.length,authority:'local-host',source:'unverified-file'})
  s.paint()
 }
}
