chrome.sidePanel.setPanelBehavior({openPanelOnActionClick:true}).catch(console.error);

// Each panel instance owns only the tabs created through its connection.
chrome.runtime.onConnect.addListener(port=>{
  if(port.name!=='kvant-panel')return;
  const owned=new Set();
  let preserve=false,connected=true;
  const closeOwned=async()=>{
    const ids=[...owned];owned.clear();
    await Promise.all(ids.map(id=>chrome.tabs.remove(id).catch(()=>{})));
  };
  port.onMessage.addListener(async m=>{
    if(!m||typeof m.id!=='number')return;
    try{
      let value;
      if(m.action==='create'){
        const tab=await chrome.tabs.create({url:m.url,active:false});
        owned.add(tab.id);
        if(!connected&&!preserve){await closeOwned();return;}
        value=tab.id;
      }else if(m.action==='preserve'){preserve=Boolean(m.value);}
      else if(m.action==='cleanup'){if(!preserve)await closeOwned();else throw Error('Есть несохранённые данные.');}
      else throw Error('Неизвестная команда.');
      if(connected)port.postMessage({id:m.id,ok:true,value});
    }catch(e){if(connected)port.postMessage({id:m.id,ok:false,error:e.message});}
  });
  port.onDisconnect.addListener(()=>{connected=false;if(!preserve)void closeOwned();});
});
