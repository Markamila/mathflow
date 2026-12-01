'use strict';
const {contextBridge,ipcRenderer}=require('electron');
if(location.protocol==='file:'&&location.pathname.endsWith('/model-manager.html')){
 contextBridge.exposeInMainWorld('modelManager',{
  snapshot:()=>ipcRenderer.invoke('mathflow-model-manager-snapshot'),
  action:(action,name)=>ipcRenderer.invoke('mathflow-model-manager-action',action,name)
 });
}
