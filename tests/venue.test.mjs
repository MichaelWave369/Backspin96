import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {VENUES,venueMesh,warehouse} from '../src/venue.js'
const hash=verts=>createHash('sha256').update(Buffer.from(new Float32Array(verts).buffer)).digest('hex')

test('five immutable named venue descriptions, finite fog and unique IDs',()=>{
 assert.deepEqual(VENUES.map(v=>v.id),['warehouse','reactor','rooftop','home','festival'])
 assert.ok(Object.isFrozen(VENUES))
 for(const v of VENUES){
   assert.ok(Object.isFrozen(v)&&Object.isFrozen(v.fog))
   assert.ok(v.name.length&&v.description.length)
   assert.equal(v.fog.length,3)
   assert.ok(v.fog.every(n=>Number.isFinite(n)&&n>=0&&n<=1))
 }
})

test('actual geometry per preset is stable, distinct, finite and bounded by original warehouse',()=>{
 const original=warehouse().verts, max=original.length, hashes=new Set()
 assert.equal(hash(venueMesh('warehouse').verts),hash(original))
 for(const v of VENUES){
   const first=venueMesh(v.id).verts
   const second=venueMesh(v.id).verts
   assert.equal(first.length%21,0)
   assert.ok(first.length>0&&first.length<=max)
   assert.ok(first.every(Number.isFinite))
   for(let i=0;i<first.length;i+=7){
     assert.ok(Math.abs(first[i])<=32&&Math.abs(first[i+1])<=12&&Math.abs(first[i+2])<=32)
     assert.ok(first.slice(i+3,i+6).every(n=>n>=0&&n<=1.2))
     assert.ok(first[i+6]>=0&&first[i+6]<=1)
   }
   assert.equal(hash(first),hash(second))
   hashes.add(hash(first))
 }
 assert.equal(hashes.size,VENUES.length)
})

test('unknown or forged environment identifiers are rejected',()=>{
 for(const id of [null,undefined,'','__proto__','constructor','remote','Warehouse'])assert.throws(()=>venueMesh(id),RangeError)
})
