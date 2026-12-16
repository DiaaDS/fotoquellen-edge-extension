const {JSDOM}=require('jsdom'),{indexedDB}=require('fake-indexeddb')
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path')
const load=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8')
test('Seitenleiste + Content Script + IndexedDB mit synthetischer deutscher Ansicht',async()=>{
 const base='https://photos.google.com/u/23/',panel='chrome-extension://test/panel.html'
 const source='Aus Drive for Desktop hochgeladen'
 const media=[source,'Von Android hochgeladen','']
 const tabs=new Map()
 let seq=0,trash=0,navigations=0
 function create({url}){
  const id=++seq
  const i=Number(url.split('/').pop())
  const html=url===base?'<button aria-label="Google-Konto: Test (test@example.org)"></button>'+media.map((_,j)=>'<a aria-label="Foto – 31.07.2020, 12:00" href="'+base+'photo/'+j+'"><img src="https://lh3.googleusercontent.com/demo"></a>').join(''):
  '<button aria-label="Info öffnen"></button><button aria-label="In den Papierkorb verschieben"></button>'
  const w=new JSDOM(html,{url,runScripts:'outside-only'}).window
  let now=100000
  w.Date.now=()=>now
  w.setTimeout=(f,ms)=>setImmediate(()=>{now+=ms;f()})
  w.HTMLElement.prototype.getClientRects=()=>[{}]
  Object.defineProperty(w.HTMLElement.prototype,'innerText',{get(){return this.textContent}})
  Object.defineProperty(w.document,'scrollingElement',{value:w.document.body})
  if(url!==base){
   w.document.querySelector('button').onclick=()=>w.document.body.insertAdjacentHTML('beforeend','<ul><li aria-label="Dateiname: '+i+'.jpg">Datei</li>\n<li>'+media[i]+'</li></ul>')
   w.document.querySelectorAll('button')[1].onclick=()=>trash++
  }
  const t={id,url,status:'complete'}
  w.chrome={runtime:{getURL:()=>panel,onMessage:{addListener:fn=>t.fn=fn}}}
  w.eval(load('core.js')+'\n'+load('page.js'))
  tabs.set(id,t);return t
 }
 const active=create({url:base+'photo/0'})
 const w=new JSDOM(load('panel.html'),{url:'https://panel.invalid/',runScripts:'outside-only'}).window
 w.chrome={tabs:{query:()=>[active],create,get:id=>tabs.get(id),update:(id,{url})=>{
  navigations++;const next=create({url});tabs.set(id,{...next,id});tabs.delete(next.id);return tabs.get(id)
 },remove:id=>tabs.delete(id),sendMessage:(id,m)=>new Promise(resolve=>tabs.get(id).fn(m,{url:panel},resolve))}}
 w.navigator.locks={request:(k,o,fn)=>fn({})}
 w.indexedDB=indexedDB;w.TextEncoder=TextEncoder
 Object.defineProperty(w,'crypto',{value:global.crypto})
 w.setTimeout=f=>setImmediate(f)
 w.eval(load('core.js')+'\n'+load('panel.js'))
 const el=id=>w.document.getElementById(id)
 async function idle(){
  for(let i=0;i<5000;i++){await new Promise(r=>setImmediate(r));if(!el('connect').disabled)return}
  assert.fail('Zeitüberschreitung')
 }
 await idle()
 assert.equal(el('user').textContent,'test@example.org',el('log').textContent)
 el('single').click();await idle()
 assert.equal(el('state').textContent,source,el('log').textContent)
 el('start').click();await idle()
 assert.ok(navigations>=1,'Scan verwendet denselben Arbeits-Tab erneut')
 assert.equal(el('gallery').children.length,3,el('log').textContent)
 el('source').value=source;el('source').onchange()
 assert.equal(el('gallery').children.length,1)
 el('group').checked=false;el('group').onchange()
 el('delay').value='6000';el('delay').onchange()
 assert.equal(w.localStorage.getItem('fotoquellen.minimumDelay'),'6000')
 el('all').click();el('remove').click();await idle()
 assert.match(el('state').textContent,/1 erfolgreich geprüft/)
 assert.equal(trash,0)
 el('connect').click();await idle()
 assert.equal(el('source').value,source)
 el('source').value='*';el('source').onchange()
 assert.equal(el('gallery').children.length,3,el('log').textContent)
})
