const {JSDOM}=require('jsdom'),test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path')
test('Papierkorb-Abgleich verlangt dasselbe Konto und liest nur passende IDs',async()=>{
 const base='https://photos.google.com/u/7/'
 const w=new JSDOM('<button aria-label="Google-Konto: Test (test@example.org)"></button><a href="'+base+'trash/A">A</a><a href="'+base+'photo/B">B</a>',{url:base+'trash',runScripts:'outside-only'}).window
 let listener
 w.chrome={runtime:{getURL:()=> 'chrome-extension://test/panel.html',onMessage:{addListener:f=>listener=f}}}
 for(const f of ['core.js','page.js'])w.eval(fs.readFileSync(path.join(__dirname,'..',f),'utf8'))
 const send=user=>new Promise(resolve=>listener({op:'trashStatus',base,user},{url:'chrome-extension://test/panel.html'},resolve))
 assert.deepEqual(Array.from((await send('test@example.org')).value),['A'])
 assert.match((await send('other@example.org')).error,/Konto/)
})
