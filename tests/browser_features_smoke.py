"""Full UI smoke test for roof image, obstructions and energy. PVGIS is mocked ONLY
at the external HTTP boundary; actual Vite, React, Express and FastAPI are used.
Install Playwright and Pillow; CHROMIUM_PATH is optional, see README.
"""
import json, os, socket, subprocess, tempfile, signal
from pathlib import Path
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright, expect
from browser_boundary_smoke import ROOT, ports, wait_url, start, fill, canvas_click, drag

def run():
    for port in ports:
        with socket.socket() as s:
            s.setsockopt(socket.SOL_SOCKET,socket.SO_REUSEADDR,1)
            s.bind(('127.0.0.1',port))
    processes=[]
    with tempfile.TemporaryDirectory() as td, tempfile.TemporaryFile(mode='w+b') as logs:
        try:
            img=Image.new('RGB',(100,80),(30,50,30))
            ImageDraw.Draw(img).rectangle((20,20,79,59),fill=(160,150,140))
            filename=Path(td)/'roof.png';img.save(filename)
            processes.append(start(['python','-m','uvicorn','main:app','--host','127.0.0.1','--port','8000'],ROOT/'engine',logs))
            wait_url('http://127.0.0.1:8000/health')
            processes.append(start(['node','--import',str(ROOT/'tests'/'pvgis-mock.mjs'),'server.js'],ROOT/'api',logs))
            processes.append(start(['npm','run','dev','--','--host','127.0.0.1','--port','5173','--strictPort'],ROOT/'web',logs))
            wait_url('http://127.0.0.1:5173')
            with sync_playwright() as p:
                opts={'headless':True,'args':['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']}
                if os.environ.get('CHROMIUM_PATH'):opts['executable_path']=os.environ['CHROMIUM_PATH']
                browser=p.chromium.launch(**opts)
                page=browser.new_page(viewport={'width':1440,'height':1100})
                errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
                page.goto('http://127.0.0.1:5173')
                page.get_by_text('Detect roof from image',exact=True).click()
                page.get_by_label('Roof image',exact=True).set_input_files(str(filename))
                preview=page.locator('svg.roof-preview')
                expect(preview).to_be_visible()
                preview.click(position={'x':preview.bounding_box()['width']*.3,'y':preview.bounding_box()['height']*.4})
                expect(page.get_by_label('Image detection status')).to_contain_text('Suggested 4 vertices')
                page.get_by_label('Measured full image width (m)').fill('10')
                page.get_by_role('button',name='Apply calibrated outline').click()
                expect(page.locator('.message')).to_have_text('Image roof applied; inspect and correct the outline')
                expect(page.locator('.canvas svg > image')).to_have_count(1)
                expect(page.locator('.stats')).to_contain_text('24.00 m²')
                print('PASS real browser image upload, detection, calibration and overlay',flush=True)
                page.get_by_role('button',name='Edit roof outline').click()
                row=page.locator('.vertex-row').first;row.get_by_label('X (m)',exact=True).fill('2.1');row.get_by_label('X (m)',exact=True).press('Enter')
                page.get_by_role('button',name='Apply roof outline').click()
                expect(page.locator('.message')).to_have_text('Custom roof outline applied')
                assert '2.1,2' in page.locator('.canvas svg > polygon').get_attribute('points')
                print('PASS correction of detected vertices',flush=True)
                page.get_by_text('Obstruction areas (0)',exact=True).click()
                page.get_by_role('button',name='Draw obstruction').click()
                fill(page,'Obstruction clearance (m)',0.2)
                for x,y in [(4,3),(6,3),(6,5),(4,5)]:
                    page.locator('.canvas svg').scroll_into_view_if_needed()
                    canvas_click(page,x,y)
                expect(page.locator('.vertex-row')).to_have_count(4)
                expect(page.get_by_role('button',name='Apply obstruction')).to_be_enabled()
                page.get_by_role('button',name='Apply obstruction').click()
                expect(page.locator('.message')).to_have_text('Obstruction applied')
                page.get_by_role('button',name='Add panel',exact=True).click()
                page.locator('.canvas svg').scroll_into_view_if_needed()
                drag(page,4.3,3.3)
                expect(page.locator('.status')).to_contain_text('1 invalid panels')
                page.get_by_role('button',name='Validate design',exact=True).click()
                expect(page.locator('.message')).to_have_text('1 invalid panels (server)')
                expect(page.get_by_role('button',name='Estimate electricity generation')).to_be_disabled()
                print('PASS obstruction contact rejected by browser and API; energy disabled',flush=True)
                page.get_by_role('button',name='Generate layout').click()
                expect(page.locator('.message')).to_contain_text('Grid comparison:')
                expect(page.locator('.status')).to_contain_text('Layout valid')
                with page.expect_download() as info:page.get_by_role('button',name='Export JSON').click()
                d=json.loads(Path(info.value.path()).read_text());assert len(d['obstructions'])==1 and len(d['panels'])>0
                print('PASS auto arrangement avoids obstruction; export preserves obstruction',flush=True)
                for label,value in [('Site latitude (°)','9.07'),('Site longitude (°)','7.4'),('Roof inclination (°)','20'),('Compass bearing (°)','90')]:
                    page.get_by_label(label,exact=True).fill(value)
                page.get_by_role('button',name='Estimate electricity generation').click()
                expect(page.get_by_label('Energy estimate status')).to_have_text('PVGIS estimate received.',timeout=15000)
                expect(page.locator('.energy-summary')).to_contain_text('1500 kWh/kWp/year')
                expect(page.locator('.energy-month')).to_have_count(12)
                expected=sum(p['watts'] for p in d['panels'])/1000*1500
                assert round(expected)==int(page.locator('.energy-summary strong').first.inner_text().split(' ')[0].replace(',',''))
                print('PASS actual end-to-end energy UI/API and month chart with mocked PVGIS response',flush=True)
                page.get_by_label('Compass bearing (°)',exact=True).fill('180')
                expect(page.locator('.energy-results')).to_have_count(0)
                expect(page.get_by_text('Layout or site settings changed; request a new estimate.')).to_be_visible()
                print('PASS stale energy results hidden after change',flush=True)
                page.get_by_text('Use independently sourced annual yield (offline)',exact=True).click()
                page.get_by_label('Annual specific yield (kWh/kWp/year)').fill('1200')
                page.get_by_label('Yield data source').fill('Synthetic test source')
                page.get_by_role('button',name='Calculate from supplied yield').click()
                expect(page.get_by_label('Energy estimate status')).to_have_text('Manual yield estimate calculated.')
                expect(page.locator('.energy-results')).to_contain_text('Synthetic test source')
                expect(page.locator('.energy-month')).to_have_count(0)
                print('PASS real offline energy calculation from supplied site-specific yield',flush=True)
                assert not errors,errors
                browser.close()
        except Exception:
            logs.seek(0);print(logs.read().decode(errors='replace')[-4000:]);raise
        finally:
            for proc in reversed(processes):
                if proc.poll() is None:os.killpg(proc.pid,signal.SIGTERM)
            for proc in processes:
                try:proc.wait(timeout=5)
                except subprocess.TimeoutExpired:os.killpg(proc.pid,signal.SIGKILL)
if __name__=='__main__':run()
