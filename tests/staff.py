"""Simulate identity, App Check and the staff API. Never contacts Firebase."""
import os
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
import threading
from playwright.sync_api import sync_playwright
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
server=ThreadingHTTPServer(('127.0.0.1',0),Quiet)
threading.Thread(target=server.serve_forever,daemon=True).start()
url='http://127.0.0.1:%s/'%server.server_port
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH","/usr/bin/chromium"),args=['--no-sandbox'])
    for role in ['studio','unknown','pending','paused','suspended','deleted','cashier','cook','display','owner','admin','manager','accountant']:
        page=browser.new_page(viewport={'width':390,'height':844})
        page.set_default_timeout(10000)
        errors=[]; page.on('pageerror',lambda e: errors.append(str(e)))
        def js(source):
            return lambda r:r.fulfill(content_type='application/javascript',body=source,headers={'Access-Control-Allow-Origin':'*'})
        page.route('https://**',lambda r:r.abort())
        page.route('**/order/settings.js',js("export const settings={staffEndpoint:'/staff',endpoint:'',appCheckKey:'test'}"))
        page.route('**/firebase-auth.js',js('export const createUserWithEmailAndPassword=async()=>({user:{}}),sendEmailVerification=()=>{window.sent=true},setPersistence=()=>{},onAuthStateChanged=()=>{},signInWithEmailAndPassword=a=>{localStorage.session="yes";a.currentUser=a.user},signOut=a=>{delete localStorage.session;a.currentUser=null}'))
        page.route('**/firebase-config.js',js('const user={uid:"u",emailVerified:true,getIdToken:()=>"test",getIdTokenResult:()=>({claims:{auth_time:Date.now()/1000-(window.age||0)}})}; export const auth={user,currentUser:localStorage.session?user:null,authStateReady:()=>{}}; export const getAppCheckToken=async()=>"synthetic-app-check";'))
        page.route('**/order/check.js',js('export const appHeaders=()=>({})'))
        page.route('**/firebase-firestore.js',js('export const getFirestore=()=>{},doc=()=>{},onSnapshot=(d,f)=>{window.signal=()=>f({data:()=>({version:"changed"})})}'))
        ticket=dict(createdAt=dict(_seconds=1),id='test',orderId='WDF-20261224-001',mode='Pickup',table='',notes='<b>plain text</b>',status='accepted',items=[dict(name='Momos',category='Veg',quantity=1,unitPaise=8900)],paise=8900)
        def handle(r):
            payload=r.request.post_data_json
            action=payload['action']
            if action=='access':r.fulfill(json=dict(status=role if role in ('pending','paused','suspended','deleted') else 'active',role=role))
            elif action=='team':r.fulfill(json=dict(actorRole=role,members=[dict(email='staff@example.org',uid='abc',status='pending',revision=0)]))
            elif action=='board':r.fulfill(json=dict(role=role,orders=[ticket],day='2026-12-24'))
            elif action=='report':r.fulfill(json=dict(totals=dict(cash=0,upi=0),payments=[],usage=[],counts=[],recipes={}))
            else:
                if action=='verify':ticket.update(paid=True,method='cash')
                if action=='prepare':ticket.update(status='preparing')
                r.fulfill(json={'ok':True})
        page.route(url+'staff',handle)
        page.route(url+'health',lambda r:r.fulfill(json={'staff':True}))
        if role=='studio':
            page.route('**/firebase-config.js',js('const user={emailVerified:true,getIdTokenResult:async()=>({claims:{wdfStudio:true,email_verified:true}})};export const auth={authStateReady:async()=>{},user,currentUser:localStorage.session?user:null}'))
            page.route('**/js/admin.js',js('document.body.textContent="Studio verified"'))
        page.goto(url+'admin/login.html' if role=='studio' else url+'staff/index.html')
        if role=='pending':
            assert page.locator('#register').count()==0
        page.fill('#email','test@example.org')
        page.fill('#password','dummy')
        page.click('#loginBtn')
        if role=='studio':
            page.get_by_text('Studio verified').wait_for()
            assert page.url.endswith('/admin/admin.html')
            print('Signed owner routed to Kitchen Studio')
            page.close()
            continue
        if role=='pending':
            page.get_by_text('Invitation pending.',exact=False).wait_for()
            assert not page.locator('#nav').is_visible()
            assert not errors,errors
            print('invite-only and pending passed')
            page.close()
            continue
        if role in ('unknown','paused','suspended','deleted'):
            page.locator('#errorMessage').filter(has_text={'unknown':'Unknown role','paused':'paused','suspended':'suspended','deleted':'restricted'}[role]).wait_for()
            assert not page.locator('#nav').is_visible()
            print(role,'denied')
            page.close()
            continue
        page.wait_for_selector('article')
        if role in ('admin','manager','accountant'):
            assert page.locator('#team').is_visible()==(role=='admin')
            assert not page.locator('article button').count()
            assert page.locator('#report').is_visible()==(role!='manager')
            assert page.locator('#active').is_visible()==(role!='accountant')
        assert page.locator('article b').count()==0
        assert page.evaluate('document.documentElement.scrollWidth')<=390
        if role=='display':assert page.locator('article button').count()==0
        if role=='cook':
            assert not page.get_by_text('Verify UPI').count()
            page.get_by_text('Start cooking').click()
            page.get_by_text('Ready',exact=True).wait_for()
        if role=='admin':
            page.click('#team')
            page.get_by_text('Create staff account',exact=True).click()
            assert page.locator('#fields option').count()==5
            assert page.locator('#fields option[value=admin]').count()==0
            page.click('#cancel')
        if role=='owner':
            page.click('#team')
            page.get_by_text('Approve as cook').wait_for()
            page.click('#report')
            page.get_by_text('Stock counts').wait_for()
        if role=='cashier':
            page.get_by_text('Cash received').click()
            page.click('#confirm')
            page.get_by_text('Print receipt').wait_for()
            page.evaluate("window.print=()=>{}")
            page.get_by_text('Print receipt').click()
            assert 'PAYMENT RECEIPT' in page.text_content('#paper')
            page.reload()
            page.get_by_text('Print receipt').wait_for()
            page.wait_for_function('!!window.signal')
            page.evaluate("navigator.serviceWorker.ready.then(r=>!!r.active)")
            page.context.set_offline(True)
            page.wait_for_selector('#connection')
            assert page.locator('#cards').evaluate('e=>e.inert')
            page.context.set_offline(False)
            page.wait_for_selector('#connection',state='hidden')
            ticket.update(status='ready')
            page.evaluate('window.signal()')
            page.get_by_text('Handed over').wait_for()
            page.click('#lock')
            page.wait_for_selector('#loginForm')
        if role=='cook':
            page.get_by_text('Delayed',exact=False).wait_for()
            page.add_init_script('window.age=43201')
            page.reload()
            page.get_by_text('Shift ended.',exact=False).wait_for()
            assert not page.locator('article').count()
        assert not errors,errors
        print(role,'passed')
        page.close()
