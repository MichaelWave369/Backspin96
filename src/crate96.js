import {strictJson} from './bounded-json.js'
import {validateFile} from './audio.js'

export const MAX_FILES = 12000
export const MAX_JSON = 16 * 1024 * 1024
export const SET_LIMIT = 128
const ext = /\.(mp3|wav|m4a|ogg|aac|opus|flac|webm|aiff?)$/i
const scalar = (v,n=120) => typeof v==='string' ? v.normalize('NFC').replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu,' ').trim().slice(0,n) : ''
const lower = v=>scalar(v,720).toLowerCase().replace(/[_\s]+/g,' ')
const validId = s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{1,96}$/.test(s)
const digest = s=>typeof s==='string'&&/^[a-f0-9]{64}$/i.test(s)
const ok = (cond,msg)=>{if(!cond)throw Error(msg)}
const ensure = signal=>{if(signal?.aborted)throw new DOMException('Cancelled','AbortError')}
const bytes = new TextEncoder()
export async function fingerprint(buffer) {
  const hash = await crypto.subtle.digest('SHA-256',buffer)
  return Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('')
}
export async function catalogFile(row,signal) {
  ensure(signal)
  const file = row.handle ? await row.handle.getFile() : row.file
  ensure(signal)
  ok(file && file.size===row.size && file.lastModified===row.modified && file.name===row.filename,
    'This file changed. Reconnect the folder before loading.')
  validateFile(file)
  return file
}

// A folder scan commits atomically. stat and opaque locator only, no sample reads.
export async function scanFolder(source,{signal,progress=()=>{}}={}) {
  const result=new Map()
  let visited=0,skipped=0
  const count=()=>{
    ensure(signal)
    ok(++visited <= MAX_FILES*3,'Too many entries. Select a smaller folder.')
  }
  async function add(file,relative,handle) {
    ensure(signal)
    try { validateFile(file) } catch { skipped++;return }
    ok(result.size<MAX_FILES,'Too many tracks. Select a smaller folder.')
    const {name:filename,size,lastModified:modified}=file
    // A locator is a reconnect hint, never evidence of recording identity.
    const ref=await fingerprint(bytes.encode(JSON.stringify([relative,size,modified])))
    ensure(signal)
    if(result.has(ref)){skipped++;return}
    // Common local archive exports append a short hash to avoid collisions.
    // Strip it only from the displayed title/search hint, never from the
    // filename/locator, and never treat this partial string as evidence.
    const parts=filename.replace(ext,'').replace(/\s+\[[0-9a-f]{12}\]$/i,'').split(/\s+-\s+/)
    const artist=parts.length>1 ? scalar(parts.shift(),80) : ''
    const title=scalar(parts.join(' - '))||'Untitled'
    result.set(ref,{ref,filename,size,modified,title,artist,handle,file:handle?null:file,
      genre:'',key:'',notes:'',bin:'',bpm:null,duration:null,energy:3,star:false,providerId:'',sha256:'',cue:0})
    if(result.size%64===0){
      progress(result.size)
      await new Promise(resolve=>setTimeout(resolve,0))
    }
  }
  async function walk(dir,prefix,depth){
    ok(depth<=16,'This folder is too deeply nested. Select a subfolder.')
    for await (const entry of dir.values()) {
      count()
      if(entry.kind==='directory')await walk(entry,prefix+entry.name+'/',depth+1)
      else if(entry.kind==='file'&&ext.test(entry.name)) await add(await entry.getFile(),prefix+entry.name,entry)
      else skipped++
    }
  }
  if(source?.kind==='directory')await walk(source,'',0)
  else for(const f of source){
    count()
    const relative=f.webkitRelativePath?.split('/').slice(1).join('/')||f.name
    ok(relative.split('/').length<=17,'This folder is too deeply nested. Select a subfolder.')
    await add(f,relative,null)
  }
  ensure(signal)
  ok(result.size,'No compatible audio selected. The previous index is unchanged.')
  return {rows:result,skipped}
}

export function metadata(row,fields) {
  const bpm=fields.bpm===''||fields.bpm==null?null:Number(fields.bpm)
  const energy=Number(fields.energy),cue=Number(fields.cue)
  ok(bpm===null||Number.isFinite(bpm)&&bpm>=40&&bpm<=260,'BPM must be 40–260 or blank.')
  ok(Number.isInteger(energy)&&energy>=1&&energy<=5,'Choose energy 1–5.')
  ok(Number.isFinite(cue)&&cue>=0&&cue<(row.duration||600),'Choose a cue inside the track.')
  const providerId=fields.providerId?.trim()||''
  ok(!providerId||validId(providerId),'Use only an explicit song ID.')
  return {bpm,energy,cue,providerId,genre:scalar(fields.genre,40),key:scalar(fields.key,12),notes:scalar(fields.notes,240),bin:scalar(fields.bin,40)}
}
export function advisory(row,deck) {
  const bpm=Number(deck?.bpm)*(1+Number(deck?.tempo||0)/100)
  let score=0
  if(bpm&&row.bpm)score+=Math.max(0,48-3*Math.abs(row.bpm-bpm))
  for(const key of ['key','genre'])if(row[key]&&lower(row[key])===lower(deck?.track?.[key]))score+=key==='key'?24:12
  return score+(row.star?3:0)+(row.trackId===deck?.track?.id&&row.trackId?-100:0)
}
const numericOrder=new Intl.Collator(undefined,{numeric:true})
export function browse(rows,{query='',filter='',sort='title',genre='',deck}={}) {
  const needle=lower(query)
  const list=Array.from(rows).filter(r=>(!needle||lower([r.title,r.artist,r.genre,r.key,r.bin,r.notes].join(' ')).includes(needle))&&
    (!genre||lower(r.genre)===lower(genre))&&(!filter||(filter==='star'?r.star:r.bin===filter.slice(4))))
  const title=(a,b)=>numericOrder.compare(a.title,b.title)||(a.artist||'').localeCompare(b.artist||'')
  const n=v=>v||Infinity
  if(sort==='next') {
    const ranks=new Map(list.map(r=>[r,advisory(r,deck)]))
    return list.sort((a,b)=>ranks.get(b)-ranks.get(a)||title(a,b))
  }
  return list.sort((a,b)=>(sort==='bpm'?n(a.bpm)-n(b.bpm):sort==='energy'?b.energy-a.energy:sort==='artist'?a.artist.localeCompare(b.artist):0)||title(a,b))
}
export function windowOf(count,top,height,row=56) {
  const start=Math.min(Math.max(0,count-1),Math.max(0,Math.floor(top/row)-4))
  return [start,Math.min(count,start+Math.min(48,Math.ceil(height/row)+9))]
}

const positive = (v,max)=>Number.isFinite(v)&&v>0&&v<=max?v:null
// Compatibility aliases must not silently choose between divergent identities.
function alias(obj,keys,label){
  const values=keys.filter(k=>Object.hasOwn(obj??{},k)).map(k=>obj[k])
  ok(values.length<2||values.every(v=>JSON.stringify(v)===JSON.stringify(values[0])),`Conflicting ${label} aliases.`)
  return values[0]
}
// Only the fields below survive import. URL, artwork, stream and auth fields
// never become browser requests, playable items or plan entries.
export function parseCatalog(text){
  const raw=strictJson(text.replace(/^\uFEFF/,''),MAX_JSON)
  const fmt=alias(raw,['format','schema','schema_version','version'],'catalog version')
  ok(['suno-private-catalog/1','backspin96.suno-catalog/1','suno-catalog/1','v1','1',1].includes(fmt),'Unknown catalog version. Expected a supported version 1 file.')
  function group(items,kind,limit){
    ok(Array.isArray(items)&&items.length<=limit,'Missing or oversized '+kind+' list.')
    const seen=new Set()
    return items.map(x=>{
      const id=alias(x,['provider_id','providerId',kind+'_id','id'],kind+' ID')
      const title=scalar(x?.title||x?.name)
      ok(validId(id)&&!seen.has(id)&&title,'Invalid or duplicate '+kind+' identity.')
      seen.add(id)
      const base={id,title,artist:scalar(x.artist||x.display_name,80),genre:scalar(x.genre,40),key:scalar(x.key,12)}
      if(kind!=='song'){
        const sourceEntries=alias(x,['song_ids','songIds','songs','track_ids','tracks'],'membership')
        const membershipKnown=sourceEntries!=null
        const entries=sourceEntries??[]
        const reportedCount=Number.isSafeInteger(x.count)&&x.count>=0&&x.count<=MAX_FILES?x.count:null
        ok(Array.isArray(entries)&&entries.length<=MAX_FILES,'Invalid membership list.')
        const members=entries.map(s=>typeof s==='object'?alias(s,['song_id','id'],'member ID'):s)
        ok(members.every(validId),'Invalid membership identity.')
        return {...base,members:[...new Set(members)],membershipKnown,reportedCount}
      }
      const sha=alias(x,['sha256','audio_sha256'],'audio fingerprint')
      ok(sha==null||sha===''||digest(sha),'Invalid audio fingerprint.')
      return {...base,bpm:Number.isFinite(x.bpm)&&x.bpm>=40&&x.bpm<=260?x.bpm:null,duration:positive(x.duration??x.duration_seconds,86400),sha256:sha?.toLowerCase()||''}
    })
  }
  const songs=group(raw.songs,'song',MAX_FILES),albums=group(raw.albums,'album',2000),playlists=group(raw.playlists,'playlist',2000)
  const byId=new Map(songs.map(s=>[s.id,s]))
  return {songs,albums,playlists,byId}
}
export function catalogMatches(rows) {
  const byId=new Map(), byHash=new Map(), byTitle=new Map()
  const add=(map,key,r)=>{if(key){if(!map.has(key))map.set(key,[]);map.get(key).push(r)}}
  for(const row of rows){
    add(byId,row.providerId,row);add(byHash,row.sha256,row);add(byTitle,lower(row.title),row)
  }
  return song=>{
    const hashed=byHash.get(song.sha256)||[],ids=byId.get(song.id)||[]
    const candidates=[...new Set([...hashed,...ids])]
    if(candidates.length>1)return {status:'Ambiguous',count:candidates.length}
    const one=candidates[0]
    if(one){
      if((one.providerId&&one.providerId!==song.id)||(one.sha256&&song.sha256&&one.sha256!==song.sha256))return {status:'Conflict'}
      return {status:hashed.length?'SHA-256 match':'Explicit ID',row:one}
    }
    const titles=byTitle.get(lower(song.title))
    return titles?{status:'Title candidate',count:titles.length}:{status:'Catalog only'}
  }
}

export const transitions=['Blend','Cut','Echo','Manual']
export function planned(row){
  return {ref:row.ref,sha256:row.sha256||'',cue:row.cue,energy:row.energy,key:row.key||'',bpm:row.bpm||null,
    duration:row.duration||null,transition:'Blend',dj:'Host'}
}
export function estimatedTime(entries) {
  let seconds=0,unknown=0
  for(const e of entries){
    if(e.duration)seconds+=Math.max(0,e.duration-e.cue)
    else unknown++
  }
  return {seconds,unknown}
}
export function planText(entries,cursor,revision){
  const steps=entries.map(({ref,sha256,cue,energy,key,bpm,duration,transition,dj})=>
    ({ref,sha256,cue,energy,key,bpm,duration,transition,dj}))
  return JSON.stringify({format:'crate96-set/1',revision,cursor,steps},null,2)
}
export function parsePlan(text){
  const p=strictJson(text,128*1024)
  const between=(n,lo,hi)=>Number.isInteger(n)&&n>=lo&&n<=hi
  const exact=(x,keys)=>x&&typeof x==='object'&&Object.keys(x).length===keys.split(' ').length&&keys.split(' ').every(k=>Object.hasOwn(x,k))
  ok(exact(p,'cursor format revision steps')&&p.format==='crate96-set/1'&&between(p.revision,1,1e9)&&
    Array.isArray(p.steps)&&between(p.steps.length,1,SET_LIMIT)&&between(p.cursor,0,p.steps.length-1),'Invalid set receipt.')
  for(const e of p.steps){
    ok(exact(e,'bpm cue dj duration energy key ref sha256 transition')&&digest(e.ref)&&(e.sha256===''||digest(e.sha256))
      &&(e.duration===null||positive(e.duration,600))&&Number.isFinite(e.cue)&&e.cue>=0&&e.cue<(e.duration||600)
      &&between(e.energy,1,5)&&(e.bpm===null||positive(e.bpm,260)&&e.bpm>=40)
      &&scalar(e.key,12)===e.key&&scalar(e.dj,40)===e.dj&&e.dj&&transitions.includes(e.transition),'Invalid plan entry.')
    e.ref=e.ref.toLowerCase()
    e.sha256=e.sha256.toLowerCase()
  }
  return p
}
