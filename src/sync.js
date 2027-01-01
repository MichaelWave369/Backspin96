// Synthetic clock observations in milliseconds. No sockets on the public site.
export function estimate(samples) {
  if(!Array.isArray(samples)||samples.length>32)throw Error('Expected at most 32 observations')
  const valid=[]
  for(const msg of samples){
    const {send,receive,reply,finish}=msg
    if(![send,receive,reply,finish].every(Number.isFinite)||finish<send||reply<receive)continue
    const rtt=(finish-send)-(reply-receive)
    if(rtt<0||rtt>500)continue
    valid.push({rtt,offset:((receive-send)+(reply-finish))/2})
  }
  if(valid.length<3)return null
  const fast=valid.sort((a,b)=>a.rtt-b.rtt).slice(0,3).sort((a,b)=>a.offset-b.offset)
  return {offset:fast[1].offset,uncertainty:Math.max(...fast.map(x=>x.rtt))/2}
}
export class Follower {
  constructor(){this.epoch=null;this.seq=-1;this.state=null}
  accept(packet,local,clock){
    if(!clock||!Number.isFinite(clock.offset)||!Number.isFinite(clock.uncertainty)||clock.uncertainty>50||clock.uncertainty<0)return 'hold'
    if(!Number.isFinite(local)||!packet||!Number.isSafeInteger(packet.seq)||packet.seq<0||!Number.isSafeInteger(packet.epoch)||packet.epoch<0||!Number.isFinite(packet.at)||!Number.isFinite(packet.cross)||Math.abs(packet.cross)>1)return 'invalid'
    const snapshot=packet.type==='snapshot'
    if(!snapshot && packet.type!=='move') return 'invalid'
    if(this.epoch!=null && (packet.epoch<this.epoch || (packet.epoch===this.epoch && packet.seq<=this.seq)))return 'stale'
    if(!snapshot&&(this.epoch!==packet.epoch||packet.seq!==this.seq+1))return 'resync'
    const lead=packet.at-local-clock.offset
    if(lead<clock.uncertainty||lead>2000)return 'late-or-early'
    this.seq=packet.seq;this.epoch=packet.epoch
    this.state={atLocal:packet.at-clock.offset,cross:packet.cross}
    return 'accepted'
  }
}
