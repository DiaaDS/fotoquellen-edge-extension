const F = (()=>{
 function route(url){
  const u=new URL(url)
  if(u.origin!=='https://photos.google.com')return null
  const m=u.pathname.match(/^(\/u\/\d+)?\/(?:photo\/([\w-]+)\/?)?$/)
  return m&&{base:u.origin+(m[1]||'')+'/',id:m[2]||''}
 }
 function source(lines){
  const hits=lines.map(s=>s.trim().replace(/\s+/g,' ')).filter(s=>/hochgeladen|uploaded/i.test(s))
  return hits.length===1 && /^(?:(?:Aus|Von|Über|Mit|Vom|Auf|Im|Per) .{1,110} hochgeladen|Hochgeladen (?:von|aus|über|mit|auf) .{1,110}|Uploaded (?:from|via|using|by) .{1,110})$/i.test(hits[0])?hits[0]:''
 }
 function filter(rows,s,a,b){
  return rows.filter(r=>r.done&&(s==='*'||s===r.source)&&(!a||r.date>=a)&&(!b||r.date&&r.date<=b))
 }
 function check(r,v,s){
  if(r.stack||v.stack||r.kind==='Fotostapel'||r.pending)throw Error('Stapel oder ungeklärte Verschiebung gesperrt.')
  if(!s||s==='*'||!r.done||!r.account||!r.id||r.source!==s||v.source!==s||
   ['id','account','file'].some(k=>r[k]!==v[k]))throw Error('Quelle, Konto, Datei oder ID unklar oder geändert.')
 }
 async function batch(rows,s,dry,confirmed,read,trash,report){
  if(!rows.length||(!dry&&confirmed!==true))throw Error('Bestätigung fehlt.')
  if(new Set(rows.map(r=>r.id)).size!==rows.length||rows.some(r=>r.account!==rows[0].account))throw Error('Doppelte ID oder gemischte Konten.')
  for(const r of rows)check(r,r,s)
  for(const r of rows){
   const v=await read(r)
   check(r,v,s)
   if(!dry)await trash(r,v)
   await report(r)
  }
 }
 function merge(map,items){
  const added=[]
  for(const x of items)if(!map.has(x.id)){map.set(x.id,x);added.push(x)}
  return added
 }
 function useGroup(enabled,count){return enabled&&count>=2}
 function selectionSource(list,filter){
  if(!list.length||list.some(r=>!r.source||!r.done||r.stack||r.pending||r.kind==='Fotostapel'))return ''
  const s=list[0].source
  return list.every(r=>r.source===s)&&(filter==='*'||filter===s)?s:''
 }
 return {route,source,filter,check,batch,merge,useGroup,selectionSource}
})()
if(typeof module!=='undefined')module.exports=F
;
