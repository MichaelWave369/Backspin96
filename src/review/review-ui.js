import {reviewInput, fixture} from './adapter.js';
const byId=id=>document.getElementById(id);
const source=byId('source'),kind=byId('kind'),text=byId('text'),output=byId('output'),status=byId('status'),synthetic=byId('synthetic'),file=byId('file');
let generation=0;
function resetResult(message='Waiting for a local review.'){output.textContent='';status.textContent=message;}
function changed(){generation++;resetResult();}
source.addEventListener('change',()=>{changed();kind.disabled=source.value!=='Backspin96 local fixture';synthetic.checked=false;synthetic.disabled=source.value!=='AgentEar synthetic';});
kind.addEventListener('change',changed);text.addEventListener('input',()=>{synthetic.checked=false;changed();});synthetic.addEventListener('change',changed);
synthetic.disabled=true;
byId('example').addEventListener('click',()=>{
  changed();file.value='';text.value=JSON.stringify(fixture(source.value,Date.now(),kind.value),null,2);
  if(source.value==='AgentEar synthetic')synthetic.checked=true;
});
file.addEventListener('change',async()=>{
  changed();synthetic.checked=false;const mine=generation;const chosen=file.files[0];text.value='';
  if(!chosen)return;
  if(chosen.size>8192){resetResult('Refused: file exceeds 8192 bytes.');return;}
  try {
    const bytes=await chosen.arrayBuffer();
    if(mine!==generation)return;
    if(bytes.byteLength>8192)throw Error('File exceeds 8192 bytes.');
    text.value=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
  } catch {if(mine===generation)resetResult('Refused: invalid or unreadable UTF-8 file.');}
});
byId('review').addEventListener('click',()=>{
  changed();
  try {const result=reviewInput(text.value,{source:source.value,fixtureOnly:synthetic.checked});output.textContent=JSON.stringify(result,null,2);status.textContent='Preview accepted; no authority granted.';}
  catch(error){resetResult('Refused: '+error.message);}
});
byId('clear').addEventListener('click',()=>{changed();text.value='';file.value='';synthetic.checked=false;});

// Controls are inert until the module and all handlers have initialized.
for(const el of [source,kind,text,file,byId('example'),byId('review'),byId('clear')])el.disabled=false;
