import {friendlyError} from './model-progress.mjs';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {timingSafeEqual,createHash} from 'node:crypto';
const desktop=process.env.MATHFLOW_DESKTOP==='1';
const desktopToken=process.env.MATHFLOW_DESKTOP_TOKEN||'';
const controlToken=process.env.MATHFLOW_CONTROL_TOKEN||'';
if(desktop&&(!/^[a-f0-9]{64}$/.test(desktopToken)||!/^[a-f0-9]{64}$/.test(controlToken)||desktopToken===controlToken))throw Error('Missing or invalid desktop tokens');
if(!desktop)try{process.loadEnvFile(new URL('./.env',import.meta.url));}catch(e){if(e.code!=='ENOENT')throw e;}
const {configured,runLocal,stopWorker,shutdownWorker,modelProgress,formulaReady,workerRunning,validateInk,validatePhoto}=await import('./recognition.mjs');
const files={'/dist/visual-editor.js':['dist/visual-editor.js','text/javascript; charset=utf-8'],'/dist/visual-formula.js':['dist/visual-formula.js','text/javascript; charset=utf-8'],'/dist/tour.js':['dist/tour.js','text/javascript; charset=utf-8'],'/workspace.css':['workspace.css','text/css; charset=utf-8'],'/login.css':['login.css','text/css; charset=utf-8'],'/dist/account-storage.js':['dist/account-storage.js','text/javascript; charset=utf-8'],'/dist/mathml.js':['dist/mathml.js','text/javascript; charset=utf-8'],'/dist/stabilize.js':['dist/stabilize.js','text/javascript; charset=utf-8'],'/page.css':['page.css','text/css; charset=utf-8'],'/dist/page.js':['dist/page.js','text/javascript; charset=utf-8'],'/dist/page-layout.js':['dist/page-layout.js','text/javascript; charset=utf-8'],'/dist/export-client.js':['dist/export-client.js','text/javascript; charset=utf-8'],'/dist/doc-export.js':['dist/doc-export.js','text/javascript; charset=utf-8'],'/accessibility.css':['accessibility.css','text/css; charset=utf-8'],'/dist/accessibility.js':['dist/accessibility.js','text/javascript; charset=utf-8'],'/style.css':['style.css','text/css; charset=utf-8'],'/ink':['ink.html','text/html; charset=utf-8'],'/ink.css':['ink.css','text/css; charset=utf-8'],'/dist/library.js':['dist/library.js','text/javascript; charset=utf-8'],'/dist/library-ui.js':['dist/library-ui.js','text/javascript; charset=utf-8'],'/dist/photo.js':['dist/photo.js','text/javascript; charset=utf-8'],'/dist/selection.js':['dist/selection.js','text/javascript; charset=utf-8'],'/dist/ink.js':['dist/ink.js','text/javascript; charset=utf-8'],'/dist/document.js':['dist/document.js','text/javascript; charset=utf-8'],'/dist/app.js':['dist/app.js','text/javascript; charset=utf-8'],'/dist/parser.js':['dist/parser.js','text/javascript; charset=utf-8'],'/dist/render.js':['dist/render.js','text/javascript; charset=utf-8']};
const desktopAssets=desktop?new Set(JSON.parse(await readFile(new URL('./desktop-assets.json',import.meta.url),'utf8'))):null;
const desktopApi=new Set(['/api/ink/status','/api/ink/recognize','/api/ink/recognize-photo','/api/ink/preview','/api/ink/word','/api/ink/word-all','/api/desktop/progress','/api/desktop/prepare','/api/desktop/unload']);
const port=Number(process.env.PORT||3000);
const host=desktop?'127.0.0.1':process.env.HOST||'127.0.0.1';
const origins=new Set(desktop?['http://127.0.0.1:'+port]:['http://localhost:'+port,'http://127.0.0.1:'+port]);
for(const value of desktop?[]:[process.env.RENDER_EXTERNAL_URL,process.env.MATHFLOW_PUBLIC_ORIGIN]){
 if(value) origins.add(new URL(value).origin);
}
const auth=desktop?null:(await import('./auth.mjs')).createAuth({clientId:process.env.GOOGLE_CLIENT_ID,clientSecret:process.env.GOOGLE_CLIENT_SECRET,origin:new URL(process.env.MATHFLOW_PUBLIC_ORIGIN||process.env.RENDER_EXTERNAL_URL||'http://localhost:'+port).origin});
const accessPassword=desktop?'':process.env.MATHFLOW_ACCESS_PASSWORD||'';
const expectedAuth='Basic '+Buffer.from('mathflow:'+accessPassword).toString('base64');
const hash=s=>createHash('sha256').update(s).digest();
const matches=(value,secret)=>timingSafeEqual(hash(String(value||'')),hash(secret));
const authorized=req=>!accessPassword||timingSafeEqual(hash(req.headers.authorization||''),hash(expectedAuth));
const recognitionPaths=new Set(['/api/ink/recognize','/api/ink/recognize-photo','/api/ink/recognize-text']);
const maxPerMinute=Number(process.env.MATHFLOW_REQUESTS_PER_MINUTE||30);
let windowStart=Date.now(),recognitionCount=0;
const accountCounts=new Map();

process.on('exit',stopWorker);
let shuttingDown=false;async function shutdown(){if(shuttingDown)return;shuttingDown=true;clearIdle();await (idleRelease||shutdownWorker());process.exit(0);}
if(desktop){process.stdin.resume();process.stdin.on('end',shutdown);}
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,shutdown);
const send=(res,status,obj)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(obj));};
let busy=false;
// Model readiness is independent of generic worker progress (preview/export also emit ready).
const resourceMode=desktop&&['performance','balanced','economy'].includes(process.env.MATHFLOW_RESOURCE_MODE)?process.env.MATHFLOW_RESOURCE_MODE:'balanced';
const testIdle=process.env.NODE_ENV==='test'?Number(process.env.MATHFLOW_IDLE_TEST_MS):NaN;
const idleMs=resourceMode==='performance'?0:Number.isInteger(testIdle)&&testIdle>=100&&testIdle<=600_000?testIdle:resourceMode==='economy'?2*60_000:10*60_000;
const sleeping=()=>({state:'sleeping',message:'Нейросеть не загружена в память'});
let preparation=desktop&&resourceMode==='economy'?sleeping():{state:'waiting',message:'Ожидаем запуска нейросети…'};
let idleTimer=null,idleRelease=null;
function clearIdle(){clearTimeout(idleTimer);idleTimer=null;}
function scheduleIdle(){clearIdle();if(!desktop||!idleMs||busy||shuttingDown||!workerRunning())return;idleTimer=setTimeout(()=>{if(!busy&&!shuttingDown)void releaseIdle().catch(e=>console.error(e));},idleMs);idleTimer.unref();}
// The busy flag covers the entire shutdown, including waiting for Python to exit.
async function releaseIdle(){
 if(busy||shuttingDown)throw Error('Дождитесь окончания текущей операции.');
 clearIdle();busy=true;const previous=preparation;
 preparation={state:'releasing',message:'Освобождаем память…'};
 idleRelease=shutdownWorker();
 try{await idleRelease;preparation=sleeping();console.log('MATHFLOW_METRIC '+JSON.stringify({name:'modelUnloaded',mode:resourceMode}));}
 catch(e){preparation=previous;throw e;}
 finally{idleRelease=null;busy=false;}
}
async function prepareFormula(){
 const started=performance.now();
 preparation={state:'loading',message:'Подготавливаем нейросеть…'};
 try{const result=await runLocal('prepare-model',{});preparation={state:'ready',message:'Распознавание доступно'};console.log('MATHFLOW_METRIC '+JSON.stringify({name:'formulaPrepared',ms:Math.round(performance.now()-started),mode:resourceMode}));return result;}
 catch(e){preparation={state:'error',message:friendlyError(e.message)};throw e;}
}
function desktopModel(){
 if(preparation.state==='loading'){
  const p=modelProgress();
  return {state:'loading',message:['loading','download'].includes(p.phase)?p.message:'Подготавливаем нейросеть…',percent:p.phase==='download'?p.percent:null,unit:p.phase==='download'?p.unit:null};
 }
 if(preparation.state==='ready'&&!formulaReady())return {state:'error',message:'Нейросеть остановилась. Повторите подготовку.'};
 return {...preparation,percent:null,unit:null};
}
const server=createServer({headersTimeout:10000,requestTimeout:30000,maxHeaderSize:16384},async(req,res)=>{
 const path=req.url?.split('?')[0];
 if(desktop){
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Cache-Control','no-store');
  if(req.headers.host!=='127.0.0.1:'+port||!matches(req.headers['x-mathflow-desktop'],desktopToken)||(req.headers.origin!==undefined&&!origins.has(req.headers.origin))){send(res,403,{error:'Доступ только из MathFlow Desktop.'});return;}
  if(!desktopApi.has(path)&&!['/','/page','/health'].includes(path)&&!desktopAssets.has(files[path]?.[0])){send(res,404,{error:'Маршрут недоступен.'});return;}
  if(['/api/desktop/prepare','/api/desktop/unload'].includes(path)&&!matches(req.headers['x-mathflow-control'],controlToken)){send(res,403,{error:'Операция доступна только через меню MathFlow.'});return;}
 }
 if(path==='/health'&&req.method==='GET'){send(res,200,{ok:true});return;}
 if(desktop&&path==='/api/desktop/progress'&&req.method==='GET'){send(res,200,modelProgress());return;}
 if(desktop&&path==='/api/desktop/unload'&&req.method==='POST'){
  if(busy||shuttingDown){send(res,429,{error:'Дождитесь окончания текущей операции.'});return;}
  try{await releaseIdle();send(res,200,{released:true});}catch(e){send(res,400,{error:friendlyError(e.message)});}return;
 }
 if(desktop&&path==='/api/desktop/prepare'&&req.method==='POST'){
  if(busy){send(res,429,{error:'Дождитесь окончания текущей операции.'});return;}
  busy=true;clearIdle();
  try{let body='';for await(const chunk of req){body+=chunk;if(body.length>1024){send(res,413,{error:'Запрос слишком большой.'});return;}}const input=JSON.parse(body);if(input.action!=='prepare-model')throw Error('Неизвестная модель.');const result=await prepareFormula();send(res,200,result);}catch(e){console.error(e);send(res,400,{error:friendlyError(e.message)});}finally{busy=false;scheduleIdle();}return;
 }
 if(auth&&await auth.handle(req,res,path))return;
 const user=auth?.getUser(req);
 if(auth?.enabled&&!user&&path!=='/login.css'){if(path?.startsWith('/api/')){send(res,401,{error:'Войдите через Google повторно.'});}else{res.writeHead(303,{'Location':'/login','Cache-Control':'no-store'});res.end();}return;}
 if(auth&&!auth.enabled&&!authorized(req)){res.writeHead(401,{'WWW-Authenticate':'Basic realm="MathFlow", charset="UTF-8"','Cache-Control':'no-store'});res.end('Authentication required');return;}

 if(path==='/api/ink/status'&&req.method==='GET'){send(res,200,{configured:configured(),desktop,...(desktop?{model:desktopModel(),resourceMode,busy}: {})});return;}
 if(['/api/ink/recognize','/api/ink/recognize-photo','/api/ink/preview','/api/ink/word','/api/ink/word-all','/api/ink/recognize-text'].includes(path)&&req.method==='POST'){
  if(!origins.has(req.headers.origin)||req.headers['content-type']?.split(';')[0].trim()!=='application/json'){send(res,403,{error:'Запрос разрешён только с адреса MathFlow.'});return;}
  if(busy){send(res,429,{error:'Дождитесь окончания текущей операции.'});return;}
  if(desktop&&!['ready','sleeping'].includes(desktopModel().state)){send(res,503,{error:'Нейросеть ещё не готова. Дождитесь подготовки или повторите её.'});return;}
  if(recognitionPaths.has(path)){
   if(Date.now()-windowStart>=60000){windowStart=Date.now();recognitionCount=0;accountCounts.clear();}
   if(recognitionCount>=maxPerMinute){res.setHeader('Retry-After',String(Math.max(1,Math.ceil((60000-Date.now()+windowStart)/1000))));send(res,429,{error:'Слишком много запросов. Повтори через минуту.'});return;}
   if(user){const count=accountCounts.get(user.id)||0;if(count>=10){send(res,429,{error:"Лимит аккаунта: 10 распознаваний за минуту."});return;}accountCounts.set(user.id,count+1);}
   recognitionCount++;
  }
  busy=true;clearIdle();
  try{let body='';for await(const chunk of req){body+=chunk;if(body.length>(['/api/ink/recognize-photo','/api/ink/recognize-text'].includes(path)?8_100_000:1_000_000)){send(res,413,{error:'Слишком большой рисунок.'});return;}}
   const input=JSON.parse(body);const action=path.split('/').pop();const started=performance.now();
   // Only recognition wakes the formula model. Word/preview work with a lightweight Python process.
   if(desktop&&preparation.state==='sleeping'&&['recognize','recognize-photo'].includes(action)){
    if(action==='recognize')validateInk(input);else validatePhoto(input);
    await prepareFormula();
   }
   const data=await runLocal(action,input);if(desktop&&recognitionPaths.has(path))console.log('MATHFLOW_METRIC '+JSON.stringify({action,requestMs:Math.round(performance.now()-started),inferenceSeconds:data.seconds??null}));if(action==='word'||action==='word-all'){const docx=Buffer.from(data.docx,'base64');res.writeHead(200,{'Content-Type':'application/vnd.openxmlformats-officedocument.wordprocessingml.document','Content-Disposition':action==='word-all'?'attachment; filename=mathflow-formulas.docx':'attachment; filename=mathflow-formula.docx','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(docx);}else send(res,200,data);
  }catch(e){if(desktop){console.error(e);send(res,400,{error:friendlyError(e.message)});}else send(res,400,{error:e.message||'Ошибка распознавания.'});}finally{busy=false;scheduleIdle();}return;
 }
 if(req.method==='GET'&&(path==='/'||path==='/page')){res.writeHead(302,{'Location':path==='/page'?'/ink#photo':'/ink','Cache-Control':'no-store'});res.end();return;}
 const file=files[path];if(req.method!=='GET'||!Array.isArray(file)){res.writeHead(404);res.end('Not found');return;}
 try{let body=await readFile(new URL('./public/'+file[0],import.meta.url));if(file[1].startsWith('text/html')){if(user)body=auth.decorate(body.toString('utf8'),user);if(desktop)body=body.toString('utf8').replaceAll('Изображение обрабатывается сервером MathFlow.','Изображение обрабатывается на вашем компьютере.').replaceAll('Распознавание выполняется на процессоре сервера MathFlow.','Распознавание выполняется на вашем компьютере.');}res.writeHead(200,{'Content-Type':file[1],'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':desktop?"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'":"default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"});res.end(body);}catch{res.writeHead(500);res.end('Build missing. Run npm run build.');}
});
server.on('error',error=>{console.error('Local server listen failed:',error.code||error.message);process.exit(1);});
server.listen(port,host,()=>console.log(`MathFlow: http://${host}:${port}/ink`));
