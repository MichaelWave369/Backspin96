// R02 local preview policy; no media access or DOM side effects here.
import {LIMITS} from './contracts.js'
export const HEADER_BYTES=65536
export const VISUAL_MIME=Object.freeze(['image/png','image/jpeg','image/webp','video/mp4','video/webm'])
export function admitVisual(size,type,otherBytes=0){
 if(!Number.isSafeInteger(size)||size<=0||!Number.isSafeInteger(otherBytes)||otherBytes<0)return 'SIZE_REFUSED'
 if(!VISUAL_MIME.includes(type))return 'TYPE_UNSUPPORTED'
 const cap=type.startsWith('image/')?LIMITS.imageBytes:LIMITS.videoBytes
 if(size>cap||size+otherBytes>LIMITS.totalBytes)return 'SIZE_REFUSED'
 return 'ADMITTED'
}
export function dimensionsAllowed(w,h){
 return Number.isSafeInteger(w)&&Number.isSafeInteger(h)&&w>0&&h>0&&
 Math.max(w,h)<=LIMITS.maxDimension&&Math.min(w,h)<=LIMITS.shortDimension&&w*h<=LIMITS.pixels
}
export function durationAllowed(sec){return Number.isFinite(sec)&&sec>0&&sec<=LIMITS.mediaUs/1e6}
// Header-only inspection before browser still-image decode. Reject unknown,
// animated and metadata-heavy headers rather than scanning unbounded bytes.
export function inspectStillHeader(bytes,type){
 if(!(bytes instanceof Uint8Array)||bytes.length>HEADER_BYTES)return null
 const b=bytes,v=new DataView(b.buffer,b.byteOffset,b.byteLength)
 const ascii=(i,n)=>String.fromCharCode(...b.subarray(i,i+n))
 const result=(w,h)=>dimensionsAllowed(w,h)?{w,h}:null
 if(type==='image/png'){
  if(b.length<33||ascii(0,8)!=='\x89PNG\r\n\x1a\n'||v.getUint32(8)!==13||ascii(12,4)!=='IHDR')return null
  const dim=result(v.getUint32(16),v.getUint32(20))
  if(!dim)return null
  for(let i=8;i+8<=b.length;){
   const n=v.getUint32(i),tag=ascii(i+4,4)
   if(tag==='acTL'||tag==='fcTL'||tag==='fdAT')return null
   if(tag==='IDAT')return dim
   if(n>b.length-i-12)return null
   i+=n+12
  }
 }else if(type==='image/jpeg'){
  if(b.length<4||b[0]!==255||b[1]!==216)return null
  let i=2
  while(i<b.length){
   if(b[i++]!==255)return null
   while(b[i]===255)i++
   const marker=b[i++]
   if(i+2>b.length||marker===0||marker===0xda||marker===0xd9)return null
   const n=v.getUint16(i)
   if(n<2||i+n>b.length)return null
   if([0xc0,0xc1,0xc2].includes(marker)){
    if(n<8)return null
    return result(v.getUint16(i+5),v.getUint16(i+3))
   }
   i+=n
  }
 }else if(type==='image/webp'){
  if(b.length<30||ascii(0,4)!=='RIFF'||ascii(8,4)!=='WEBP')return null
  const tag=ascii(12,4)
  if(tag==='VP8X'){
   if(v.getUint32(16,true)!==10||b[20]&2)return null
   return result(1+b[24]+b[25]*256+b[26]*65536,1+b[27]+b[28]*256+b[29]*65536)
  }
  if(tag==='VP8 '&&b[23]===0x9d&&b[24]===1&&b[25]===0x2a)return result(v.getUint16(26,true)&0x3fff,v.getUint16(28,true)&0x3fff)
  if(tag==='VP8L'&&b[20]===0x2f){
   const packed=v.getUint32(21,true)
   return result((packed&0x3fff)+1,((packed>>>14)&0x3fff)+1)
  }
 }
 return null
}
