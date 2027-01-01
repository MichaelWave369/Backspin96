import test from 'node:test'
import assert from 'node:assert/strict'
import {identity,Battle,Festival} from '../src/session.js'
import {roster,appendIdentity,portableIdentity,parsePortableIdentity,turnSelection,genreMatches} from '../src/foundry.js'
const createBattle=(extra={})=>new Battle({names:['Human A','Human B'],seconds:10,now:0,hits:0,technical:true,...extra})

test('founding roster retains both legacy profiles and adds six named creative profiles',()=>{
 const djs=roster()
 assert.deepEqual(djs.map(x=>x.name),['Ion Relay','Violet Static','Mikey More Bounce','Juno','Heli','Monday','Ori','Relay'])
 assert.equal(djs[2].role,'human')
 assert.deepEqual(djs[2].needs,[])
 assert.ok(djs.filter(x=>x.role==='agent').every(d=>d.needs.includes('mix')))
 assert.equal(roster()[0].name,djs[0].name)
 djs[0].range[0]=999
 assert.notEqual(roster()[0].range[0],999)
 assert.equal(genreMatches(djs[3].genre,' speed garage '),true)
 assert.equal(genreMatches(djs[3].genre,'future'),false)
})
test('versioned portable identity roundtrip is legacy compatible and does not import grants',()=>{
 for(const dj of roster()){
  const exported=portableIdentity(dj)
  assert.equal(exported.format,'dj96/1')
  assert.deepEqual(identity(JSON.parse(JSON.stringify(exported))),dj)
  assert.deepEqual(identity({...exported,needs:['microphone','library','anything']}),dj)
 }
 const dj=roster()[0]
 for(const raw of [null,[],{}, {...dj,format:'dj96/2'}, {...dj,name:'abc\nxyz'}, {...dj,name:'a\u202Eb'}, {...dj,name:'x'.repeat(41)}, {...dj,range:[140,Infinity]}, {...dj, extra:true}, {...dj,role:'live-model'}, {...dj,color:'<script>'}])assert.throws(()=>identity(raw))
})
test('canonical names refuse duplicate and local role shadowing, with fixed roster cap',()=>{
 const djs=roster(),dj=djs[0]
 for(const name of [' ion RELAY ',' LOCAL HOST ','Local Guest','Mikey More Bounce'])assert.throws(()=>appendIdentity(djs,{...dj,name}))
 appendIdentity(djs,{...dj,name:'Cafe\u0301'})
 assert.throws(()=>appendIdentity(djs,{...dj,name:'Caf\u00e9'}))
 for(const name of ['a','b','c'])appendIdentity(djs,{...dj,name})
 assert.equal(djs.length,12)
 assert.throws(()=>appendIdentity(djs,{...dj,name:'new'}))
})
test('turn planner accepts human/scripted combinations but not simulated live actors',()=>{
 const djs=roster()
 assert.deepEqual(turnSelection(djs,'Human vs human',['dj:0','dj:1']),[null,null])
 assert.deepEqual(turnSelection(djs,'Team vs team',['human','human']),[null,null])
 assert.deepEqual(turnSelection(djs,'Human vs agent',['human','dj:3']),[null,djs[3]])
 assert.deepEqual(turnSelection(djs,'Agent vs agent',['dj:4','dj:5']),[djs[4],djs[5]])
 assert.deepEqual(turnSelection(djs,'Cooperative B2B',['dj:6','human']),[djs[6],null])
 assert.deepEqual(turnSelection(djs,'Cooperative B2B',['human','human']),[null,null])
 for(const [mode,picks] of [['Agent vs agent',['dj:0','dj:0']],['Agent vs agent',['human','dj:1']],['Agent vs agent',['dj:0','dj:2']],['Human vs agent',['human','dj:99']],['Live remote',['human','human']],['Cooperative B2B',['dj:Infinity','human']]])
  assert.throws(()=>turnSelection(djs,mode,picks))
})
test('sparse or ambiguous evidence is not certified as zero-over performance',()=>{
 const b=createBattle()
 b.observe(.1,0,20);b.observe(10,3,20);b.observe(19,3,20);b.observe(20,3)
 b.finish('complete',20)
 assert.deepEqual(b.results().map(r=>r.tech),[null,null])
 assert.equal(b.results()[0].unattributedOvers,3)
 assert.equal(b.results()[1].over,0)
 assert.equal(b.observe(19,4,0),false)
})
test('cooperative and interrupted rounds retain explicit partial evidence without votes or auto resume',()=>{
 const b=createBattle({mode:'cooperative'})
 b.observe(.3,0,20)
 assert.equal(b.vote('voter',0),false)
 assert.deepEqual(b.finish('interrupted',.3),{reason:'interrupted',time:.3})
 assert.equal(b.observe(10,0,5),false)
 assert.deepEqual(b.finish('complete',20),{reason:'interrupted',time:.3})
 assert.equal(b.vote('voter',1),false)
 assert.ok(b.results().every(r=>r.tech===null&&r.votes===0))
})
test('audience votes require terminal record and are independently bounded',()=>{
 const b=createBattle()
 assert.equal(b.vote('guest',0),false)
 b.finish('ended early')
 assert.equal(b.vote(' Cafe\u0301 ',0),true)
 assert.equal(b.vote('CAF\u00c9',1),false)
 assert.equal(b.vote('a\u202Eb',1),false)
 assert.equal(b.vote(null,1),false)
 for(let i=0;i<4095;i++)assert.equal(b.vote('alias-'+i,i%2),true)
 assert.equal(b.vote('overflow',1),false)
 assert.equal(b.results().reduce((n,r)=>n+r.votes,0),4096)
 assert.ok(b.results().every(r=>r.tech===null))
})
test('festival validation and monotonic stage changes preserve held/skipped slots',()=>{
 const f=new Festival()
 f.add('North','Mikey','human',10,0,'Breaks')
 f.add('North','Juno','agent',10,0,'Garage')
 f.add('South','Monday','agent',30,0,'Techstep')
 assert.equal(f.slots[1].at,10)
 assert.equal(f.slots[1].genre,'Garage')
 assert.deepEqual(f.changes(0).map(x=>x.next.name),['Mikey','Monday'])
 assert.deepEqual(f.changes(12).map(x=>x.next.name),['Juno'])
 assert.deepEqual(f.changes(7),[])
 assert.deepEqual(f.changes(12),[])
 assert.deepEqual(f.changes(35).map(x=>x.next),[null,null])
 f.reset()
 assert.deepEqual(f.changes(15).map(x=>x.next.name),['Juno','Monday'])
 for(const args of [['North','x','live',10,0],['North','x'.repeat(41),'human',10,0],['West','x','human',10,0],['North','x','human',10,86400],['South','x','human',7201,0],['South','x','human',10,0,'g'.repeat(81)]])
  assert.throws(()=>f.add(...args))
 const g=new Festival()
 for(let i=0;i<48;i++)g.add(i%2?'North':'South','p'+i,'human',10,0)
 assert.throws(()=>g.add('North','extra','agent',10,0))
})

test('portable manifest file parsing refuses duplicate decoded identity fields',()=>{
 const text=JSON.stringify(portableIdentity(roster()[0]))
 assert.deepEqual(parsePortableIdentity(text),roster()[0])
 assert.throws(()=>parsePortableIdentity(text.replace('"role":','"role":"human","role":')),/Duplicate/)
 assert.throws(()=>parsePortableIdentity(text.replace('"role":','"ro\\u006ce":"human","role":')),/Duplicate/)
})

test('battle and lineup display labels refuse control and directional spoofing',()=>{
 for(const char of [10,0x202e,0x2028,0x2067].map(n=>String.fromCodePoint(n))){
  for(const extra of [{names:['A'+char+'B','C']},{genre:'Jungle'+char+'Other'},{challenge:'Cut'+char+'Blend'}])assert.throws(()=>createBattle(extra),/Invalid/)
  assert.throws(()=>new Festival().add('North','Host'+char+'Guest','human',10,0))
 }
})
