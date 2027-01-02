"""Run from repo root with disposable demo-cafe emulators and staff-server.mjs."""
import os, threading
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass

server=ThreadingHTTPServer(('127.0.0.1',0),Quiet)
threading.Thread(target=server.serve_forever,daemon=True).start()
site=f'http://127.0.0.1:{server.server_port}'
auth='http://127.0.0.1:9099'
sdk='https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js'
config=f"""
import {{initializeApp}} from "/fixture-app.js";
import {{getAuth,connectAuthEmulator}} from "{sdk}";
export const auth=getAuth(initializeApp({{projectId:"demo-cafe",apiKey:"demo-key"}}));
connectAuthEmulator(auth,"{auth}",{{disableWarnings:true}});
export async function getAppCheckToken(){{return "fixture"}}
"""
def route(r):
    u=r.request.url
    path=urlsplit(u).path
    def js(body):
        r.fulfill(body=body,content_type="application/javascript",headers={"Access-Control-Allow-Origin":"*"})
    if u==sdk or path=='/fixture-app.js':
        source=Path('staff-service/node_modules/firebase/'+('firebase-auth.js' if u==sdk else 'firebase-app.js')).read_text()
        return js(source.replace("https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js",site+"/fixture-app.js"))
    if u.startswith(auth+'/'):return r.continue_()
    if not u.startswith(site+'/'):return r.abort()
    if path=='/staff/firebase-config.js':return js(config)
    if path=='/order/settings.js':return js("export const settings={staffEndpoint:'/staff',endpoint:'/orders',appCheckKey:'fixture',qr:'order/phonepe.png'}")
    if path in ['/staff','/orders','/health']:
        response=r.fetch(url='http://127.0.0.1:8191'+path)
        if not response.ok:print(path,response.status)
        return r.fulfill(response=response)
    r.continue_()

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH","/usr/bin/chromium"),args=['--no-sandbox'])
    def page(path):
        t=browser.new_page(service_workers='block')
        t.route('**/*',route)
        t.on('pageerror',lambda e:print(str(e)[:150]))
        t.set_default_timeout(12000)
        t.goto(site+path)
        return t
    def login(t,who):
        t.fill('#email',who+'@example.invalid')
        t.fill('#password','practice-only-123')
        t.click('#loginBtn')
    def click(t,label):
        t.get_by_role("button",name=label,exact=True).first.click()
    owner=page('/staff/index.html?owner')
    login(owner,'owner')
    click(owner,'Staff Management')
    click(owner,'Invite by email')
    for k,v in dict(name='Example Cook',empId='TEST1',phone='9000000000',email='cook@example.invalid').items():
        owner.fill('#fields [name='+k+']',v)
    owner.click('#confirm')
    owner.get_by_text('Password email requested.',exact=False).wait_for()
    print('Owner invitation passed')
    codes=p.request.new_context().get(auth+'/emulator/v1/projects/demo-cafe/oobCodes').json()['oobCodes']
    code=next(c['oobCode'] for c in codes if c['email']=='cook@example.invalid')
    owner.evaluate("""async ([sdk,code])=>{
        const {auth}=await import('/staff/firebase-config.js');
        await (await import(sdk)).confirmPasswordReset(auth,code,'practice-only-123');
    }""",[sdk,code])
    def change(label):
        click(owner,label)
        owner.click('#confirm')
    change('Approve as cook')
    owner.get_by_text('cook · active').wait_for()
    employee=page('/staff/index.html')
    login(employee,'cook')
    employee.locator('#nav').wait_for()
    print('Password setup and authorized employee login passed')
    customer=page('/order.html')
    customer.get_by_role('button',name='Add Steamed Veg Momos').click()
    customer.click('#review')
    customer.fill('[name=customer]','Test')
    customer.fill('[name=phone]','9000000000')
    customer.click('#checkout')
    customer.select_option('[name=method]','UPI')
    customer.locator('#qr').wait_for()
    customer.fill('[name=utr]','123456789012')
    customer.click('#submit')
    customer.get_by_text('Order received').wait_for()
    employee.set_default_timeout(42000)
    employee.get_by_role('button',name='Accept',exact=True).wait_for()
    assert customer.inner_text('#payment').split('Reference ')[1].split()[0] in employee.inner_text('#cards')
    assert '123456789012' not in employee.inner_text('#cards')
    click(employee,'Accept')
    employee.locator("article.accepted").wait_for()
    click(employee,'Start cooking')
    employee.locator("article.preparing").wait_for()
    click(employee,'Ready')
    employee.get_by_text('· ready',exact=False).first.wait_for()
    print('Same ticket received and prepared')
    owner.reload()
    click(owner,"Staff Management")
    owner.get_by_text("cook · active").wait_for()
    click(owner,'Open tickets')
    ticket=owner.locator('article').filter(has_text='123456789012')
    ticket.get_by_text('UPI pending verification',exact=False).wait_for()
    assert 'Unpaid' in ticket.inner_text()
    ticket.get_by_text('Verify UPI').click()
    owner.fill('#fields [name=ref]','123456789012')
    owner.click('#confirm')
    click(owner,'Handed over')
    owner.get_by_text('Handed over',exact=True).wait_for(state='hidden')
    click(owner,'Staff Management')
    print('Unpaid UPI, authorized confirmation and handover passed')
    change('Pause')
    owner.get_by_text('cook · paused').wait_for()
    employee.locator('#loginBtn').wait_for()
    print('Session revoked')
    change('Resume')
    owner.get_by_text('cook · active').wait_for()
    login(employee,'cook')
    employee.locator('#nav').wait_for()
    change('Permanently remove access')
    owner.get_by_text('cook · deleted').wait_for()
    click(owner,'Activity log')
    assert 'addStaff' in owner.inner_text('article ol')
    assert 'delete' in owner.inner_text('article ol')
    print('Fresh login, permanent removal and retained history passed')
    click(owner,'Create staff account')
    for k,v in dict(name='Temporary Cook',email='temp@example.invalid',password='practice-only-123').items():
        owner.fill('#fields [name='+k+']',v)
    owner.click('#confirm')
    owner.get_by_text('Account created.',exact=False).wait_for()
    http=p.request.new_context()
    def sign_in(password):
        return http.post(auth+'/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key',data=dict(email='temp@example.invalid',password=password,returnSecureToken=True))
    def direct(token,action):
        return http.post('http://127.0.0.1:8191/staff',headers={'Authorization':'Bearer '+token,'X-Firebase-AppCheck':'fixture'},data={'action':action}).status
    before=sign_in('practice-only-123').json()['idToken']
    assert direct(before,'board')==403
    assert direct(before,'finishSetup')==403
    temp=page('/staff/index.html')
    temp.once('dialog',lambda dialog:dialog.accept())
    login(temp,'temp')
    temp.get_by_text('Open the verification link',exact=False).wait_for()
    assert not temp.locator('#nav').is_visible()
    codes=p.request.new_context().get(auth+'/emulator/v1/projects/demo-cafe/oobCodes').json()['oobCodes']
    code=next(c['oobCode'] for c in codes if c['email']=='temp@example.invalid')
    temp.evaluate("""async ([sdk,code])=>{
        const {auth}=await import('/staff/firebase-config.js');
        await (await import(sdk)).applyActionCode(auth,code);
    }""",[sdk,code])
    login(temp,'temp')
    verified=sign_in('practice-only-123').json()['idToken']
    assert direct(verified,'board')==403
    assert direct(verified,'team')==403
    for field in ['next','repeat']:
        temp.fill('#fields [name='+field+']','new-private-456')
    temp.click('#confirm')
    temp.get_by_text('Password changed.',exact=False).wait_for()
    temp.wait_for_timeout(1200)
    assert direct(verified,'board')==403
    assert not sign_in('practice-only-123').ok
    assert direct(sign_in('new-private-456').json()['idToken'],'team')==403
    temp.fill('#email','temp@example.invalid')
    temp.fill('#password','new-private-456')
    temp.click('#loginBtn')
    temp.locator('#nav').wait_for()
    print('Temporary login, verification, password change and new login passed')
    browser.close()
