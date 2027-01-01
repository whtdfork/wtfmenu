"""Local SDK contract tests. No Firebase credentials or external requests."""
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
    browser=p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH","/usr/bin/chromium"), args=['--no-sandbox'])
    for state in ['registered','missing','unavailable','empty']:
        page=browser.new_page()
        def intercept(route):
            name=route.request.url.split('/')[-1]
            if name=='settings.js' and state=='registered':
                return route.continue_()
            if name=='settings.js':
                body="export const settings={appCheckKey:'%s'}"%('' if state=='missing' else 'public-test')
            elif name=='firebase-app-check.js' and state=='unavailable':
                return route.abort()
            else:
                body="""
                export const initializeApp=()=>({})
                export class ReCaptchaEnterpriseProvider { constructor(key){this.key=key} }
                export function initializeAppCheck(app,config){
                  if(config.provider.key!==window.expectedKey||!config.isTokenAutoRefreshEnabled)throw Error()
                  trace.push('check');return {}
                }
                export async function getToken(){return {token:window.result}}
                export const getAuth=()=>trace.push('auth')
                export const getFirestore=()=>trace.push('db')
                export const getStorage=()=>trace.push('storage')
                """
            route.fulfill(content_type='application/javascript',body=body,headers={'Access-Control-Allow-Origin':'*'})
        page.route('**/*',lambda r:intercept(r) if r.request.url.startswith('https:') else r.continue_())
        page.route('**/order/settings.js',intercept)
        page.route(url+'test',lambda r:r.fulfill(content_type='text/html',body='<!doctype html>'))
        page.goto(url+'test')
        result=page.evaluate("""async state=>{
          window.expectedKey='public-test'
          if(state==='registered'){
            window.expectedKey=(await import('/order/settings.js')).settings.appCheckKey
            if(!/^6L[A-Za-z0-9_-]{38}$/.test(window.expectedKey))throw Error('Missing or malformed site key')
          }
          window.trace=[];window.result=state==='empty'?'':'sample'
          const check=await import('/staff/firebase-config.js')
          const values=await Promise.all([1,2].map(()=>check.getAppCheckToken().then(token=>({'X-Firebase-AppCheck':token})).catch(e=>{if(state==='registered')return String(e);return null})))
          return {trace,values}
        }""",state)
        assert result['trace']==(['check'] if state in ['registered','empty'] else [])+['auth','db','storage'],result
        assert result['values']==([{'X-Firebase-AppCheck':'sample'}]*2 if state=='registered' else [None,None]),result
        print(state,'passed')
        page.close()
    browser.close()
