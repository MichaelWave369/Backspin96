import test from 'node:test'
import assert from 'node:assert/strict'
import {validatePerformanceAction,authorizePerformance,PERFORMANCE_FX} from '../src/performance-action.js'
const fixture=(patch={})=>({human:'host',m:{decks:{A:{owner:'host'},B:{owner:'host'}}},pads:[{id:'pad'}],tracks:new Map([['pad',{}]]),now:1,agent:{stop(){}},authorize(){},...patch})
test('performance command families use exact finite shapes',()=>{
 for(const band of ['killLow','killMid','killHigh'])for(const value of [true,false])validatePerformanceAction('A',band,value)
 for(const value of PERFORMANCE_FX)validatePerformanceAction('B','fxPreset',value)
 for(const morph of [0,.5,1])validatePerformanceAction('Mix','sampleMorph',{index:0,morph})
 for(const [id,op,value] of [['C','killLow',true],['A','killLow',1],['A','fxPreset','unknown'],['A','fxAmount',NaN],['Mix','sampleMorph',{index:8,morph:1}],['Mix','sampleMorph',{index:1,morph:.5,extra:true}],['Mix','sampleMorph',{index:1,morph:Infinity}]])assert.throws(()=>validatePerformanceAction(id,op,value))
})
test('new controls do not widen remote, guest or automated capability',()=>{
 for(const s of [fixture({human:'guest'}),fixture({commons:{enabled:true}}),fixture({m:{decks:{A:{owner:'guest'}}}})])assert.throws(()=>authorizePerformance(s,'A','killLow',true,'host',false))
 assert.throws(()=>authorizePerformance(fixture(),'A','killLow',true,'script',true))
 assert.throws(()=>authorizePerformance(fixture(),'A','killLow',true,'replay',true))
 authorizePerformance(fixture({replay:{}}),'A','killLow',true,'replay',true)
 assert.throws(()=>authorizePerformance(fixture(),'Mix','sampleMorph',{index:7,morph:1},'host',false))
})
test('validated local control interrupts current automation before dispatch',()=>{
 const s=fixture();let calls=[];s.m.decks.A.owner='agent';s.agent.stop=()=>{calls.push('stop');s.m.decks.A.owner='host'};s.authorize=()=>calls.push('authorize')
 authorizePerformance(s,'A','killHigh',true,'host',false);assert.deepEqual(calls,['stop','authorize'])
})
