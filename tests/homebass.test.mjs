
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {VENUE,MANIFEST_SHA256,manifestText,inspectManifest,fixture,inspectLaunch,LaunchReview,MAX_AGE_MS} from '../src/homebass/adapter.js'
const now=Date.parse('2026-12-31T22:00:00.000Z')
const raw=()=>fixture(now)
const text=(obj=raw())=>JSON.stringify(obj)
test('versioned published candidate manifest is byte-pinned and authority-free',()=>{
 const bytes=readFileSync('src/homebass/venue-manifest.json')
 assert.equal(createHash('sha256').update(bytes).digest('hex'),MANIFEST_SHA256)
 assert.equal(bytes.toString('utf8'),manifestText())
 assert.equal(inspectManifest(bytes.toString('utf8')),VENUE)
 assert.equal(VENUE.entry,'https://michaelwave369.github.io/Backspin96/')
 assert.equal(VENUE.authority,'none');assert.equal(VENUE.hostHint.status,'proposed')
 assert.ok(Object.isFrozen(VENUE)&&Object.isFrozen(VENUE.capabilities)&&Object.isFrozen(VENUE.hostHint)&&Object.isFrozen(VENUE.source))
 for(const changed of [manifestText().trim(),manifestText().replace('backspin96.nightclub','other.venue'),manifestText().replace(VENUE.entry,'https://example.invalid/'),manifestText().replace('none','grant')])assert.throws(()=>inspectManifest(changed))
})
test('six role and intent combinations never acquire authority, identity, session or model',()=>{
 for(const role of ['human-visitor','local-scripted-profile','external-agent-advisory'])for(const intent of ['visit','local-rehearsal']){
  const result=inspectLaunch(text(fixture(now,role,intent)),now)
  assert.equal(result.participation,role);assert.equal(result.intent,intent)
  assert.equal(result.disposition,'REVIEW_ONLY');assert.equal(result.authority,'NONE')
  for(const key of ['identityAuthenticated','sessionCreated','mediaTransferred','modelConnected'])assert.equal(result[key],false)
  assert.ok(Object.isFrozen(result));assert.ok(!Object.hasOwn(result,'url'))
 }
})
test('wrong schema, venue, digest, revision, source, role or evidence refuses',()=>{
 for(const [key,value] of Object.entries({schema:'phi.entertainment.launch/2',venueId:'backspin96.other',manifestRevision:'rc3',manifestSha256:'0'.repeat(64),roomId:'hangout',sourceLabel:'OtherApp',requestId:'fixture\n',participation:'live-model',intent:'autoplay',authority:'grant',evidence:'observed'}))
   assert.throws(()=>inspectLaunch(text({...raw(),[key]:value}),now),undefined,key)
 for(const key of ['url','track','token','commands','auth','owner','apiKey','permissions','memory','provider','sessionId'])assert.throws(()=>inspectLaunch(text({...raw(),[key]:'fixture'}),now))
 for(const key of Object.keys(raw())){const a=raw();delete a[key];assert.throws(()=>inspectLaunch(text(a),now),undefined,key)}
})
test('timeline requires canonical UTC, current window and maximum ten minutes',()=>{
 const a=raw();assert.doesNotThrow(()=>inspectLaunch(text(a),now));assert.doesNotThrow(()=>inspectLaunch(text(a),now+MAX_AGE_MS-1))
 for(const when of [now-1,now+MAX_AGE_MS,NaN,Infinity,now+.1])assert.throws(()=>inspectLaunch(text(a),when))
 for(const [issuedAt,expiresAt] of [['bad',a.expiresAt],[a.issuedAt,'2026-12-31T22:10:00Z'],[a.issuedAt,new Date(now+MAX_AGE_MS+1).toISOString()],[a.issuedAt,a.issuedAt]])assert.throws(()=>inspectLaunch(text({...a,issuedAt,expiresAt}),now))
})
test('duplicate keys including escaped fields, oversized input, BOM and malformed JSON refuse',()=>{
 for(const bad of [text().replace('"authority":','"authority":"grant","authority":'),text().replace('"authority":','"authori\\u0074y":"grant","authority":'),'\uFEFF'+text(),text()+' garbage','x'.repeat(4097),'['.repeat(16)+'0'+']'.repeat(16)]){
  assert.throws(()=>inspectLaunch(bad,now))
 }
})
test('exact inert review, edited input or expiry invalidates one-use portable export',()=>{
 let clock=now;const gate=new LaunchReview(()=>clock),original=text()
 assert.throws(()=>gate.exportReviewed(original),/Review/)
 assert.equal(gate.review(original).authority,'NONE')
 assert.throws(()=>gate.exportReviewed(original+' '),/Review/)
 gate.review(original);assert.equal(gate.exportReviewed(original),original);assert.throws(()=>gate.exportReviewed(original),/Review/)
 gate.review(original);clock=now+MAX_AGE_MS;assert.throws(()=>gate.exportReviewed(original),/Expired/)
 clock=now;gate.review(original);gate.clear();assert.throws(()=>gate.exportReviewed(original),/Review/)
})

test('portable schema declarations agree with the implemented fixture shapes',()=>{
 const venue=JSON.parse(readFileSync('contracts/entertainment-venue.schema.json','utf8'))
 const launch=JSON.parse(readFileSync('contracts/entertainment-launch.schema.json','utf8'))
 assert.deepEqual([...venue.required].sort(),Object.keys(VENUE).sort())
 assert.deepEqual([...launch.required].sort(),Object.keys(raw()).sort())
 assert.equal(venue.additionalProperties,false);assert.equal(launch.additionalProperties,false)
 assert.equal(venue.properties.schema.const,VENUE.schema)
 assert.equal(launch.properties.schema.const,raw().schema)
 assert.deepEqual(launch.properties.participation.enum,['human-visitor','local-scripted-profile','external-agent-advisory'])
 assert.equal(launch.properties.authority.const,'none')
})

test('four-digit canonical RFC3339 clock bound matches the descriptive schema',()=>{
 const far=Date.parse('9999-12-31T23:59:59.999Z')
 assert.doesNotThrow(()=>fixture(far-MAX_AGE_MS))
 assert.throws(()=>fixture(far-MAX_AGE_MS+1),/clock/)
 const extended={...raw(),issuedAt:'+010000-01-01T00:00:00.000Z',expiresAt:'+010000-01-01T00:10:00.000Z'}
 assert.throws(()=>inspectLaunch(text(extended),Date.parse(extended.issuedAt)),/timestamp/)
})
