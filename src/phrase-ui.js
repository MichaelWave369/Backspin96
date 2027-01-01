import {TapTempo,phraseDeck,phraseAction,LENGTHS} from './phrase-lab.js'
export function installPhraseLab({s,m,notice,paint}){
 const root=document.querySelector('#phraseLab'),q=id=>root.querySelector('#'+id)
 const tap=new TapTempo()
 let key
 const deck=()=>q('phraseDeck').value
 const status=message=>{q('phraseStatus').textContent=message;notice(message)}
 function scope(){
   const id=deck(),d=m.decks[id]
   return JSON.stringify([id,d?.token,d?.owner,d?.tempo,s.human,!!s.commons?.enabled,!!s.agent?.active,!!s.replay,!!s.transfer,s.transitionRevision])
 }
 function refresh(){
   const next=scope()
   if(next!==key){tap.clear();key=next}
   let d
   try{d=phraseDeck(s,deck())}catch{}
   q('phraseControls').disabled=!d
   const now=performance.now()
   if(tap.times.length&&now-tap.times.at(-1)>15000)tap.clear()
   const bpm=tap.preview(now)
   q('tapReadout').textContent=bpm!==null?bpm.toFixed(1)+' BPM (preview)':tap.times.length>=4?'Unsteady taps - tap again':tap.times.length+' / 4 steady taps minimum'
   q('tapApply').disabled=!d||d.tempo!==0||bpm===null
   q('tapBpm').disabled=!d||d.tempo!==0
   q('phraseExit').disabled=!d?.loop
   const i=LENGTHS.indexOf(d?.loop?.beats)
   q('phraseHalf').disabled=i<=0
   q('phraseDouble').disabled=i<0||i===LENGTHS.length-1
   q('phraseLoopReadout').textContent=d?.loop?d.loop.beats+' beats / '+d.loop.start+'–'+d.loop.end+' frames':'No active loop'
   // Deck selection is outside fieldset, so a guest-owned deck never traps selection.
 }
 function clear(){tap.clear();key=scope();refresh()}
 q('phraseDeck').addEventListener('change',()=>{clear();status('Deck selected. Tap estimate reset.')})
 root.addEventListener('click',e=>{
   const b=e.target.closest('[data-phrase]');if(!b||b.disabled)return
   try{
     refresh()
     const id=deck(),d=phraseDeck(s,id),op=b.dataset.phrase
     if(op==='tap'){
       if(d.tempo!==0)throw Error('Set pitch to 0% before tapping source BPM.')
       tap.tap(performance.now());status('Tap the source beat steadily, then apply the estimate.');refresh();return
     }
     if(op==='reset'){clear();status('Tap estimate cleared.');return}
     if(op==='apply'){
       const bpm=tap.preview(performance.now())
       if(bpm===null||d.tempo!==0)throw Error('Tap a fresh stable estimate at zero pitch.')
       s.action(id,'bpm',bpm);clear();status('Source BPM set to '+bpm.toFixed(1)+'. Check the grid by ear.');paint();return
     }
     const value=op==='cue'?Number(q('phraseCueSlot').value):op==='loop'?Number(q('phraseLength').value):Number(b.dataset.value)
     const result=phraseAction(s,id,op,value)
     clear();paint();status(id+' '+(op==='cue'?'grid cue '+(value+1)+' stored at frame '+result+'. Existing hot cue jumps to it.':op==='jump'?'jumped to source frame '+result+'. Loop cleared.':op==='downbeat'?'grid origin marked at frame '+result+'.':op==='exit'?'loop released.':result.beats+'-beat loop set.'))
   }catch(err){status(String(err.message||err));refresh()}
 })
 refresh()
 return {refresh,clear,tick:()=>{if(tap.times.length&&performance.now()-tap.times.at(-1)>15000)refresh()}}
}
