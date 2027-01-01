import {test} from 'node:test'
import assert from 'node:assert/strict'
import {command,trustedParent} from '../src/commons.js'
const origin='https://michaelwave369.github.io', path='/Infinite-Commons/'
const base={version:1,channel:'phi.commons.backspin-xr.v1'}
test('Commons requires its exact parent, path and origin on both ends',()=>{
  assert.ok(trustedParent(true,path,origin,origin))
  for(const bad of [[false,path,origin,origin],[true,'/other/',origin,origin],[true,path,origin,'null'],[true,path,'https://example.com',origin]])
    assert.equal(trustedParent(...bad),false)
})
test('seven audited Commons commands with a narrow field set',()=>{
 for(const p of [{type:'hello'},{type:'snapshot'},{type:'cue',deck:'A'},{type:'play',deck:'B'},{type:'release',deck:'B'},{type:'scratch',deck:'A',value:-4},{type:'crossfade',value:.4}]){
    assert.deepEqual(command({...base,...p}),p)
    assert.equal(command({...base,...p,extra:1}),null)
 }
 for(const p of [{type:'play',deck:'D'},{type:'scratch',deck:'A',value:10},{type:'crossfade',value:NaN},{type:'record'},{type:'hello',version:2}])
    assert.equal(command({...base,...p}),null)
})
test('compatible handshake names exclude media, recording and navigation',()=>{
 for(const type of ['load','upload','navigate','import','record','start','grant','override','pad','FX','select','fetch'])
   assert.equal(command({...base,type}),null)
})
