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
