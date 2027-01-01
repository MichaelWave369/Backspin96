
import {fixture,LaunchReview,MAX_BYTES} from './adapter.js'
const id=x=>document.getElementById(x)
const text=id('text'),file=id('file'),status=id('status'),output=id('output'),download=id('export'),gate=new LaunchReview()
let generation=0,objectUrl=null,revocation=null
function revoke(){
 if(revocation!==null){clearTimeout(revocation);revocation=null}
 if(objectUrl){URL.revokeObjectURL(objectUrl);objectUrl=null}
}
function reset(message='Waiting for a fictional request.'){
 generation++;gate.clear();revoke();download.disabled=true;status.textContent=message;output.textContent=''
}
text.addEventListener('input',()=>reset())
for(const field of [id('role'),id('intent')])field.addEventListener('change',()=>{reset();text.value='';file.value=''})
id('example').addEventListener('click',()=>{
 reset();file.value='';text.value=JSON.stringify(fixture(Date.now(),id('role').value,id('intent').value),null,2)
})
file.addEventListener('change',async()=>{
 reset();const current=generation,chosen=file.files[0];text.value=''
 if(!chosen)return
 if(chosen.size>MAX_BYTES){status.textContent='Refused: file exceeds 4096 bytes.';return}
 try{
  const bytes=await chosen.arrayBuffer()
  if(current!==generation)return
  if(bytes.byteLength>MAX_BYTES)throw Error('File exceeds 4096 bytes.')
  text.value=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes)
 }catch(e){if(current===generation)status.textContent='Refused: unreadable UTF-8 file.'}
})
id('review').addEventListener('click',()=>{
 reset()
 try{
  const receipt=gate.review(text.value)
  output.textContent=JSON.stringify(receipt,null,2);status.textContent='Reviewed only. No authority granted.';download.disabled=false
 }catch(e){status.textContent='Refused: '+e.message}
})
download.addEventListener('click',()=>{
 try{
  const exact=gate.exportReviewed(text.value)
  revoke();objectUrl=URL.createObjectURL(new Blob([exact],{type:'application/json'}))
  const a=document.createElement('a');a.href=objectUrl;a.download='backspin96-venue-request.json';a.click()
  revocation=setTimeout(revoke,30000)
  status.textContent='Reviewed fixture downloaded; no session launched.'
 }catch(e){output.textContent='';status.textContent='Refused: '+e.message}
 finally{download.disabled=true}
})
id('clear').addEventListener('click',()=>{reset();text.value='';file.value=''})
window.addEventListener('pagehide',()=>{reset();text.value='';file.value=''})
for(const ctrl of [id('role'),id('intent'),id('example'),file,text,id('review'),id('clear')])ctrl.disabled=false
