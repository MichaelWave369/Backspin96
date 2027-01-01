import test from 'node:test'
import assert from 'node:assert/strict'
import {Crate,releaseCandidates,pinnedTracks,PCM_BUDGET} from '../src/audio.js'
import {scanFolder,catalogFile,browse,windowOf,parseCatalog,metadata,planned,planText,parsePlan,catalogMatches,estimatedTime,fingerprint,MAX_JSON} from '../src/crate96.js'
import {Ledger} from '../src/session.js'
const file=(i,patch={})=>({name:'Fixture - Record '+i+'.mp3',size:5,lastModified:i,arrayBuffer(){throw Error('Unrequested PCM read')},...patch})
const directory=entries=>({kind:'directory',name:'tiny',async *values(){yield* entries}})
const first=async()=>[...(await scanFolder([file(1)])).rows.values()][0]

test('folder walker indexes metadata without reading PCM, accepts nested handles',async()=>{
 const handle={kind:'file',name:file(2).name,getFile:async()=>file(2)}
 const {rows,skipped}=await scanFolder(directory([directory([handle]),{kind:'file',name:'no.txt'}]))
 assert.equal(rows.size,1);assert.equal(skipped,1)
 const r=[...rows.values()][0]
 assert.equal(r.title,'Record 2');assert.equal(r.file,null)
 assert.equal((await catalogFile(r)).name,handle.name)
 handle.getFile=async()=>file(2,{size:9})
 await assert.rejects(catalogFile(r),/changed/)
})
test('permission denial, revoked access and cancellation do not return partial indexes',async()=>{
 const lost={kind:'file',name:'gone.wav',getFile:async()=>{throw new DOMException('Denied','NotAllowedError')}}
 await assert.rejects(scanFolder(directory([lost])),{name:'NotAllowedError'})
 const a=new AbortController()
 await assert.rejects(scanFolder(Array.from({length:70},(_,i)=>file(i)),{signal:a.signal,progress:()=>a.abort()}),{name:'AbortError'})
 const row=await first();row.handle=lost
 await assert.rejects(catalogFile(row),{name:'NotAllowedError'})
})
test('batch fallback ignores unsupported and empty entries and bounds directory depth',async()=>{
 const {rows,skipped}=await scanFolder([file(1),file(1),file(3,{size:0}),file(4,{name:'archive.zip'})])
 assert.deepEqual([rows.size,skipped],[1,3])
 await assert.rejects(scanFolder([file(1,{webkitRelativePath:'a/'.repeat(19)+'x.wav'})]),/deeply/)
})
test('browse thousands with bounded virtual rows, advisory sort and stable filters',()=>{
 const all=Array.from({length:10000},(_,i)=>({title:'Record '+i,artist:'Test',genre:i%2?'Dub':'House',bpm:110+i%30,star:i===99,bin:'Set',notes:'Outro',key:'F'}))
 assert.equal(browse(all,{genre:'Dub',query:'outro',filter:'star'})[0],all[99])
 assert.equal(browse(all,{filter:'bin:Set',sort:'bpm'})[0].bpm,110)
 assert.equal(browse(all,{sort:'next',deck:{bpm:132,track:{genre:'House'}}})[0].bpm,132)
 for(const top of [0,50,1700,559000]){const [a,b]=windowOf(all.length,top,1000);assert.ok(b-a<=48&&b<=all.length)}
 assert.equal(all[0].title,'Record 0')
})
test('private catalog keeps metadata only, lists separately and treats title as tentative',async()=>{
 const r=await first(),sha=await fingerprint(new Uint8Array([3,4]))
 const raw={format:'suno-private-catalog/1',songs:[{id:'fx-1',title:r.title,audio_url:'never-play',sha256:sha}],albums:[{id:'a',title:'A',song_ids:['fx-1']}],playlists:[{id:'p',name:'P',songs:[{id:'fx-1'}]}]}
 const c=parseCatalog(JSON.stringify(raw))
 assert.equal(c.songs.length,1);assert.equal(c.albums[0].members[0],'fx-1')
 assert.equal(c.playlists[0].members.length,1)
 assert.ok(!JSON.stringify(c).includes('never-play'))
 const match=()=>catalogMatches([r])(c.songs[0])
 assert.equal(match().status,'Title candidate');assert.equal(match().row,undefined)
 r.providerId='fx-1';assert.equal(match().status,'Explicit ID')
 r.sha256=sha;assert.equal(match().status,'SHA-256 match')
 r.sha256='0'.repeat(64);assert.equal(match().status,'Conflict')
 assert.equal(catalogMatches([r,{...r}])(c.songs[0]).status,'Ambiguous')
})
test('reject duplicate keys and identifiers, oversized, malformed or unversioned metadata',()=>{
 const base={format:'suno-private-catalog/1',songs:[],albums:[],playlists:[]}
 const song={id:'a',title:'Mock'}
 for(const item of [null,{}, {...base,format:'v3'},{...base,songs:[song,song]},{...base,songs:[{...song,sha256:'bad'}]},
  {...base,albums:[{id:'evil/?',name:'bad'}]}])assert.throws(()=>parseCatalog(JSON.stringify(item)))
 assert.throws(()=>parseCatalog('{"id":1,"\\u0069d":2}'),/Duplicate/)
 assert.throws(()=>parseCatalog(' '.repeat(MAX_JSON+1)),/byte limit/)
})
test('prep, set and reversible receipts exclude local names, paths, provider identifiers and notes',async()=>{
 const r=await first()
 Object.assign(r,metadata(r,{energy:5,bpm:170,key:'Am',cue:2,providerId:'token',notes:'personal'}),{duration:42})
 const text=planText([planned(r)],0,3),p=parsePlan(text)
 for(const s of ['Record','Fixture','token','personal','.mp3','filename','artist','providerId'])assert.ok(!text.includes(s))
 assert.deepEqual(estimatedTime(p.steps),{seconds:40,unknown:0})
 assert.equal(p.revision,3)
 assert.throws(()=>metadata(r,{energy:1,bpm:900,cue:0}))
 for(const patch of [{cue:42},{audio:'blob'},{dj:'\u202e'},{transition:'run'},{energy:0}]){
  assert.throws(()=>parsePlan(JSON.stringify({...p,steps:[{...p.steps[0],...patch}]})))
 }
 const data=new Ledger().export({decks:{A:{},B:{},C:{},D:{}}},new Map([['t',{id:'t',name:r.filename,localRef:r.ref}]]),{})
 assert.equal(data.tracks[0].name,'Local cut')
})
test('resident cache never evicts decks, demo data, pad sources or take references',()=>{
 const tr=new Map(['p','d','t','s','z','a','demo','free'].map(id=>[id,{id,demo:id==='demo',length:5,channels:[0]}]))
 const keep=pinnedTracks({m:{decks:{A:{track:{id:'d'}}}},pads:[{id:'p'}],take:{initial:{decks:{B:{track:'t'}},pads:[{id:'a'}]},moves:[{op:'select',v:'s'},{op:'slice',v:{sample:{id:'z'}}}]}})
 assert.deepEqual(releaseCandidates(tr,keep,20,160),['free'])
 assert.throws(()=>releaseCandidates(tr,keep,21,160),/full/)
 assert.throws(()=>releaseCandidates(new Map(),keep,PCM_BUDGET+1),/full/)
})
test('cancelled, malformed, too long, oversized and past-end loads leave no cache entry',async()=>{
 const c=Object.create(Crate.prototype);c.tracks=new Map();c.protect=()=>new Set()
 const f=file(1,{arrayBuffer:async()=>new ArrayBuffer(5)})
 const ctx=props=>({decodeAudioData:async()=>({duration:1,length:100,numberOfChannels:2,...props})})
 await assert.rejects(c.import(f,ctx(),{cue:3,localRef:'fiction'}),/Cue/)
 await assert.rejects(c.import(f,ctx(),{check:()=>{throw Error('Cancelled')}}),/Cancelled/)
 for(const fields of [{duration:601},{duration:NaN},{numberOfChannels:3},{length:40e6}])
   await assert.rejects(c.import(f,ctx(fields)),/mono/)
 await assert.rejects(c.import(f,{decodeAudioData:async()=>{throw Error('malformed')}}),/malformed/)
 assert.equal(c.tracks.size,0);assert.equal(c.busy,false)
})
test('worker job count and duplicate IDs are bounded',async()=>{
 const c=Object.create(Crate.prototype);c.jobs=new Map([[1,{}],[2,{}],[3,{}]])
 await assert.rejects(c.analyze({id:4}),/slots/)
 c.jobs.delete(3)
 await assert.rejects(c.analyze({id:2}),/slots/)
})


test('metadata-only provider collections preserve reported count without claiming membership',()=>{
 const c=parseCatalog(JSON.stringify({format:'backspin96.suno-catalog/1',songs:[],albums:[{id:'a',name:'Album',count:12},{id:'z',name:'Known empty',song_ids:[],count:0}],playlists:[{id:'p',name:'Unknown'}]}))
 assert.deepEqual(c.albums.map(a=>[a.membershipKnown,a.reportedCount,a.members]),[[false,12,[]],[true,0,[]]])
 assert.deepEqual([c.playlists[0].membershipKnown,c.playlists[0].reportedCount],[false,null])
})

test('catalog refuses conflicting version, identity, membership and fingerprint aliases',()=>{
 const base={format:'suno-private-catalog/1',songs:[],albums:[],playlists:[]}
 const song={id:'one',title:'Fixture'}
 for(const item of [{...base,schema:'v1'}, {...base,songs:[{...song,provider_id:'two'}]},
  {...base,songs:[{...song,sha256:'a'.repeat(64),audio_sha256:'b'.repeat(64)}]},
  {...base,albums:[{id:'a',title:'Album',song_ids:['one'],tracks:['two']}]},
  {...base,playlists:[{id:'p',title:'Playlist',songs:[{id:'one',song_id:'two'}]}]}]){
   assert.throws(()=>parseCatalog(JSON.stringify(item)),/Conflicting/)
 }
 assert.equal(parseCatalog(JSON.stringify({...base,songs:[{...song,provider_id:'one',bpm:12}]})).songs[0].bpm,null)
})

test('archive filename hash suffix is only a title hint, not recording identity',async()=>{
 const suffix=' [abcdef012345]'; const f=file(5,{name:'Fictional cut'+suffix+'.mp3'})
 const {rows}=await scanFolder([f]);const r=[...rows.values()][0]
 assert.equal(r.title,'Fictional cut');assert.equal(r.filename,f.name);assert.equal(r.sha256,'')
 const c=parseCatalog(JSON.stringify({format:'suno-private-catalog/1',songs:[{id:'a',title:'Fictional cut',sha256:'abcdef012345'+'0'.repeat(52)}],albums:[],playlists:[]}))
 assert.deepEqual(catalogMatches(rows.values())(c.songs[0]),{status:'Title candidate',count:1})
 assert.equal((await catalogFile(r)).name,f.name)
})