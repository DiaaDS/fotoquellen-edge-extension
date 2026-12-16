const {JSDOM}=require('jsdom')
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path')
const load=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8')
const base='https://photos.google.com/u/7/',source='Aus Drive for Desktop hochgeladen'
function fixture(kind){
 const w=new JSDOM('<button aria-label="In den Papierkorb verschieben"></button><dl><dd aria-label="Dateiname: A.jpg">A.jpg</dd>\n<dd>'+source+'</dd></dl>',{url:base+'photo/A',runScripts:'outside-only'}).window
 w.HTMLElement.prototype.getClientRects=()=>[{}]
 Object.defineProperty(w.HTMLElement.prototype,'innerText',{get(){return this.textContent}})
 Object.defineProperty(w,'crypto',{value:require('node:crypto').webcrypto})
 let listener,clicks=0
 w.chrome={runtime:{getURL:()=> 'chrome-extension://test/panel.html',onMessage:{addListener:f=>listener=f}}}
 let now=100000
 w.Date.now=()=>now
 w.setTimeout=(f,ms)=>setImmediate(()=>{now+=ms;f()})
 const move=()=>{w.history.replaceState({},'',base);w.document.body.insertAdjacentHTML('beforeend','<div>In den Papierkorb verschoben</div>')}
 w.document.querySelector('button').onclick=()=>{
  clicks++
  if(kind==='immediate')move()
  if(kind==='dialog'||kind==='alternate'||kind==='permanent'){
   const text=kind==='permanent'?'Endgültig löschen?':'In den Papierkorb verschieben?'
   const name=kind==='dialog'?'In den Papierkorb verschieben':'Löschen'
   w.document.body.insertAdjacentHTML('beforeend','<div role="dialog">'+text+'<button aria-label="'+name+'"></button></div>')
   w.document.querySelector('[role=dialog] button').onclick=()=>{w.document.querySelector('[role=dialog]').remove();move()}
  }
 }
 w.eval(load('core.js')+'\n'+load('page.js'))
 const send=m=>new Promise(resolve=>listener({base,id:'A',user:'test@example.org',...m},{url:'chrome-extension://test/panel.html'},resolve))
 return {send,clicks:()=>clicks}
}
for(const kind of ['immediate','dialog','alternate','permanent','unconfirmed']){
 test('Einzelverschiebung: '+kind,async()=>{
  const f=fixture(kind),read=await f.send({op:'read'})
  assert.ok(read.value,read.error)
  const result=await f.send({op:'trash',key:read.value.key,source,file:read.value.file,confirmed:true})
  if(kind==='unconfirmed')assert.match(result.error,/unbestätigt/)
  else if(kind==='permanent')assert.match(result.error,/Unklarer Papierkorb-Dialog/)
  else assert.equal(result.value,true,result.error)
  assert.equal(f.clicks(),1)
 })
}
