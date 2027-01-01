"""Browser CI with disposable profiles and an in-memory calibration WAV."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from pathlib import Path
from threading import Thread
import json
import time
import math
import struct
import wave

from playwright.sync_api import sync_playwright, expect


def fixture():
    stream = BytesIO()
    with wave.open(stream, 'wb') as wav:
        wav.setparams((1, 2, 16000, 0, 'NONE', 'NONE'))
        wav.writeframes(b''.join(struct.pack('<h', int(6500 * math.sin(i * 0.1)))
                                 for i in range(16000 * 5)))
    return {'name': 'Test pulse.wav', 'mimeType': 'audio/wav', 'buffer': stream.getvalue()}


def exercise(engine, url):
    with engine.launch(headless=True) as browser:
        page = browser.new_page(viewport={'width': 1366, 'height': 900})
        faults, remote = [], []
        page.on('pageerror', lambda e: faults.append(str(e)))
        page.on('request', lambda r: remote.append(r.url) if r.url.startswith('http') and not r.url.startswith(url) else None)
        page.set_default_timeout(8500)
        started=time.monotonic()
        page.on('console', lambda msg: print(engine.name,msg.text,flush=True) if msg.text.startswith('96-phase ') else None)
        page.add_init_script('''new PerformanceObserver(list => {
          for(const p of list.getEntries()) if(/^(controls-ready|crate-worker-ready|demo-ready-[AB]|deck-visible-[AB]|demos-ready|graph-ready|first-playing-report)$/.test(p.name))
            console.info('96-phase '+p.name+' '+Math.round(p.startTime)+'ms')
        }).observe({entryTypes:['mark']})''')
        page.goto(url)
        expect(page.locator('#A strong')).to_have_text('Lab Break', timeout=10000)
        expect(page.locator('#B strong')).to_have_text('Warehouse Dub', timeout=10000)
        expect(page.locator('html')).to_have_attribute('data-booth','ready')
        print(engine.name,'both demos',round(time.monotonic()-started,3),flush=True)
        for width in [390, 768, 1024, 1366]:
            page.set_viewport_size({'width': width, 'height': 844})
            assert page.locator('html').evaluate('el => el.scrollWidth <= el.clientWidth+1'), width
        button = lambda name: page.get_by_role('button', name=name, exact=True)
        button('A Play').click()
        try:
            expect(button('A Pause')).to_be_visible(timeout=12000)
        except AssertionError:
            print(engine.name, page.locator('#line').inner_text(), faults, flush=True)
            raise
        expect(page.locator('#A time')).not_to_have_text('00:00.0')
        previous=page.locator('#A time').inner_text()
        expect(page.locator('#A time')).not_to_have_text(previous)
        print(engine.name,'transport advanced',round(time.monotonic()-started,3),flush=True)
        button('A Loop 4 beats').click()
        expect(button('A Loop 4 beats')).to_have_attribute('aria-pressed', 'true')
        before_mix=time.monotonic()
        button('Mix to B').click()
        print(engine.name,'handoff click',round(time.monotonic()-before_mix,3),flush=True)
        expect(button('Take over')).to_be_enabled()
        button('Take over').click()
        expect(button('Take over')).to_be_disabled()
        expect(button('A Play')).to_be_visible()
        expect(button('B Play')).to_be_visible()
        button('Stop all Esc').click()
        expect(button('A Play')).to_be_visible()
        # Escape must stop the actual transport even while a dialog or a
        # pointer gesture owns focus. A release from before the stop cannot play.
        button('A Play').click()
        expect(button('A Pause')).to_be_visible()
        button('Settings').click()
        page.keyboard.press('Escape')
        expect(page.locator('#modal')).not_to_be_visible()
        expect(button('A Play')).to_be_visible()
        disc = page.locator('#A .disc')
        disc.scroll_into_view_if_needed()
        box = disc.bounding_box()
        assert box
        page.mouse.move(box['x']+box['width']/2,box['y']+box['height']/2)
        page.mouse.down()
        page.keyboard.press('Escape')
        page.mouse.up()
        page.wait_for_timeout(350)
        expect(button('A Play')).to_be_visible()
        # Local manual proposals remain inert until the distinct host click.
        button('Manual plan').click()
        page.locator('#manualExample').click()
        page.locator('#manualPreview').click()
        expect(page.locator('#manualSummary')).to_contain_text('no live agent')
        expect(page.locator('#manualCommit')).to_be_enabled()
        expect(page.locator('#agentLight')).not_to_have_class('on')
        page.locator('#manualText').fill(page.locator('#manualText').input_value()+' ')
        expect(page.locator('#manualCommit')).to_be_disabled()
        page.locator('#manualPreview').click()
        page.locator('#manualCommit').click()
        expect(button('Take over')).to_be_enabled()
        button('Take over').click()
        expect(button('Take over')).to_be_disabled()
        expect(button('A Play')).to_be_visible()
        expect(button('B Play')).to_be_visible()
        button('Stop all Esc').click()
        page.locator('#pick').set_input_files(fixture())
        expect(page.locator('#A strong')).to_have_text('Test pulse', timeout=10000)
        button('MashLab').click()
        button('Load C').click()
        button('Load D').click()
        expect(page.get_by_role('heading', name='C · Lab Break')).to_be_visible()
        page.get_by_role('slider', name='D Pitch').press('ArrowRight')
        button('Booth').click()
        button('Settings').click()
        page.get_by_label('Reduced motion').check()
        page.get_by_label('Left-handed layout').check()
        button('Close').click()
        with page.expect_download() as result:
            page.locator('button[data-dialog=ledger]').click()
            button('Export JSON').click()
        data = json.loads(Path(result.value.path()).read_text())
        assert data['format'] == 'setledger96/1'
        assert any(e.get('status') == 'cancelled' for e in data['events'])
        assert not next(t for t in data['tracks'] if t['name'] == 'Test pulse')['approved']
        assert data['configuration']['mirror']
        # DJ Foundry: inspect and export the original creative profiles.
        button('Close').click()
        page.locator('button[data-dialog=agent]').click()
        expect(page.locator('#dialogBody')).to_contain_text('Mikey More Bounce')
        expect(page.locator('#dialogBody')).to_contain_text('Scripted DJ profile')
        expect(page.locator('[data-action=dj2]')).to_have_count(0)
        with page.expect_download() as profile_result:
            page.locator('[data-action=exportDJ2]').click()
        profile = json.loads(Path(profile_result.value.path()).read_text())
        assert profile['format'] == 'dj96/1' and profile['role'] == 'human'
        assert profile['needs'] == []
        page.locator('[data-action=foundry]').click()
        profile['name'] = 'Fixture resident'
        profile['needs'] = ['microphone']
        page.locator('#importDJ').set_input_files({'name':'profile.json','mimeType':'application/json',
                                                   'buffer':json.dumps(profile).encode()})
        expect(page.locator('#dialogBody')).to_contain_text('Fixture resident')
        page.locator('[data-action=foundry]').click()
        profile['name'] = ' fixture RESIDENT '
        page.locator('#importDJ').set_input_files({'name':'duplicate.json','mimeType':'application/json',
                                                   'buffer':json.dumps(profile).encode()})
        expect(page.locator('#dialogNote')).to_contain_text('unique name')
        button('Close').click()
        button('Battle96').click()
        page.locator('#kind').select_option('Cooperative B2B')
        page.locator('#sideProfileA').select_option('human')
        page.locator('#sideProfileB').select_option('human')
        page.locator('[data-action=battleStart]').click()
        expect(page.locator('#timer')).to_contain_text('Host')
        expect(page.locator('[data-action=vote0]')).to_have_count(0)
        button('Take over').click()
        expect(page.locator('#timer')).to_contain_text('interrupted')
        expect(page.locator('[data-action=vote0]')).to_have_count(0)
        page.locator('[data-action=finish]').click()
        button('Booth').click()
        # Dedicated stage selector works even in engines without actual XR.
        button('Venue').click()
        for venue, name in [('warehouse',"Warehouse '96"),('reactor','Underground Reactor'),
                            ('rooftop','Neon Rooftop'),('home','Infinite Home Rave Chamber'),
                            ('festival','Outdoor Festival')]:
            if page.locator('#warehouse').is_visible():
                page.locator('#venuePreset').select_option(venue)
                expect(page.locator('#venueTitle')).to_have_text(name)
            else:
                expect(page.locator('#roomInfo')).to_contain_text('unavailable')
        button('Booth').click()
        button('Stop all Esc').click()
        # Read-only source-shaped metadata is reviewed in a separate page.
        page.goto(url+'src/review/index.html')
        expect(page.locator('#example')).to_be_enabled()
        page.locator('#example').click()
        page.locator('#review').click()
        expect(page.locator('#output')).to_contain_text('PROPOSED_LOCAL_SCHEMA_FIXTURE')
        page.locator('#source').select_option(label='AgentEar synthetic')
        page.locator('#example').click()
        page.locator('#review').click()
        expect(page.locator('#output')).to_contain_text('SYNTHETIC_SHAPE_ONLY')
        page.locator('#text').fill(page.locator('#text').input_value()+' ')
        page.locator('#review').click()
        expect(page.locator('#status')).to_contain_text('Refused')
        # HomeBass doorway lab is a local, inert portable fixture only.
        page.get_by_role('link', name='HomeBass doorway lab (fixture)').click()
        expect(page.locator('#example')).to_be_enabled()
        page.locator('#role').select_option('external-agent-advisory')
        page.locator('#intent').select_option('local-rehearsal')
        page.locator('#example').click()
        page.locator('#review').click()
        expect(page.locator('#output')).to_contain_text('REVIEW_ONLY')
        expect(page.locator('#output')).to_contain_text('"authority": "NONE"')
        expect(page.locator('#output')).to_contain_text('"sessionCreated": false')
        exact = page.locator('#text').input_value()
        with page.expect_download() as handoff:
            page.locator('#export').click()
        assert Path(handoff.value.path()).read_text(encoding='utf-8') == exact
        expect(page.locator('#export')).to_be_disabled()
        # A changed input cannot inherit a prior review.
        page.locator('#review').click()
        forged = json.loads(exact)
        forged['authority'] = 'grant'
        page.locator('#text').fill(json.dumps(forged))
        expect(page.locator('#export')).to_be_disabled()
        page.locator('#review').click()
        expect(page.locator('#status')).to_contain_text('Refused')
        expect(page.locator('#output')).to_be_empty()
        page.locator('#file').set_input_files({'name':'fixture.json','mimeType':'application/json','buffer':exact.encode()})
        expect(page.locator('#text')).to_have_value(exact)
        page.locator('#review').click()
        expect(page.locator('#output')).to_contain_text('REVIEW_ONLY')
        page.locator('#clear').click()
        expect(page.locator('#export')).to_be_disabled()
        assert not faults, faults
        assert not remote, remote
        print(engine.name, browser.version, 'passed', flush=True)


if __name__ == '__main__':
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(SimpleHTTPRequestHandler, directory='dist')) as httpd:
        Thread(target=httpd.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as api:
                failures = []
                for browser in (api.chromium, api.firefox, api.webkit):
                    try:
                        exercise(browser, f'http://127.0.0.1:{httpd.server_port}/')
                    except Exception as error:
                        failures.append((browser.name, str(error)))
                if failures:
                    raise AssertionError(failures)
        finally:
            httpd.shutdown()
