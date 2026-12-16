chrome.action.onClicked.addListener(tab=>chrome.sidePanel.open({windowId:tab.windowId}).catch(console.error))
chrome.runtime.onMessage.addListener((message,sender,reply)=>{
 if(sender.url!==chrome.runtime.getURL('panel.html')||message?.type!=='closeWorkTabs'||!Array.isArray(message.ids))return
 setTimeout(async()=>{
  await Promise.all([...new Set(message.ids)].filter(Number.isInteger).map(async id=>{
   try{const tab=await chrome.tabs.get(id);if(tab.url?.startsWith('https://photos.google.com/'))await chrome.tabs.remove(id)}catch{}
  }))
  reply(true)
 },3000)
 return true
})
