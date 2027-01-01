import test from 'node:test'
import assert from 'node:assert/strict'
import {physicalCross,logicalCross} from '../src/crossfader-ui.js'
import {equalPowerGains} from '../classic/audio/mixer-law.js'

test('hamster flips physical orientation without changing logical mix',()=>{
 for(const logical of [-1,-.75,0,.25,1]){
   assert.equal(logicalCross(physicalCross(logical,false),false),logical)
   assert.equal(logicalCross(physicalCross(logical,true),true),logical)
   assert.deepEqual(equalPowerGains(logicalCross(physicalCross(logical,true),true)),equalPowerGains(logical))
 }
 assert.equal(logicalCross(-1,true),1)
 assert.equal(logicalCross(1,true),-1)
})
test('crossfader direction excludes invalid values',()=>{
 for(const v of [Infinity,NaN,-1.01,1.01,'0',null,{}])assert.throws(()=>physicalCross(v,true))
})
