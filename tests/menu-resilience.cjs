// Run from any directory: node tests/menu-resilience.cjs
const SOURCE=require('node:fs').readFileSync(require('node:path').join(__dirname,'../js/menu-loader.js'),'utf8');

const vm=require('node:vm'); const assert=require('node:assert/strict');
class Element { constructor(tag='div') {this.tagName=tag;this.children=[];this.dataset={};this.classList={add(){},remove(){},toggle(){}};this.style={};this.hidden=false;} appendChild(x){this.children.push(x);return x;} addEventListener(){} setAttribute(){} querySelectorAll(){return [];} getBoundingClientRect(){return {top:0};} scrollIntoView(){} remove(){} set innerHTML(x){if(x.includes('onerror="boom()"'))throw new Error('Injected markup');this._html=x;this.children=[];} get innerHTML(){return this._html||'';} }
const menu=new Element(), nav=new Element(), wrap=new Element(), counter=new Element();const elements={dynamicMenuContainer:menu,menuPageNav:nav,menuPageNavWrap:wrap,menuPageCounter:counter}; let onSnap; const context=vm.createContext({document:{getElementById:id=>elements[id]||null,createElement:t=>new Element(t),addEventListener(){}},window:{addEventListener(){}},console:{log(){},warn(){},error(){}},setTimeout:()=>1,clearTimeout(){},Promise,Date}); 
const source=SOURCE.slice(0,SOURCE.indexOf('startLiveMenu().catch'));
vm.runInContext(source,context); 
context.snap=(...args)=>{onSnap=args[1]};vm.runInContext('doc=()=>({}); onSnapshot=snap; listenForMenuUpdates()',context);
const maliciousTitle='<img src=x onerror="boom()">';
onSnap({exists:()=>true,data:()=>({pages:[null,{id:'bad',url:123},{id:'cards',url:'images/a.png',title:maliciousTitle,order:1},{id:'empty',url:' '},{id:'first',url:'images/b.png',title:123,order:0}]})});
assert.equal(menu.children.length,2);
assert.equal(menu.children[0].id,'sheet-first');
assert.equal(menu.children[1].children[0].children[0].children[1].textContent,maliciousTitle);
assert.equal(menu.children[0].children[0].children[0].children[1].textContent,'Menu Page 1');
onSnap({exists:()=>true,data:()=>({pages:[null,{}, {id:'bad',url:123}]})});
assert.equal(menu.children.length,7);assert.equal(menu.children[1].id,'sheet-fallback_2');
console.log('PASS: malformed entries skipped, valid page ordering, title rendered literally, invalid whole list falls back to seven menu sheets.');