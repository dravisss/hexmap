#!/usr/bin/env python3
"""Exercise landing -> editor -> confirmed room on an isolated local service."""
from pathlib import Path
import json
import os
import shutil
import socket
import subprocess
import tempfile
import time
import urllib.request
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'.runtime'/'landing'
NODE=os.environ.get('HEXMAP_NODE') or next((str(p) for p in [Path.home()/'.nvm/versions/node/v24.19.0/bin/node',Path('/opt/homebrew/bin/node')] if p.exists()),shutil.which('node'))
CHROME=next((str(p) for p in [Path('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'),Path('/usr/bin/chromium')] if p.exists()),None)


def main():
    OUT.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='hexmap-landing-qa-') as temp:
        with socket.socket() as sock:
            sock.bind(('127.0.0.1',0));port=sock.getsockname()[1]
        base=f'http://127.0.0.1:{port}'
        process=subprocess.Popen([NODE,'tests/collaboration/browser-fixture.mjs',str(Path(temp)/'qa.sqlite'),str(port),'public'],cwd=ROOT,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
        report={'origin':'isolated local fixture','checks':{},'landing_errors':[]}
        try:
            for _ in range(100):
                if process.poll() is not None:raise RuntimeError(process.stderr.read())
                try:
                    with urllib.request.urlopen(base,timeout=.3):break
                except Exception:time.sleep(.1)
            with sync_playwright() as pw:
                browser=pw.chromium.launch(headless=True,executable_path=CHROME)
                page=browser.new_page(viewport={'width':1440,'height':1000})
                page.set_default_timeout(8000)
                def error(message):
                    if message.type=='error' and page.url.split('?')[0].rstrip('/')==base:report['landing_errors'].append(message.text)
                page.on('console',error)
                page.goto(base+'/?qa',wait_until='load')
                page.wait_for_selector('[data-demo-root][data-ready=true]')
                assert page.get_attribute('html','data-service')=='hosted'
                assert page.locator('[data-map-svg] .hex-unit').count()==12
                page.locator('[data-mode="3d"]').click()
                page.wait_for_function('HexMapLanding.getState().mode==="3d"')
                assert page.evaluate('parseFloat(getComputedStyle(document.querySelector(".hex-title")).fontSize)>0')
                page.screenshot(path=str(OUT/'hosted-3d.png'))
                page.locator('[data-mode="2d"]').click()
                report['checks']['landing_with_strict_csp']=True
                with page.expect_download() as item:page.locator('[data-source-download]').click()
                assert item.value.suggested_filename=='hexmap-source.zip'
                report['checks']['hosted_source_download']=True
                page.locator('[data-action=share]').click()
                page.wait_for_url('**/app?landing=*')
                page.wait_for_selector('#modal[open]')
                assert page.evaluate('HexMapStudio.getMap().hexagons.length')==12
                page.locator('#modal #hx-name').fill('Pessoa de teste da landing')
                report['checks']['handoff_to_room_identity']=True
                assert 'cópia' in page.locator('#hx-access-notice').inner_text().lower()
                assert page.input_value('#hx-access')=='reader'
                assert not page.locator('#invite-link').count()
                report['checks']['explicit_copy_confirmation']=True
                page.select_option('#hx-access','editor')
                page.click('#modal [data-hx=invite]')
                page.wait_for_selector('#invite-link',state='attached')
                invite=page.input_value('#invite-link')
                assert invite.startswith(base+'/entrar#invite=')
                assert page.locator('#recovery-key').text_content()
                with page.expect_download(): page.click('[data-hx=savekey]')
                page.click('[data-hx=done]')
                page.wait_for_url('**/salas/*')
                page.wait_for_selector('#map-svg [data-entity="hex"][data-id="ideia-0-0"]')
                assert page.evaluate('HexMapStudio.getMap().hexagons.length')==12
                page.keyboard.press('Escape')
                page.screenshot(path=str(OUT/'hosted-room-created.png'))
                report['checks']['confirmed_room_keeps_demo_content']=True
                guest=browser.new_page()
                guest.goto(invite)
                guest.fill('#hx-name','Outra pessoa')
                guest.click('[data-hx=enter]')
                guest.wait_for_url('**/salas/*')
                for tab in (page,guest):
                    tab.wait_for_selector('.privacy-status:has-text("2 pessoas no app")')
                page.click('.participant-stack')
                page.wait_for_selector('.participant-row .is-online')
                assert page.locator('.participant-row .is-online').count()==2
                guest_state=guest.context.storage_state()
                guest.close()
                page.wait_for_selector('.participant-row .presence:not(.is-online)')
                page.keyboard.press('Escape')
                guest=browser.new_page(storage_state=guest_state)
                guest.goto(page.url)
                guest.wait_for_selector('.privacy-status:has-text("2 pessoas no app")')
                report['checks']['idle_presence_and_rejoin']=True
                for tab in (page,guest):
                    tab.evaluate("HexMapStudio.selectHexagon('ideia-0-0')")
                    tab.click('[data-action=edit-content]')
                    if tab==page:tab.wait_for_selector('#content-title')
                warning='Este elemento está em edição por outra pessoa.'
                guest.locator('#toasts .toast').filter(has_text=warning).first.wait_for()
                assert guest.locator('body').inner_text().count(warning)==1
                report['checks']['single_edit_warning']=True
                browser.close()
            assert not report['landing_errors'],report['landing_errors']
        finally:
            process.terminate()
            try:process.wait(timeout=8)
            except subprocess.TimeoutExpired:process.kill();process.wait()
            (OUT/'hosted-report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
            print(json.dumps(report,ensure_ascii=False,indent=2))

if __name__=='__main__':main()
