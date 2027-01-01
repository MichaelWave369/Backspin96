import {Transport} from './transport.js'
class Vinyl extends AudioWorkletProcessor {
  constructor() {
    super()
    this.player = new Transport()
    this.peak = this.blocks = 0
    this.port.onmessage = ({data}) => this.player.command(data)
  }
  process(_,outputs) {
    const [l,r] = outputs[0], p=this.player
    this.peak = Math.max(this.peak,p.render(l,r,currentFrame))
    if (++this.blocks % 12 === 0) {
      this.port.postMessage({position:p.position,peak:this.peak,frame:currentFrame+l.length,playing:p.playing,token:p.token})
      this.peak = 0
    }
    return true
  }
}
class Ceiling extends AudioWorkletProcessor {
  constructor() { super(); this.hits = this.blocks = 0 }
  process([input],[output]) {
    for (let c=0;c<output.length;c++) {
      const src = input[c] || input[0], dest = output[c]
      if (!src) { dest.fill(0); continue }
      for(let i=0;i<dest.length;i++){
        const v=src[i]
        if (Math.abs(v) >= 1) this.hits++
        dest[i]=Number.isFinite(v)? Math.max(-.98, Math.min(.98,v)) : 0
      }
    }
    if (++this.blocks % 20===0 && this.hits) {
      this.port.postMessage(this.hits)
      this.hits=0
    }
    return true
  }
}
registerProcessor('vinyl96', Vinyl)
registerProcessor('ceiling96', Ceiling)
