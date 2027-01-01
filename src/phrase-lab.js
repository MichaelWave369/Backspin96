// Pure, bounded source-frame arithmetic. BPM/grid are estimates or owner marks.
export const JUMPS=Object.freeze([-16,-4,-1,1,4,16])
export const LENGTHS=Object.freeze([.25,.5,1,2,4,8,16,32])
function require(ok,msg){if(!ok)throw Error(msg)}
function source(d){
 const t=d?.track
 require(t&&Number.isSafeInteger(t.length)&&t.length>=32&&Number.isFinite(t.rate)&&t.rate>0,'Load a valid track.')
 require(Number.isFinite(d.bpm)&&d.bpm>=40&&d.bpm<=260&&Number.isSafeInteger(d.grid)&&Math.abs(d.grid)<=t.length,'Set a source BPM and valid beat grid.')
 require(Number.isFinite(d.position)&&d.position>=0&&d.position<t.length,'Wait for a valid playhead.')
 const unit=t.rate*60/d.bpm
 require(Number.isFinite(unit)&&unit>=32,'Invalid beat size.')
 return {length:t.length,unit,grid:d.grid,pos:d.position}
}
export function beatJump(d,beats){
 require(JUMPS.includes(beats),'Unsupported beat jump.')
 const {length,unit,pos}=source(d),frame=Math.round(pos+beats*unit)
 require(frame>=0&&frame<length,'Beat jump would leave the track.')
 return frame
}
export function gridCue(d){
 const {length,unit,grid,pos}=source(d)
 const i=Math.round((pos-grid)/unit),frame=Math.round(grid+i*unit)
 require(frame>=0&&frame<length,'Nearest beat is outside the track.')
 return frame
}
export function phraseLoop(d,beats,anchor=false){
 require(LENGTHS.includes(beats),'Unsupported loop length.')
 const {length,unit,grid,pos}=source(d)
 const start=anchor?d.loop?.start:Math.round(grid+Math.floor((pos-grid)/unit)*unit)
 const end=Math.round(start+unit*beats)
 require(Number.isSafeInteger(start)&&start>=0&&end<=length&&end-start>=32,'Full loop does not fit here. Choose a different position or length.')
 return {start,end,beats}
}
export function resizedLoop(d,direction){
 require(direction===-1||direction===1,'Invalid loop step.')
 const i=LENGTHS.indexOf(d?.loop?.beats),next=i+direction
 require(i>=0&&next>=0&&next<LENGTHS.length,'No further loop size in this direction.')
 return phraseLoop(d,LENGTHS[next],true)
}
export class TapTempo {
 constructor(){this.clear()}
 clear(){this.times=[]}
 tap(now){
   require(Number.isFinite(now)&&now>=0,'Invalid tap time.')
   const last=this.times.at(-1)
   require(last===undefined||now>last,'Tap times must increase.')
   if(last!==undefined&&(now-last<60000/260||now-last>60000/40))this.clear()
   this.times.push(now);if(this.times.length>8)this.times.shift()
   return this.preview(now)
 }
 preview(now){
   if(this.times.length<4||!Number.isFinite(now)||now<this.times.at(-1)||now-this.times.at(-1)>15000)return null
   const intervals=this.times.slice(1).map((v,i)=>v-this.times[i]).sort((a,b)=>a-b)
   const i=Math.floor(intervals.length/2),median=intervals.length%2?intervals[i]:(intervals[i-1]+intervals[i])/2
   if(intervals.some(v=>Math.abs(v-median)>median*.15))return null
   const bpm=Math.round(600000/median)/10
   return bpm>=40&&bpm<=260?bpm:null
 }
}
// Reuse existing seek/hot/loop/BPM commands and their in-memory take receipts.
// No new agent recipe, capability or external command vocabulary.
export function phraseDeck(s,id){
 require(['A','B'].includes(id)&&s.human==='host'&&!s.commons?.enabled&&!s.agent?.active&&!s.replay&&!s.transfer,'Local host only; finish automation or take over first.')
 const d=s.m.decks[id]
 require(d?.owner==='host'&&d.track,'Load a host-owned deck first.')
 return d
}
export function phraseAction(s,id,kind,value){
 const d=phraseDeck(s,id)
 switch(kind){
 case 'jump': {const f=beatJump(d,value);s.action(id,'seek',f/d.track.length);return f}
 case 'cue': {
   require(Number.isInteger(value)&&value>=0&&value<4,'Invalid cue slot.')
   const f=gridCue(d);s.action(id,'hot',{index:value,store:true,frame:f});return f
 }
 case 'loop': {const l=phraseLoop(d,value);s.action(id,'loop',l);return l}
 case 'resize': {const l=resizedLoop(d,value);s.action(id,'loop',l);return l}
 case 'exit': require(!!d.loop,'No active loop.');s.action(id,'loop',null);return null
 case 'downbeat': {
   require(Number.isFinite(d.position)&&d.position>=0&&d.position<d.track.length,'Wait for a valid playhead.')
   const f=Math.min(d.track.length-1,Math.round(d.position));s.action(id,'grid',f);return f
 }
 default:throw Error('Unknown phrase action.')
 }
}
