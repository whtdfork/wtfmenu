"""Simulate identity, App Check and the staff API. Never contacts Firebase."""
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
import threading
from playwright.sync_api import sync_playwright
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
server=ThreadingHTTPServer(('127.0.0.1',0),Quiet)
threading.Thread(target=server.serve_forever,daemon=True).start()
url='http://127.0.0.1:%s/'%server.server_port
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    for role in ['cashier','cook','display','owner']:
        page=browser.new_page(viewport={'width':390,'height':844})
        page.set_default_timeout(4000)
        page.on('pageerror',lambda e: print(e))
        def js(source):
            return lambda r:r.fulfill(content_type='application/javascript',body=source,headers={'Access-Control-Allow-Origin':'*'})
        page.route('https://**',lambda r:r.abort())
        page.route('**/order/settings.js',js("export const settings={endpoint:'/orders',appCheckKey:'test'}"))
        page.route('**/firebase-auth.js',js('export const setPersistence=()=>{},signInWithEmailAndPassword=()=>{},signOut=()=>{}'))
        page.route('**/firebase-config.js',js('export const auth={currentUser:{getIdToken:()=>"test"}}'))
        page.route('**/order/check.js',js('export const appHeaders=()=>({})'))
        ticket=dict(id='test',orderId='WDF-20261224-001',mode='Pickup',table='',notes='<b>plain text</b>',status='accepted',items=[dict(name='Momos',category='Veg',quantity=1,unitPaise=8900)],paise=8900)
        def handle(r):
            payload=r.request.post_data_json
            action=payload['action']
            if action=='board':r.fulfill(json=dict(role=role,orders=[ticket],day='2026-12-24'))
            elif action=='report':r.fulfill(json=dict(totals=dict(cash=0,upi=0),payments=[],usage=[],counts=[],recipes={}))
            else:
                if action=='verify':ticket.update(paid=True,method='cash')
                if action=='prepare':ticket.update(status='preparing')
                r.fulfill(json={'ok':True})
        page.route(url+'staff',handle)
        page.goto(url+'staff/index.html')
        page.fill('[name=email]','test@example.org')
        page.fill('[name=password]','dummy')
        page.click('#login button')
        page.wait_for_selector('article')
        assert page.locator('article b').count()==0
        assert page.evaluate('document.documentElement.scrollWidth')<=390
        if role=='display':assert page.locator('article button').count()==0
        if role=='cook':
            assert not page.get_by_text('Verify UPI').count()
            page.get_by_text('Start cooking').click()
            page.get_by_text('Ready',exact=True).wait_for()
        if role=='owner':
            page.click('#report')
            page.get_by_text('Stock counts').wait_for()
        if role=='cashier':
            page.get_by_text('Cash received').click()
            page.click('#confirm')
            page.get_by_text('Print receipt').wait_for()
            page.evaluate("window.print=()=>{}")
            page.get_by_text('Print receipt').click()
            assert 'PAYMENT RECEIPT' in page.text_content('#paper')
        print(role,'passed')
        page.close()
