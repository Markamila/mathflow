'use strict';
const {app,dialog,shell}=require('electron');
const fs=require('node:fs');const fsp=require('node:fs/promises');const path=require('node:path');
const {check,download,verifyFile,REPO}=require('./updates.cjs');
function createUpdater({window,log,canInstall=()=>true}){
  const stateFile=path.join(app.getPath('userData'),'update-settings.json');
  const cache=path.join(app.getPath('userData'),'verified-updates');
  let automatic=true,busy=false,closed=false,controller=null,publicKey=null;
  try{automatic=JSON.parse(fs.readFileSync(stateFile,'utf8')).automatic!==false;}catch{}
  try{publicKey=JSON.parse(fs.readFileSync(path.join(__dirname,'update-trust.json'),'utf8')).publicKey;}catch{}
  function setAutomatic(value){fs.writeFileSync(stateFile,JSON.stringify({automatic:!!value}));automatic=!!value;}
  function message(options){const w=window();if(closed||!w||w.isDestroyed())return Promise.resolve({response:0});return dialog.showMessageBox(w,options);}
  function progress(value){const w=window();if(w&&!w.isDestroyed())w.setProgressBar(value);}
  async function run(manual=false){
    if(closed)return;
    if(!app.isPackaged||process.platform!=='win32'||!publicKey){if(manual)await message({type:'info',message:'Обновления доступны в установленной версии MathFlow с ключом доверия.'});return;}
    if(busy){if(manual)await message({message:'Проверка или загрузка обновления уже выполняется.'});return;}
    if(!manual&&!automatic)return;
    busy=true;controller=new AbortController();const signal=controller.signal;let file,launched=false;
    try{
      const update=await check(app.getVersion(),publicKey,AbortSignal.any([signal,AbortSignal.timeout(20000)]));
      if(closed)return;
      if(!update){if(manual)await message({type:'info',message:'Новых подписанных обновлений не найдено.',detail:`Текущая версия: ${app.getVersion()}`});return;}
      const decision=await message({type:'info',title:'Обновление MathFlow',message:`Доступна версия ${update.version}`,detail:`Размер загрузки: ${(update.size/1024**2).toFixed(0)} МиБ. Подпись обновления проверена. Скачать установщик?`,buttons:['Позже','Скачать'],defaultId:1,cancelId:0});
      if(closed||decision.response!==1)return;
      await fsp.mkdir(cache,{recursive:true});progress(0);
      file=await download(update,cache,(done,total)=>progress(done/total),AbortSignal.any([signal,AbortSignal.timeout(30*60*1000)]));progress(-1);
      if(closed)return;
      const install=await message({type:'info',title:'Обновление готово',message:'Установщик скачан и проверен.',detail:'Сохраните текущую работу. MathFlow закроется после запуска установщика. Формулы и настройки сохраняются при обычном обновлении. Windows может показать предупреждение о неизвестном издателе.',buttons:['Позже','Установить'],defaultId:0,cancelId:0});
      if(closed||install.response!==1)return;
      if(!canInstall()){await message({message:'Завершите подготовку модели и повторите проверку обновлений.'});return;}
      await verifyFile(file,update); // Recheck the bytes immediately before launch.
      if(closed)return;
      const error=await shell.openPath(file);if(error)throw Error(error);
      launched=true;app.quit();
    }catch(e){if(!closed){log('Update: '+String(e)+'\n');if(manual||signal.aborted===false&&/signature|checksum|signed update metadata/i.test(String(e)))await message({type:'warning',message:'Не удалось безопасно проверить или скачать обновление.',detail:'Установка не запущена. Проверьте интернет или повторите попытку позже. Подробности в desktop.log.'});}}
    finally{if(file&&!launched)await fsp.rm(path.dirname(file),{recursive:true,force:true}).catch(()=>{});progress(-1);busy=false;controller=null;}
  }
  return {run,get automatic(){return automatic;},setAutomatic,stop(){closed=true;controller?.abort();progress(-1);},repository:REPO};
}
module.exports={createUpdater};
