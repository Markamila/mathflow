'use strict';
const { app, BrowserWindow, Menu, dialog, session, ipcMain, nativeTheme, shell } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const {resources} = require('./resources.cjs');
const {createUpdater} = require('./update-controller.cjs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const PORT = 37642;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const token = randomBytes(32).toString('hex');
const models = {
  'PP-FormulaNet-S': 'Быстрая — PP-FormulaNet-S',
  'PP-FormulaNet_plus-M': 'Сбалансированная — Plus-M',
  'PP-FormulaNet_plus-L': 'Точная — Plus-L',
  'UniMERNet': 'Альтернативная — UniMERNet'
};
const resourceModes={performance:'Производительный — постоянно в памяти',balanced:'Сбалансированный — выгрузка через 10 мин',economy:'Экономичный — по запросу, выгрузка через 2 мин'};
let resourceMode='balanced';
let win, child, updater, quitting = false, ready = false, preparing = false, model, logfile;
const launchStarted=performance.now();
function metric(name,ms){log('MATHFLOW_METRIC '+JSON.stringify({name,ms:Math.round(ms),model,version:app.getVersion()})+'\n');}
const core = app.isPackaged ? path.join(process.resourcesPath, 'core') : path.resolve(__dirname, '..');
const python = app.isPackaged ? path.join(process.resourcesPath, 'python', 'python.exe') : path.join(core, '.venv', 'Scripts', 'python.exe');
const preferences = () => path.join(app.getPath('userData'), 'desktop-settings.json');
const themeFile=()=>path.join(app.getPath('userData'),'startup-theme.json');
function startupTheme(){try{const t=JSON.parse(fs.readFileSync(themeFile(),'utf8')).theme;if(t==='dark'||t==='light')return t;}catch{}return nativeTheme.shouldUseDarkColors?'dark':'light';}
async function about(){const result=await dialog.showMessageBox(win,{type:'info',title:'О MathFlow',message:`MathFlow ${app.getVersion()}`,detail:'Разработчик: MathFlow (Markamila)\nЛокальное распознавание и редактирование математических формул.\nОфициальный сайт и исходный код доступны по ссылкам ниже.',buttons:['Закрыть','Сайт','GitHub'],defaultId:0,cancelId:0});if(result.response===1)await shell.openExternal('https://markamila.github.io/mathflow/');if(result.response===2)await shell.openExternal('https://github.com/Markamila/mathflow');}
function readPreferences(){try{const data=JSON.parse(fs.readFileSync(preferences(),'utf8'));return data&&typeof data==='object'&&!Array.isArray(data)?data:{};}catch{return {};}}
function savePreferences(patch){fs.writeFileSync(preferences(),JSON.stringify({...readPreferences(),...patch},null,2));}
function readModel() {
  try { const name = readPreferences().model; if (Object.hasOwn(models, name)) return name; } catch {}
  const name=resources(os.totalmem(),os.freemem()).recommended;
  try{savePreferences({model:name});}catch{}
  return name;
}
function log(s) { try { fs.appendFileSync(logfile, s); } catch {} }
function localURL(url) { try { return new URL(url).origin === ORIGIN; } catch { return false; } }
function systemResources(){return resources(os.totalmem(),os.freemem());}
function startupStatus(state){if(!win||win.isDestroyed()||quitting)return;const r=systemResources();if(win.webContents.getURL().startsWith('file:'))win.webContents.send('mathflow-startup-status',{...state,model:models[model],memory:`ОЗУ: свободно ${r.free} из ${r.total} ГБ. Рекомендация: ${models[r.recommended]}`});}
async function resourceDialog(){const r=systemResources();await dialog.showMessageBox(win,{type:'info',title:'Ресурсы компьютера',message:`Свободно ${r.free} из ${r.total} ГБ ОЗУ`,detail:`Выбрана: ${models[model]}\nРекомендуется: ${models[r.recommended]}\n\nРекомендация ориентировочная, зависит от свободной памяти. Модель можно сменить в меню «Распознавание».`});}
function openEditor() { if (win && !win.isDestroyed()) return win.loadURL(ORIGIN + '/ink'); }
function showError(title, err) { const opts={type:'error',title,message:title,detail:String(err) + '\nЖурнал: ' + logfile}; return win && !win.isDestroyed() ? dialog.showMessageBox(win,opts) : dialog.showMessageBox(opts); }
async function prepare(action = 'prepare-model', lang) {
  if (!ready || preparing || quitting) return;
  preparing = true;
  const started=performance.now();
  // The editor polls authenticated server state; no blocking modal or title changes.
  try {
    const response = await fetch(ORIGIN + '/api/desktop/prepare', {method:'POST', headers:{'Content-Type':'application/json','X-MathFlow-Desktop':token,'Origin':ORIGIN}, body:JSON.stringify({action,lang}), signal:AbortSignal.timeout(31*60*1000)});
    let data;try{data=await response.json();}catch{throw Error('Локальный сервер не вернул результат.');}
    if (!response.ok) throw Error(data.error || `HTTP ${response.status}`);
    if(action==='prepare-model')metric('modelReady',performance.now()-started);
    if (action === 'prepare-text' && !quitting) await dialog.showMessageBox(win,{type:'info',message:'Модели распознавания текста подготовлены.'});
  } catch (e) { if (!quitting) {log('Model preparation: '+String(e)+'\n');metric('modelPreparationFailed',performance.now()-started);} }
  finally { preparing = false; }
}
async function unload(){
 if(!ready||quitting)return;
 if(preparing){await dialog.showMessageBox(win,{message:'Дождитесь окончания подготовки модели.'});return;}
 try{const r=await fetch(ORIGIN+'/api/desktop/unload',{method:'POST',headers:{'X-MathFlow-Desktop':token},signal:AbortSignal.timeout(15000)});const data=await r.json();if(!r.ok)throw Error(data.error||'Не удалось выгрузить модель.');}
 catch(e){if(!quitting)await showError('Не удалось освободить память',e.message);}
}
async function changeResourceMode(key){
 if(key===resourceMode)return;
 if(preparing){await dialog.showMessageBox(win,{message:'Дождитесь окончания подготовки модели.'});menu();return;}
 const result=await dialog.showMessageBox(win,{type:'question',message:'Изменить режим ресурсов и перезапустить MathFlow?',detail:'Сохраните текущую работу перед перезапуском. Сохранённые формулы останутся.',buttons:['Отмена','Перезапустить'],defaultId:0,cancelId:0});
 if(result.response!==1){menu();return;}
 try{savePreferences({resourceMode:key});app.relaunch();app.quit();}catch(e){showError('Не удалось сохранить настройки',e.message);menu();}
}
function menu() {
  const recommended=systemResources().recommended;
  const items = Object.entries(models).map(([key,label]) => ({label:label+(key===recommended?' · рекомендуется':''),type:'radio',checked:key===model,click:async()=>{
    if (key===model) return;
    if (preparing) { await dialog.showMessageBox(win,{message:'Дождитесь окончания подготовки модели.'}); menu(); return; }
    const result = await dialog.showMessageBox(win,{type:'question',message:'Сменить модель и перезапустить MathFlow?',detail:'Сохранённые формулы останутся на компьютере. Завершите текущую работу перед перезапуском.',buttons:['Отмена','Перезапустить'],defaultId:0,cancelId:0});
    if (result.response!==1) {menu();return;}
    try {savePreferences({model:key}); app.relaunch(); app.quit();} catch(e){showError('Не удалось сохранить настройки',e.message);menu();}
  }}));
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {label:'MathFlow',submenu:[{label:'Рабочее пространство',click:()=>win.focus()},{label:'О программе',click:()=>void about().catch(e=>log(String(e)+'\n'))},{type:'separator'},{label:'Выход',role:'quit'}]},
    {label:'Распознавание',submenu:[...items,{type:'separator'},{label:'Подготовить выбранную модель',click:()=>prepare()},{label:'Ресурсы компьютера',click:()=>resourceDialog()},{type:'separator'},{label:'Режим ресурсов',submenu:Object.entries(resourceModes).map(([key,label])=>({label,type:'radio',checked:resourceMode===key,click:()=>void changeResourceMode(key)}))},{label:'Освободить память сейчас',click:()=>void unload()}]},
    {label:'Вид',submenu:[{role:'resetZoom',label:'Исходный масштаб'},{role:'zoomIn',label:'Увеличить'},{role:'zoomOut',label:'Уменьшить'},{role:'togglefullscreen',label:'На весь экран'}]},
    {label:'Обновления',submenu:[{label:'Проверить обновления',click:()=>updater?.run(true)},{label:'Проверять при запуске',type:'checkbox',checked:updater?.automatic!==false,click:item=>{try{updater?.setAutomatic(item.checked);}catch(e){showError('Не удалось сохранить настройки обновлений',e.message);menu();}}},{type:'separator'},{label:'Версия '+app.getVersion(),enabled:false}]}
  ]));
}
async function launch() {
  model=readModel(); const savedMode=readPreferences().resourceMode;if(Object.hasOwn(resourceModes,savedMode))resourceMode=savedMode; logfile=path.join(app.getPath('userData'),'desktop.log');
  try { if(fs.statSync(logfile).size>5_000_000) fs.renameSync(logfile,logfile+'.old'); } catch {}
  const ses = session.fromPartition('persist:mathflow-desktop');
  ses.setPermissionRequestHandler((wc,permission,callback)=>callback(permission==='clipboard-sanitized-write' && localURL(wc?.getURL())));
  ses.setPermissionCheckHandler((_wc,permission,origin)=>permission==='clipboard-sanitized-write' && localURL(origin));
  ses.on('will-download',(_event,item)=>{item.setSaveDialogOptions({title:'Сохранить файл MathFlow',defaultPath:path.join(app.getPath('downloads'),path.basename(item.getFilename()))});});
  ses.webRequest.onBeforeRequest((details,cb)=>{let allowed=false;try{allowed=localURL(details.url)||['file:','data:','blob:','about:'].includes(new URL(details.url).protocol);}catch{}cb({cancel:!allowed});});
  ses.webRequest.onBeforeSendHeaders((details,cb)=>{if(localURL(details.url))details.requestHeaders['X-MathFlow-Desktop']=token;cb({requestHeaders:details.requestHeaders});});
  win=new BrowserWindow({width:1350,height:900,minWidth:800,minHeight:600,backgroundColor:startupTheme()==='dark'?'#222725':'#f5f6f6',title:'MathFlow Desktop',icon:path.join(__dirname,'icon.ico'),webPreferences:{preload:path.join(__dirname,'preload.cjs'),session:ses,nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true}});
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  win.webContents.on('will-navigate',(e,url)=>{if(!localURL(url))e.preventDefault();});
  win.removeMenu();
  ipcMain.on('mathflow-theme-changed',(event,theme)=>{
    // Accept only the main frame of this window, never a remote or startup page.
    if(!win||win.isDestroyed()||event.sender!==win.webContents||event.senderFrame!==win.webContents.mainFrame||!localURL(event.senderFrame?.url)||!['light','dark'].includes(theme))return;
    try{fs.writeFileSync(themeFile(),JSON.stringify({theme}));}catch(e){log(String(e)+'\n');}
  });
  ipcMain.on('mathflow-retry-model',event=>{
    if(!win||win.isDestroyed()||event.sender!==win.webContents||event.senderFrame!==win.webContents.mainFrame||!localURL(event.senderFrame?.url))return;
    void prepare();
  });
  await win.loadFile(path.join(__dirname,'startup.html'),{query:{theme:startupTheme()}});
  startupStatus({message:'Запускаем локальный сервер…',percent:null});
  if(!fs.existsSync(python)) throw Error('Не найден Python: '+python);
  // No inherited cloud credentials, external binding, or Python import overrides.
  const env={...process.env};
  for(const key of Object.keys(env)) if(/^(GOOGLE_CLIENT_|MATHFLOW_|PYTHON|PADDLE_PDX_|RENDER_EXTERNAL_URL$|NODE_OPTIONS$)/i.test(key)) delete env[key];
  Object.assign(env,{ELECTRON_RUN_AS_NODE:'1',MATHFLOW_DESKTOP:'1',MATHFLOW_DESKTOP_TOKEN:token,MATHFLOW_PYTHON:python,MATHFLOW_MODEL:model,MATHFLOW_RESOURCE_MODE:resourceMode,MATHFLOW_CPU_THREADS:'4',HOST:'127.0.0.1',PORT:String(PORT),PYTHONNOUSERSITE:'1',PYTHONUTF8:'1',PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK:'True'});
  if(app.isPackaged) env.PYTHONHOME=path.dirname(python);
  child=spawn(process.execPath,[path.join(core,'server.mjs')],{cwd:core,env,windowsHide:true,stdio:['pipe','pipe','pipe']});
  child.stdout.on('data',b=>log(b)); child.stderr.on('data',b=>log(b));
  child.on('error',e=>log(String(e))); child.stdin.on('error',()=>{});
  child.on('exit',(code)=>{ready=false;if(!quitting){showError('Локальный сервер остановился',`Код: ${code}`);}});
  let ok=false;
  for(let i=0;i<100&&!quitting;i++) {
    if(child.exitCode!==null)break;
    try {const r=await fetch(ORIGIN+'/health',{headers:{'X-MathFlow-Desktop':token},signal:AbortSignal.timeout(500)});if(r.ok&&(await r.json()).desktopToken===token){ok=true;break;}}catch{}
    await new Promise(r=>setTimeout(r,250));
  }
  if(!ok)throw Error('Локальный сервер не запустился. Возможно, занят порт '+PORT+'.');
  if(quitting)return;
  ready=true;
  updater=createUpdater({window:()=>win,log,canInstall:()=>!preparing&&!quitting});
  menu();win.setMenu(Menu.getApplicationMenu());
  // Render the workspace first. Preparation does not block opening or drawing.
  await openEditor();
  if(quitting)return;
  metric('workspaceLoaded',performance.now()-launchStarted);
  if(resourceMode==='economy'){if(!quitting)void updater.run();}
  else void prepare().then(()=>{if(!quitting)void updater.run();});
}
if(!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance',()=>{if(win){if(win.isMinimized())win.restore();win.focus();}});
  app.whenReady().then(launch).catch(async e=>{if(!quitting){await showError('Ошибка запуска MathFlow',e.message);app.quit();}});
  app.on('window-all-closed',()=>app.quit());
  app.on('before-quit',e=>{if(quitting)return;quitting=true;updater?.stop();if(child&&child.exitCode===null){e.preventDefault();const timer=setTimeout(()=>{if(process.platform==='win32'&&child.pid){const killer=spawn('taskkill.exe',['/PID',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});killer.on('error',()=>child.kill());}else child.kill();},4500);const fallback=setTimeout(()=>app.quit(),8000);child.once('exit',()=>{clearTimeout(timer);clearTimeout(fallback);app.quit();});child.stdin.end();}});
}
