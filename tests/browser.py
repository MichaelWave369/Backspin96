"""Browser CI with disposable profiles and an in-memory calibration WAV."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from pathlib import Path
from threading import Thread
import json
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
        page.goto(url)
        expect(page.locator('#A strong')).to_have_text('Lab Break', timeout=10000)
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
        button('A Loop 4 beats').click()
        expect(button('A Loop 4 beats')).to_have_attribute('aria-pressed', 'true')
        button('Mix to B').click()
        expect(button('Take over')).to_be_enabled()
        button('Take over').click()
        expect(button('Take over')).to_be_disabled()
        button('Stop all Esc').click()
        expect(button('A Play')).to_be_visible()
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
