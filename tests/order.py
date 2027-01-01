import os, json, subprocess
from playwright.sync_api import sync_playwright
from urllib.parse import unquote
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
import threading
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*a): pass
server=ThreadingHTTPServer(('127.0.0.1',0),Quiet)
threading.Thread(target=server.serve_forever,daemon=True).start()
url='http://127.0.0.1:%s/order.html'%server.server_port
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH","/usr/bin/chromium"),args=['--no-sandbox'])
 for width in [360,1280,320]:
  t=b.new_page(viewport={'width':width,'height':780});t.set_default_timeout(4000)
  errors=[];t.on('pageerror',lambda e: errors.append(str(e)))
  t.route('https://**',lambda r:r.abort())
  if width==1280:t.route('https://docs.google.com/**',lambda r:r.fulfill(path='order/menu.csv',headers={'Access-Control-Allow-Origin':'*'}))
  else:t.route('https://docs.google.com/**',lambda r:r.abort())
  integration = width==360 and os.environ.get("FIRESTORE_EMULATOR_HOST")=="127.0.0.1:8899"
  if integration:
   attempts=[]
   def receive(route):
    assert route.request.headers['x-firebase-appcheck']=='fixture'
    attempts.append(route.request.post_data)
    if len(attempts)==1:
     return route.fulfill(status=503)
    assert attempts[0]==attempts[1]
    response=subprocess.check_output(['node','staff-service/checkout-fixture.mjs'],input=attempts[1],text=True,timeout=40)
    route.fulfill(json=json.loads(response))
   t.route('**/orders',receive)
   t.route('**/order/settings.js',lambda r:r.fulfill(content_type='application/javascript',body="export const settings={qr:'order/phonepe.png',endpoint:'/orders'}"))
   t.route('**/staff/firebase-config.js',lambda r:r.fulfill(content_type='application/javascript',body="export async function getAppCheckToken(){return 'fixture'}"))
  if width==320:
   t.route('**/staff/firebase-config.js',lambda r:r.fulfill(content_type='application/javascript',body="export async function getAppCheckToken(){return 'fixture'}"))
   t.route('**/order/settings.js',lambda r:r.fulfill(content_type='application/javascript',body="export const settings={upi:'demo@example',qr:'images/logo.png',delivery:true,deliveryFee:20,endpoint:'/orders'}"))
   t.route('**/orders',lambda r:r.fulfill(json={'orderId':'TEST'}))
  t.route('https://wa.me/**',lambda r:r.fulfill(body='test'))
  t.route('https://**/*',lambda r:r.fallback() if r.request.url.startswith(('https://wa.me/','https://docs.google.com/')) else r.abort())
  t.goto(url)
  t.wait_for_selector('article')
  print(width,t.inner_text('#status'),errors)
  assert t.locator('article').count()==184
  assert t.locator(".food").count()==16
  t.get_by_role("button",name="Desserts",exact=True).click()
  assert t.locator(".red h2").inner_text().lower()=="desserts"
  t.get_by_role("button",name="All",exact=True).click()
  assert t.evaluate('document.documentElement.scrollWidth')<=width
  if width==360: assert 'Saved menu' in t.inner_text('#status')
  t.get_by_role('button',name='Add Steamed Veg Momos').click()
  t.reload()
  t.fill('#search','tandoori veg momos')
  t.get_by_role('button',name='Add Tandoori Veg Momos').click()
  assert '238' in t.inner_text('#review')
  t.click('#review')
  t.click('#checkout');assert t.is_visible('#cart')
  t.fill('[name=customer]','Test');t.fill('[name=phone]','9876543210')
  if width==320:
   t.select_option('[name=mode]','Delivery');t.fill('[name=location]','Example')
  t.click('#checkout')
  if integration:
   t.set_default_timeout(50000)
   t.click('#submit')
   t.wait_for_function('!document.querySelector("#submit").disabled')
   t.click('#submit')
   t.get_by_text('Order received').wait_for()
   assert len(attempts)==2
   print("Pickup retry, staff board, roles, alert and accept passed")
  elif width==320:
   t.select_option('[name=method]','UPI');assert '258.00' in t.get_attribute('#launch','href')
   t.click('#submit');assert t.is_visible('#qr')
   t.fill('[name=utr]','123456789012');t.click('#submit');t.get_by_text('Order received').wait_for()
  else:
   assert t.locator('[name=method] option').count()==2
   assert not t.is_visible('#upi')
   t.select_option('[name=method]','UPI')
   t.wait_for_function('document.querySelector("#qr").naturalWidth > 0')
   assert t.is_visible('#qr') and not t.is_visible('#launch')
   assert t.locator("#qr").bounding_box()["y"] + t.locator("#qr").bounding_box()["height"] <= t.locator("#submit").bounding_box()["y"]
   assert t.evaluate('document.documentElement.scrollWidth')<=width
   t.click('#submit');assert t.is_visible('#payment')
   if width==360:
    t.fill('[name=utr]','123456789012')
   else:
    t.select_option('[name=method]','Pay in person')
    assert not t.is_visible('#qr') and t.is_disabled('[name=utr]')
   t.click('#submit');t.wait_for_url('https://wa.me/**');assert 'Total ₹238' in unquote(t.url)
   assert ('UPI pending verification · UTR 123456789012' in unquote(t.url)) == (width==360)
  assert not errors,errors
 b.close()
