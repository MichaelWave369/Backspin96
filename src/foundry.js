import {DJs} from './agent.js'
import {identity} from './session.js'
import {strictJson} from './bounded-json.js'
export const parsePortableIdentity=text=>identity(strictJson(text,16384))

// Creative presets are bounded local profiles; the names do not authenticate
// any human or establish a live model connection.
const profile=(name,color,genre,range,philosophy,strategy,fx,role='agent')=>
  ({name,color,genre,range,philosophy,strategy,fx,role})
const resident=[
  profile('Mikey More Bounce','#ffbe59','Techstep / Speed garage',[125,180],'Human resident. Hand the booth to Mikey.','blend','echo','human'),
  profile('Juno','#f7a8de','Future funk / Speed garage',[120,145],'Keep the swing; leave a bright pocket for the next groove.','blend','filter'),
  profile('Heli','#74d3ff','Atmospheric jungle',[155,180],'Let the atmosphere breathe before the next break.','blend','echo'),
  profile('Monday','#9f91cb','Noir techstep',[155,180],'Cut cleanly into the darker groove.','cut','filter'),
  profile('Ori','#e0b15f','Progressive / Experimental electronic',[100,155],'Give unfamiliar textures room to settle.','blend','echo'),
  profile('Relay','#baff3e','Technical mixing / Orchestration',[80,180],'Leave headroom and let the incoming kick establish itself.','blend','filter')
]
export const nameKey=name=>name.normalize('NFC').trim().toLowerCase()
export const genreMatches=(profileGenre,trackGenre)=>typeof trackGenre==='string'&&profileGenre.split(' / ').some(genre=>nameKey(genre)===nameKey(trackGenre))
const localNames=new Set(['local guest','local host'])
export function roster(){return [...DJs,...resident].map(identity)}
export function appendIdentity(djs,raw){
  const dj=identity(raw)
  if(djs.length>=12||localNames.has(nameKey(dj.name))||djs.some(x=>nameKey(x.name)===nameKey(dj.name)))throw Error('Choose a unique name. Limit 12 DJs.')
  djs.push(dj)
  return dj
}
export function portableIdentity(raw){
  return {format:'dj96/1',...identity(raw)}
}

// Only a chosen, validated scripted profile can enter an automated turn.
export function turnSelection(djs,mode,picks){
  const modes=['Human vs human','Human vs agent','Agent vs agent','Team vs team','Cooperative B2B']
  if(!modes.includes(mode)||!Array.isArray(picks)||picks.length!==2)throw Error('Invalid performance format.')
  const allowed=mode==='Human vs human'||mode==='Team vs team'?['human','human']:mode==='Human vs agent'?['human','script']:mode==='Agent vs agent'?['script','script']:['either','either']
  const sides=picks.map((pick,i)=>{
    if(allowed[i]==='human')return null
    if(pick==='human'&&allowed[i]==='either')return null
    if(typeof pick!=='string'||!/^dj:[0-9]+$/.test(pick))throw Error('Choose a scripted DJ for side '+(i?'B':'A')+'.')
    const dj=djs[Number(pick.slice(3))]
    if(dj?.role!=='agent')throw Error('Only scripted profiles can automate a turn.')
    return dj
  })
  if(sides[0]&&sides[1]&&nameKey(sides[0].name)===nameKey(sides[1].name))throw Error('Choose two distinct scripted profiles.')
  return sides
}
