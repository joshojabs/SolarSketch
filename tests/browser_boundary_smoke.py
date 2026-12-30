"""Optional end-to-end browser test of actual React -> Express -> FastAPI.

Install project dependencies and Playwright separately. Run from repository
root with CHROMIUM_PATH set to an installed Chromium executable (optional).
No MySQL database is required; save/load/delete are outside this test.
"""
import json
import os
from pathlib import Path
import socket
import subprocess
import tempfile
import time
from urllib.request import urlopen
from playwright.sync_api import sync_playwright, expect

ROOT=Path(__file__).resolve().parents[1]
CASES=json.loads((ROOT/'tests'/'roof-boundary-cases.json').read_text())
ports=(8000,3001,5173)

def wait_url(url, timeout=20):
    until=time.monotonic()+timeout
    while time.monotonic()<until:
        try:
            with urlopen(url,timeout=1) as response:
                if response.status==200:return
        except Exception:
            time.sleep(.25)
    raise RuntimeError(f'Service not ready: {url}')

def start(cmd,cwd,logs):
    return subprocess.Popen(cmd,cwd=cwd,stdout=logs,stderr=logs,start_new_session=True)

def fill(page,label,value,index=0):
    field=page.get_by_label(label,exact=True).nth(index)
    field.fill(str(value))
    field.press('Enter')

def screen(page,x,y):
    return page.locator('.canvas svg').evaluate(
        '(svg,p)=>{const q=svg.createSVGPoint();q.x=p.x;q.y=p.y;const v=q.matrixTransform(svg.getScreenCTM());return {x:v.x,y:v.y}}',
        {'x':x,'y':y})

def canvas_click(page,x,y):
    page.locator('.canvas svg').scroll_into_view_if_needed()
    coord=screen(page,x,y);page.mouse.click(coord['x'],coord['y'])

def draw(page,roof):
    page.get_by_role('button',name='Draw custom roof',exact=True).click()
    # Click just inside extreme drawing boundaries to tolerate display pixel
    # rounding. The editor's existing 0.1m snapping yields the exact vertices.
    for p in roof['vertices']:
        x=max(.02,min(roof['width']-.02,p['x']))
        y=max(.02,min(roof['height']-.02,p['y']))
        canvas_click(page,x,y)
    expect(page.locator('.vertex-row')).to_have_count(len(roof['vertices']))
    page.get_by_role('button',name='Apply roof outline',exact=True).click()
    expect(page.get_by_role('status')).to_have_text('Custom roof outline applied')

def drag(page,x,y):
    page.locator('.canvas svg').scroll_into_view_if_needed()
    panel=page.locator('rect.panel').first
    oldx=float(panel.get_attribute('x'));oldy=float(panel.get_attribute('y'))
    w=float(panel.get_attribute('width'));h=float(panel.get_attribute('height'))
    start=screen(page,oldx+w/2,oldy+h/2);end=screen(page,x+w/2,y+h/2)
    page.mouse.move(start['x'],start['y']);page.mouse.down()
    page.mouse.move(end['x'],end['y'],steps=8);page.mouse.up()
    assert abs(float(panel.get_attribute('x'))-x)<1e-8
    assert abs(float(panel.get_attribute('y'))-y)<1e-8

def case(page,c):
    page.get_by_role('button',name='Clear',exact=True).click()
    p=c.get('beforeRotation',c['panel'])
    fill(page,'Width (m)',p['width'],1);fill(page,'Height (m)',p['height'],1)
    page.get_by_role('button',name='Add panel',exact=True).click()
    drag(page,p['x'],p['y'])
    if 'beforeRotation' in c:
        expect(page.locator('.status')).to_contain_text('Layout valid')
        page.get_by_role('button',name='Rotate 90°',exact=True).click()
    expect(page.locator('.status')).to_contain_text('Layout valid' if c['accepted'] else '1 invalid panels')
    expect(page.locator('.stats')).to_contain_text('0.40 kWp' if c['accepted'] else 'Invalid')
    page.get_by_role('button',name='Validate design',exact=True).click()
    expect(page.get_by_role('status')).to_have_text('Server validation passed' if c['accepted'] else '1 invalid panels (server)')
    print(f"PASS UI + API {c['id']}: {c['description']}",flush=True)

def run():
    for port in ports:
        with socket.socket() as s:
            s.setsockopt(socket.SOL_SOCKET,socket.SO_REUSEADDR,1)
            s.bind(('127.0.0.1',port))
    processes=[]
    with tempfile.TemporaryFile(mode='w+b') as logs:
        try:
            processes.append(start(['python','-m','uvicorn','main:app','--host','127.0.0.1','--port','8000'],ROOT/'engine',logs))
            wait_url('http://127.0.0.1:8000/health')
            processes.append(start(['node','server.js'],ROOT/'api',logs))
            processes.append(start(['npm','run','dev','--','--host','127.0.0.1','--port','5173','--strictPort'],ROOT/'web',logs))
            wait_url('http://127.0.0.1:5173')
            with sync_playwright() as p:
                opts={'headless':True,'args':['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']}
                if os.environ.get('CHROMIUM_PATH'):opts['executable_path']=os.environ['CHROMIUM_PATH']
                browser=p.chromium.launch(**opts)
                page=browser.new_page(viewport={'width':1440,'height':1000})
                errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
                page.goto('http://127.0.0.1:5173')
                expect(page.get_by_role('heading',name='SolarSketch')).to_be_visible()
                page.get_by_role('button',name='Generate layout',exact=True).click()
                expect(page.get_by_role('status')).to_contain_text('Grid comparison:')
                expect(page.locator('.status')).to_contain_text('Layout valid')
                print('PASS original rectangular automatic layout',flush=True)
                fill(page,'Setback (m)',0)
                for i in [0,1,2,3,7]:case(page,CASES[i])
                page.get_by_role('button',name='Clear',exact=True).click()
                fill(page,'Height (m)',6)
                draw(page,CASES[5]['roof'])
                for i in [5,6]:case(page,CASES[i])
                page.get_by_role('button',name='Clear',exact=True).click()
                draw(page,CASES[4]['roof'])
                case(page,CASES[4])
                page.get_by_role('button',name='Edit roof outline',exact=True).click()
                expect(page.locator('.vertex-row')).to_have_count(7)
                # Change the inward notch apex, then verify the applied SVG.
                row=page.locator('.vertex-row').nth(4)
                y=row.get_by_label('Y (m)',exact=True);y.fill('3.2');y.press('Enter')
                page.get_by_role('button',name='Apply roof outline',exact=True).click()
                expect(page.get_by_role('status')).to_have_text('Custom roof outline applied')
                assert '3,3.2' in page.locator('.canvas svg > polygon').get_attribute('points')
                page.get_by_role('button',name='Generate layout',exact=True).click()
                expect(page.get_by_role('status')).to_contain_text('Grid comparison:')
                expect(page.locator('.status')).to_contain_text('Layout valid')
                print('PASS roof vertex edit and concave layout generation',flush=True)
                with page.expect_download() as info:
                    page.get_by_role('button',name='Export JSON',exact=True).click()
                data=json.loads(Path(info.value.path()).read_text())
                assert data['roof']['vertices'][4]['y']==3.2
                print('PASS custom vertices preserved in JSON export',flush=True)
                # A bow-tie outline must never replace the validated roof.
                page.get_by_role('button',name='Draw custom roof',exact=True).click()
                for x,y in [(1,1),(5,5),(1,5),(5,1)]:canvas_click(page,x,y)
                page.get_by_role('button',name='Apply roof outline',exact=True).click()
                expect(page.get_by_role('status')).to_contain_text('must not intersect')
                page.get_by_role('button',name='Cancel edit',exact=True).click()
                expect(page.locator('.status')).to_contain_text('Custom roof')
                print('PASS invalid outline rejected and previous roof preserved',flush=True)
                page.get_by_role('button',name='Use rectangular roof',exact=True).click()
                expect(page.locator('.status')).to_contain_text('6 × 6 m roof')
                print('PASS restore rectangular roof',flush=True)
                if os.environ.get('SMOKE_SCREENSHOT'):page.screenshot(path=os.environ['SMOKE_SCREENSHOT'])
                assert not errors,errors
                browser.close()
        except Exception:
            logs.seek(0);print(logs.read().decode(errors='replace')[-4000:])
            raise
        finally:
            for proc in reversed(processes):
                if proc.poll() is None:
                    import signal
                    os.killpg(proc.pid,signal.SIGTERM)
            for proc in processes:
                try:proc.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    os.killpg(proc.pid,signal.SIGKILL)

if __name__=='__main__':run()
