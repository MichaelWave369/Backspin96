// Independent implementation of the audited wire contract. Never boots audio.
const origin='https://michaelwave369.github.io'
const envelope={channel:'phi.commons.backspin-xr.v1',version:1}
export function trustedParent(sourceIsParent,parentPath,sender,receiver){
  return sourceIsParent===true&&sender===origin&&receiver===origin&&
    typeof parentPath==='string'&&parentPath.startsWith('/Infinite-Commons/')
}
export function command(packet){
  if(!packet||typeof packet!=='object'||Array.isArray(packet))return null
  const {channel,version,type,deck,value}=packet
  if(channel!==envelope.channel||version!==1)return null
  const exact=(...fields)=>{
    const keys=['channel','version','type',...fields]
    return Object.keys(packet).length===keys.length&&keys.every(k=>Object.hasOwn(packet,k))
  }
  if(['hello','snapshot'].includes(type)&&exact())return {type}
  if(type==='crossfade'&&exact('value')&&Number.isFinite(value)&&Math.abs(value)<=1)return {type,value}
  if(deck!=='A'&&deck!=='B')return null
  if(type==='scratch'&&exact('value','deck')&&Number.isFinite(value)&&Math.abs(value)<=4)return {type,deck,value}
  if(['play','cue','release'].includes(type)&&exact('deck'))return {type,deck}
  return null
}
export function attachCommons(s,m){
  let granted=false,last=0,operations=0
  const jogged=new Set()
  function eligible(sender=origin,source=window.parent){
    try{return trustedParent(window!==source&&window.parent===source,source.location.pathname,sender,location.origin)}
    catch{return false}
  }
  function permit(yes){
    granted=!!(yes&&eligible()&&s.human==='host')
    if(!granted){
      for(const id of jogged)m.post(m.decks[id],'jog',1)
      jogged.clear()
    }
    s.log.push('commons-permission',{granted})
  }
  if(eligible()){
    window.addEventListener('pagehide',()=>permit(false))
    window.addEventListener('message',e=>{
      if(!eligible(e.origin,e.source))return
      const input=command(e.data)
      if(!input)return
      const now=performance.now()
      if(now-last>1000){operations=0;last=now}
      if(++operations>90 && input.type!=='release')return
      const {type,deck,value}=input
      const reply=(type,data)=>e.source.postMessage({...envelope,type,...data},origin)
      const ready=!!m.ready&&m.ctx.state==='running'
      const enabled=granted&&s.human==='host'
      if(type==='hello')return reply('hello',{enabled,ready})
      const deny=()=>reply('blocked',{reason:'Enable local audio and Commons controls in the host booth.'})
      if(!enabled||!ready)return deny()
      const state=d=>({loaded:!!d.track,playing:d.playing,title:''})
      if(type==='snapshot')return reply('snapshot',{snapshot:{ready,A:state(m.decks.A),B:state(m.decks.B),crossfader:m.cross}})
      if(s.agent.active||s.replay||m.decks.A.owner!=='host'||m.decks.B.owner!=='host')return deny()
      try {
        if(type==='crossfade')s.action('Mix','cross',value,'commons')
        else if(type==='play')s.action(deck,'play',!m.decks[deck].playing,'commons')
        else if(type==='cue')s.action(deck,'cue',false,'commons')
        else{
          if(type==='release')jogged.delete(deck)
          else jogged.add(deck)
          s.action(deck,'jog',type==='release'?1:value,'commons')
        }
      }catch{deny()}
    })
  }
  return {eligible,permit,get enabled(){return granted}}
}
