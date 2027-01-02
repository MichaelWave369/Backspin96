"""R04 sampled timing on the built booth, exclusively built-in synthetic audio and stills."""
from browser import partial, SimpleHTTPRequestHandler, ThreadingHTTPServer, Thread, Path, sync_playwright, expect, json, time
from cinema_acceptance import png
from acceptance import PROBE
import re

# Observe command counts, never read track identifiers or PCM from ports.
PORT_PROBE = """
window.visualTimingAudioWrites=0
window.AudioWorkletNode=class extends AudioWorkletNode{
 constructor(...args){
  super(...args)
  const post=this.port.postMessage.bind(this.port)
  this.port.postMessage=(...a)=>{visualTimingAudioWrites++;return post(...a)}
 }
}
"""
HOLD={'STALE_REPORT','CLOCK_DRIFT','CLOCK_REGRESSION','SOURCE_DISCONTINUITY','PRESENTATION_STALL','LATE_OR_DRIFT_HELD','SOURCE_EDGE_HELD','AUDIO_CLOCK_NOT_RUNNING','WAIT_PLAYING_REPORT','CLOCK_UNAVAILABLE','GRID_UNRELIABLE','SETTLING','NO_BOUNDED_TARGET','PROPOSAL_EXPIRED','ARM_REFUSED','WAIT_STABLE_REPORTS','SCOPE_OR_GRID_CHANGED','VISUAL_TARGET_CHANGED','FRAME_HELD'}

def timing(engine,url):
    with engine.launch() as browser:
        p=browser.new_page(viewport={'width':1280,'height':900},reduced_motion='reduce')
        p.set_default_timeout(9000);faults=[];remote=[];results=[]
        p.on('pageerror',lambda e:faults.append(str(e)))
        p.on('request',lambda r:remote.append(r.url) if r.url.startswith('http') and not r.url.startswith(url) else None)
        p.add_init_script(PROBE+PORT_PROBE);p.goto(url)
        q=p.locator
        expect(q('html')).to_have_attribute('data-booth','ready',timeout=10000)
        q('#cinemaToggle').click()
        def deck(id):return q('[data-visual-deck="'+id+'"]')
        def choose(id,color):
            with p.expect_file_chooser() as info:deck(id).locator('[data-visual=pick]').click()
            info.value.set_files({'name':'synthetic.png','mimeType':'image/png','buffer':png(color=color)})
            expect(deck(id)).to_have_attribute('data-state','READY')
        def pixel():return p.evaluate("Array.from(document.querySelector('#cinemaDeck canvas').getContext('2d').getImageData(480,270,1,1).data)")
        def status():return q('#cinemaTiming').get_attribute('data-status')
        def detail():return q('#cinemaTimingDetail').inner_text()
        def wait(fn,seconds=8):
            until=time.monotonic()+seconds
            while time.monotonic()<until:
                if fn():return True
                p.wait_for_timeout(25)
            return False
        def select(id,mode):
            q('#cinemaTimingTarget').select_option(id);q('#cinemaTimingMode').select_option(mode)
        red=[220,40,30,255];green=[20,210,70,255]
        choose('VA',tuple(red[:3]));choose('VB',tuple(green[:3]))
        deck('VA').locator('[data-visual=program]').click();select('VB','beat')
        assert q('#cinemaTimingPropose').is_disabled() and pixel()==red
        # Built-in 20s source only: store an existing owner cue at six seconds.
        audio_seek=q('#A input[data-param=seek]')
        def seek(fraction):
            audio_seek.evaluate("(el,v)=>{el.value=String(v);el.dispatchEvent(new Event('input',{bubbles:true}))}",fraction)
        seek(.3);q('#A [data-op=cue1]').click()
        expect(q('#A [data-op=cue1]')).to_have_attribute('aria-pressed','true')
        seek(0);q('#A .play').click();expect(q('#A .play')).to_have_attribute('aria-label','A Pause')
        assert wait(lambda:p.evaluate('reports[0]?.playing===true'))
        def prepare(id,mode):
            select(id,mode)
            if not wait(lambda:q('#cinemaTimingPropose').is_enabled(),6):
                assert status() in HOLD,status()
                return False
            q('#cinemaTimingPropose').click()
            if status()!='PROPOSAL_READY':
                assert status() in HOLD,status()
                return False
            return True
        def once(id,mode,expected,skip=False):
            before=pixel();writes=p.evaluate('visualTimingAudioWrites')
            if not prepare(id,mode):
                assert pixel()==before
                results.append({'mode':mode,'status':'HELD_'+status(),'detail':detail()});return False
            assert pixel()==before
            if mode=='cue':q('#cinemaTimingArm').focus();p.keyboard.press('Enter')
            else:q('#cinemaTimingArm').click()
            if status()=='ARMED':
                if skip:p.evaluate("()=>{const until=performance.now()+45;while(performance.now()<until){}}")
                assert wait(lambda:status() not in ['ARMED','PROPOSAL_READY','DUE_OBSERVED'],9),status()
            result=status();description=detail()
            assert p.evaluate('visualTimingAudioWrites')==writes,'Timing controls sent an audio command'
            assert p.evaluate('reports[0]?.playing===true')
            results.append({'mode':mode,'status':result,'detail':description})
            if result=='APPLIED_OBSERVED':
                assert pixel()==expected
                deviation=int(re.search(r'presentation deviation (\d+) us',description).group(1))
                gap=int(re.search(r'maximum tick gap (\d+) us',description).group(1))
                assert 0<=deviation<=80000
                if skip:assert gap>=30000,description
                assert 'canvas submission deviation range' in description and 'observation bracket' in description
                return True
            if result=='APPLIED_LATE_UNQUALIFIED':assert pixel()==expected
            else:
                assert result in HOLD,result
                assert pixel()==before
            return False
        beat=once('VB','beat',green)
        # Explicit immediate hard cut provides a known start even if an engine
        # held timing due to a measured limitation; this is not a timing pass.
        deck('VB').locator('[data-visual=program]').click()
        bar=once('VA','bar',red,True)
        deck('VA').locator('[data-visual=program]').click()
        cue=once('VB','cue',green)
        deck('VA').locator('[data-visual=program]').click()
        stall=False
        if prepare('VB','beat'):
            q('#cinemaTimingArm').click()
            if status()=='ARMED':
                p.evaluate("()=>{const until=performance.now()+180;while(performance.now()<until){}}")
                assert wait(lambda:status()=='PRESENTATION_STALL',3),status()
                assert pixel()==red;stall=True
                results.append({'mode':'long-stall','status':status(),'detail':detail()})
        if prepare('VB','beat'):
            q('#cinemaTimingArm').dispatch_event('click')
            assert status()=='STALE_ARM_GESTURE' and pixel()==red
        if prepare('VB','beat'):
            q('#cinemaTimingCancel').click();assert status()=='CANCELLED' and pixel()==red
        if prepare('VB','beat'):
            q('#cinemaTimingArm').click()
            if status()=='ARMED':
                q('#A .play').click()
                assert wait(lambda:q('#cinemaTimingCancel').is_disabled(),3)
                assert status() in ['WAIT_PLAYING_REPORT','SCOPE_OR_GRID_CHANGED','STALE_REPORT','CLOCK_DRIFT','SOURCE_DISCONTINUITY','PRESENTATION_STALL'],status()
                assert pixel()==red
                results.append({'mode':'pause','status':status(),'detail':detail()})
        q('#stop').click();assert pixel()==[11,13,16,255]
        assert q('#cinemaTimingArm').is_disabled() and q('#cinemaTimingCancel').is_disabled()
        assert not faults and not remote,(faults,remote)
        receipt={'engine':engine.name,'version':browser.version,'beat':beat,'bar':bar,'cue':cue,'stall':stall,'observations':results}
        out=Path('evidence');out.mkdir(exist_ok=True)
        (out/(engine.name+'-cinema-r04.json')).write_text(json.dumps(receipt,indent=2))
        print(engine.name,receipt,flush=True)
        return receipt

if __name__=='__main__':
    with ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory='dist')) as httpd:
        Thread(target=httpd.serve_forever,daemon=True).start()
        try:
            with sync_playwright() as api:
                results=[];failures=[]
                for engine in (api.chromium,api.firefox,api.webkit):
                    try:results.append(timing(engine,f'http://127.0.0.1:{httpd.server_port}/'))
                    except Exception as exc:print(engine.name,repr(exc),flush=True);failures.append((engine.name,str(exc)))
                if failures:raise AssertionError(failures)
                assert any(all(r[k] for k in ('beat','bar','cue','stall')) for r in results),'No engine qualified all real synthetic timing cases'
        finally:httpd.shutdown()
