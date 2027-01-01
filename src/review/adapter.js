// Local review-only input boundary. No audio engine imports, executable commands,
// storage, network, or capability issuance. Input is untrusted data even if valid.
const MAX_BYTES = 8192;
const UTF8 = new TextEncoder();
const DAY = 86400000;
const kinds = new Set(['offer_work','accept_work','decline_work','request_context','propose_outcome','report_blocker','receipt']);
const idPattern = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const digestPattern = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
const plain = x => x !== null && typeof x === 'object' && !Array.isArray(x) && Object.getPrototypeOf(x) === Object.prototype;
const finite = (x, lo, hi) => typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi;
const integer = (x, lo, hi) => Number.isSafeInteger(x) && finite(x,lo,hi);
const string = (x,limit) => typeof x === 'string' && !!x.trim() && x.length <= limit;
const id = x => typeof x === 'string' && idPattern.test(x)&&!/\s/.test(x);
const hash = x => typeof x === 'string' && digestPattern.test(x)&&!/\s/.test(x);
function requireValue(ok, label) { if (!ok) throw Error(label); }
function fields(x, required, optional=[]) {
  requireValue(plain(x), 'Object required');
  const allowed = new Set([...required,...optional]);
  requireValue(required.every(k=>Object.hasOwn(x,k)) && Object.keys(x).every(k=>allowed.has(k)), 'Unexpected or missing fields');
}
function utc(x) {
  requireValue(typeof x==='string' && Number.isFinite(Date.parse(x)) && new Date(Date.parse(x)).toISOString()===x,'Invalid UTC timestamp');
  return Date.parse(x);
}

// JSON.parse silently accepts duplicate field names. Scan the already bounded
// text before parsing, with a small recursive grammar and explicit depth cap.
// Decode key escapes to catch semantic duplicates; never assign raw keys.
function strictJson(text) {
  requireValue(typeof text==='string' && UTF8.encode(text).byteLength <= MAX_BYTES,'Input exceeds 8192 bytes');
  requireValue(!text.startsWith('\uFEFF'),'BOM not accepted');
  let i=0;
  const ws=()=>{while(/[ \t\r\n]/.test(text[i]??'X'))i++;};
  const quoted=()=>{
    const start=i++;
    requireValue(text[start]==='"','Expected string');
    while(i<text.length) {
      const c=text[i++];
      if(c==='"') return JSON.parse(text.slice(start,i));
      if(c==='\\') { requireValue(i<text.length,'Invalid escape'); i++; }
    }
    throw Error('Unclosed string');
  };
  const consume=c=>{ws();requireValue(text[i]===c,'Invalid JSON syntax');i++;};
  function value(depth) {
    requireValue(depth<=12,'JSON nesting limit');
    ws(); const c=text[i];
    if(c==='"') {quoted();return;}
    if(c==='{') {
      i++; ws(); const keys=new Set();
      if(text[i]==='}') {i++;return;}
      while(true) {
        ws(); const key=quoted();
        requireValue(!keys.has(key),'Duplicate JSON field');
        keys.add(key); consume(':'); value(depth+1); ws();
        if(text[i]==='}') {i++;return;}
        consume(',');
      }
    }
    if(c==='[') {
      i++;ws();if(text[i]===']'){i++;return;}
      while(true){value(depth+1);ws();if(text[i]===']'){i++;return;}consume(',');}
    }
    const m=/^(?:true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)/.exec(text.slice(i));
    requireValue(!!m,'Invalid JSON value');i+=m[0].length;
  }
  value(0);ws();requireValue(i===text.length,'Trailing JSON');
  return JSON.parse(text);
}
function commonline(x,now) {
  fields(x,['schema','messageId','threadId','sender','recipient','kind','issuedAt','expiresAt','summary','authority'],['contextRef','sourceSha']);
  requireValue(x.schema==='commonline.agent-exchange.v1' && x.authority==='advisory-only' && kinds.has(x.kind),'Schema, kind or authority denied');
  requireValue([x.messageId,x.threadId,x.sender,x.recipient].every(id)&&x.sender!==x.recipient,'Invalid message identity');
  requireValue(string(x.summary,2048),'Invalid summary');
  requireValue(!Object.hasOwn(x,'contextRef')||string(x.contextRef,512),'Invalid context reference');
  requireValue(!Object.hasOwn(x,'sourceSha')||hash(x.sourceSha),'Invalid source revision');
  const issue=utc(x.issuedAt), expiration=utc(x.expiresAt);
  requireValue(Number.isFinite(now)&&issue<=now+300000&&expiration>now&&expiration>issue&&expiration-issue<=DAY,'Stale or invalid time window');
  return {classification:'SOURCE_SHAPE_ONLY',kind:'Backstage advisory',sender:x.sender,recipient:x.recipient,
    messageId:x.messageId,threadId:x.threadId,exchangeKind:x.kind,expiresAt:x.expiresAt,summary:x.summary,
    contextReferencePresent:Object.hasOwn(x,'contextRef'),sourceSha:x.sourceSha??null,
    note:'Sender and recipient are unverified labels; receipt, context, execution and transport remain unauthorized.'};
}
function hear(x, fixtureOnly) {
  requireValue(fixtureOnly===true,'Explicit synthetic fixture attestation required');
  fields(x,['type','started_at','duration_ms','text','language','confidence','seq','source']);
  requireValue(x.type==='hear.utterance'&&finite(x.started_at,0,1e12)&&integer(x.duration_ms,0,60000)&&integer(x.seq,1,Number.MAX_SAFE_INTEGER),'Invalid event shape');
  requireValue(string(x.text,1024)&&string(x.language,32)&&string(x.source,128)&&(x.confidence===null||finite(x.confidence,0,1)),'Invalid event data');
  return {classification:'SYNTHETIC_SHAPE_ONLY',kind:'Auditory proposal',sequence:x.seq,durationMs:x.duration_ms,
    language:x.language,confidence:x.confidence,transcript:x.text,
    note:'A synthetic transcript is data, never a DJ command. No microphone, recorder, WebSocket or AgentEar implementation is included.'};
}
const evidence = new Set(['observed','inferred','simulated','proposed','unknown']);
function local(x) {
  fields(x,['schema','kind','authority','evidence','id','payload']);
  requireValue(x.schema==='backspin96.review.v1'&&x.authority==='none'&&x.evidence==='simulated'&&id(x.id),'Local fixture schema or authority denied');
  let result;
  const p=x.payload;
  switch(x.kind) {
    case 'analysis-job':
      fields(p,['task','assetId','maxSeconds','maxMemoryMiB']);
      requireValue(['waveform-preview','beat-grid-review','offline-meter-review'].includes(p.task)&&id(p.assetId)&&integer(p.maxSeconds,1,120)&&integer(p.maxMemoryMiB,1,512),'Invalid descriptive job budget');
      result={kind:'Non-real-time analysis proposal',payload:p,note:'Proposed Backspin96-local descriptor only; not a PhiStream or PHIAudio execution contract.'};break;
    case 'dj-preference':
      fields(p,['label','genre','tempoMin','tempoMax','transition']);
      requireValue(string(p.label,64)&&string(p.genre,64)&&finite(p.tempoMin,30,300)&&finite(p.tempoMax,p.tempoMin,300)&&['blend','cut'].includes(p.transition),'Invalid preference');
      result={kind:'Synthetic DJ preference',payload:p,note:'Proposed local data only; no TMC memory opening, saving or inference.'};break;
    case 'performance-observation':
      fields(p,['observer','metric','value','unit','status']);
      requireValue(id(p.observer)&&evidence.has(p.status)&&({
        'peak-dBFS':p.unit==='dBFS'&&finite(p.value,-180,12),
        'rms-dBFS':p.unit==='dBFS'&&finite(p.value,-180,12),
        'timing-error-ms':p.unit==='ms'&&finite(p.value,0,60000)
      })[p.metric]===true,'Invalid performance observation');
      result={kind:'Fictional performance evidence',payload:p,note:'Individual status preserved, not a PhiDissent reconciliation, independent witness, or score.'};break;
    case 'venue-discovery':
      fields(p,['venueId','title','availability']);
      requireValue(id(p.venueId)&&string(p.title,100)&&['local-preview','unavailable','proposed'].includes(p.availability),'Invalid venue record');
      result={kind:'Venue discovery proposal',payload:p,note:'No Infinite Home service manifest verified; this local descriptor grants no launch or network access.'};break;
    default: throw Error('Unknown fixture kind');
  }
  return {classification:'PROPOSED_LOCAL_SCHEMA_FIXTURE',id:x.id,...result,payload:Object.freeze({...result.payload})};
}
export function reviewInput(text,{source,now=Date.now(),fixtureOnly=false}={}) {
  const x=strictJson(text);
  let view;
  if(source==='Commonline / PHircQ') view=commonline(x,now);
  else if(source==='AgentEar synthetic') view=hear(x,fixtureOnly);
  else if(source==='Backspin96 local fixture') view=local(x);
  else throw Error('Select an explicit review source');
  return Object.freeze({...view,authority:'NONE',disposition:'REVIEW_ONLY'});
}
export function fixture(source,now=Date.now(),kind='analysis-job'){
  if(source==='Commonline / PHircQ')return {schema:'commonline.agent-exchange.v1',messageId:'demo-message',threadId:'demo-stage',sender:'fictional-host',recipient:'fictional-dj',kind:'propose_outcome',issuedAt:new Date(now-1000).toISOString(),expiresAt:new Date(now+60000).toISOString(),summary:'Propose a quiet handoff after the next phrase.',authority:'advisory-only'};
  if(source==='AgentEar synthetic')return {type:'hear.utterance',started_at:1,duration_ms:1000,text:'Please preview the next transition.',language:'en',confidence:null,seq:1,source:'synthetic-fixture'};
  const payloads={
    'analysis-job':{task:'waveform-preview',assetId:'fictional-track',maxSeconds:20,maxMemoryMiB:64},
    'dj-preference':{label:'Fictional DJ',genre:'Jungle',tempoMin:160,tempoMax:180,transition:'blend'},
    'performance-observation':{observer:'fictional-reviewer',metric:'timing-error-ms',value:12,unit:'ms',status:'simulated'},
    'venue-discovery':{venueId:'fictional-rave-chamber',title:'Rave Chamber',availability:'proposed'}
  };
  if(!Object.hasOwn(payloads,kind))throw Error('Unknown fixture kind');
  return {schema:'backspin96.review.v1',kind,authority:'none',evidence:'simulated',id:'demo-local',payload:payloads[kind]};
}
