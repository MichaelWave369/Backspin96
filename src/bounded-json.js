const UTF8=new TextEncoder()
const requireValue=(ok,label)=>{if(!ok)throw Error(label)}
// JSON.parse silently accepts duplicate field names. Scan the already bounded
// text before parsing, with a small recursive grammar and explicit depth cap.
// Decode key escapes to catch semantic duplicates; never assign raw keys.
export function strictJson(text,maxBytes=8192) {
  requireValue(typeof text==='string' && UTF8.encode(text).byteLength <= maxBytes,'Input exceeds byte limit');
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
