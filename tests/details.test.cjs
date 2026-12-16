const {JSDOM}=require('jsdom')
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path')
const load=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8')
const source='Aus Drive for Desktop hochgeladen',base='https://photos.google.com/u/7/'
function fixture(content){
 const w=new JSDOM('<button aria-label="Info öffnen"></button>',{url:base+'photo/A',runScripts:'outside-only'}).window
 w.HTMLElement.prototype.getClientRects=()=>[{}]
 Object.defineProperty(w.HTMLElement.prototype,'innerText',{get(){return this.textContent}})
 Object.defineProperty(w,'crypto',{value:require('node:crypto').webcrypto})
 w.setTimeout=f=>setImmediate(f)
 let listener
 w.chrome={runtime:{getURL:()=> 'chrome-extension://test/panel.html',onMessage:{addListener:f=>listener=f}}}
 w.document.querySelector('button').onclick=()=>w.document.body.insertAdjacentHTML('beforeend',content)
 w.eval(load('core.js')+'\n'+load('page.js'))
 return ()=>new Promise(resolve=>listener({op:'read',base,id:'A',user:'test@example.org',background:true},{url:'chrome-extension://test/panel.html'},resolve))
}
test('Sichtbare Quellenzeile in verschachtelter Details-Ansicht',async()=>{
 const read=fixture('<div role="list"><dl><dd><div aria-label="Dateiname: A.jpg">A.jpg</div></dd>\n<dd>'+source+'</dd></dl></div>')
 const result=await read()
 assert.equal(result.value?.source,source,result.error)
 assert.equal(result.value.file,'Dateiname: A.jpg')
})
test('Bestätigte Quelle bleibt ohne Dateinamen lesbar',async()=>{
 const result=await fixture('<dl><dd>'+source+'</dd></dl>')()
 assert.equal(result.value?.source,source,result.error)
 assert.equal(result.value.file,'')
})
test('Weiterblättern entfernt alte Details vor dem Medienwechsel',async()=>{
 const w=new JSDOM('<button aria-label="Info schließen"></button><button aria-label="Nächstes Foto ansehen"></button><dl><dd>'+source+'</dd></dl>',{url:base+'photo/A',runScripts:'outside-only'}).window
 w.HTMLElement.prototype.getClientRects=()=>[{}]
 Object.defineProperty(w.HTMLElement.prototype,'innerText',{get(){return this.textContent}})
 w.setTimeout=f=>setImmediate(f)
 let listener
 w.chrome={runtime:{getURL:()=> 'chrome-extension://test/panel.html',onMessage:{addListener:f=>listener=f}}}
 w.document.querySelector('button').onclick=()=>w.document.querySelector('dl').remove()
 w.document.querySelectorAll('button')[1].onclick=()=>{assert.equal(w.document.querySelector('dl'),null);w.history.replaceState({},'',base+'photo/B')}
 w.eval(load('core.js')+'\n'+load('page.js'))
 const result=await new Promise(resolve=>listener({op:'advance',base,id:'A',target:'B',user:'test@example.org'},{url:'chrome-extension://test/panel.html'},resolve))
 assert.equal(result.value,true,result.error)
 assert.equal(w.location.href,base+'photo/B')
})
