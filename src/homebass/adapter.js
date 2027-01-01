
import {strictJson} from '../bounded-json.js'
// Proposed local contract, not an existing HomeBass API or an authorization.
export const MANIFEST_SHA256='14366c0fa3a6cbe60488d0d9e52a11373847982e96c8d11dc59a530ce8e27d29'
export const VENUE=Object.freeze({...{"schema":"phi.entertainment.venue/1","venueId":"backspin96.nightclub","revision":"rc2-venue-1","application":"Backspin96","publisherLabel":"MichaelWave369","title":"Backspin96 Nightclub","category":"nightclub","entry":"https://michaelwave369.github.io/Backspin96/","launchMode":"human-browser-navigation","capabilities":["venue-discovery","local-human-dj","local-scripted-dj","manual-advisory-review"],"authority":"none","status":"candidate-discovery-only","hostHint":{"application":"HomeBass","roomId":"afterhours","status":"proposed"},"source":{"repository":"MichaelWave369/Backspin96","baselineCommit":"671a2063f0425acd858ad2ea2a04f328de45de82","classification":"source-inspected"}},capabilities:Object.freeze(["venue-discovery","local-human-dj","local-scripted-dj","manual-advisory-review"]),hostHint:Object.freeze({"application":"HomeBass","roomId":"afterhours","status":"proposed"}),source:Object.freeze({"repository":"MichaelWave369/Backspin96","baselineCommit":"671a2063f0425acd858ad2ea2a04f328de45de82","classification":"source-inspected"})})
export const LAUNCH_SCHEMA='phi.entertainment.launch/1'
export const MAX_BYTES=4096
export const MAX_AGE_MS=10*60*1000
const MAX_DATE=Date.parse('9999-12-31T23:59:59.999Z')
const roles=['human-visitor','local-scripted-profile','external-agent-advisory']
const intents=['visit','local-rehearsal']
const keys=(obj,expected)=>obj!==null&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).length===expected.length&&expected.every(k=>Object.hasOwn(obj,k))
const requireValue=(ok,msg)=>{if(!ok)throw Error(msg)}
const utc=text=>{
 requireValue(typeof text==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(text)&&Number.isFinite(Date.parse(text))&&new Date(Date.parse(text)).toISOString()===text,'Invalid canonical UTC timestamp.')
 return Date.parse(text)
}
export function manifestText(){return JSON.stringify(VENUE,null,2)+'\n'}
export function inspectManifest(text){
 strictJson(text,MAX_BYTES)
 // An adopter pins its locally reviewed manifest, not an arbitrary URL in a file.
 requireValue(text===manifestText(),'Manifest bytes differ from the exact reviewed candidate.')
 return VENUE
}
export function fixture(now=Date.now(),role='human-visitor',intent='visit'){
 requireValue(Number.isSafeInteger(now)&&now>=0&&now<=MAX_DATE-MAX_AGE_MS,'Invalid fixture clock.')
 requireValue(roles.includes(role)&&intents.includes(intent),'Unsupported fixture role or intent.')
 return {schema:LAUNCH_SCHEMA,sourceLabel:'HomeBass',roomId:'afterhours',venueId:VENUE.venueId,manifestRevision:VENUE.revision,
   manifestSha256:MANIFEST_SHA256,requestId:'fixture-visit-001',participation:role,intent,
   issuedAt:new Date(now).toISOString(),expiresAt:new Date(now+MAX_AGE_MS).toISOString(),authority:'none',evidence:'simulated'}
}
export function inspectLaunch(text,now=Date.now()){
 const x=strictJson(text,MAX_BYTES)
 requireValue(keys(x,['schema','sourceLabel','roomId','venueId','manifestRevision','manifestSha256','requestId','participation','intent','issuedAt','expiresAt','authority','evidence']),'Unexpected or missing launch fields.')
 requireValue(x.schema===LAUNCH_SCHEMA&&x.sourceLabel==='HomeBass'&&x.roomId==='afterhours'&&x.venueId===VENUE.venueId,'Unsupported launch target or source label.')
 requireValue(x.manifestRevision===VENUE.revision&&x.manifestSha256===MANIFEST_SHA256,'Manifest revision or digest differs.')
 requireValue(typeof x.requestId==='string'&&/^[a-zA-Z0-9_-]{1,64}$/.test(x.requestId)&&!/[\s]/.test(x.requestId),'Invalid request identifier.')
 requireValue(roles.includes(x.participation)&&intents.includes(x.intent),'Unsupported role or intent.')
 requireValue(x.authority==='none'&&x.evidence==='simulated','Only simulated, authority-free fixtures are accepted.')
 const issued=utc(x.issuedAt),expires=utc(x.expiresAt)
 requireValue(Number.isSafeInteger(now)&&now>=0&&now<=MAX_DATE&&issued>=0&&issued<=now&&expires>now&&expires>issued&&expires-issued<=MAX_AGE_MS,'Expired, future or oversized request window.')
 return Object.freeze({schema:'backspin96.venue-review/1',disposition:'REVIEW_ONLY',authority:'NONE',evidence:'SIMULATED',
   venueId:VENUE.venueId,manifestRevision:VENUE.revision,manifestSha256:MANIFEST_SHA256,requestId:x.requestId,sourceLabel:x.sourceLabel,
   sourceRoom:x.roomId,participation:x.participation,intent:x.intent,expiresAt:x.expiresAt,
   identityAuthenticated:false,sessionCreated:false,mediaTransferred:false,modelConnected:false,
   allowedNext:'Human may separately navigate to the public Backspin96 booth. No autoplay or provider admission.'})
}
// Explicit local preview then separate user-triggered export. Nothing executes.
export class LaunchReview {
 constructor(clock=()=>Date.now()){this.clock=clock;this.pending=null}
 clear(){this.pending=null}
 review(text){
  this.clear()
  const result=inspectLaunch(text,this.clock())
  this.pending={text}
  return result
 }
 exportReviewed(text){
  const pending=this.pending
  this.clear()
  requireValue(pending&&pending.text===text,'Review this exact request again.')
  inspectLaunch(text,this.clock())
  return text
 }
}
