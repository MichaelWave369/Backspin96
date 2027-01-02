"""R02 isolated real-browser visual preview only; all footage is original silent test cards."""
from browser import partial, SimpleHTTPRequestHandler, ThreadingHTTPServer, Thread, Path, sync_playwright, expect, json, time
import struct
import zlib

def png(width=32,height=18,color=(220,40,30)):
    def chunk(kind,data):
        return struct.pack('>I',len(data))+kind+data+struct.pack('>I',zlib.crc32(kind+data)&0xffffffff)
    rows=(b'\0'+bytes(color)*width)*height
    return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',width,height,8,2,0,0,0))+chunk(b'IDAT',zlib.compress(rows))+chunk(b'IEND',b'')

def visual(engine,url):
    with engine.launch() as browser:
        p=browser.new_page(viewport={'width':1280,'height':900},reduced_motion='reduce',has_touch=True)
        p.set_default_timeout(16000)
        faults=[];remote=[];groups=[]
        p.on('pageerror',lambda e:faults.append(str(e)))
        p.on('request',lambda r:remote.append(r.url) if r.url.startswith('http') and not r.url.startswith(url) else None)
        p.add_init_script("""(()=>{const create=URL.createObjectURL.bind(URL),revoke=URL.revokeObjectURL.bind(URL);window.visualUrls=new Map();window.visualRevoked=[];URL.createObjectURL=f=>{const u=create(f);if(f.type.startsWith('video/')||f.type.startsWith('image/'))visualUrls.set(u,f.type);return u};URL.revokeObjectURL=u=>{if(visualUrls.delete(u))visualRevoked.push(u);revoke(u)}})()""")
        p.goto(url)
        q=p.locator
        expect(q('html')).to_have_attribute('data-booth','ready')
        expect(q('#cinemaDeck')).to_be_hidden()
        assert p.evaluate('visualUrls.size')==0
        audio_before=q('#audioState').inner_text()
        q('#cinemaToggle').focus();p.keyboard.press('Enter')
        expect(q('#cinemaDeck')).to_be_visible()
        def deck(id):return q('[data-visual-deck="'+id+'"]')
        def choose(id,payload):
            with p.expect_file_chooser() as info:deck(id).locator('[data-visual=pick]').click()
            info.value.set_files(payload)
        def state(id,value):expect(deck(id)).to_have_attribute('data-state',value)
        def pixel():return p.evaluate("Array.from(document.querySelector('#cinemaDeck canvas').getContext('2d').getImageData(480,270,1,1).data)")
        def group(name):groups.append(name);print(engine.name,name,'passed',flush=True)
        choose('VA',{'name':'private-name-not-exported.png','mimeType':'image/png','buffer':png()})
        state('VA','READY')
        expect(deck('VA').locator('[data-visual-meta]')).to_contain_text('32 × 18')
        deck('VA').locator('[data-visual=program]').click()
        assert pixel()==[220,40,30,255],pixel()
        choose('VB',{'name':'synthetic-green.png','mimeType':'image/png','buffer':png(color=(20,210,70))})
        state('VB','READY');deck('VB').locator('[data-visual=program]').click()
        assert pixel()==[20,210,70,255],pixel()
        assert p.evaluate('visualUrls.size')==2
        assert 'private-name-not-exported' not in q('#cinemaDeck').inner_text()
        group('opt-in, both still decodes, exact program pixels and opaque source labels')
        # R03: original stills permit exact compositing checks on every engine.
        audio_cross=q('input[data-param=cross]')
        initial_cross=audio_cross.input_value()
        def set_range(locator,value,event='input'):
            locator.evaluate("(el,[v,event])=>{el.value=String(v);el.dispatchEvent(new Event(event,{bubbles:true}))}",[value,event])
        assert not q('#cinemaLink').is_checked()
        deck('VA').locator('[data-visual=program]').click()
        q('#cinemaCross').focus();p.keyboard.press('ArrowRight')
        expect(q('#cinemaCross')).to_have_value('-0.99')
        set_range(q('#cinemaCross'),0)
        blend=pixel();assert all(abs(a-b)<=1 for a,b in zip(blend,[120,125,50,255])),blend
        q('#cinemaEffect').select_option('warm')
        warm=pixel();assert warm[0]>blend[0] and warm[1]<blend[1] and warm[2]<blend[2],warm
        q('#cinemaEffect').select_option('cool');cool=pixel();assert cool[0]<blend[0] and cool[1]>blend[1] and cool[2]>blend[2],cool
        q('#cinemaEffect').select_option('neutral');assert pixel()==blend
        if engine.name=='chromium':
            deck('VA').locator('[data-visual=program]').tap()
        else:deck('VA').locator('[data-visual=program]').click()
        assert pixel()==[220,40,30,255]
        q('#cinemaFadeMs').select_option('1000')
        q('[data-cinema-fade=VB]').click()
        p.wait_for_function("()=>{const v=+document.querySelector('#cinemaCross').value;return v>-.8&&v<.8}")
        expect(q('#cinemaCross')).to_have_value('1');assert pixel()==[20,210,70,255]
        assert audio_cross.input_value()==initial_cross and q('#audioState').inner_text()==audio_before
        set_range(audio_cross,-1);assert pixel()==[20,210,70,255]
        q('#cinemaLink').check();assert pixel()==[220,40,30,255]
        q('#mixHamster').click();expect(audio_cross).to_have_value('1');assert pixel()==[220,40,30,255]
        set_range(audio_cross,-1);expect(q('#cinemaCross')).to_have_value('1');assert pixel()==[20,210,70,255]
        q('#cinemaLink').uncheck();q('#mixHamster').click()
        set_range(audio_cross,float(initial_cross));assert pixel()==[20,210,70,255]
        assert q('#audioState').inner_text()==audio_before
        group('R03 keyboard, real compositing/tints, bounded fade, explicit logical hamster link, visual-only')

        choose('VA',{'name':'bad.svg','mimeType':'image/svg+xml','buffer':b'<svg/>'})
        state('VA','TYPE_UNSUPPORTED');assert p.evaluate('visualUrls.size')==1
        choose('VA',{'name':'oversize.png','mimeType':'image/png','buffer':b'x'*(8*1024*1024+1)})
        state('VA','SIZE_REFUSED');assert p.evaluate('visualUrls.size')==1
        choose('VA',{'name':'bad.png','mimeType':'image/png','buffer':b'bad'})
        state('VA','FORMAT_REFUSED');assert p.evaluate('visualUrls.size')==1
        # Header dimensions pass policy, invalid PNG bit depth with correct CRC fails actual decoder.
        b=bytearray(png());b[24]=0;b[29:33]=struct.pack('>I',zlib.crc32(b[12:29])&0xffffffff)
        choose('VA',{'name':'broken.png','mimeType':'image/png','buffer':bytes(b)})
        state('VA','DECODE_ERROR')
        group('type, size, header and true decoder error refusals')
        with p.expect_file_chooser():deck('VA').locator('[data-visual=pick]').click()
        state('VA','PICKING');deck('VA').locator('input[type=file]').dispatch_event('cancel')
        state('VA','CANCELLED')
        group('explicit picker cancel')
        # Only the tiny tracked original silent MP4 fixture. The local WebM
        # observation is separate; *.webm is intentionally ignored by the repo.
        support=p.evaluate("""()=>Object.fromEntries(['video/mp4','video/webm'].map(t=>[t,document.createElement('video').canPlayType(t)]))""")
        card={'name':'card.mp4','mimeType':'video/mp4','buffer':Path('tests/fixtures/cinema/card.mp4').read_bytes()}
        choose('VA',card)
        p.wait_for_function("""()=>['READY','DECODE_ERROR','CODEC_UNSUPPORTED','TIMEOUT','LIMIT_REFUSED'].includes(document.querySelector('[data-visual-deck=VA]').dataset.state)""")
        result=deck('VA').get_attribute('data-state')
        if result=='CODEC_UNSUPPORTED':
            actual='HELD_MP4_CODEC_UNSUPPORTED'
            print(engine.name,actual,support,flush=True)
            assert deck('VA').locator('video').count()==0
            assert p.evaluate('visualUrls.size')==1
        else:
            assert result=='READY',(engine.name,support,result)
            actual='PASS_MP4_DECODE_PLAY_PROGRAM'
            video=deck('VA').locator('video')
            assert video.evaluate('v=>v.muted&&v.defaultMuted&&v.volume===0&&v.paused&&v.videoWidth===160&&v.videoHeight===90&&v.readyState>=2')
            deck('VA').locator('[data-visual=program]').click()
            deck('VA').locator('[data-visual=play]').click()
            state('VA','PLAYING')
            p.wait_for_function("""()=>{const v=document.querySelector('[data-visual-deck=VA] video'),c=document.querySelector('#cinemaDeck canvas').getContext('2d').getImageData(630,150,1,1).data;return v.currentTime>1&&c[1]>150&&c[0]<90&&c[2]<150}""")
            deck('VA').locator('[data-visual=pause]').click();state('VA','PAUSED')
            assert video.evaluate('v=>v.paused&&v.muted&&v.volume===0')
            assert pixel()[3]==255 and pixel()[:3]!=[11,13,16]
            group('actual video metadata, advancing decoded program pixels and muted play/pause')
            def seek_to(t):
                set_range(deck('VA').locator('[data-seek]'),t,'change')
                p.wait_for_function("""t=>{const d=document.querySelector('[data-visual-deck=VA]'),v=d.querySelector('video');return !v.seeking&&Math.abs(v.currentTime-t)<.16&&d.querySelector('[data-time]').textContent.includes('Readback')}""",arg=t)
            seek_to(.4)
            deck('VA').locator('[data-transport=cue]').click()
            deck('VA').locator('[data-transport=in]').click()
            seek_to(1.25);deck('VA').locator('[data-transport=out]').click()
            deck('VA').locator('[data-transport=recall]').click()
            p.wait_for_function("()=>{const v=document.querySelector('[data-visual-deck=VA] video');return !v.seeking&&Math.abs(v.currentTime-.4)<.16}")
            deck('VA').locator('[data-transport=loop]').click()
            expect(deck('VA').locator('[data-transport=loop]')).to_have_attribute('aria-pressed','true')
            deck('VA').locator('[data-visual=play]').click();state('VA','PLAYING')
            p.wait_for_function("()=>document.querySelector('[data-visual-deck=VA] video').currentTime>1.05")
            p.wait_for_function("()=>{const v=document.querySelector('[data-visual-deck=VA] video');return !v.paused&&v.currentTime>=.38&&v.currentTime<.8}")
            deck('VA').locator('[data-visual=pause]').click();state('VA','PAUSED')
            assert video.evaluate('v=>v.paused&&v.muted&&v.volume===0')
            deck('VA').locator('[data-transport=loop]').click()
            expect(deck('VA').locator('[data-transport=loop]')).to_have_attribute('aria-pressed','false')
            group('R03 actual seek readback, cue recall, bounded loop wrap and muted video')

            choose('VB',card);state('VB','READY')
            deck('VA').locator('[data-visual=play]').click();state('VA','PLAYING')
            deck('VB').locator('[data-visual=play]').click();state('VB','PLAYING');state('VA','PAUSED')
            assert video.evaluate('v=>v.paused')
            deck('VB').locator('[data-visual=pause]').click();state('VB','PAUSED')
            group('both visual decks decode video; new preview pauses the other')
        if not support['video/webm']:
            choose('VB',{'name':'unsupported.webm','mimeType':'video/webm','buffer':b'x'})
            state('VB','CODEC_UNSUPPORTED')
        else:
            choose('VB',{'name':'invalid.mp4','mimeType':'video/mp4','buffer':b'not a video'})
            p.wait_for_function("""()=>['CODEC_UNSUPPORTED','DECODE_ERROR'].includes(document.querySelector('[data-visual-deck=VB]').dataset.state)""")
        group('unsupported codec/invalid container refusal')
        # Exercise the visibility handler deterministically in the headless browser.
        # The existing decoded media must be released; visibility restoration only
        # restores fresh picker controls, never sources or playback.
        choose('VA',{'name':'synthetic.png','mimeType':'image/png','buffer':png()});state('VA','READY')
        choose('VB',{'name':'synthetic.png','mimeType':'image/png','buffer':png(color=(20,210,70))});state('VB','READY')
        deck('VA').locator('[data-visual=program]').click()
        visibility_audio=q('#audioState').inner_text()
        q('#cinemaFadeMs').select_option('5000')
        q('[data-cinema-fade=VB]').click()
        p.wait_for_function("()=>+document.querySelector('#cinemaCross').value>-.99")

        p.evaluate("()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'))}")
        state('VA','RELEASED');state('VB','RELEASED')
        assert p.evaluate('visualUrls.size')==0
        assert q('#cinemaDeck video,#cinemaDeck img').count()==0
        assert deck('VA').locator('[data-visual=pick]').is_disabled()
        assert deck('VB').locator('[data-visual=pick]').is_disabled()
        restored=p.evaluate("""()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));return ['VA','VB'].map(id=>document.querySelector('[data-visual-deck='+id+'] [data-visual=pick]').disabled)}""")
        assert restored==[False,False],restored
        assert p.evaluate('visualUrls.size')==0
        assert q('#cinemaDeck video,#cinemaDeck img').count()==0 and pixel()==[11,13,16,255]
        assert not q('#cinemaLink').is_checked()
        assert q('#cinemaCross').is_disabled()
        p.wait_for_timeout(100)
        assert pixel()==[11,13,16,255] and p.evaluate('visualUrls.size')==0

        assert q('#audioState').inner_text()==visibility_audio
        choose('VA',{'name':'synthetic.png','mimeType':'image/png','buffer':png()});state('VA','READY')
        assert p.evaluate('visualUrls.size')==1
        group('hidden releases, visible fresh picker restoration, no media resurrection or audio change')
        q('#stop').click();state('VA','RELEASED');state('VB','RELEASED')
        assert p.evaluate('visualUrls.size')==0
        assert q('#cinemaDeck video').count()==0 and q('#cinemaDeck img').count()==0
        assert pixel()==[11,13,16,255]
        with p.expect_file_chooser() as info:deck('VA').locator('[data-visual=pick]').click()
        stale=info.value
        p.keyboard.press('Escape');state('VA','RELEASED')
        try:stale.set_files({'name':'late.png','mimeType':'image/png','buffer':png()})
        except Exception:pass
        assert p.evaluate('visualUrls.size')==0
        state('VA','RELEASED')
        group('hard stop/Esc, stale picker and object URL cleanup')
        choose('VA',{'name':'synthetic.png','mimeType':'image/png','buffer':png()});state('VA','READY')
        q('button[data-dialog=settings]').click();q('[data-action=userguest]').click();q('#close').click()
        expect(q('#cinemaDeck')).to_be_hidden();expect(q('#cinemaToggle')).to_be_disabled()
        assert p.evaluate('visualUrls.size')==0
        # A synthetic click/input on hidden guest controls is still inert.
        p.evaluate("""()=>{const f=document.querySelector('#cinemaCross');f.value='0';f.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-cinema-fade=VB]').dispatchEvent(new MouseEvent('click',{bubbles:true}));document.querySelector('[data-visual-deck=VA] [data-visual=pick]').dispatchEvent(new MouseEvent('click',{bubbles:true}))}""")
        assert q('#cinemaDeck video,#cinemaDeck img,#cinemaDeck input[type=file]').count()==0
        assert p.evaluate('visualUrls.size')==0 and pixel()==[11,13,16,255]
        q('#override').click();expect(q('#cinemaToggle')).to_be_enabled()
        assert q('#audioState').inner_text()==audio_before
        group('guest refusal, role revocation and unchanged audio enable state')
        p.set_viewport_size({'width':390,'height':844});q('#cinemaToggle').click()
        assert p.evaluate("document.querySelector('#cinemaDeck').scrollWidth<=document.querySelector('#cinemaDeck').clientWidth+1")
        assert all(b['height']>=44 for b in q('#cinemaDeck button').evaluate_all('bs=>bs.map(b=>({height:b.getBoundingClientRect().height}))'))
        choose('VA',{'name':'synthetic.png','mimeType':'image/png','buffer':png()});state('VA','READY')
        q('#cinemaToggle').click();expect(q('#cinemaDeck')).to_be_hidden()
        assert p.evaluate('visualUrls.size')==0
        group('mobile layout, reduced-motion and opt-out cleanup')
        assert not faults and not remote,(faults,remote)
        out=Path('evidence');out.mkdir(exist_ok=True)
        (out/(engine.name+'-cinema-r02.json')).write_text(json.dumps({'groups':groups,'containers':support,'videoDisposition':actual},indent=2))
        if engine.name=='chromium':
            q('#cinemaToggle').click()
            choose('VA',{'name':'synthetic.png','mimeType':'image/png','buffer':png()});state('VA','READY')
            deck('VA').locator('[data-visual=program]').click()
            q('#cinemaDeck').screenshot(path=out/'cinema-r02.png')
        print(engine.name,browser.version,'R02 visual checks',actual,flush=True)
        return actual

if __name__=='__main__':
    with ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory='dist')) as httpd:
        Thread(target=httpd.serve_forever,daemon=True).start()
        try:
            with sync_playwright() as api:
                failures=[];results=[]
                for engine in (api.chromium,api.firefox,api.webkit):
                    try:results.append(visual(engine,f'http://127.0.0.1:{httpd.server_port}/'))
                    except Exception as exc:print(engine.name,repr(exc),flush=True);failures.append((engine.name,str(exc)))
                if failures:raise AssertionError(failures)
                assert 'PASS_MP4_DECODE_PLAY_PROGRAM' in results,'No hosted engine actually decoded and played the test card'
        finally:httpd.shutdown()
