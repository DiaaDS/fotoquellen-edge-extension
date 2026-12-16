(()=>{
const all=(s,p=document)=>Array.from(p.querySelectorAll(s))
const visible=e=>e.getClientRects().length&&getComputedStyle(e).visibility==='visible'
const label=e=>(e.getAttribute('aria-label')||e.title||e.innerText||'').trim()
const calls=()=>performance.getEntriesByType('resource').filter(x=>['fetch','xmlhttprequest'].includes(x.initiatorType))
const buttons=(name,p=document)=>all('button,[role="button"]',p).filter(e=>visible(e)&&label(e)===name&&!e.disabled&&e.getAttribute('aria-disabled')!=='true')
function only(a,name='Bedienelement'){if(a.length!==1)throw Error(name+' fehlt oder ist mehrdeutig ('+a.length+').');return a[0]}
const sleep=t=>new Promise(r=>setTimeout(r,t))
function changed(ms){
 return new Promise(resolve=>{
  const finish=()=>{clearTimeout(timer);o.disconnect();resolve()}
  const o=new MutationObserver(finish),timer=setTimeout(finish,ms)
  o.observe(document.body,{childList:true,subtree:true})
 })
}
function strip(){
 return all('[aria-label]').filter(visible).map(e=>{
  const m=label(e).match(/^Miniaturansicht des Stapels\s*\((\d+)\s*\/\s*insgesamt\s*(\d+)\)/)
  return m&&{e,n:+m[1],count:+m[2]}
 }).filter(Boolean)
}
async function expand(m){
 const initial=strip(),count=initial[0]?.count||0
 const ids=new Set([m.id])
 let current=m.id
 ticket=null
 for(let i=1;i<=count;i++){
  const a=strip().filter(x=>x.n===i&&x.count===count)
  if(a.length!==1||here()?.base!==m.base||here()?.id!==current)break
  const before=current
  a[0].e.click()
  for(let n=0;n<10&&here()?.id===before;n++)await sleep(100)
  if(here()?.base!==m.base||!here()?.id)break
  current=here().id;ids.add(current)
  if(ids.size===count)break
 }
 return {ids:[...ids],complete:count>1&&ids.size===count,current}
}
const here=()=>F.route(location.href)
function account(){
 const names=new Set(all('[aria-label]').map(e=>label(e).match(/^Google-(?:Konto|Account):[\s\S]*\(([^()\s]+@[^()\s]+)\)$/i)?.[1]?.toLowerCase()).filter(Boolean))
 return names.size===1?[...names][0]:''
}
function grid(){
 const links=all('a[href]').filter(e=>{const r=F.route(e.href);return r?.id&&r.base===here()?.base&&visible(e)})
 if(!links.length)throw Error('Keine sichtbaren Medienlinks. Übersicht laden oder Anmeldung prüfen.')
 let sc=links[0].parentElement
 while(sc&&!(sc.scrollHeight>sc.clientHeight+1&&/auto|scroll/.test(getComputedStyle(sc).overflowY)))sc=sc.parentElement
 sc=sc||document.scrollingElement
 const items=links.map(e=>{
  const img=e.querySelector('img')
  const d=(label(e)+' '+(img?.alt||'')).match(/(\d\d)\.(\d\d)\.(\d{4})/)
  const url=img?.currentSrc||img?.src||[e,...all('div,span',e)].map(x=>getComputedStyle(x).backgroundImage.match(/^url\("([^"]+)"\)$/)?.[1]).find(Boolean)
  const kind=(label(e)+' '+(img?.alt||'')).match(/\b(Fotostapel|Video|Foto)\b/)?.[1]||''
  return {id:F.route(e.href).id,kind,date:d?d[3]+'-'+d[2]+'-'+d[1]:'',thumb:/^https:\/\/[\w.-]+\.googleusercontent\.com\//.test(url)?url:''}
 })
 return {items,sc}
}
function details(){
 const clean=s=>(s||'').replace(/[\u200e\u200f]/g,'').trim()
 const fileLabel=x=>/^Dateiname\s*:/i.test(clean(label(x)))
 // Google Fotos rendert die Quellenzeile als sichtbaren Text innerhalb der
 // Detailansicht. Die umgebende Liste kann zusätzliche oder verschachtelte Listen haben.
 const candidates=all('dl,ul,ol,[role="list"]').filter(e=>visible(e)&&
  (all('[aria-label]',e).some(fileLabel)||/hochgeladen|uploaded|gesichert/i.test(e.innerText||'')))
 const lists=candidates.filter(e=>!candidates.some(other=>other!==e&&e.contains(other)))
 if(lists.length!==1)return null
 const list=lists[0], files=all('[aria-label]',list).filter(fileLabel).map(x=>clean(label(x)))
 const lines=list.innerText.split('\n').map(l=>l.trim()).filter(Boolean)
 const kind=document.title?.match(/^(Foto|Video)\s/)?.[1]||''
 return {id:here()?.id,kind,file:files.length===1?files[0]:'',source:F.source(lines),tag:list.tagName,lines:lines.filter(l=>/hochgeladen|uploaded/i.test(l))}
}
const dialogs=()=>all('dialog,[role="dialog"],[role="alertdialog"]').filter(visible)
function trashConfirmation(dialog){
 const txt=(dialog.innerText||dialog.textContent||'').trim()
 if(!/Papierkorb/i.test(txt)||!/verschieb|lösch/i.test(txt)||/Stapel|endgültig|dauerhaft|leeren|\b(?:[2-9]|\d{2,})\s+(?:Elemente|Fotos|Videos|Bilder)/i.test(txt))throw Error('Unklarer Papierkorb-Dialog.')
 const actions=all('button,[role="button"]',dialog).filter(e=>visible(e)&&!e.disabled&&e.getAttribute('aria-disabled')!=='true')
 const names=['In den Papierkorb verschieben','In Papierkorb verschieben','In den Papierkorb','Verschieben','Löschen']
 return only(actions.filter(e=>[label(e),e.innerText,e.textContent].some(v=>names.includes((v||'').trim().replace(/\s+/g,' ')))),'Papierkorb-Bestätigung')
}
let ticket,group
function countSelected(){
 const pattern=/^([\d.\s]+)\s+ausgewählt$/i
 const values=new Set()
 for(const x of all('span,div,strong,[aria-live],[role="status"]')){
  if(x.childElementCount>4)continue
  const m=x.textContent.trim().match(pattern)
  if(m&&visible(x))values.add(Number(m[1].replace(/\D/g,'')))
 }
 if(values.size===1)return [...values][0]
 if(!values.size&&!buttons('Auswahl aufheben').length&&!all('[role="checkbox"][aria-checked="true"]').some(visible))return 0
 return -1
}
function tile(id,base){
 const link=only(all('a[href]').filter(x=>visible(x)&&x.href===base+'photo/'+id))
 let container=link
 for(let i=0;i<4&&container;i++,container=container.parentElement){
  if(container!==link&&all('a[href]',container).filter(a=>F.route(a.href)?.id).length!==1)break
  const boxes=all('[role="checkbox"],input[type="checkbox"]',container).filter(visible)
  if(!boxes.length)continue
  const box=only(boxes)
  const names=[label(link),label(box),link.querySelector('img')?.alt||''].join(' ')
  if(/stapel|Fotos in dieser Reihe/i.test(names)||!/(Foto|Video)\s*[–-]/i.test(names))throw Error('Stapel oder unklarer Medientyp.')
  return box
 }
 throw Error('Auswahlfeld nicht eindeutig dem Medium zugeordnet.')
}
const marked=b=>b.checked===true||b.getAttribute('aria-checked')==='true'
async function groupStep(m){
 if(m.op==='groupBegin'){
  if(group||countSelected()!==0||!m.user||dialogs().length||!Array.isArray(m.ids)||m.ids.length<2||new Set(m.ids).size!==m.ids.length)throw Error('Keine eindeutige neue Gruppe.')
  group={ids:new Set(m.ids),done:new Set(),key:crypto.randomUUID(),user:m.user,invalid:false,dry:m.dry!==false}
  const interrupt=e=>{if(e.isTrusted&&group)group.invalid=true}
  for(const name of ['pointerdown','keydown','wheel'])document.addEventListener(name,interrupt,true)
  return group.key
 }
 const g=group
 function verify(){
  if(!g||g.invalid||g.key!==m.key||g.user!==m.user||account()!==g.user||location.href!==m.base||dialogs().length||countSelected()!==g.done.size)throw Error('Gruppenauswahl geändert. Abbruch.')
 }
 verify()
 if(m.op==='groupMark'){
  if(!g.ids.has(m.target)||g.done.has(m.target))throw Error('Unerwartete Medien-ID.')
  const box=tile(m.target,m.base)
  if(marked(box))throw Error('Unerwartete Markierung.')
  box.click()
  for(let n=0;n<20&&countSelected()!==g.done.size+1;n++)await sleep(150)
  const after=tile(m.target,m.base)
  const flag=after.getAttribute('aria-checked')
  if(countSelected()!==g.done.size+1||!marked(after))throw Error('Markierung nicht bestätigt · Anzahl '+countSelected()+' · Status '+(flag||'fehlt'))
  g.done.add(m.target);verify()
  return g.done.size
 }
 if(m.op!=='groupFinish'||g.done.size!==g.ids.size)throw Error('Gruppe unvollständig.')
 const trash=only(buttons('In den Papierkorb verschieben'))
 if(g.dry)only(buttons('Auswahl aufheben'))
 else if(m.confirmed!==true)throw Error('Bestätigung fehlt.')
 verify()
 group=null
 if(g.dry){only(buttons('Auswahl aufheben')).click();return {count:g.done.size,stage:'test'}}
 trash.click()
 for(let n=0;n<16;n++){
  await sleep(250)
  if(dialogs().length)return {count:g.done.size,stage:'confirm'}
  if(/in den Papierkorb verschoben/i.test(document.body.innerText||''))return {count:g.done.size,stage:'submitted'}
 }
 return {count:g.done.size,stage:'unknown'}
}
async function handle(m){
 if(m.op==='trashStatus'){
  if(location.href!==m.base+'trash'||!m.user||account()!==m.user)throw Error('Papierkorb oder Konto nicht eindeutig.')
  const prefix=m.base+'trash/'
  const ids=all('a[href]').map(a=>a.href.startsWith(prefix)?a.href.slice(prefix.length):'').filter(id=>/^[\w-]+$/.test(id))
  return [...new Set(ids)]
 }
 const r=here()
 if(!r||r.base!==m.base||r.id!==m.id)throw Error('Seite gewechselt.')
 if(m.op==='diag'){
  const start=performance.now()
  const open=buttons('Info öffnen')
  const probe=r.id&&!details()&&open.length===1&&!buttons('Info schließen').length
  if(probe){open[0].click();await sleep(3500)}
  const d=details()
  const requests=calls().filter(x=>x.startTime>=start)
  return {liste:d?.tag||'nicht erkannt',struktur:all('[aria-label]').filter(x=>/dateiname/i.test(label(x))).map(x=>[label(x).slice(0,12),x.tagName,x.parentElement.tagName]),listen:all('ul,ol,[role=list]').map(x=>[x.tagName,visible(x),/hochgeladen/i.test(x.innerText)]),quelle:d?.lines||[],kontolabel:!!account(),info:open.length,papierkorb:buttons('In den Papierkorb verschieben').length,
   medienlinks:all('a[href]').filter(e=>F.route(e.href)?.id).length,
   netzwerk:probe?{anfragen:requests.length,davonGoogleFotos:requests.filter(x=>new URL(x.name).origin===location.origin).length}:'Für Messung Info schließen und Diagnose erneut starten'}
 }
 if(!r.id){
  const user=account()
  if(!user||m.user&&user!==m.user)throw Error('Google-Konto nicht eindeutig oder gewechselt.')
  if(m.op==='user')return user
  if(m.op==='groupProgress')return {dialog:dialogs().length>0,submitted:/in den Papierkorb verschoben/i.test(document.body.innerText||'')}
  if(m.op.startsWith('group'))return groupStep(m)
  if(m.op==='probe'){
   if(!/^[\w-]+$/.test(m.target))throw Error('Ungültige ID.')
   const url=r.base+'photo/'+m.target
   const t=performance.now()
   const res=await fetch(url,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)})
   if(!res.ok||res.url!==url||account()!==user)throw Error('Direktabruf nicht verfügbar.')
   const template=document.createElement('template')
   template.innerHTML=await res.text()
   const lists=all('dl',template.content).filter(e=>all('[aria-label]',e).some(x=>/^Dateiname:/.test(label(x))))
   const src=lists.length===1?F.source(all('dd',lists[0]).map(x=>x.textContent.trim())):''
   return {src,ms:Math.round(performance.now()-t)}
  }
  const {items,sc}=grid()
  if(m.op==='start')sc.scrollTop=0
  if(m.op==='next')sc.scrollTop+=Math.max(1,Math.floor(sc.clientHeight*.65))
  return {items,y:sc.scrollTop,end:sc.scrollTop+sc.clientHeight>=sc.scrollHeight-3}
 }
 const guard=()=>{
  if(location.href!==m.base+'photo/'+m.id||account()&&account()!==m.user)throw Error('Konto oder Adresse geändert.')
 }
 guard()
 if(m.op==='expand'&&ticket&&m.key===ticket.key)return expand(m)
 if(m.op==='advance'){
  if(!/^[\w-]+$/.test(m.target)||dialogs().length||strip().length)return false
  const next=buttons('Nächstes Foto ansehen')
  if(next.length!==1)return false
  // Alte Details vor dem Seitenwechsel entfernen, damit keine Quelle übernommen wird.
  const close=buttons('Info schließen')
  if(close.length===1){
   close[0].click()
   for(let i=0;i<12&&details();i++)await sleep(100)
   if(details())return false
  }else if(details())return false
  const action=buttons('Nächstes Foto ansehen')
  if(action.length!==1)return false
  ticket=null;action[0].click()
  for(let i=0;i<15;i++){
   await sleep(100)
   if(here()?.base!==m.base)return false
   if(here()?.id===m.target)return true
   if(here()?.id!==m.id)return false
  }
  return false
 }
 if(m.op==='read'){
  ticket=null
  const start=Date.now()
  let clicked=0
  while(Date.now()-start<(m.background?7000:18000)){
   guard()
   const d=details()
   if(d&&(d.source||d.file&&Date.now()-start>=(m.background?4500:9000))){
    await sleep(650);guard()
    if(JSON.stringify(details())!==JSON.stringify(d))continue
    ticket={...d,stack:strip().length>0,canTrash:buttons('In den Papierkorb verschieben').length===1&&!dialogs().length,key:crypto.randomUUID()}
    return ticket
   }
   if(!d&&!buttons('Info schließen').length&&buttons('Info öffnen').length===1&&Date.now()-clicked>2500){
    clicked=Date.now();buttons('Info öffnen')[0].click()
   }
   if(!m.legacy&&typeof MutationObserver!=='undefined')await changed(700);else await sleep(400)
  }
  throw Error(buttons('Info schließen').length?'Bildinformationen geöffnet, Quellenzeile nicht eindeutig.':clicked?'Bildinformationen ließen sich nicht öffnen.':'Info-Schaltfläche nicht gefunden.')
 }
 if(m.op!=='trash'||!ticket||ticket.stack||m.key!==ticket.key||!m.source||!m.user||m.confirmed!==true)throw Error('Keine sichere Einzelprüfung.')
 ticket=null
 const verify=()=>{
  guard()
  const d=details()
  if(strip().length||!d||d.source!==m.source||d.file!==m.file||d.id!==m.id)throw Error('Abweichende Details.')
 }
 verify()
 if(dialogs().length)throw Error('Dialog bereits geöffnet.')
 only(buttons('In den Papierkorb verschieben'),'Papierkorb-Schaltfläche').click()
 const moved=()=>!dialogs().length&&here()?.base===m.base&&here().id!==m.id&&/in den Papierkorb verschoben/i.test(document.body.innerText)
 for(let i=0;i<40&&!dialogs().length;i++){
  await sleep(250)
  if(moved())return true
 }
 if(dialogs().length){
  const dialog=only(dialogs(),'Papierkorb-Dialog')
  const ok=trashConfirmation(dialog)
  verify()
  ok.click()
 }
 for(let i=0;i<40;i++){
  await sleep(250)
  if(moved())return true
 }
 throw Error('Verschiebung unbestätigt. Papierkorb manuell prüfen.')
}
chrome.runtime.onMessage.addListener((m,s,reply)=>{
 if(s.url!==chrome.runtime.getURL('panel.html'))return
 handle(m).then(value=>reply({value}),e=>reply({error:e.message}))
 return true
})
})()
