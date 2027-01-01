/** Control types only. PCM, credentials and microphone handles never cross this boundary. */
export type DeckId = 'A' | 'B' | 'C' | 'D'
export type Owner = 'host' | 'guest' | 'agent'
export type Capability = 'inspect' | 'library' | 'transport' | 'mix' | 'effects' | 'cross' | 'pads'
export type DJ = {
  name: string
  color: string
  genre: string
  range: [number, number]
  philosophy: string
  strategy: 'blend' | 'cut'
  fx: 'echo' | 'filter'
  role: 'agent' | 'human'
  needs: Capability[]
}
export type Move =
  | {op:'play', value:boolean}
  | {op:'select', value:string}
  | {op:'gain'|'tempo'|'low'|'mid'|'high'|'echo'|'filter'|'cross'|'seek'|'pad', value:number}
export type Packet = Readonly<{
  v:1
  id:string
  deck:DeckId
  at:number
  deadline:number
  why:string
} & Move>
export type Receipt = {time:number} & (
  | {status:'granted', dj:string, decks:DeckId[], caps:Capability[]}
  | {status:'scheduled', command:Packet}
  | {status:'refused', id?:string, reason:string}
  | {status:'executed'|'missed', id:string, deltaMs:number, reason?:string|null}
  | {status:'cancelled', id:string, reason:string}
  | {status:'released', reason:string, dj:string}
)
export type Track = {
  id:string, name:string, artist:string, genre:string, key:string, bpm:number|null,
  duration:number, approved:boolean, stem?:string
}
export type Snapshot = {
  tracks: Omit<Track,'approved'|'stem'>[]
  decks: Array<{id:DeckId,playing:boolean,position:number,bpm:number,gain:number,track:string|null}>
}
export type Ledger = {
  format:'setledger96/1'
  version:string
  started:string
  sampleRate:number|null
  configuration:Record<string,unknown>
  ownership:Record<DeckId,Owner>
  tracks:Track[]
  dropped:number
  events:Array<{ms:number,type:string}&Record<string,unknown>>
  take?:{start:number,duration:number,initial:unknown,moves:unknown[]}
}
export type ClockObservation = {send:number,receive:number,reply:number,finish:number}
export type SyncPacket = {type:'snapshot'|'move',epoch:number,seq:number,at:number,cross:number}
