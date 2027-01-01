import test from 'node:test'
import assert from 'node:assert/strict'
import {meters} from '../src/view.js'
test('seek slider reconciles to unchanged measured playhead after a rapid hot-cue jump',()=>{
 const old=globalThis.document
 const seek={value:.7068,matches:()=>false}
 const d={track:{rate:1000,length:20000},position:7932,level:0,gain:.86,token:1}
 const el={dataset:{measured:d.position+':'+d.level+':'+d.gain+':false:'+d.token},querySelector:()=>seek}
 globalThis.document={querySelector:()=>el,activeElement:null}
 try{
  meters({decks:{A:d,B:{track:null}}},false)
  assert.equal(seek.value,d.position/d.track.length)
 }finally{globalThis.document=old}
})
