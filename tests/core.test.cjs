const test=require('node:test'),a=require('node:assert/strict'),F=require('../core')
const source='Aus Drive for Desktop hochgeladen'
test('Auswahl mit einheitlicher Quelle funktioniert auch bei Alle Quellen',()=>{
 const x={source,done:true},y={source,done:true}
 a.equal(F.selectionSource([x,y],'*'),source)
 a.equal(F.selectionSource([x,{...y,source:'Von Android hochgeladen'}],'*'),'')
 a.equal(F.selectionSource([{...x,pending:true}],'*'),'')
 a.equal(F.selectionSource([x],'Andere Quelle'),'')
})
test('Einzelmedium verwendet auch bei aktivierter Gruppe den Einzelpfad',()=>{
 a.equal(F.useGroup(true,1),false)
 a.equal(F.useGroup(true,2),true)
 a.equal(F.useGroup(false,2),false)
})
test('Stapel, unbestätigte Aktionen, Konto- und ID-Konflikte sperren',async()=>{
 for(const group of [[{...r,stack:true}],[{...r,pending:true}],[r,r],[r,{...r,id:'B',account:'anderes'}]]){
  await a.rejects(F.batch(group,source,false,true,x=>x,()=>a.fail(),()=>{}))
 }
 a.throws(()=>F.check(r,{...r,stack:true},source))
})
const r={account:'abc',file:'Dateiname: A.jpg',id:'A',date:'2020-07-31',source,done:true}
const items=[r,{...r,id:'B',source:''},{...r,id:'C',source:'Von einem Android-Gerät hochgeladen'},{...r,id:'D',date:'2021-01-01'}]
test('Einzelfoto – beobachtete Quellenzeile',()=>{
 a.equal(F.source(['Details','A.jpg',source,'Gesichert (1 MB)']),source)
 for(const x of [[],[source,source],[source,items[2].source],['Dateiname: '+source],['hochgeladen']])a.equal(F.source(x),'')
})
test('Mehrfachscan – 50.000 IDs mit Überlappungen',()=>{
 const map=new Map()
 for(let n=0;n<50000;n+=50)F.merge(map,Array.from({length:100},(_,j)=>({id:String((n+j)%50000)})))
 a.equal(map.size,50000)
})
test('Quellen und Datumsgrenzen',()=>{
 a.deepEqual(F.filter(items,source,'2020-07-31','2020-07-31'),[r])
 a.deepEqual(F.filter(items,''),[items[1]])
 a.equal(F.filter(items,'*').length,4)
})
test('Konto und Pfad',()=>{
 const base='https://photos.google.com/u/23/'
 a.deepEqual(F.route(base+'photo/ab_-'),{base,id:'ab_-'})
 for(const u of [base+'trash',base+'album/abc/photo/A','https://example.com/photo/A'])a.equal(F.route(u),null)
})
test('Testmodus liest jedes Medium erneut und verschiebt nichts',async()=>{
 const log=[]
 await F.batch(F.filter(items,source),source,true,false,async x=>({...x}),()=>a.fail(),x=>log.push(x.id))
 a.deepEqual(log,['A','D'])
})
test('Sperren und Abbruch bei geänderten Daten',async()=>{
 let writes=0
 const trash=()=>writes++
 await a.rejects(F.batch([r],source,false,false,x=>x,trash,()=>{}))
 for(const delta of [{source:''},{source:items[2].source},{account:'other'},{file:'other'},{id:'other'}]){
  await a.rejects(F.batch([r,items[3]],source,false,true,x=>({...x,...delta}),trash,()=>{}))
 }
 await a.rejects(F.batch([items[1]],'',false,true,x=>x,trash,()=>{}))
 a.equal(writes,0)
})
