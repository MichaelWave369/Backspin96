
import test from 'node:test'
import assert from 'node:assert/strict'
import {ManualPlanReview,exampleManualPlan,parseManualPlan} from '../src/external-plan.js'
import {AgentDeck} from '../src/agent.js'
import {makeDeck} from '../src/audio.js'
function make(){
 const state=Object.fromEntries(['A','B','C','D'].map(id=>[id,makeDeck(id)]))
 state.B.track={id:'fixture',approved:true}
 const applied=[],receipts=[]
 const agent=new AgentDeck({decks:state,tracks:new Map(),apply:c=>applied.push(c),receipt:r=>receipts.push(r)})
 const s={m:{decks:state,ready:true,ctx:{state:'running'}},human:'host',agent,now:5,log:{push(){}},paint(){}}
 let clock=0
 return {s,applied,receipts,review:new ManualPlanReview(s,()=>clock),advance:n=>clock+=n}
}
test('preview exact local proposal, no action or grant until separate commit',()=>{
 const {s,applied,review}=make();const p=review.preview(exampleManualPlan)
 assert.deepEqual(p.caps,['mix','cross']);assert.equal(s.agent.active,null)
 assert.equal(applied.length,0)
 review.commit(exampleManualPlan);assert.equal(s.agent.active.name,'Manual proposal: Guest proposal (manual)')
 assert.equal(applied.length,0)
 s.agent.tick(5.25);s.agent.tick(6.25);s.agent.tick(7.25)
 assert.equal(applied.length,3);assert.equal(s.agent.active,null)
 assert.throws(()=>review.commit(exampleManualPlan),/Preview/)
})
test('expired, edited, changed-deck, revoked-consent and competing-owner plans cannot be committed',()=>{
 for(const change of ['expiry','edit','token','consent','owner','battle','guest','network']){
  const {s,review,advance}=make();review.preview(exampleManualPlan);let text=exampleManualPlan
  if(change==='expiry')advance(30001)
  if(change==='edit')text+=' '
  if(change==='token')s.m.decks.B.token++
  if(change==='consent')s.m.decks.B.track.approved=false
  if(change==='owner')s.m.decks.B.owner='guest'
  if(change==='battle')s.battleActive=true
  if(change==='guest')s.human='guest'
  if(change==='network')s.commons={enabled:true}
  assert.throws(()=>review.commit(text),undefined,change);assert.equal(s.agent.active,null)
 }
})
test('refuse oversized, code, self-authority, unbounded, duplicate, selector and pad proposals',()=>{
 const original=JSON.parse(exampleManualPlan)
 const changes=[
  x=>x.owner='host',x=>x.commands[0].op='eval',
  x=>Object.assign(x.commands[0],{op:'select',value:'fixture'}),
  x=>Object.assign(x.commands[0],{op:'pad',value:0}),
  x=>x.commands[1].id=x.commands[0].id,
  x=>{x.commands[1].at=31;x.commands[1].deadline=31.2},
  x=>{x.commands[2].at=.5;x.commands[2].deadline=.6},
  x=>x.commands[0].deadline=2,x=>x.commands[0].value=100,
  x=>x.commands=Array(33).fill(x.commands[0])
 ]
 for(const mutate of changes){const x=structuredClone(original);mutate(x);assert.throws(()=>parseManualPlan(JSON.stringify(x)))}
 assert.throws(()=>parseManualPlan('x'.repeat(16385)))
})
test('manual takeover and consent loss cancel remaining proposals',()=>{
 const {s,review,applied}=make();review.preview(exampleManualPlan);review.commit(exampleManualPlan)
 s.agent.tick(5.25);s.agent.stop(5.3);s.agent.tick(6.25);assert.equal(applied.length,1)
 const next=make();next.review.preview(exampleManualPlan);next.review.commit(exampleManualPlan)
 next.s.m.decks.B.track.approved=false;next.s.agent.tick(5.25)
 assert.equal(next.applied.length,0);assert.equal(next.s.agent.active,null)
})

test('crossfader review binds all affected loaded decks, not just declared destinations',()=>{
 const {s,review}=make()
 s.m.decks.C.track={id:'private',approved:false}
 assert.throws(()=>review.preview(exampleManualPlan),/affected/)
 s.m.decks.C.track.approved=true;review.preview(exampleManualPlan)
 s.m.decks.C.track.approved=false
 assert.throws(()=>review.commit(exampleManualPlan),/affected/)
 assert.equal(s.agent.active,null)
})

test('grant refuses malformed capability scope and cannot seize a guest deck',()=>{
 const {s}=make()
 for(const [ids,caps,now] of [[['B','B'],['mix'],0],[['B'],['eval'],0],[['B'],['mix','mix'],0],[['B'],['mix'],NaN],[['Z'],['mix'],0]]){
  assert.throws(()=>s.agent.grant({name:'Fixture'},ids,caps,now))
  assert.equal(s.agent.active,null)
 }
 s.m.decks.B.owner='guest'
 assert.throws(()=>s.agent.grant({name:'Fixture'},['B'],['mix'],0),/Host-owned/)
 assert.equal(s.m.decks.B.owner,'guest')
})

test('manual plan refuses duplicate decoded keys and nested or BOM input',()=>{
 assert.throws(()=>parseManualPlan(exampleManualPlan.replace('"format":','"format":"other","format":')),/Duplicate/)
 assert.throws(()=>parseManualPlan(exampleManualPlan.replace('"deck":','"de\\u0063k":"C","deck":')),/Duplicate/)
 assert.throws(()=>parseManualPlan('\uFEFF'+exampleManualPlan),/BOM/)
 assert.throws(()=>parseManualPlan('['.repeat(14)+'0'+']'.repeat(14)),/nesting/)
})

test('all scripted crossfader grants bind auxiliary consent and ownership through dispatch',()=>{
 const {s,applied}=make(),cmd=JSON.parse(exampleManualPlan).commands[1]
 s.m.decks.C.track={id:'unapproved',approved:false}
 assert.throws(()=>s.agent.grant({name:'Fixture'},['B'],['cross'],0),/all four/)
 s.m.decks.C.track.approved=true;s.m.decks.D.owner='guest'
 assert.throws(()=>s.agent.grant({name:'Fixture'},['B'],['cross'],0),/all four/)
 s.m.decks.D.owner='host'
 assert.throws(()=>s.agent.grant({name:'Fixture'},['B'],['cross','library'],0),/separate/)
 s.agent.grant({name:'Fixture'},['B'],['cross'],0);assert.ok(s.agent.submit(cmd,0))
 s.m.decks.C.token++
 s.agent.tick(1);assert.equal(s.agent.active,null);assert.equal(applied.length,0)
 s.agent.grant({name:'Fixture'},['B'],['cross'],0);assert.ok(s.agent.submit(cmd,0))
 s.m.decks.C.track.approved=false
 s.agent.tick(1);assert.equal(s.agent.active,null);assert.equal(applied.length,0)
})

test('plain-language approval labels cannot contain controls or bidi overrides',()=>{
 for(const char of [10,13,9,127,133,0x202e,0x2067,0x2028].map(n=>String.fromCodePoint(n))){
  for(const key of ['name','why']){
   const raw=JSON.parse(exampleManualPlan)
   if(key==='name')raw.name='Trusted '+char+' spoof'
   else raw.commands[0].why='Trusted '+char+' spoof'
   assert.throws(()=>parseManualPlan(JSON.stringify(raw)),undefined,key)
  }
 }
})
test('non-cross manual plan also stops when the reviewed track generation changes',()=>{
 const {s,review,applied}=make(),raw=JSON.parse(exampleManualPlan)
 raw.commands=raw.commands.filter(c=>c.op!=='cross')
 const text=JSON.stringify(raw);review.preview(text);review.commit(text)
 s.m.decks.B.token++;s.agent.tick(5.25)
 assert.equal(applied.length,0);assert.equal(s.agent.active,null)
})
