import test from 'node:test'
import assert from 'node:assert/strict'
import net from 'node:net'
import {once} from 'node:events'
import {estimate,Follower} from '../src/sync.js'
const obs=[20,12,15,280].map((d,i)=>({send:i*100,receive:i*100+37+d,reply:i*100+38+d,finish:i*100+d*2+1}))
const sync=estimate(obs)
const packet={type:'snapshot',epoch:1,seq:0,at:1137,cross:0}
test('three best observations recover synthetic +37 ms offset',()=>{
 assert.deepEqual(sync,{offset:37,uncertainty:20})
 assert.equal(estimate(obs.slice(0,2)),null)
})
test('drop duplicates, detect gaps, request snapshot, reject old epoch',()=>{
 const f=new Follower(),send=p=>f.accept({...packet,...p},1000,sync)
 assert.equal(send({type:'move'}),'resync')
 assert.equal(send({}),'accepted')
 assert.equal(send({}),'stale')
 assert.equal(send({type:'move',seq:2}),'resync')
 assert.equal(send({epoch:2}),'accepted')
 assert.equal(send({epoch:1,seq:40}),'stale')
 assert.equal(send({epoch:2,seq:1,type:'move',cross:1}),'accepted')
 assert.deepEqual(f.state,{atLocal:1100,cross:1})
})
test('uncertain, expired, nonfinite and speculative commands held',()=>{
 const f=new Follower()
 assert.equal(f.accept(packet,1000,{offset:0,uncertainty:90}),'hold')
 assert.equal(f.accept(packet,1100,sync),'late-or-early')
 assert.equal(f.accept({...packet,cross:NaN},1000,sync),'invalid')
 assert.equal(f.accept(packet,-5000,sync),'late-or-early')
 assert.equal(f.state,null)
})
test('loopback TCP proof rehydrates one authoritative snapshot across two connections',{timeout:4000},async()=>{
 const f=new Follower(),server=net.createServer()
 let seq=0
 server.on('connection',socket=>socket.end(JSON.stringify({...packet,seq:seq++,cross:seq/2})))
 server.listen(0,'127.0.0.1')
 try{
   await once(server,'listening')
   for(let i=0;i<2;i++){
     const client=net.connect(server.address().port,'127.0.0.1')
     let message=''
     for await(const chunk of client)message+=chunk
     assert.equal(f.accept(JSON.parse(message),1000,sync),'accepted')
   }
   assert.equal(f.state.cross,1)
 }finally{server.close()}
})
