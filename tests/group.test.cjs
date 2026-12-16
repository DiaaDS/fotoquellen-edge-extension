const {JSDOM}=require('jsdom')
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path')
const load=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8')
for(const dry of [true,false])test('Gruppenauswahl '+(dry?'Testmodus':'simulierte Übergabe'),async()=>{
 const base='https://photos.google.com/u/7/'
 const w=new JSDOM('<button aria-label="Google-Konto: Test (test@example.org)"></button><span id="count"></span><button id="clear" aria-label="Auswahl aufheben"></button><button id="trash" aria-label="In den Papierkorb verschieben"></button>'+['A','B'].map(id=>'<div><a aria-label="Foto – 01.01.2020" href="'+base+'photo/'+id+'"></a><button role="checkbox" aria-checked="false"></button></div>').join(''),{url:base,runScripts:'outside-only'}).window
 w.HTMLElement.prototype.getClientRects=function(){return this.hidden?[]:[{}]}
 Object.defineProperty(w,'crypto',{value:require('node:crypto').webcrypto})
 let listener,marked=0,trash=0
 const boxes=[...w.document.querySelectorAll('[role=checkbox]')]
 w.document.querySelector('#clear').hidden=true
 const update=()=>{w.document.querySelector('#count').textContent=marked?marked+' ausgewählt':'';w.document.querySelector('#clear').hidden=!marked}
 for(const b of boxes)b.onclick=()=>{b.setAttribute('aria-checked','true');marked++;update()}
 w.document.querySelector('#clear').onclick=()=>{marked=0;update()}
 w.document.querySelector('#trash').onclick=()=>{
  trash++
  w.document.body.insertAdjacentHTML('beforeend','<div role="dialog">2 Elemente in den Papierkorb verschieben?</div>')
 }
 w.chrome={runtime:{getURL:()=> 'chrome-extension://test/panel.html',onMessage:{addListener:f=>listener=f}}}
 w.eval(load('core.js')+'\n'+load('page.js'))
 const send=m=>new Promise(resolve=>listener({base,id:'',user:'test@example.org',...m},{url:'chrome-extension://test/panel.html'},resolve))
 const begin=await send({op:'groupBegin',ids:['A','B'],dry})
 assert.ok(begin.value,begin.error)
 for(const target of ['A','B']){
  const res=await send({op:'groupMark',target,key:begin.value})
  assert.ok(res.value,res.error)
 }
 const finish=await send({op:'groupFinish',key:begin.value,confirmed:!dry})
 assert.equal(finish.value?.count,2,finish.error)
 assert.equal(finish.value?.stage,dry?'test':'confirm')
 assert.equal(trash,dry?0:1)
 if(dry)assert.equal(marked,0)
})
