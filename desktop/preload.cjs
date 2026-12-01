'use strict';
const {ipcRenderer}=require('electron');
// Only the bundled startup page receives status. No Node or IPC API is exposed to web content.
ipcRenderer.on('mathflow-startup-status',(_event,state)=>{
  if(location.protocol!=='file:' || !location.pathname.endsWith('/startup.html'))return;
  const text=(id,value)=>{const el=document.getElementById(id);if(el)el.textContent=value;};
  text('startup-model',state.model||'');text('startup-memory',state.memory||'');
  text('startup-phase',state.message||'Подготовка…');
  const p=document.getElementById('startup-progress');
  if(p){if(Number.isFinite(state.percent)){p.value=state.percent;text('startup-percent',`${state.percent}% — ${state.unit||'файлы'}`);}else{p.removeAttribute('value');text('startup-percent','');}}
});

// Synchronize only a two-value theme preference, without exposing an IPC API.
window.addEventListener('DOMContentLoaded',()=>{
  if(location.protocol==='file:'&&location.pathname.endsWith('/startup.html')){
    document.documentElement.dataset.theme=new URLSearchParams(location.search).get('theme')==='dark'?'dark':'light';
  }else if(location.origin==='http://127.0.0.1:37642'&&location.pathname==='/ink'){
    document.getElementById?.('model-retry')?.addEventListener('click',()=>ipcRenderer.send('mathflow-retry-model'));
    let last;const notify=()=>{const t=document.documentElement.dataset.theme;if((t==='dark'||t==='light')&&t!==last){last=t;ipcRenderer.send('mathflow-theme-changed',t);}};
    new MutationObserver(notify).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});notify();
  }
});
