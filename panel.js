'use strict'
const $=id=>document.getElementById(id), wait=n=>new Promise(r=>setTimeout(r,n))
let base,user,account,db,lib,viewer,mode='',stop=false,page=0,rows=new Map(),selected=new Set(),hits=[],unknown=0,checked=0,release
const ownedMedia=new Set(),closingMedia=new Set(),groupHandoffs=new Set()
const delayKey='fotoquellen.minimumDelay'
const allowedDelays=['1500','3000','6000','15000']
function restoreDelay(){
 const saved=localStorage.getItem(delayKey)
 if(allowedDelays.includes(saved))$('delay').value=saved
}
$('delay').onchange=()=>{
 if(allowedDelays.includes($('delay').value))localStorage.setItem(delayKey,$('delay').value)
}
restoreDelay()
const state=t=>$('state').textContent=t
function log(t){$('log').textContent=(new Date().toLocaleTimeString()+' '+t+'\n'+$('log').textContent).slice(0,16000)}
function guard(){if(stop)throw Error('Angehalten. Bereits ausgelöste Aktionen können noch abgeschlossen werden.')}
async function sleep(n){for(;n>0;n-=300){guard();await wait(Math.min(n,300))}guard()}
async function send(tab,op,id='',extra={}){
 const res=await chrome.tabs.sendMessage(tab,{op,base,id,user,...extra},{frameId:0})
 if(!res||res.error)throw Error(res?.error||'Keine Antwort.')
 return res.value
}
async function ready(tab,op,id='',extra={}){
 for(let i=0;i<80;i++){
  guard()
  const t=await chrome.tabs.get(tab)
  const atTarget=op!=='read'||t.url===base+'photo/'+id
  if(atTarget&&(t.status==='complete'||op==='read'&&!extra.legacy)){
   try{return await send(tab,op,id,extra)}catch(e){if(i>20||op==='read'&&!/Receiving end does not exist|Empfänger existiert nicht|Seite gewechselt|Konto oder Adresse geändert/.test(e.message))throw e}
  }
  await sleep(350)
 }
 throw Error('Zeitüberschreitung beim Laden.')
}
async function closeTab(id,path){
 if(id==null)return
 try{const t=await chrome.tabs.get(id);if(t.url===base+path)await chrome.tabs.remove(id)}catch{}
}
async function closeMedia(id){
 if(!ownedMedia.delete(id))return
 groupHandoffs.delete(id)
 try{
  const t=await chrome.tabs.get(id)
  // Nach einer Verschiebung kann Google zur Übersicht wechseln.
  if(t.url?.startsWith(base)||t.pendingUrl?.startsWith(base))await chrome.tabs.remove(id)
 }catch{}
}
window.addEventListener('pagehide',()=>{
 const ids=[...ownedMedia].filter(id=>!groupHandoffs.has(id))
 if(lib!=null)ids.push(lib)
 try{chrome.runtime.sendMessage({type:'closeWorkTabs',ids})?.catch(()=>{})}catch{}
})
async function closeViewer(delay=0){
 if(!viewer)return
 const id=viewer.tab;viewer=null
 if(!delay)return closeMedia(id)
 const task=wait(delay).then(()=>closeMedia(id)).finally(()=>closingMedia.delete(task))
 closingMedia.add(task)
}
function closeMediaLater(id){
 const task=wait(3000).then(()=>closeMedia(id)).finally(()=>closingMedia.delete(task))
 closingMedia.add(task)
}
async function watchGroup(id,stage){
 try{
  if(stage!=='submitted'){
   let confirmed=false
   for(let i=0;i<300;i++){
    await wait(1000)
    const t=await chrome.tabs.get(id)
    if(!t.url?.startsWith(base))return
    try{
     const p=await send(id,'groupProgress')
     if(p.submitted){confirmed=true;break}
    }catch{}
   }
   if(!confirmed){log('Gruppenfenster bleibt zur Kontrolle geöffnet.');return}
  }
  closeMediaLater(id)
 }catch{}
}
async function openLib(){
 const old=lib
 lib=(await chrome.tabs.create({active:false,url:base})).id
 await closeTab(old,'')
 return ready(lib,'user')
}
function openDB(){
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open('fotoquellen-'+account,1)
  req.onupgradeneeded=()=>req.result.createObjectStore('media',{keyPath:'id'})
  req.onsuccess=()=>resolve(req.result)
  req.onerror=()=>reject(req.error)
 })
}
function storage(items,action='put'){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('media',action==='getAll'?'readonly':'readwrite'),s=tx.objectStore('media')
  let result
  if(action==='getAll')result=s.getAll()
  else if(action==='clear')s.clear()
  else for(const {thumb,...item} of items)s.put(item)
  tx.oncomplete=()=>resolve(result?.result)
  tx.onabort=()=>reject(tx.error)
 })
}
async function active(){
 const [tab]=await chrome.tabs.query({active:true,currentWindow:true})
 const r=tab?.url&&F.route(tab.url)
 if(!r)throw Error('Google-Fotos-Übersicht oder Einzelbild öffnen und nach Installation neu laden.')
 return {...r,tab:tab.id}
}
async function connect(){
 const a=await active()
 await closeTab(lib,'');lib=null
 release?.();release=null
 db?.close();db=null;rows.clear();selected.clear();user='';base=a.base
 $('source').value='*';$('from').value=$('to').value='';page=0
 $('user').textContent='Verbindung läuft …';$('log').textContent='';$('result').textContent=''
 refresh()
 user=await openLib()
 account=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(user))),x=>x.toString(16).padStart(2,'0')).join('')
 await new Promise((resolve,reject)=>navigator.locks.request(account,{ifAvailable:true},lock=>{
  if(!lock)return reject(Error('Konto bereits in einem anderen Seitenbereich geöffnet.'))
  return new Promise(done=>{release=done;resolve()})
 }).catch(reject))
 db=await openDB()
 const cache=await storage(null,'getAll')
 F.merge(rows,cache.filter(r=>r.account===account))
 $('user').textContent=user
 refresh()
 const drive='Aus Drive for Desktop hochgeladen'
 if([...$('source').options].some(o=>o.value===drive)){$('source').value=drive;refresh()}
 state('Verbunden · '+rows.size+' Einträge im lokalen Index')
}
async function mediaTab(id,windowed){
 const url=base+'photo/'+id
 let tab
 if(!windowed||!chrome.windows?.create)tab=await chrome.tabs.create({url,active:false})
 else{
  const win=await chrome.windows.create({url,type:'popup',focused:true,width:1040,height:760})
  tab=win.tabs?.[0]||(await chrome.tabs.query({windowId:win.id}))[0]
 }
 ownedMedia.add(tab.id)
 return tab
}
async function read(r,legacy=true,windowed=false){
 await closeViewer()
 guard()
 if(await send(lib,'user')!==user)throw Error('Kontowechsel.')
 const t=await mediaTab(r.id,windowed)
 viewer={tab:t.id,id:r.id}
 let d
 try{d=await ready(t.id,'read',r.id,{legacy,background:!windowed})}
 catch(e){
  if(!windowed&&/Bildinformationen|Info-Schaltfläche|Zeitüberschreitung/.test(e.message))return read(r,legacy,true)
  throw e
 }
 if(d.id!==r.id||await send(lib,'user')!==user)throw Error('Konto oder Medium gewechselt.')
 return {...d,account}
}
function reusableReader(){
 let tab=null,focused=false
 return {
  get id(){return tab?.id},
  async read(r){
   if(!tab)tab=await mediaTab(r.id,false)
   else{
    let current=null
    try{current=F.route((await chrome.tabs.get(tab.id)).url||'')}catch{}
    let advanced=current?.id===r.id
    if(current?.base===base&&current.id&&!advanced){
     try{advanced=await send(tab.id,'advance',current.id,{target:r.id})}catch{}
    }
    if(!advanced)await chrome.tabs.update(tab.id,{url:base+'photo/'+r.id})
   }
   try{return await ready(tab.id,'read',r.id,{legacy:false,background:!focused})}
   catch(e){
    if(focused||!/Bildinformationen|Info-Schaltfläche|Zeitüberschreitung/.test(e.message)||!chrome.windows?.create)throw e
    await chrome.windows.create({tabId:tab.id,type:'popup',focused:true,width:1040,height:760})
    focused=true
    return ready(tab.id,'read',r.id,{legacy:false,background:false})
   }
  },
  async close(){if(tab){await closeMedia(tab.id);tab=null}}
 }
}
const locked=r=>r.stack||r.kind==='Fotostapel'||r.pending
const chosen=()=>hits.filter(r=>selected.has(r.id))
const chosenSource=()=>F.selectionSource(chosen(),$('source').value)
async function members(r,d,tab,enqueue=()=>{}){
 if(!d.stack&&!r.stack&&r.kind!=='Fotostapel')return
 r.stack=true
 if(r.member||r.expanded)return
 const group=await send(tab,'expand',r.id,{key:d.key})
 if(await send(lib,'user')!==user)throw Error('Konto gewechselt.')
 const items=[]
 for(const id of group.ids){
  if(id===r.id)continue
  const child=rows.get(id)||{id,account,date:''}
  child.stack=true;child.member=true;child.parent=r.id
  rows.set(id,child);items.push(child);enqueue(child)
 }
 if(items.length)await storage(items)
 r.expanded=group.complete
 if(!group.complete)log('Stapel unvollständig · gesperrt')
 return group.current
}
function stats(){
 $('stats').replaceChildren()
 for(const [n,title] of [[checked,'geprüft'],[hits.length,'gefunden'],[selected.size,'ausgewählt'],[unknown,'unbekannt']]){
  const el=document.createElement('div'),b=document.createElement('b')
  b.textContent=n;el.append(b,' '+title);$('stats').append(el)
 }
 $('progress').max=rows.size||1;$('progress').value=checked
 const busy=!!mode
 const activeRows=[...rows.values()].filter(r=>!r.sent)
 $('coverage').textContent=activeRows.length+' erfasst · '+(activeRows.length-checked)+' offen · '+activeRows.filter(r=>r.stack).length+' Stapelaufnahmen gesperrt · '+activeRows.filter(r=>r.stack&&!r.expanded&&!r.member).length+' Stapel offen'
 $('compare').disabled=busy||!db
 $('stacks').disabled=busy&&mode!=='scan'
 const drive=[...rows.values()].filter(r=>r.done&&!r.sent&&r.source==='Aus Drive for Desktop hochgeladen')
 const fotos=drive.filter(r=>r.kind==='Foto').length,videos=drive.filter(r=>r.kind==='Video').length
 $('totals').textContent='Drive for Desktop · '+drive.length+' Treffer · '+fotos+' Fotos · '+videos+' Videos · '+(drive.length-fotos-videos)+' ohne Typ'
 $('sample').disabled=busy||!db
 for(const id of ['single','connect','diag','start','resume','clear','remove','source','from','to','all','none','dry'])$(id).disabled=busy||(!db&&!['connect','diag'].includes(id))
 if(mode==='scan')for(const id of ['source','from','to','all','none'])$(id).disabled=false
 const valid=!!chosenSource()&&selected.size===chosen().length
 $('remove').disabled||=!valid
 $('removeHint').textContent=busy?'Bitte warten oder den laufenden Scan pausieren.':
  !db?'Zuerst das Konto verbinden.':!selected.size?'Medien auswählen oder „Alle gefilterten Bilder auswählen“ drücken.':
  !valid?'Bitte nur Medien derselben bestätigten Quelle auswählen.':selected.size+' Medien · '+chosenSource()
 $('remove').textContent=$('dry').checked?'Auswahl im Testmodus prüfen':'Ausgewählte Bilder löschen'
 $('group').disabled=busy||!db
 $('reviewPending').disabled=busy||!db||![...rows.values()].some(r=>r.pending&&r.source==='Aus Drive for Desktop hochgeladen')
 $('verifyTrash').disabled=busy||!db||![...rows.values()].some(r=>r.pending)
 $('delay').disabled=busy
 if($('group').checked){
  $('remove').textContent=selected.size===1?($('dry').checked?'Einzelbild im Testmodus prüfen':'Einzelbild löschen'):($('dry').checked?'Gruppe im Testmodus prüfen':'Gruppenlöschung vorbereiten')
 }
 $('pause').disabled=$('stop').disabled=mode!=='scan'
 $('cancel').disabled=!['batch','review','sample'].includes(mode)
 $('remove').className=$('dry').checked?'main':'danger'
}
function refresh(){
 const all=[...rows.values()].filter(r=>!r.sent),s=$('source'),last=s.value
 const done=all.filter(r=>r.done)
 checked=done.length;unknown=done.filter(r=>!r.source).length
 s.replaceChildren(new Option('Alle Quellen','*'),new Option('Unbekannt',''))
 for(const name of [...new Set(done.map(r=>r.source).filter(Boolean))].sort())s.add(new Option(name,name))
 if([...s.options].some(o=>o.value===last)&&s.dataset.init)s.value=last
 s.dataset.init='1'
 hits=F.filter(all,s.value,$('from').value,$('to').value)
 if($('stacks').checked)hits=hits.filter(r=>r.stack)
 for(const id of selected)if(locked(rows.get(id)||{}))selected.delete(id)
 draw()
}
function draw(){
 const g=$('gallery');g.replaceChildren()
 const pages=Math.max(1,Math.ceil(hits.length/18))
 page=Math.min(page,pages-1)
 $('page').textContent=(page+1)+' / '+pages
 $('prev').disabled=!page;$('next').disabled=page===pages-1
 for(const r of hits.slice(page*18,page*18+18)){
  const el=document.createElement('article'),l=document.createElement('label'),c=document.createElement('input'),a=document.createElement('a')
  if(r.thumb){
   const img=new Image();img.referrerPolicy='no-referrer';img.loading='lazy';img.alt='Vorschau';img.src=r.thumb;l.append(img)
  }
  c.type='checkbox';c.checked=selected.has(r.id);c.disabled=!!locked(r)||!!mode&&mode!=='scan'
  if(locked(r))l.append(r.pending?'Verschiebung prüfen':'Stapel · geschützt')
  c.onchange=()=>{if(c.checked)selected.add(r.id);else selected.delete(r.id);stats()}
  l.append(c,r.date||'Ohne Datum',document.createElement('br'),r.source||'Unbekannt')
  a.href=base+'photo/'+r.id;a.target='_blank';a.rel='noreferrer';a.textContent=r.file?.replace(/^Dateiname:\s*/,'')||'Medium öffnen'
  el.append(l,a)
  if(r.pending){
   const review=document.createElement('button')
   review.textContent='Offene Verschiebung prüfen'
   review.disabled=!!mode
   review.onclick=()=>run('review',async()=>{
    if(!confirm('Hast du in Google Fotos den Papierkorb geprüft und ist dieses Medium noch in der Mediathek? Es wird nur erneut gelesen.'))return
    await openLib()
    const d=await read(r,true,true)
    F.check({...r,pending:false},d,r.source)
    r.pending=false
    await storage([r])
    state('Medium erneut geprüft und freigegeben. Nichts verschoben.')
   })
   el.append(review)
  }
  g.append(el)
 }
 stats()
}
async function scan(resume=false,sample=false){
 selected.clear()
 state('Verbinde mit der Mediathek …')
 await openLib()
 let indexing=true,problem,failures=0
 const queue=[],queued=new Set()
 const enqueue=r=>{
  if(!r.sent&&!r.pending&&!queued.has(r.id)&&(!r.done||!r.kind&&r.source==='Aus Drive for Desktop hochgeladen'||r.stack&&!r.member&&!r.expanded)){
   queued.add(r.id);queue.push(r)
  }
 }
 for(const r of rows.values())enqueue(r)
 const show=()=>state((indexing?'Übersicht läuft':'Übersicht erfasst')+' · '+rows.size+' erfasst · '+checked+' geprüft · '+[...rows.values()].filter(r=>!r.done&&!r.sent).length+' offen')
 const collect=async()=>{
 if(!resume||localStorage.getItem(account)!=='indexed'||![...rows.values()].some(r=>!r.done&&!r.sent)){
 if(!sample)localStorage.removeItem(account)
 await ready(lib,'start')
 let end=0,last=-1,stuck=0
 while(end<5){
  await sleep(end?2000:850)
  const v=await ready(lib,'grid')
  if(sample)v.items=v.items.slice(0,5)
  const added=F.merge(rows,v.items.map(x=>({...x,account})))
  const updated=[]
  for(const x of v.items){
   const r=rows.get(x.id)
   if(x.thumb)r.thumb=x.thumb
   if(!r.date&&x.date){r.date=x.date;updated.push(r)}
   if(x.kind==='Fotostapel'&&!r.stack){r.stack=true;updated.push(r)}
   if(!r.kind&&x.kind){r.kind=x.kind;updated.push(r)}
  }
  if(updated.length)await storage(updated)
  if(added.length)await storage(added)
  for(const r of added)enqueue(r)
  for(const r of updated)enqueue(r)
  if(sample)break
  show()
  $('progress').max=rows.size||1
  end=v.end&&!added.length?end+1:0
  stuck=v.y===last&&!v.end?stuck+1:0;last=v.y
  if(stuck>6)throw Error('Scrollen blockiert. Übersicht prüfen.')
  if(!v.end)await send(lib,'next')
 }
 if(!sample)localStorage.setItem(account,'indexed')
 }
 }
 const collector=collect().catch(e=>{problem??=e;stop=true}).finally(()=>{indexing=false})
 if(sample)await collector
 let cursor=0,nextStart=0,lastRefresh=0
 const reader=reusableReader()
 async function worker(){
 while(true){
  guard()
  const r=queue[cursor++]
  if(!r)cursor=queue.length
  if(sample&&cursor>5)return
  if(!r){if(!indexing)return;await sleep(600);continue}
  const start=Math.max(Date.now(),nextStart)
  nextStart=start+Number($('delay').value)
  if(!sample)await sleep(start-Date.now())
  show()
  let d
  for(let i=0;i<3;i++){
   try{
    guard()
    if(await send(lib,'user')!==user)throw Error('Konto gewechselt.')
    const data=await reader.read(r)
    if(data.id!==r.id||await send(lib,'user')!==user)throw Error('Konto oder Medium gewechselt.')
    await members(r,data,reader.id,enqueue)
    d=data;break
   }catch(e){
    guard();log(r.id+' · '+e.message)
    if(/Konto|gewechselt/.test(e.message))throw e
    // Retry backoff is separate from the user's saved minimum interval.
    if(i<2)await sleep(3000*2**i)
   }
  }
  if(!d){
   if(++failures>=3)throw Error('Drei Medien nicht lesbar. Anmeldung und Diagnose prüfen.')
  }else{
   failures=0
   Object.assign(r,{done:true,file:d.file,source:d.source,kind:d.kind||r.kind||''})
   await storage([r])
   if(Date.now()-lastRefresh>1000){refresh();show();lastRefresh=Date.now()}
  }
  if(sample)await sleep(+$('delay').value)
 }
 }
 const work=()=>worker().catch(e=>{problem??=e;stop=true})
 try{await Promise.all([collector,work()])}
 finally{await reader.close();refresh()}
 if(problem)throw problem
 guard()
 state('Durchlauf beendet · '+[...rows.values()].filter(r=>!r.done&&!r.sent).length+' offen. Vollständigkeit der Übersicht prüfen.')
}
async function groupBatch(list,source,dry,confirmed){
 if(list.length<2||!dry&&!confirmed)throw Error('Keine bestätigte Gruppe.')
 await openLib()
 let n=0
 const reader=reusableReader()
 try{await F.batch(list,source,true,false,async r=>{
  guard()
  state('Quelle prüfen · '+(n+1)+' / '+list.length)
  if(await send(lib,'user')!==user)throw Error('Konto gewechselt.')
  const d={...await reader.read(r),account}
  if(d.id!==r.id)throw Error('Medium gewechselt.')
  if(d.stack){r.stack=true;await storage([r])}
  return d
 },()=>{throw Error('Einzelaktion gesperrt.')},async()=>{
  n++
  if(n<list.length)await sleep(+$('delay').value)
 })}finally{await reader.close()}
 guard()
 const win=await chrome.windows.create({url:base,type:'popup',focused:false,width:1040,height:760})
 const tab=(win.tabs?.[0]||(await chrome.tabs.query({windowId:win.id}))[0]).id
 ownedMedia.add(tab)
 let handoff=false
 try{
  await ready(tab,'start')
  const ids=list.map(r=>r.id),left=new Set(ids)
  const key=await send(tab,'groupBegin','',{ids,dry})
  let end=0,last=-1,stuck=0
  while(left.size){
   await sleep(900)
   const v=await ready(tab,'grid')
   for(const item of v.items){
    if(!left.has(item.id))continue
    guard()
    if(item.kind==='Fotostapel')throw Error('Stapel erkannt. Abbruch.')
    await send(tab,'groupMark','',{target:item.id,key})
    left.delete(item.id)
   }
   state('Gruppe markieren · '+(ids.length-left.size)+' / '+ids.length)
   if(!left.size)break
   end=v.end?end+1:0;stuck=v.y===last?stuck+1:0;last=v.y
   if(end>=5||stuck>8)throw Error('Gruppe unvollständig. Keine Verschiebung.')
   if(!v.end)await send(tab,'next')
  }
  if(await send(lib,'user')!==user)throw Error('Konto geändert.')
  guard()
  if(!dry){
   for(const r of list){r.pending=true;await storage([r])}
   guard()
  }
  if(!dry){handoff=true;groupHandoffs.add(tab)}
  const result=await send(tab,'groupFinish','',{key,confirmed})
  const count=result.count
  if(count!==list.length)throw Error('Abweichende Gruppengröße.')
  selected.clear()
  if(!dry)await chrome.windows.update(win.id,{focused:true})
  const report=dry?count+' gemeinsam markiert · Auswahl aufgehoben · nichts verschoben':
   result.stage==='confirm'?count+' markiert · Bitte im geöffneten Google-Fotos-Fenster bestätigen.':
   result.stage==='submitted'?count+' · Google meldet Verschiebung. Papierkorb prüfen.':
   count+' · Ergebnis unklar. Google-Fotos-Fenster und Papierkorb prüfen.'
  state(report);log(source+' · '+report)
  if(handoff)void watchGroup(tab,result.stage)
 }finally{if(!handoff)await closeMedia(tab)}
}
async function runBatch(){
 const list=chosen(),s=chosenSource(),dry=$('dry').checked
 if(!s||list.length!==selected.size)throw Error('Bitte Medien derselben bestätigten Quelle auswählen.')
 for(const r of list)F.check(r,r,s)
 let confirmed=false
 if(!dry){
  $('question').textContent=user+'\n'+s+'\n'+list.length+' Medien in den Google-Fotos-Papierkorb verschieben? Synchronisierte Geräte können betroffen sein.'
  if(F.useGroup($('group').checked,list.length))$('question').textContent+='\nDie endgültige Bestätigung erfolgt in Google Fotos.'
  const dlg=$('ask');dlg.returnValue='no'
  dlg.showModal()
  await new Promise(ok=>dlg.onclose=ok)
  if(dlg.returnValue!=='yes'){state('Abgebrochen');return}
  confirmed=true
 }
 if(F.useGroup($('group').checked,list.length))return groupBatch(list,s,dry,confirmed)
 let n=0
 await openLib()
 const reader=dry?reusableReader():null
 try{await F.batch(list,s,dry,confirmed,async r=>{
  state((dry?'Test':'Papierkorb')+' · '+(n+1)+' / '+list.length)
  let d
  if(dry){
   if(await send(lib,'user')!==user)throw Error('Konto gewechselt.')
   d={...await reader.read(r),account}
  }
  else{
   const checkTab=await chrome.tabs.create({active:false,url:base})
   try{
    const [photo,identity]=await Promise.allSettled([read(r,false,false),ready(checkTab.id,'user')])
    if(identity.status!=='fulfilled'||identity.value!==user)throw Error('Kontoprüfung fehlgeschlagen.')
    if(photo.status!=='fulfilled')throw photo.reason
    d=photo.value
   }finally{await closeTab(checkTab.id,'')}
  }
  if(d.stack){r.stack=true;await storage([r])}
  return d
 },async(r,d)=>{
  guard()
  if(await send(lib,'user')!==user)throw Error('Kontowechsel.')
  guard()
  r.pending=true;await storage([r]);guard()
  await send(viewer.tab,'trash',r.id,{key:d.key,source:s,file:r.file,confirmed})
  r.sent=true;r.pending=false;selected.delete(r.id);await storage([r])
  await closeViewer(3000)
 },async r=>{
  n++;log((dry?'Würde verschieben · ':'Verschoben · ')+r.file+' · '+r.id)
  await closeViewer()
  if(n<list.length)await sleep(+$('delay').value)
 })}finally{await reader?.close()}
 state(n+(dry?' erfolgreich geprüft · nichts geändert':' in den Papierkorb verschoben')+' · '+(list.length-n)+' offen')
}
async function run(name,fn){
 if(mode)return
 mode=name;stop=false;draw()
 try{await fn()}catch(e){state(e.message);log(e.message)}
 finally{await closeViewer();await Promise.all([...closingMedia]);mode='';$('dry').checked=true;refresh()}
}
$('connect').onclick=()=>run('connect',connect)
$('single').onclick=()=>run('single',async()=>{
 const a=await active()
 if(a.base!==base||!a.id)throw Error('Einzelbild im verbundenen Konto öffnen.')
 selected.clear()
 await openLib()
 const d=await read(a)
 const r={date:'',...rows.get(a.id),account,id:a.id,file:d.file,source:d.source,kind:d.kind,done:true,sent:false}
 const current=await members(r,d,viewer.tab)
 if(current)viewer.id=current
 await storage([r]);rows.set(r.id,r)
 if(r.expanded){
  for(const child of [...rows.values()].filter(x=>x.parent===r.id&&!x.done&&!x.sent)){
   guard()
   const detail=await read(child)
   Object.assign(child,{done:true,file:detail.file,source:detail.source,kind:detail.kind})
   await storage([child])
  }
 }
 state((d.source||'Quelle unbekannt')+(r.stack?' · Stapel geschützt':''))
})
$('compare').onclick=()=>run('compare',async()=>{
 const group=[...rows.values()].filter(r=>r.done&&!r.sent&&!locked(r)&&r.source)
 const sample=[...new Map(group.map(r=>[r.source,r])).values()].slice(0,3)
 if(!sample.length)throw Error('Zuerst ein Einzelbild prüfen.')
 await openLib()
 let old=0,fast=0,matched=0,direct=0
 for(const r of sample){
  guard()
  state('Vergleiche Abrufe · '+(matched+1)+' / '+sample.length)
  let probe
  try{probe=await send(lib,'probe','',{target:r.id})}catch{log('Direktabruf nicht verfügbar.')}
  $('result').textContent='Direktabruf · '+(probe?.src===r.source?'Quelle bestätigt':'keine bestätigte Quellenzeile')
  let t=performance.now()
  const a=await read(r,true,true);await closeViewer();old+=performance.now()-t
  t=performance.now()
  const b=await read(r,false,true);await closeViewer();fast+=performance.now()-t
  F.check(r,a,r.source);F.check(r,b,r.source)
  matched++
  log('Vergleich '+matched+' · identisch · vollständig '+Math.round(old)+' ms · früh '+Math.round(fast)+' ms (kumuliert)')
  if(probe?.src===b.source)direct++
 }
 $('result').textContent=matched+' identische Quellen · Direktabruf '+direct+'/'+matched+' · vollständiges Laden '+(old/1000).toFixed(1)+' s · früher Start '+(fast/1000).toFixed(1)+' s'
 state('Vergleich abgeschlossen · nichts geändert')
})
$('diag').onclick=()=>run('diag',async()=>{
 const a=await active()
 const d=await chrome.tabs.sendMessage(a.tab,{...a,op:'diag'},{frameId:0})
 $('result').textContent=JSON.stringify(d.value||d.error,null,2)
})
$('start').onclick=()=>run('scan',scan)
async function sampleLive(){
 await openLib()
 const grid=await ready(lib,'grid')
 const items=grid.items.slice(0,5)
 const reader=reusableReader()
 let recognized=0,n=0
 try{for(const item of items){
  guard();state('Stichprobe prüfen · '+(n+1)+' / '+items.length)
   if(await send(lib,'user')!==user)throw Error('Konto gewechselt.')
   const d=await reader.read(item)
   if(d.source)recognized++
   log('Stichprobe · '+item.id+' · '+(d.source||'Quelle unbekannt'))
  n++
  if(item!==items.at(-1))await sleep(+$('delay').value)
 }}finally{await reader.close()}
 state('Stichprobe · '+recognized+' / '+items.length+' Quellen erkannt · nichts verschoben')
}
$('sample').onclick=()=>run('sample',sampleLive)
$('resume').onclick=()=>run('scan',()=>scan(true))
$('pause').onclick=$('stop').onclick=$('cancel').onclick=()=>{stop=true;state('Halte an …')}
$('stop').onclick=()=>{localStorage.removeItem(account);stop=true;state('Breche ab …')}
$('remove').onclick=()=>run('batch',runBatch)
$('verifyTrash').onclick=()=>run('verifyTrash',async()=>{
 const pending=[...rows.values()].filter(r=>r.pending)
 if(!pending.length)return
 state('Google-Fotos-Papierkorb abgleichen …')
 const tab=await chrome.tabs.create({active:false,url:base+'trash'})
 try{
  const ids=new Set(await ready(tab.id,'trashStatus'))
  const found=pending.filter(r=>ids.has(r.id))
  for(const r of found){r.sent=true;r.pending=false;selected.delete(r.id)}
  if(found.length)await storage(found)
  state(found.length+' im Papierkorb bestätigt · '+(pending.length-found.length)+' weiterhin ungeklärt.')
  log('Papierkorb abgeglichen · '+found.length+' bestätigt')
 }finally{await closeTab(tab.id,'trash')}
})
$('reviewPending').onclick=()=>run('review',async()=>{
 const pending=new Map([...rows.values()].filter(r=>r.pending&&!r.stack&&r.kind!=='Fotostapel'&&r.source==='Aus Drive for Desktop hochgeladen').map(r=>[r.id,r]))
 const total=pending.size
 if(!total)return
 state('Offene Drive-Vorgänge erneut prüfen · 0 / '+total)
 await openLib()
 let released=0,checked=0
 for(const r of pending.values()){
  guard()
  state('Offene Vorgänge prüfen · '+(checked+1)+' / '+total)
  try{
   const d=await read(r,true,true)
   F.check({...r,pending:false},d,r.source)
   if(!d.canTrash)throw Error('Papierkorb-Aktion nicht verfügbar.')
   r.pending=false;await storage([r]);released++
  }catch(e){guard();log('Weiterhin gesperrt · '+e.message)}
  finally{await closeViewer()}
  checked++
 }
 state(released+' / '+total+' erneut bestätigt · übrige bleiben gesperrt. Nichts verschoben.')
 log('Prüfung offener Vorgänge · '+released+' / '+total)
})
$('dry').onchange=stats
$('group').onchange=stats
$('clear').onclick=()=>run('clear',async()=>{
 if(confirm('Index dieses Kontos lokal löschen? Google Fotos bleibt unverändert.')){
 await storage(null,'clear');localStorage.removeItem(account);rows.clear();selected.clear();$('log').textContent='';state('Index geleert')}
})
for(const id of ['source','from','to','stacks'])$(id).onchange=()=>{page=0;selected.clear();refresh()}
$('all').onclick=()=>{selected=new Set(hits.filter(r=>!locked(r)&&r.source).map(r=>r.id));draw()}
$('none').onclick=()=>{selected.clear();draw()}
$('prev').onclick=()=>{page--;draw()}
$('next').onclick=()=>{page++;draw()}
$('theme').onclick=()=>{const s=document.documentElement.style;s.colorScheme=(s.colorScheme|| (matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'))==='dark'?'light':'dark'}
refresh()
active().then(()=>$('connect').click()).catch(()=>state('Bitte Google Fotos öffnen.'))
