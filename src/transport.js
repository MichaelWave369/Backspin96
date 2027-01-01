// The renderer has no DOM, clock, storage, network, or inference dependencies.
export class Transport {
  constructor() {
    this.frames = 0
    this.buffer = []
    this.pending = []
    this.reset()
  }
  reset() {
    this.position = this.start = 0
    this.end = this.frames
    this.speed = this.drag = this.target = 1
    this.playing = false
    this.pending.length = 0
  }
  command({op, value, at, token}) {
    // Worklet messages from a previous load must not control the replacement track.
    if(op!=='load' && op!=='unload' && token!==this.token) return
    if((op==='load'||op==='unload') && Number.isSafeInteger(this.token) &&
       (!Number.isSafeInteger(token)||token<=this.token)) return
    switch (op) {
      case 'load':
        this.buffer = value
        this.frames = value[0].length
        this.reset()
        this.token = token
        break
      case 'unload':
        this.buffer=[]
        this.frames=0
        this.reset()
        this.token=token
        break
      case 'play':
        if (!value) this.pending.length = 0
        if (at != null) {
          if (this.pending.length < 8) {
            this.pending.push({at, value})
            this.pending.sort((a,b) => a.at - b.at)
          }
        } else this.playing = value
        break
      case 'seek':
        this.position = Math.max(0, Math.min(this.frames - 1, value))
        break
      case 'speed': this.speed = value; break
      case 'jog': this.target = value; break
      case 'loop':
        this.start = value?.[0] ?? 0
        this.end = value?.[1] ?? this.frames
        if (value && (this.position < this.start || this.position >= this.end)) this.position = this.start
        break
      case 'abort': this.pending.length = 0; break
    }
  }
  render(left, right, now) {
    let peak = 0
    const l = this.buffer[0], r = this.buffer[1] || l
    const length = this.end - this.start
    for (let i=0; i<left.length; i++) {
      if (this.pending.length && now+i >= this.pending[0].at) this.playing = this.pending.shift().value
      if (!this.playing || length < 2) {
        left[i] = right[i] = 0
        continue
      }
      this.drag += (this.target - this.drag) * .016
      const a = Math.floor(this.position), f = this.position - a
      const b = a + 1 >= this.end ? this.start : a + 1
      left[i] = l[a] + (l[b]-l[a])*f
      right[i] = r[a] + (r[b]-r[a])*f
      peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]))
      this.position += this.speed * this.drag
      if (this.position >= this.end || this.position < this.start)
        this.position = this.start + ((this.position-this.start)%length+length)%length
    }
    return peak
  }
}
