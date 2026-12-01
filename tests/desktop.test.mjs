import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {mkdtemp,writeFile,rm,copyFile,readFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('..',import.meta.url));
const freePort=async()=>{const s=createServer();s.listen(0,'127.0.0.1');await once(s,'listening');const p=s.address().port;await new Promise(r=>s.close(r));return p;};
test('Desktop server: loopback, token required, no cloud login, preparation and clean exit',async(t)=>{
 const port=await freePort(), token=randomBytes(32).toString('hex'),control=randomBytes(32).toString('hex');
 const origin=`http://127.0.0.1:${port}`;
 const child=spawn(process.execPath,['server.mjs'],{cwd:root,env:{...process.env,MATHFLOW_DESKTOP:'1',MATHFLOW_DESKTOP_TOKEN:token,MATHFLOW_CONTROL_TOKEN:control,HOST:'0.0.0.0',PORT:String(port),GOOGLE_CLIENT_ID:'fake',GOOGLE_CLIENT_SECRET:'fake',MATHFLOW_ACCESS_PASSWORD:'fake',MATHFLOW_PYTHON:join(tmpdir(),'missing-python.exe')},stdio:['pipe','pipe','pipe']});
 t.after(()=>{if(child.exitCode===null)child.kill();});
 const ready=new Promise((resolve,reject)=>{child.stdout.on('data',b=>{if(String(b).includes('MathFlow:'))resolve(String(b));});child.on('exit',c=>reject(Error('early exit '+c)));});
 assert.match(await ready,/127\.0\.0\.1/);
 const headers={'X-MathFlow-Desktop':token};
 assert.equal((await fetch(origin+'/health')).status,403);
 assert.equal((await fetch(origin+'/health',{headers:{'X-MathFlow-Desktop':'incorrect'}})).status,403);
 assert.deepEqual(await (await fetch(origin+'/health',{headers})).json(),{ok:true});
 for(const foreign of ['https://example.com',`http://localhost:${port}`,'null'])assert.equal((await fetch(origin+'/health',{headers:{...headers,Origin:foreign}})).status,403);
 for(const path of ['/auth/google','/login','/login.css','/dist/page.js','/dist/document.js','/dist/app.js','/dist/ink.js.map','/desktop-assets.json','/api/ink/recognize-text'])assert.equal((await fetch(origin+path,{headers,redirect:'manual'})).status,404,path);
 for(const path of ['/api/desktop/prepare','/api/desktop/unload']){
  for(const key of [undefined,token,'incorrect'])assert.equal((await fetch(origin+path,{method:'POST',headers:{...headers,...(key===undefined?{}:{'X-MathFlow-Control':key}),'Content-Type':'application/json'},body:'{}'})).status,403);
 }
 assert.equal((await fetch(origin+'/api/ink/recognize-text',{method:'POST',headers:{...headers,Origin:origin,'Content-Type':'application/json'},body:'{}'})).status,404);
 assert.equal((await fetch(origin+'/api/desktop/progress')).status,403);
 const progress=await fetch(origin+'/api/desktop/progress',{headers});assert.equal(progress.status,200);assert.equal((await progress.json()).phase,'idle');
 const status=await fetch(origin+'/api/ink/status',{headers});const initial=await status.json();assert.equal(initial.desktop,true);assert.equal(initial.model.state,'waiting');
 assert.equal((await fetch(origin+'/api/ink/status')).status,403);
 assert.equal((await fetch(origin+'/api/ink/preview',{method:'POST',headers:{...headers,Origin:origin,'Content-Type':'application/json'},body:'{"latex":"x"}'})).status,503);
 const page=await fetch(origin+'/ink',{headers,redirect:'manual'});assert.equal(page.status,200);const html=await page.text();assert.match(html,/MathFlow/);assert.match(page.headers.get('content-security-policy'),/form-action 'none'/);assert.equal(page.headers.get('referrer-policy'),'no-referrer');assert.equal(page.headers.get('x-content-type-options'),'nosniff');
 // Test the actual HTTP module graph, not a bundled or injected substitute.
 const seen=new Set();
 async function checkAsset(url,kind){
  if(seen.has(url))return;seen.add(url);
  const r=await fetch(url,{headers,redirect:'manual'});
  assert.equal(r.status,200,`Missing static resource: ${url}`);
  assert.match(r.headers.get('content-type')||'',kind==='js'?/^(text|application)\/javascript\b/:/^text\/css\b/,url);
  const source=await r.text();assert.ok(source.length,url);
  if(kind==='js')for(const m of source.matchAll(/\b(?:import|export)\s+(?:[^;\n]*?\s+from\s*)?['"](\.[^'"]+)['"]/g))await checkAsset(new URL(m[1],url).href,'js');
 }
 for(const m of html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"[^>]*>/g))await checkAsset(new URL(m[1],origin).href,'js');
 for(const m of html.matchAll(/<link\b[^>]*\bhref="([^"]+)"[^>]*>/g))await checkAsset(new URL(m[1],origin).href,'css');
 const manifest=JSON.parse(await readFile(join(root,'desktop-assets.json'),'utf8'));assert.deepEqual([...seen].map(u=>new URL(u).pathname.slice(1)).concat('ink.html').sort(),manifest.sort());
 for(const name of ['tour','visual-editor','visual-formula'])assert.ok(seen.has(origin+'/dist/'+name+'.js'),name+' module must be in the HTTP graph');

 for(const [path,target] of [['/','/ink'],['/page','/ink#photo']]){const r=await fetch(origin+path,{headers,redirect:'manual'});assert.equal(r.status,302);assert.equal(r.headers.get('location'),target);}
 assert.equal((await fetch(origin+'/api/ink/word-document',{method:'POST',headers:{...headers,Origin:origin,'Content-Type':'application/json'},body:'{}'})).status,404);
 const prepare=body=>fetch(origin+'/api/desktop/prepare',{method:'POST',headers:{...headers,'X-MathFlow-Control':control,'Content-Type':'application/json'},body:JSON.stringify(body)});
 assert.equal((await prepare({action:'invalid'})).status,400);assert.equal((await prepare({action:'prepare-text'})).status,400);
 const r=await prepare({action:'prepare-model'});assert.equal(r.status,400);assert.match((await r.json()).error,/Python/);assert.equal((await (await fetch(origin+'/api/ink/status',{headers})).json()).model.state,'error');
 const exited=once(child,'exit');child.stdin.end();assert.deepEqual(await exited,[0,null]);
});

test('Desktop preparation reports real worker progress and closing stops the worker',{timeout:30000},async(t)=>{
 const {spawnSync}=await import('node:child_process');
 // Prefer the project's Python, even when the terminal has no activated venv.
 const localPython=join(root,'.venv',...(process.platform==='win32'?['Scripts','python.exe']:['bin','python']));
 const candidate=existsSync(localPython)?localPython:'python';
 const env={...process.env};
 for(const key of Object.keys(env))if(/^(PYTHON|MATHFLOW_|PADDLE_PDX_|MF_TEST_|NODE_OPTIONS$)/i.test(key))delete env[key];
 const check=spawnSync(candidate,['-c','import json, sys; print(json.dumps(sys.executable))'],{env,encoding:'utf8',windowsHide:true,timeout:10000});
 if(check.error?.code==='ENOENT'){t.skip('Python unavailable');return;}
 assert.equal(check.status,0,`Python probe failed: ${check.error||check.stderr||check.stdout}`);
 const python=JSON.parse(check.stdout.trim());
 const folder=await mkdtemp(join(tmpdir(),'mathflow-progress-'));
 let child,exited,prep;
 try{
  // Test the real server and worker in an isolated directory. The mock is
  // beside the worker, not dependent on PYTHONPATH or installed PaddleOCR.
  for(const file of ['server.mjs','desktop-assets.json','recognition.mjs','model-progress.mjs','recognition_worker.py'])await copyFile(join(root,file),join(folder,file));
  await writeFile(join(folder,'paddleocr.py'),`import os, sys, time
from pathlib import Path
class FormulaRecognition:
    def __init__(self, **kw):
        assert not os.environ.get('MATHFLOW_DESKTOP_TOKEN') and not os.environ.get('MATHFLOW_CONTROL_TOKEN')
        folder = Path(__file__).parent
        if (folder / 'fail-once').exists():
            (folder / 'fail-once').unlink()
            raise RuntimeError('simulated model preparation failure')
        (folder / 'pid').write_text(str(os.getpid()), encoding='ascii')
        print('Fetching 6 files:  33%|xx| 2/6', file=sys.stderr, flush=True)
        deadline = time.monotonic() + 15
        while not (folder / 'continue').exists():
            if time.monotonic() > deadline: raise RuntimeError('Test did not acknowledge progress')
            time.sleep(0.05)
        print('Fetching 6 files: 100%|xx| 6/6', file=sys.stderr, flush=True)
`);
  const port=await freePort(), token=randomBytes(32).toString('hex'),control=randomBytes(32).toString('hex'), origin=`http://127.0.0.1:${port}`;
  child=spawn(process.execPath,['server.mjs'],{cwd:folder,env:{...env,MATHFLOW_DESKTOP:'1',MATHFLOW_DESKTOP_TOKEN:token,MATHFLOW_CONTROL_TOKEN:control,PORT:String(port),MATHFLOW_PYTHON:python,MATHFLOW_CPU_THREADS:'1',PYTHONUTF8:'1',PYTHONNOUSERSITE:'1'},stdio:['pipe','pipe','pipe'],windowsHide:true});
  exited=once(child,'exit');exited.catch(()=>{});
  let log='';child.stderr.on('data',b=>{log=(log+String(b)).slice(-12000);});
  await new Promise((resolve,reject)=>{let output='';child.stdout.on('data',b=>{output+=String(b);if(output.includes('MathFlow:'))resolve();});child.once('error',reject);child.once('exit',c=>reject(Error('early exit '+c+'\n'+log)));});
  const headers={'X-MathFlow-Desktop':token};
  const getState=async()=> (await (await fetch(origin+'/api/ink/status',{headers})).json()).model;
  assert.equal((await getState()).state,'waiting');
  await writeFile(join(folder,'fail-once'),'');
  const failed=await fetch(origin+'/api/desktop/prepare',{method:'POST',headers:{...headers,'X-MathFlow-Control':control,'Content-Type':'application/json'},body:'{"action":"prepare-model"}'});
  assert.equal(failed.status,400);assert.equal((await getState()).state,'error');
  let settled=false;
  prep=fetch(origin+'/api/desktop/prepare',{method:'POST',headers:{...headers,'X-MathFlow-Control':control,'Content-Type':'application/json'},body:'{"action":"prepare-model"}',signal:AbortSignal.timeout(20000)}).then(async r=>({status:r.status,body:await r.text()})).finally(()=>{settled=true;});
  prep.catch(()=>{});
  let observed=false;
  const deadline=Date.now()+10000;
  while(Date.now()<deadline&&!settled){
   const r=await fetch(origin+'/api/desktop/progress',{headers,signal:AbortSignal.timeout(2000)});
   assert.equal(r.status,200);
   const p=await r.json();
   if(p.percent===33&&p.unit==='файлы'){observed=true;break;}
   await new Promise(r=>setTimeout(r,60));
  }
  const loading=await getState();assert.equal(loading.state,'loading');assert.equal(loading.percent,33);assert.equal(loading.unit,'файлы');
  assert.equal((await fetch(origin+'/api/ink/recognize',{method:'POST',headers:{...headers,Origin:origin,'Content-Type':'application/json'},body:'{}'})).status,429);
  assert.equal((await fetch(origin+'/api/ink/word',{method:'POST',headers:{...headers,Origin:origin,'Content-Type':'application/json'},body:'{"latex":"x"}'})).status,429);
  await writeFile(join(folder,'continue'),'');
  const response=await prep;
  assert.equal(response.status,200,`Preparation response: ${response.body}\nWorker log: ${log}`);
  assert.equal(observed,true,`33% progress was not observed.\nWorker log: ${log}`);
  assert.deepEqual(JSON.parse(response.body),{ready:true});assert.equal((await getState()).state,'ready');
  assert.equal((await (await fetch(origin+'/api/desktop/progress',{headers})).json()).phase,'ready');
  const pid=Number(await readFile(join(folder,'pid'),'utf8'));
  assert.ok(Number.isInteger(pid)&&pid>0);
  assert.doesNotThrow(()=>process.kill(pid,0));
  process.kill(pid);
  const end=Date.now()+3000;while((await getState()).state==='ready'&&Date.now()<end)await new Promise(r=>setTimeout(r,50));
  assert.equal((await getState()).state,'error');
  const retry=await fetch(origin+'/api/desktop/prepare',{method:'POST',headers:{...headers,'X-MathFlow-Control':control,'Content-Type':'application/json'},body:'{"action":"prepare-model"}'});
  assert.equal(retry.status,200);assert.equal((await getState()).state,'ready');
  const newPid=Number(await readFile(join(folder,'pid'),'utf8'));
  child.stdin.end();assert.deepEqual(await exited,[0,null]);
  assert.throws(()=>process.kill(newPid,0),{code:'ESRCH'});
 }finally{
  if(child&&child.exitCode===null&&child.signalCode===null){
   child.stdin.end();
   const timer=setTimeout(()=>child.kill(),3000);
   try{await exited;}catch{}finally{clearTimeout(timer);}
  }
  await rm(folder,{recursive:true,force:true,maxRetries:5,retryDelay:100});
 }
});
