import {decks} from './audio.js'
export const version='2.0.0-rc.4'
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
      tracks:[...tracks.values()].map(({id,name,artist,genre,key,bpm,duration,approved,stem,localRef})=>
        localRef?{id,name:'Local cut',bpm,duration,approved}:{id,name,artist,genre,key,bpm,duration,approved,stem}),
      dropped:this.dropped,events:this.events}
  }
}
export class Battle {
  constructor({names,genre='',challenge='Freestyle',seconds,technical,now,hits,mode='battle'}){
    const label=(value,max,empty=false)=>typeof value==='string'&&value.length<=max&&(empty||!!value.trim())&&!/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(value)
    if(!Number.isInteger(seconds)||seconds<10||seconds>900||!Array.isArray(names)||names.length!==2||!names.every(n=>label(n,80))||!label(genre,80,true)||!label(challenge,80)||!Number.isFinite(now)||now<0||!Number.isSafeInteger(hits)||hits<0||!['battle','cooperative'].includes(mode)) throw Error('Invalid round')
    Object.assign(this,{names:names.map(n=>n.normalize('NFC').trim()),genre:genre.trim(),challenge:challenge.trim(),seconds,technical:!!technical&&mode==='battle',mode,now,hits,lastSample:now,
      voters:new Set(),votes:[0,0],over:[0,0],timing:[{sum:0,count:0},{sum:0,count:0}],
      coverage:[0,0],unattributed:0,finished:null})
  }
  side(t){return Math.min(2,Math.floor(Math.max(0,t-this.now)/this.seconds))}
  observe(t,hits,errorMs){
    if(this.finished||!Number.isFinite(t)||t<this.lastSample||!Number.isSafeInteger(hits)||hits<this.hits)return false
    const i=this.side(t),previous=this.side(this.lastSample),dt=t-this.lastSample,overs=hits-this.hits
    // Counter deltas that straddle a turn are ambiguous. Never assign them
    // to a competitor, and never treat an unobserved interval as silence.
    if(i<2&&i===previous){
      this.over[i]+=overs
      if(dt<=.5)this.coverage[i]+=dt
    }else this.unattributed+=overs
    if(i<2&&Number.isFinite(errorMs)){
      this.timing[i].sum+=Math.abs(errorMs)
      this.timing[i].count++
    }
    this.hits=hits;this.lastSample=t
    return true
  }
  finish(reason,t=this.lastSample){
    if(!this.finished)this.finished={reason,time:Math.max(this.now,this.lastSample,Number.isFinite(t)?t:this.lastSample)}
    return {...this.finished}
  }
  vote(name,i){
    if(this.mode!=='battle'||!this.finished||typeof name!=='string')return false
    const id=name.normalize('NFC').trim().toLowerCase()
    if(!id||id.length>40||/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(id)||this.voters.size>=4096||this.voters.has(id)||![0,1].includes(i)) return false
    this.voters.add(id); this.votes[i]++
    return true
  }
  results(){
    return this.names.map((name,i)=>{
      const {sum,count}=this.timing[i]
      const error=count?Math.round(sum/count):null
      const coverage=Math.min(1,this.coverage[i]/this.seconds)
      const eligible=this.technical&&coverage>=.8
      const tech=eligible?(this.over[i]===0&&this.unattributed===0?1:0)+(error!==null&&error<=60?1:0):null
      return {name,votes:this.votes[i],over:this.over[i],timingMs:error,samples:count,coverage:Math.round(coverage*100),unattributedOvers:this.unattributed,tech}
    })
  }
}
// Absolute offsets prevent late ticks from stretching a lineup.
export class Festival {
  constructor(){this.slots=[];this.current=new Map();this.lastTime=-Infinity}
  reset(){this.current.clear();this.lastTime=-Infinity}
  add(stage,name,role,duration,start,genre=''){
    const plain=(value,max)=>typeof value==='string'&&value.length<=max&&!/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(value)
    if(!plain(name,40)||!name.trim()||!plain(genre,80)||!['human','agent'].includes(role)||!['North','South'].includes(stage)||!Number.isInteger(duration)||duration<10||duration>7200||!Number.isFinite(start)||start<0||this.slots.length>=48) throw Error('Check stage, name, role, genre and set length.')
    const at=Math.max(start,...this.slots.filter(s=>s.stage===stage).map(s=>s.end))
    if(at+duration>86400)throw Error('A stage plan is limited to 24 hours.')
    this.slots.push({stage,name:name.trim(),role,genre:genre.trim(),at,end:at+duration})
  }
  changes(t){
    if(!Number.isFinite(t)||t<this.lastTime)return []
    this.lastTime=t
    const out=[]
    for(const stage of ['North','South']){
      const next=this.slots.find(s=>s.stage===stage&&s.at<=t&&t<s.end)
      if(next!==this.current.get(stage)){this.current.set(stage,next);out.push({stage,next:next||null})}
    }
    return out
  }
}
export function identity(raw){
  const required=['name','color','genre','range','philosophy','strategy','fx','role']
  const allowed=new Set([...required,'needs','format'])
  const clean=k=>typeof raw[k]==='string'&&raw[k].trim()&&raw[k].length<=(k==='name'?40:80)&&!/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(raw[k])
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||!required.every(k=>Object.hasOwn(raw,k))||!Object.keys(raw).every(k=>allowed.has(k))
    ||(Object.hasOwn(raw,'format')&&raw.format!=='dj96/1')
    || !['human','agent'].includes(raw.role)||!['cut','blend'].includes(raw.strategy)||!['filter','echo'].includes(raw.fx)
    || !Array.isArray(raw.range)||raw.range.length!==2||!raw.range.every(x=>Number.isInteger(x)&&x>=40&&x<=260)||raw.range[0]>raw.range[1]
    || typeof raw.color!=='string'|| !/^#[\da-f]{6}$/i.test(raw.color)||!['name','philosophy','genre'].every(clean)) throw Error('Check identity, strategy and BPM range.')
  const {color,strategy,fx,role}=raw
  const name=raw.name.normalize('NFC').trim(),genre=raw.genre.trim(),philosophy=raw.philosophy.trim()
  return {name,color,genre,range:[...raw.range],philosophy,strategy,fx,role,needs:role==='agent'?['inspect','transport','mix','effects','cross']:[]}
}
