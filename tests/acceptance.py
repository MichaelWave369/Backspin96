"""Observe the built booth, its actual worklet ports and post-ceiling analyser.
All WAVs are synthetic test tones. No production hooks, mocks of audio, or real media.
"""
from browser import (partial, SimpleHTTPRequestHandler, ThreadingHTTPServer, Thread,
                     fixture, Path, sync_playwright, expect, json, time)
from hashlib import sha256

OUT = Path('evidence')
OUT.mkdir(exist_ok=True)
PROBE = """
window.reports = []
window.AudioWorkletNode = class extends AudioWorkletNode {
  constructor(...args){
    super(...args)
    if(args[1]==='vinyl96'){
      const index = reports.push({})-1
      this.port.addEventListener('message',e=>reports[index]=e.data)
    }
  }
}
window.AnalyserNode = class extends AnalyserNode {
  constructor(...args){super(...args);window.output=this}
}
window.measure = () => {
 const samples=new Float32Array(output.fftSize)
 output.getFloatTimeDomainData(samples)
 return {seconds:output.context.currentTime,rate:output.context.sampleRate,
         rms:Math.sqrt(samples.reduce((sum,n)=>sum+n*n,0)/samples.length),
         peak:Math.max(...samples.map(Math.abs)),reports,samples:Array.from(samples)}
}
"""
def check(engine, url):
    with engine.launch() as browser:
        page = browser.new_page(viewport={'width': 1440, 'height': 1000})
        page.set_default_timeout(8500)
        errors, remote, data = [], [], {}
        page.on('pageerror', lambda err: errors.append(str(err)))
        page.on('request', lambda r: remote.append(r.url) if r.url.startswith('http') and not r.url.startswith(url) else None)
        page.add_init_script(PROBE)
        page.goto(url)
        at = page.locator
        click = lambda selector: at(selector).click()
        def observe(predicate,arg=None):
            # Playwright wait_for_function uses in-page eval, forbidden by the
            # production CSP. Poll read-only expressions from the test driver.
            limit=time.monotonic()+8.5
            while time.monotonic()<limit:
                if page.evaluate(predicate,arg):
                    return
                page.wait_for_timeout(35)
            raise AssertionError((predicate, page.evaluate('reports'), at('#line').inner_text(), errors))
        def take(name):
            if engine.name == 'chromium':
                page.screenshot(path=OUT/(name+'.png'))
        def feed(button, files):
            with page.expect_file_chooser() as picker:
                click(button)
            picker.value.set_files(files)
        def signal(label, active):
            observe('active => window.output && (active ? measure().rms > .001 : measure().peak < .00001)', arg=active)
            snap = data[label] = page.evaluate('measure()')
            assert snap['peak'] <= 1 and (snap['rms'] > .001 if active else snap['peak'] < .00001)
            print(engine.name, label, {k:snap[k] for k in ('seconds','rate','rms','peak')}, flush=True)
            (OUT/(engine.name+'-signals.json')).write_text(json.dumps(data))
            return snap
        def quiet(label):
            observe('reports.length===4 && reports.every(d=>d.playing===false)')
            earlier = signal(label, False)
            observe('frame => reports.every(r=>r.frame>frame+output.context.sampleRate*.8)',
                                   arg=max(r['frame'] for r in earlier['reports']))
            later = signal(label+'-later', False)
            assert [r['position'] for r in earlier['reports']] == [r['position'] for r in later['reports']]
            assert not any(r['playing'] for r in later['reports'])
        expect(at('html')).to_have_attribute('data-booth','ready',timeout=10000)
        # Hold the first async activation across a real human takeover.
        page.evaluate("""() => {
          const original = AudioWorklet.prototype.addModule
          AudioWorklet.prototype.addModule = async function(...args){
            AudioWorklet.prototype.addModule=original
            await new Promise(resolve=>window.resumeModule=resolve)
            return original.apply(this,args)
          }
        }""")
        click('#A .play')
        observe('!!window.resumeModule')
        click('#override')
        page.evaluate('resumeModule()')
        quiet('activation-cancel')
        play = at('#A .play')
        play.hover()
        page.mouse.down()
        page.keyboard.press('Escape')
        page.mouse.up()
        play.focus()
        page.keyboard.down('Space')
        page.keyboard.press('Escape')
        page.keyboard.up('Space')
        quiet('held-cancel')
        click('button[data-dialog=agent]')
        click('[data-action=proposeB]')
        expect(at('#proposal')).to_contain_text('local scripted')
        expect(at('[data-action=grant]')).to_be_enabled()
        assert not any(page.evaluate('reports.map(d=>d.playing)'))
        click('#close')
        click('#A .play')
        observe('reports[0].playing && reports[0].peak>.01')
        signal('outgoing', True)
        click('#handoff')
        expect(at('#line')).to_contain_text('Handoff complete', timeout=8500)
        expect(at('input[data-param=cross]')).to_have_value('1')
        observe('reports[1].playing && reports[1].peak>.01')
        signal('incoming', True)
        take('booth')
        click('#override')
        quiet('takeover')
        page.keyboard.press('\\')
        # End Event uses the same global stop path, including pending actions.
        click('button[data-view=rave]')
        click('[data-action=append]')
        click('[data-action=eventStart]')
        expect(at('[data-action=eventStop]')).to_be_visible()
        click('#A .play')
        signal('event-running', True)
        click('[data-action=eventStop]')
        quiet('event-stop')
        click('button[data-view=booth]')
        click('#A .play')
        signal('pagehide-running', True)
        page.evaluate("window.dispatchEvent(new PageTransitionEvent('pagehide'))")
        quiet('pagehide-stop')
        page.keyboard.press('\\')
        click('#crateButton')
        # Explicitly exercise a denied native picker even where it is absent.
        page.evaluate("""() => {window.showDirectoryPicker=async()=>{throw new DOMException('No','NotAllowedError')}}""")
        click('#chooseFolder')
        expect(at('#crateMsg')).to_contain_text('denied')
        pulse=fixture()
        files=[dict(pulse, name=f'Test bench - Signal {n:03} [abcdef012345].wav') for n in range(1,13)]
        start=time.monotonic()
        feed('#chooseFiles', files)
        expect(at('#crateMsg')).to_contain_text('12 tracks indexed')
        data['index12Ms']=round(1000*(time.monotonic()-start),2)
        assert len(page.evaluate('reports')) == 4
        expect(at('#recordInfo')).to_contain_text('Not decoded')
        at('#crateQuery').fill('001')
        expect(at('.record-line')).to_have_count(1)
        at('#crateQuery').fill('')
        for i, deck in enumerate('ABCD',1):
            click(f'.record-line[data-pos="{i-1}"]')
            for field,val in [('Bpm',str(127+i)),('Genre','Breaks'),('Key',str(7+i)+'A'),('Cue','0.25'),('Bin','Warm-up')]:
                at('#prep'+field).fill(val)
            click('[data-do=edit]')
            click('[data-do=star]')
            click('[data-do=enqueue]')
            click('[data-do=deck'+deck+']')
            expect(at('#crateMsg')).to_contain_text('Deck '+deck+' ready and paused')
            click('[data-do=plan]')
        take('crate96')
        click('[data-tab=queue]')
        expect(at('.record-line')).to_have_count(4)
        click('[data-tab=set]')
        click('[data-do=down]')
        click('#checkpoint')
        take('planner')
        # Simulate the user cancelling the browser's save. Nothing may be
        # consumed by the request. The host must still be able to export.
        page.evaluate("""() => {window.oldClick=HTMLAnchorElement.prototype.click
          HTMLAnchorElement.prototype.click=function(){window.cancelledDownload=!!this.download}
        }""")
        click('#writeSet')
        assert page.evaluate('window.cancelledDownload')
        page.evaluate('() => {HTMLAnchorElement.prototype.click=window.oldClick}')
        expect(at('.record-line')).to_have_count(4)
        with page.expect_download() as saved:
            click('#writeSet')
        raw=Path(saved.value.path()).read_text()
        assert 'Signal' not in raw and 'Test bench' not in raw and '.wav' not in raw
        receipt=json.loads(raw)
        assert len(receipt['steps'])==4 and receipt['steps'][0]['bpm']==129
        assert receipt['steps'][0]['sha256']==sha256(pulse['buffer']).hexdigest()
        feed('#readCatalog','contracts/crate96-catalog.example.json')
        # Catalog entries are sorted by title, not provider order. Inspect
        # both identities explicitly; a catalog-only song must stay inert.
        expect(at('#recordInfo')).to_contain_text('Catalog only')
        expect(at('#recordInfo')).to_contain_text('fixture2')
        expect(at('#recordInfo .load-bank')).to_have_count(0)
        at('#crateQuery').fill('Signal 001')
        expect(at('#recordInfo')).to_contain_text('Title candidate')
        expect(at('#recordInfo')).to_contain_text('fixture1')
        expect(at('#recordInfo .load-bank')).to_have_count(0)
        for key in ['albums','playlists']:
            click('[data-tab='+key+']')
            expect(at('[data-do=members]')).to_be_visible()
        click('[data-tab=local]')
        click('#crateClose')
        expect(at('#A strong')).to_have_text('Signal 001')
        expect(at('#B strong')).to_have_text('Signal 002')
        expect(at('#A .play')).to_contain_text('Play')
        observe('reports.every(d=>d.token>=1 && !d.playing)')
        click('#handoff')
        expect(at('#line')).to_contain_text('approve')
        click('#A .play')
        observe('reports[0].playing && reports[0].peak>.01')
        signal('local-audio',True)
        page.keyboard.press('Escape')
        quiet('escape')
        click('#crateButton')
        click('[data-tab=played]')
        expect(at('#recordList')).to_contain_text('Signal 001')
        click('#crateClose')
        page.reload()
        expect(at('html')).to_have_attribute('data-booth','ready',timeout=10000)
        click('#crateButton')
        click('[data-tab=set]')
        click('#recover')
        expect(at('#recordInfo')).to_contain_text('Reconnect')
        expect(at('[data-do=deckA]')).to_be_disabled()
        page.set_viewport_size({'width':390,'height':844})
        assert at('#crate96').evaluate('d=>d.scrollWidth<=d.clientWidth+1')
        take('mobile-recovery')
        assert not errors and not remote, (errors,remote)
        print(engine.name, browser.version, 'crate and signal checks passed', flush=True)


if __name__=='__main__':
    with ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory='dist')) as httpd:
        Thread(target=httpd.serve_forever,daemon=True).start()
        try:
            with sync_playwright() as api:
                failures=[]
                for engine in (api.chromium, api.firefox, api.webkit):
                    try:
                        check(engine,f'http://127.0.0.1:{httpd.server_port}/')
                    except Exception as exc:
                        print(engine.name,repr(exc),flush=True)
                        failures.append((engine.name,str(exc)))
                if failures:
                    raise AssertionError(failures)
        finally:
            httpd.shutdown()
