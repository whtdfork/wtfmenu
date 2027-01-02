// Run from repository root with playwright-core and CHROMIUM_PATH.
// Serve the real CMS shell and navigation. Intercept all external requests.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {chromium} = require('playwright-core');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true});
 try{
 for(const mode of ["restricted","enroll","denied","pilot","owner"]){
 const page=await browser.newPage({viewport:{width:1440,height:960}});
 const errors=[],actions=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.setDefaultTimeout(5000);
 await page.route("**/*",async r=>{
 const url=new URL(r.request().url()),p=url.pathname;
 const js=body=>r.fulfill({contentType:"application/javascript",headers:{"Access-Control-Allow-Origin":"*"},body});
 if(p.endsWith("/firebase-auth.js"))return js("export function onAuthStateChanged(){} export function multiFactor(){return {enrolledFactors:[],getSession:async()=>({}),enroll:async()=>{}}} export const TotpMultiFactorGenerator={generateSecret:async()=>({secretKey:'synthetic-key'}),assertionForEnrollment:()=>({})}; export function signOut(){}");
 if(p.endsWith("/firebase-firestore.js"))return js("export const doc=0,getDoc=0,setDoc=0,collection=0,getDocs=0,query=0,where=0,serverTimestamp=0,Timestamp=0,orderBy=0,startAfter=0,limit=0");
 if(url.host!=="localhost")return r.abort();
 if(p==="/js/firebase-config.js")return js("export const db={},auth={authStateReady:async()=>{},currentUser:{getIdTokenResult:async()=>({claims:{email_verified:true,wdfStudio:true}}),emailVerified:"+ (mode!=="unverified")+",reload:async()=>{},getIdToken:async()=>'fixture'}}");
 if(p==="/staff/firebase-config.js")return js("export {auth} from '/js/firebase-config.js'; export const getAppCheckToken=async()=>'check'");
 if(p==="/order/settings.js")return js(mode==="pilot"?"export const settings={staffAccessEndpoint:'/api',staffEndpoint:''}":"export const settings={staffEndpoint:'/api'}");
 if(p==="/api"){
 const headers=r.request().headers();
 assert.equal(headers.authorization,'Bearer fixture');
 assert.equal(headers['x-firebase-appcheck'],'check');
 const body=r.request().postDataJSON();
 actions.push(body.action);
 if(mode==='denied')return r.fulfill({status:403});
 if(body.action==='access')return r.fulfill({json:['owner','pilot'].includes(mode)?{status:'active',role:'owner'}:{status:mode}});
 return r.fulfill({json:{actorRole:'owner',members:[{email:"employee@example.invalid",uid:"fixture",revision:1,status:"active",role:"cook",managed:true}]}});
 }
 if(p==='/js/moments.js')return js("");
 if(p.startsWith('/js/components/')&&!/\/(auth|navigation|staff-management)\.js$/.test(p))return js("export function initFirebaseFileUpload(){} export function loadFirebaseFiles(){} export function initMomentsMediaUpload(){} export function loadMomentsMedia(){} export function initMomentsMediaPicker(){} export function loadDynamicMenu(){} export function setupImageModal(){}");
 if(!/^\/(js|css|admin|staff|images)\//.test(p)&&p!=='/site-config.js')return r.abort();
 if(!fs.existsSync('.'+p))return r.abort();
 return r.fulfill({path:'.'+p});
 });
 await page.goto('http://localhost/admin/admin.html');
 await page.click('[data-tab="staff-management"]');
 assert.equal(await page.innerText('#pageTitle'),'Staff Management');
 await page.locator('#staff-message').filter({hasText:new RegExp(({unverified:'Verify your',restricted:'does not have',enroll:'requires an authenticator',denied:'unavailable',pilot:'paused for security checks',owner:'verified'})[mode])}).waitFor();
 assert.deepEqual(actions,mode==="unverified"?[]:mode==="owner"?["access","team"]:["access"]);
 assert.equal(await page.getByText("Invite by email",{exact:true}).count(),mode==="owner"?1:0);
 if(mode==='denied'||mode==='enroll'){
 await page.getByText('Set up authenticator',{exact:true}).click();
 await page.fill('#staff-fields [name=code]','123456');
 await page.click('#staff-confirm');
 await page.getByText('Authenticator linked.',{exact:false}).waitFor();
 assert.equal(await page.innerText('#staff-title'),'');
 assert.deepEqual(actions,['access']);
 }
 if(mode==='owner'){
 await page.getByText('Create staff account',{exact:true}).click();
 for(const [field,value] of Object.entries({name:'Example',email:'test@example.invalid',password:'demo-only-123'})) await page.fill('#staff-fields [name='+field+']',value);
 await page.selectOption('#staff-fields select','manager');
 await page.click('#staff-confirm');
 await page.getByText('Account created.',{exact:false}).waitFor();
 assert(actions.includes('createWithPassword'));
 await page.getByText('Invite by email',{exact:true}).click();
 assert.equal(await page.locator('#staff-fields select option').count(),6);
 await page.click('#staff-cancel');
 await page.getByText("Pause",{exact:true}).click();
 await page.click('#staff-confirm');
 await page.waitForFunction(()=>!!document.querySelector('#staff-members article'));
 assert(actions.includes("pause"));
 }
 await page.click('[data-tab="admin-home"]');
 assert.equal(await page.innerText('#staff-members'),'');
 assert.deepEqual(errors,[]);
 console.log(mode,"passed");
 await page.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
