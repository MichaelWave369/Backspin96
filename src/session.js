import {decks} from './audio.js'
export const version='2.0.0-rc.1'
export class Ledger {
  constructor() {this.reset()}
  reset(){this.events=[];this.dropped=0;this.start=performance.now();this.date=new Date().toISOString()}
  push(type,data){
    if(this.events.length===16000){this.events.splice(0,1000);this.dropped+=1000}
    this.events.push({ms:Math.round(performance.now()-this.start),type,...data})
  }
  export(mix,tracks,config){
    return {format:'setledger96/1',version,started:this.date,sampleRate:mix.ctx?.sampleRate??null,
      configuration:config,ownership:Object.fromEntries(decks.map(id=>[id,mix.decks[id].owner])),
      tracks:[...tracks.values()].map(({id,name,artist,genre,key,bpm,duration,approved,stem})=>({id,name,artist,genre,key,bpm,duration,approved,stem})),
      dropped:this.dropped,events:this.events}
  }
}
export class Battle {
  constructor({names,genre,challenge,seconds,technical,now,hits}){
    if (!Number.isInteger(seconds)||seconds<10||seconds>900||names.length!==2) throw Error('Invalid round')
    Object.assign(this,{names,genre,challenge,seconds,technical,now,hits,voters:new Set(),votes:[0,0],over:[0,0],timing:[[],[]]})
  }
  side(t){return Math.min(2,Math.floor(Math.max(0,t-this.now)/this.seconds))}
  observe(t,hits,errorMs){
    const i=this.side(t)
    if(i<2) {
      this.over[i]+=Math.max(0,hits-this.hits)
      if(Number.isFinite(errorMs))this.timing[i].push(Math.abs(errorMs))
    }
    this.hits=hits
  }
  vote(name,i){
    const id=name.trim().toLowerCase()
    if(!id||id.length>40||this.voters.has(id)||![0,1].includes(i)) return false
    this.voters.add(id); this.votes[i]++
    return true
  }
  results(){
    return this.names.map((name,i)=>{
      const samples=this.timing[i]
      const error=samples.length?Math.round(samples.reduce((a,b)=>a+b,0)/samples.length):null
      const tech=this.technical? (this.over[i]===0?1:0)+(error!==null && error<=60?1:0):0
      return {name,votes:this.votes[i],over:this.over[i],timingMs:error,samples:samples.length,tech,score:this.votes[i]+tech}
    })
  }
}
// Absolute offsets prevent late ticks from stretching a lineup.
export class Festival {
  constructor(){this.slots=[];this.current=new Map()}
  add(stage,name,role,duration,start){
    if(!name.trim()||!['North','South'].includes(stage)||!Number.isInteger(duration)||duration<10||duration>7200||!Number.isFinite(start)||start<0||this.slots.length>=48) throw Error('Check stage, name and set length.')
    const at=Math.max(start,...this.slots.filter(s=>s.stage===stage).map(s=>s.end))
    this.slots.push({stage,name:name.slice(0,40),role,at,end:at+duration})
  }
  changes(t){
    const out=[]
    for(const stage of ['North','South']){
      const next=this.slots.find(s=>s.stage===stage&&s.at<=t&&t<s.end)
      if(next!==this.current.get(stage)){this.current.set(stage,next);out.push({stage,next:next||null})}
    }
    return out
  }
}
export function identity(raw){
  if(!raw || !['human','agent'].includes(raw.role)||!['cut','blend'].includes(raw.strategy)||!['filter','echo'].includes(raw.fx)
    || !Array.isArray(raw.range)||raw.range.length!==2||!raw.range.every(x=>Number.isInteger(x)&&x>=40&&x<=260)||raw.range[0]>raw.range[1]
    || typeof raw.color!=='string'|| !/^#[\da-f]{6}$/i.test(raw.color)||!['name','philosophy','genre'].every(k=>typeof raw[k]==='string'&&raw[k].trim()&&raw[k].length<=80)) throw Error('Check identity, strategy and BPM range.')
  const {name,color,genre,range,philosophy,strategy,fx,role}=raw
  return {name,color,genre,range,philosophy,strategy,fx,role,needs:role==='agent'?['inspect','transport','mix','effects','cross']:[]}
}
