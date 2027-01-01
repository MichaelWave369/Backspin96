"""Real browser exercise of the RC4 host-only battle mixer. Synthetic demo PCM only."""
from browser import partial, SimpleHTTPRequestHandler, ThreadingHTTPServer, Thread, Path, sync_playwright, expect, json, time
from acceptance import PROBE

PROBE_RC4 = PROBE + """
window.eqNodes=[]; window.gainNodes=[]; window.sampleBuffers=[];
window.BiquadFilterNode=class extends BiquadFilterNode {
 constructor(...args){super(...args);eqNodes.push(this)}
}
window.GainNode=class extends GainNode {
 constructor(...args){super(...args);gainNodes.push(this)}
}
window.AudioBufferSourceNode=class extends AudioBufferSourceNode {
 constructor(...args){super(...args);if(args[1]?.buffer)sampleBuffers.push(args[1].buffer)}
}
"""

def exercise_performance(engine,url):
    with engine.launch() as browser:
        page=browser.new_page(viewport={'width':1440,'height':1000})
        page.set_default_timeout(12000)
        errors=[];remote=[];results=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('request',lambda r:remote.append(r.url) if r.url.startswith('http') and not r.url.startswith(url) else None)
        page.add_init_script(PROBE_RC4)
        page.goto(url)
        at=page.locator
        click=lambda sel:at(sel).click()
        def wait(predicate,arg=None):
            limit=time.monotonic()+10
            while time.monotonic()<limit:
                if page.evaluate(predicate,arg):return
                page.wait_for_timeout(35)
            raise AssertionError((predicate,at('#line').inner_text(),at('#mixStatus').inner_text(),errors))
        def range_value(sel,value):
            at(sel).evaluate('(e,v)=>{e.value=String(v);e.dispatchEvent(new Event("input",{bubbles:true}))}',value)
        def signal(active):
            wait('active=>!!window.output&&(active?measure().rms>.001:measure().peak<.00001)',active)
            p=page.evaluate('measure().peak');assert p<=1
            return p
        def quiet():
            wait('reports.length===4&&reports.every(r=>!r.playing)')
            return signal(False)
        def result(name,**data):
            results.append({'group':name,**data});print(engine.name,name,'passed',flush=True)
        expect(at('html')).to_have_attribute('data-booth','ready')
        expect(at('#mixHamster')).to_be_enabled()
        expect(at('#mixArm')).to_be_disabled()
        expect(at('[data-mix-op=sample][data-effect=reverse]')).to_be_disabled()
        cross='input[data-param=cross]'
        range_value(cross,-.5)
        click('#A .play');signal(True)
        wait('gainNodes.length>=12&&eqNodes.length===20')
        page.wait_for_timeout(200)
        g=page.evaluate('gainNodes.map(n=>n.gain.value)')
        click('#mixHamster');expect(at('#mixHamster')).to_have_attribute('aria-pressed','true')
        expect(at(cross)).to_have_value('0.5');expect(at('#mixDirection')).to_contain_text('LEFT B')
        page.wait_for_timeout(150)
        next_g=page.evaluate('gainNodes.map(n=>n.gain.value)')
        assert len(g)==len(next_g) and max(abs(a-b) for a,b in zip(g,next_g))<.01
        range_value(cross,1);signal(True)
        click('#mixHamster');expect(at(cross)).to_have_value('-1')
        result('hamster presentation and real gain invariance')
        low='input[data-id=A][data-param=low]';kill='[data-mix-op=kill][data-deck=A][data-band=low]'
        range_value(low,6);wait('Math.abs(eqNodes[0].gain.value-6)<.1')
        click(kill);expect(at(kill)).to_have_attribute('aria-pressed','true');wait('eqNodes[0].gain.value < -50')
        range_value(low,9);expect(at(low)).to_have_value('9');wait('eqNodes[0].gain.value < -50')
        click(kill);wait('Math.abs(eqNodes[0].gain.value-9)<.1');expect(at(low)).to_have_value('9')
        for band,i in [('mid',1),('high',2)]:
            b=f'[data-mix-op=kill][data-deck=A][data-band={band}]';click(b);wait('i=>eqNodes[i].gain.value < -50',i);click(b);wait('i=>Math.abs(eqNodes[i].gain.value)<.1',i)
        result('actual EQ cut and underlying knobs restored')
        click('[data-mix-op=fx][data-preset=wash]');wait('eqNodes[4].frequency.value < 5000')
        first=page.evaluate('eqNodes[4].frequency.value');range_value('#mixFxAmount',.5)
        wait('prior=>eqNodes[4].frequency.value>prior+500',first)
        click('[data-mix-op=fx][data-preset=dry]');wait('eqNodes[4].frequency.value>19000')
        result('FX wash amount and dry restore actual filter')
        click('button[data-view=lab]');at('#sampleSource').select_option('A');click('[data-action=arm]');click('[data-action=pad0]')
        click('#stop');quiet();click('button[data-view=booth]')
        expect(at('[data-mix-op=sample][data-effect=reverse]')).to_be_enabled()
        click('[data-mix-op=sample][data-effect=reverse]');wait('sampleBuffers.length===1');signal(True)
        click('#stop');quiet()
        range_value('#mixMorph',.5);click('[data-mix-op=sample][data-effect=morph]');wait('sampleBuffers.length===2');signal(True)
        difference=page.evaluate('''()=>{const r=sampleBuffers[0].getChannelData(0),m=sampleBuffers[1].getChannelData(0);if(r.length!==m.length)return 2;let max=0;for(let i=0;i<r.length;i++)max=Math.max(max,Math.abs(m[i]-(r[i]+r[r.length-1-i])*.5));return max}''')
        assert difference<2e-6,difference
        click('#stop');quiet();result('captured pad reverse and convex morph PCM',maxDifference=difference)
        # Hold a real resume continuation; stopping must prevent the deferred pad.
        page.evaluate('''async()=>{await output.context.suspend();const resume=AudioContext.prototype.resume;
            AudioContext.prototype.resume=function(){AudioContext.prototype.resume=resume;return new Promise(resolve=>window.releaseResume=()=>resume.call(this).then(resolve))}}''')
        click('[data-mix-op=sample][data-effect=reverse]');wait('typeof window.releaseResume==="function"')
        click('#stop');page.evaluate('releaseResume()');page.wait_for_timeout(400)
        assert page.evaluate('sampleBuffers.length')==2
        quiet();result('stop invalidates deferred sample activation')
        # A role roundtrip must invalidate the exact deferred operation as well.
        page.evaluate('''async()=>{delete window.releaseResume;await output.context.suspend();const resume=AudioContext.prototype.resume;
            AudioContext.prototype.resume=function(){AudioContext.prototype.resume=resume;return new Promise(resolve=>window.releaseResume=()=>resume.call(this).then(resolve))}}''')
        click('[data-mix-op=sample][data-effect=reverse]');wait('typeof window.releaseResume==="function"')
        click('button[data-dialog=settings]');click('[data-action=userguest]');click('[data-action=userhost]');click('#close')
        page.evaluate('releaseResume()');page.wait_for_timeout(400);assert page.evaluate('sampleBuffers.length')==2
        quiet();result('role roundtrip invalidates deferred sample activation')
        at('#mixTransition').select_option('blend-4');at('#mixAutoSync').select_option('required');at('#mixSyncDeck').select_option('B');click('#mixPreview')
        expect(at('#mixPreviewSummary')).to_contain_text('nominal tempo match');expect(at('#mixArm')).to_be_enabled();quiet()
        click('button[data-dialog=settings]');click('[data-action=userguest]');click('[data-action=userhost]');click('#close');expect(at('#mixArm')).to_be_disabled()
        click('#mixPreview');expect(at('#mixArm')).to_be_enabled()
        at('#mixTransition').select_option('cut');expect(at('#mixArm')).to_be_disabled()
        at('#mixTransition').select_option('blend-4');click('#mixPreview');click('#mixArm')
        expect(at('#line')).to_contain_text('Handoff complete',timeout=12000)
        wait('reports[0].playing&&reports[1].playing');expect(at(cross)).to_have_value('1');signal(True)
        click('#stop');quiet();expect(at('#mixArm')).to_be_disabled();result('exact one-use required-sync blend and global stop')
        click('button[data-dialog=settings]');click('[data-action=userguest]');click('#close');expect(at('#mixControls')).to_have_attribute('disabled','');expect(at('#mixHamster')).to_be_disabled();click('#override');expect(at('#mixHamster')).to_be_enabled()
        result('guest refusal and host takeover')
        assert not errors and not remote,(errors,remote)
        out=Path('evidence');out.mkdir(exist_ok=True);(out/(engine.name+'-performance.json')).write_text(json.dumps(results,indent=2))
        if engine.name=='chromium':page.screenshot(path=out/'battle-mixer.png',full_page=True)
        print(engine.name,browser.version,'performance mixer passed',flush=True)

if __name__=='__main__':
    with ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory='dist')) as httpd:
        Thread(target=httpd.serve_forever,daemon=True).start()
        try:
            with sync_playwright() as api:
                failures=[]
                for engine in (api.chromium,api.firefox,api.webkit):
                    try:exercise_performance(engine,f'http://127.0.0.1:{httpd.server_port}/')
                    except Exception as exc:print(engine.name,repr(exc),flush=True);failures.append((engine.name,str(exc)))
                if failures:raise AssertionError(failures)
        finally:httpd.shutdown()
