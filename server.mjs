import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {configured,runLocal,stopWorker} from './recognition.mjs';
try{process.loadEnvFile(new URL('./.env',import.meta.url));}catch(e){if(e.code!=='ENOENT')throw e;}
const files={'/dist/mathml.js':['dist/mathml.js','text/javascript; charset=utf-8'],'/dist/stabilize.js':['dist/stabilize.js','text/javascript; charset=utf-8'],'/page':['page.html','text/html; charset=utf-8'],'/page.css':['page.css','text/css; charset=utf-8'],'/dist/page.js':['dist/page.js','text/javascript; charset=utf-8'],'/dist/page-layout.js':['dist/page-layout.js','text/javascript; charset=utf-8'],'/dist/export-client.js':['dist/export-client.js','text/javascript; charset=utf-8'],'/dist/doc-export.js':['dist/doc-export.js','text/javascript; charset=utf-8'],'/accessibility.css':['accessibility.css','text/css; charset=utf-8'],'/dist/accessibility.js':['dist/accessibility.js','text/javascript; charset=utf-8'],'/':['index.html','text/html; charset=utf-8'],'/style.css':['style.css','text/css; charset=utf-8'],'/ink':['ink.html','text/html; charset=utf-8'],'/ink.css':['ink.css','text/css; charset=utf-8'],'/dist/library.js':['dist/library.js','text/javascript; charset=utf-8'],'/dist/library-ui.js':['dist/library-ui.js','text/javascript; charset=utf-8'],'/dist/photo.js':['dist/photo.js','text/javascript; charset=utf-8'],'/dist/selection.js':['dist/selection.js','text/javascript; charset=utf-8'],'/dist/ink.js':['dist/ink.js','text/javascript; charset=utf-8'],'/dist/document.js':['dist/document.js','text/javascript; charset=utf-8'],'/dist/app.js':['dist/app.js','text/javascript; charset=utf-8'],'/dist/parser.js':['dist/parser.js','text/javascript; charset=utf-8'],'/dist/render.js':['dist/render.js','text/javascript; charset=utf-8']};
const port=Number(process.env.PORT||3000);
process.on('exit',stopWorker);
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{stopWorker();process.exit(0);});
const send=(res,status,obj)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(obj));};
let busy=false;
createServer(async(req,res)=>{
 const path=req.url?.split('?')[0];
 if(path==='/api/ink/status'&&req.method==='GET'){send(res,200,{configured:configured()});return;}
 if(['/api/ink/recognize','/api/ink/recognize-photo','/api/ink/preview','/api/ink/word','/api/ink/word-all','/api/ink/word-document','/api/ink/recognize-text'].includes(path)&&req.method==='POST'){
  if(!['http://localhost:'+port,'http://127.0.0.1:'+port].includes(req.headers.origin)||req.headers['content-type']!=='application/json'){send(res,403,{error:'Запрос разрешён только из локального MathFlow.'});return;}
  if(busy){send(res,429,{error:'Дождись окончания текущего распознавания.'});return;}busy=true;
  try{let body='';for await(const chunk of req){body+=chunk;if(body.length>(['/api/ink/recognize-photo','/api/ink/recognize-text'].includes(path)?8_100_000:1_000_000)){send(res,413,{error:'Слишком большой рисунок.'});return;}}
   const input=JSON.parse(body);const action=path.split('/').pop();const data=await runLocal(action,input);if(action==='word'||action==='word-all'||action==='word-document'){const docx=Buffer.from(data.docx,'base64');res.writeHead(200,{'Content-Type':'application/vnd.openxmlformats-officedocument.wordprocessingml.document','Content-Disposition':action==='word-document'?'attachment; filename=mathflow-document.docx':action==='word-all'?'attachment; filename=mathflow-formulas.docx':'attachment; filename=mathflow-formula.docx','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(docx);}else send(res,200,data);
  }catch(e){send(res,400,{error:e.message||'Ошибка распознавания.'});}finally{busy=false;}return;
 }
 const file=files[path];if(req.method!=='GET'||!Array.isArray(file)){res.writeHead(404);res.end('Not found');return;}
 try{const body=await readFile(new URL('./public/'+file[0],import.meta.url));res.writeHead(200,{'Content-Type':file[1],'X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"});res.end(body);}catch{res.writeHead(500);res.end('Build missing. Run npm run build.');}
}).listen(port,'127.0.0.1',()=>console.log(`MathFlow: http://localhost:${port}/ink`));
