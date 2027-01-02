import test from 'node:test'
import assert from 'node:assert/strict'
import {admitVisual,dimensionsAllowed,durationAllowed,inspectStillHeader,HEADER_BYTES} from '../src/cinemadeck/preview-policy.js'
import {LIMITS} from '../src/cinemadeck/contracts.js'

test('compressed local visual admission is exact and bounded before media access',()=>{
 for(const type of ['image/png','image/jpeg','image/webp','video/mp4','video/webm']){
  const cap=type.startsWith('image/')?LIMITS.imageBytes:LIMITS.videoBytes
  assert.equal(admitVisual(cap,type),'ADMITTED')
  assert.equal(admitVisual(cap+1,type),'SIZE_REFUSED')
  assert.equal(admitVisual(cap,type,LIMITS.totalBytes-cap),'ADMITTED')
  assert.equal(admitVisual(cap,type,LIMITS.totalBytes-cap+1),'SIZE_REFUSED')
 }
 for(const n of [0,-1,NaN,Infinity,1.5,Number.MAX_SAFE_INTEGER+1])assert.equal(admitVisual(n,'image/png'),'SIZE_REFUSED')
 for(const type of ['','audio/mp3','image/svg+xml','image/gif','IMAGE/PNG','video/mp4; codecs=h264',null,[]])assert.equal(admitVisual(20,type),'TYPE_UNSUPPORTED')
})
test('geometry and media duration bounds are orientation independent',()=>{
 for(const [w,h] of [[1920,1080],[1080,1920],[160,90]])assert.ok(dimensionsAllowed(w,h))
 for(const [w,h] of [[1921,1080],[1081,1081],[0,20],[20,-1],[10.1,20],[NaN,20]])assert.ok(!dimensionsAllowed(w,h))
 for(const sec of [.01,600])assert.ok(durationAllowed(sec))
 for(const sec of [0,-1,NaN,Infinity,600.00001])assert.ok(!durationAllowed(sec))
})
function png(w,h,animated=false){
 const b=new Uint8Array(animated?53:41),v=new DataView(b.buffer)
 b.set([137,80,78,71,13,10,26,10]);v.setUint32(8,13);b.set([73,72,68,82],12)
 v.setUint32(16,w);v.setUint32(20,h)
 if(animated)b.set([97,99,84,76],37);else b.set([73,68,65,84],37)
 return b
}
test('bounded still header policy rejects unknown/oversized/animated PNG',()=>{
 assert.deepEqual(inspectStillHeader(png(160,90),'image/png'),{w:160,h:90})
 for(const b of [png(1921,1080),png(1,1,true),png(1,1).subarray(0,20),new Uint8Array(HEADER_BYTES+1),new Uint8Array(32)])assert.equal(inspectStillHeader(b,'image/png'),null)
 assert.equal(inspectStillHeader(png(10,10),'image/jpeg'),null)
})
test('JPEG/WebP header handling is bounded and rejects animation/dimension excess',()=>{
 const jpeg=Uint8Array.from([255,216,255,192,0,8,8,0,90,0,160,1])
 assert.deepEqual(inspectStillHeader(jpeg,'image/jpeg'),{w:160,h:90})
 assert.equal(inspectStillHeader(jpeg.subarray(0,8),'image/jpeg'),null)
 const b=new Uint8Array(30),v=new DataView(b.buffer)
 b.set(Buffer.from('RIFF'),0);b.set(Buffer.from('WEBPVP8X'),8);v.setUint32(16,10,true);b[24]=159;b[27]=89
 assert.deepEqual(inspectStillHeader(b,'image/webp'),{w:160,h:90})
 b[20]=2;assert.equal(inspectStillHeader(b,'image/webp'),null)
 b[20]=0;b[25]=255;assert.equal(inspectStillHeader(b,'image/webp'),null)
})
