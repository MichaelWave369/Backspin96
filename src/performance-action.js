export const PERFORMANCE_FX=Object.freeze(['dry','echo','filter','wash','lowpass'])
export const PERFORMANCE_OPS=Object.freeze(['killHigh','killMid','killLow','fxPreset','fxAmount','sampleMorph'])
export const isPerformanceAction=op=>PERFORMANCE_OPS.includes(op)
// This command family is intentionally absent from AgentDeck and Commons
// contracts. It belongs to the local human host or internal take replay only.
export function validatePerformanceAction(id,op,value){
 const good=(condition)=>{if(!condition)throw Error('Invalid performance control.')}
 good(isPerformanceAction(op))
 if(op==='sampleMorph'){
   good(id==='Mix'&&value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===2&&Object.hasOwn(value,'index')&&Object.hasOwn(value,'morph')&&Number.isInteger(value.index)&&value.index>=0&&value.index<8&&typeof value.morph==='number'&&Number.isFinite(value.morph)&&value.morph>=0&&value.morph<=1)
 }else{
   good(id==='A'||id==='B')
   if(op.startsWith('kill'))good(typeof value==='boolean')
   else if(op==='fxPreset')good(PERFORMANCE_FX.includes(value))
   else good(typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=1)
 }
}
export function authorizePerformance(s,id,op,value,actor,automated){
 validatePerformanceAction(id,op,value)
 if(automated){if(actor!=='replay'||!s.replay||s.human!=='host'||s.commons?.enabled||s.m.decks[id]?.owner==='guest')throw Error('Agent performance controls are not granted.');return}
 if(s.human!=='host'||actor!=='host'||s.commons?.enabled)throw Error('Local host control required.')
 const deck=s.m.decks[id]
 if(deck&&deck.owner==='guest')throw Error('Return the deck to the host before using performance controls.')
 if(op==='sampleMorph'&&(!s.pads[value.index]||!s.tracks.has(s.pads[value.index].id)))throw Error('Capture a current pad before using a sample effect.')
 s.agent.stop(s.now,'override')
 if(deck&&deck.owner!=='host')throw Error('Host-owned deck required.')
 s.authorize(id,op)
}
