"""RC5 Phrase Lab in real browsers; uses existing synthetic fixture playback only."""
from browser import partial, SimpleHTTPRequestHandler, ThreadingHTTPServer, Thread, Path, sync_playwright, expect, json, time
from acceptance import PROBE
import re

def exercise_phrase(engine,url):
    with engine.launch() as browser:
        p=browser.new_page(viewport={'width':1440,'height':1000})
        p.set_default_timeout(12000)
        errors=[];remote=[];groups=[]
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.on('request',lambda r:remote.append(r.url) if r.url.startswith('http') and not r.url.startswith(url) else None)
        p.add_init_script(PROBE);p.goto(url)
        at=p.locator;click=lambda sel:at(sel).click()
        def wait(pred,arg=None):
            end=time.monotonic()+10
            while time.monotonic()<end:
                if p.evaluate(pred,arg):return
                p.wait_for_timeout(35)
            raise AssertionError((pred,at('#phraseStatus').inner_text(),errors))
        def group(name):
            groups.append(name);print(engine.name,name,'passed',flush=True)
        expect(at('html')).to_have_attribute('data-booth','ready')
        expect(at('#phraseControls')).not_to_have_attribute('disabled','')
        click('#A .play');wait('reports[0]?.playing&&measure().rms>.001');click('#A .play');wait('reports[0]&&!reports[0].playing')
        at('#A input[data-param=seek]').evaluate('(e)=>{e.value=".3";e.dispatchEvent(new Event("input",{bubbles:true}))}')
        wait('reports[0].position>100000')
        pos=p.evaluate('reports[0].position')
        click('[data-phrase=jump][data-value="4"]')
        wait('n=>reports[0].position===n+110250',pos)
        jump=p.evaluate('reports[0].position')
        click('[data-phrase=jump][data-value="-4"]')
        wait('n=>reports[0].position===n-110250',jump)
        at('#phraseCueSlot').select_option(index=2);expect(at('#phraseCueSlot')).to_have_value('2');click('[data-phrase=cue]')
        expect(at('#A [data-op=cue3]')).to_have_attribute('aria-pressed','true')
        cue=int(re.search(r'at frame ([0-9]+)',at('#phraseStatus').inner_text()).group(1))
        click('#A [data-op=cue3]');wait('n=>reports[0].position===n',cue)
        origin=p.evaluate('reports[0].position')
        click('[data-phrase=downbeat]');expect(at('#phraseStatus')).to_contain_text('grid origin marked at frame '+str(origin))
        group('paused beat jump and quantized cue with real worklet readback')
        at('#phraseLength').select_option('4');click('[data-phrase=loop]')
        text=at('#phraseLoopReadout').inner_text();assert text.startswith('4 beats')
        start=int(re.search(r'/ ([0-9]+)',text).group(1))
        click('#phraseHalf');assert at('#phraseLoopReadout').inner_text().startswith('2 beats / '+str(start))
        click('#phraseDouble');expect(at('#phraseLoopReadout')).to_have_text(text)
        click('#A .play');wait('reports[0].playing&&measure().rms>.001')
        p.wait_for_timeout(300);click('#phraseExit');expect(at('#phraseLoopReadout')).to_have_text('No active loop')
        click('#stop');wait('reports.every(r=>!r.playing)&&measure().peak<.00001')
        group('anchored loop sculpt, real audio and exit/stop')
        # Deterministic synthetic tap times, not mouse latency; real DOM and apply.
        p.evaluate('''()=>{let tick=1000;Object.defineProperty(performance,'now',{configurable:true,value:()=>tick});window.nextTap=()=>tick+=500;window.expireTaps=()=>tick+=16000}''')
        for i in range(4):
            click('#tapBpm');p.evaluate('nextTap()')
        expect(at('#tapReadout')).to_contain_text('120.0 BPM')
        expect(at('#tapApply')).to_be_enabled();click('#tapApply');expect(at('#A .bpm')).to_have_text('120.0')
        expect(at('#tapApply')).to_be_disabled()
        for i in range(4):click('#tapBpm');p.evaluate('nextTap()')
        expect(at('#tapApply')).to_be_enabled()
        p.evaluate('expireTaps()');expect(at('#tapApply')).to_be_disabled();expect(at('#tapReadout')).to_contain_text('0 / 4')
        for i in range(4):click('#tapBpm');p.evaluate('nextTap()')
        expect(at('#tapApply')).to_be_enabled()
        at('#phraseDeck').select_option('B');expect(at('#tapApply')).to_be_disabled()
        at('#phraseDeck').select_option('A');expect(at('#tapApply')).to_be_disabled()
        group('tap BPM explicit apply, idle expiry and deck switch invalidation')
        click('button[data-dialog=settings]');click('[data-action=userguest]');click('#close')
        expect(at('#phraseControls')).to_have_attribute('disabled','')
        click('#override');expect(at('#phraseControls')).not_to_have_attribute('disabled','')
        assert not errors and not remote,(errors,remote)
        group('guest refusal and takeover')
        out=Path('evidence');out.mkdir(exist_ok=True);(out/(engine.name+'-phrase.json')).write_text(json.dumps(groups,indent=2))
        if engine.name=='chromium':p.screenshot(path=out/'phrase-lab.png',full_page=True)
        print(engine.name,browser.version,'Phrase Lab passed',flush=True)

if __name__=='__main__':
    with ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory='dist')) as httpd:
        Thread(target=httpd.serve_forever,daemon=True).start()
        try:
            with sync_playwright() as api:
                failures=[]
                for engine in (api.chromium,api.firefox,api.webkit):
                    try:exercise_phrase(engine,f'http://127.0.0.1:{httpd.server_port}/')
                    except Exception as exc:print(engine.name,repr(exc),flush=True);failures.append((engine.name,str(exc)))
                if failures:raise AssertionError(failures)
        finally:httpd.shutdown()
