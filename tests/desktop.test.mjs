import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('..',import.meta.url));
const freePort=async()=>{const s=createServer();s.listen(0,'127.0.0.1');await once(s,'listening');const p=s.address().port;await new Promise(r=>s.close(r));return p;};
test('Desktop server: loopback, token required, no cloud login, preparation and clean exit',async(t)=>{
 const port=await freePort(), token=randomBytes(32).toString('hex');
 const origin=`http://127.0.0.1:${port}`;
 const child=spawn(process.execPath,['server.mjs'],{cwd:root,env:{...process.env,MATHFLOW_DESKTOP:'1',MATHFLOW_DESKTOP_TOKEN:token,HOST:'0.0.0.0',PORT:String(port),GOOGLE_CLIENT_ID:'fake',GOOGLE_CLIENT_SECRET:'fake',MATHFLOW_ACCESS_PASSWORD:'fake',MATHFLOW_PYTHON:join(tmpdir(),'missing-python.exe')},stdio:['pipe','pipe','pipe']});
 t.after(()=>{if(child.exitCode===null)child.kill();});
 const ready=new Promise((resolve,reject)=>{child.stdout.on('data',b=>{if(String(b).includes('MathFlow:'))resolve(String(b));});child.on('exit',c=>reject(Error('early exit '+c)));});
 assert.match(await ready,/127\.0\.0\.1/);
 const headers={'X-MathFlow-Desktop':token};
 assert.equal((await fetch(origin+'/health')).status,403);
 assert.equal((await fetch(origin+'/health',{headers:{'X-MathFlow-Desktop':'incorrect'}})).status,403);
 assert.deepEqual(await (await fetch(origin+'/health',{headers})).json(),{ok:true,desktopToken:token});
 assert.equal((await fetch(origin+'/api/desktop/progress')).status,403);
 const progress=await fetch(origin+'/api/desktop/progress',{headers});assert.equal(progress.status,200);assert.equal((await progress.json()).phase,'idle');
 const status=await fetch(origin+'/api/ink/status',{headers});assert.equal((await status.json()).desktop,true);
 const page=await fetch(origin+'/ink',{headers,redirect:'manual'});assert.equal(page.status,200);const html=await page.text();assert.match(html,/MathFlow/);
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
 for(const name of ['tour','visual-editor','visual-formula'])assert.ok(seen.has(origin+'/dist/'+name+'.js'),name+' module must be in the HTTP graph');

 for(const [path,target] of [['/','/ink'],['/page','/ink#photo']]){const r=await fetch(origin+path,{headers,redirect:'manual'});assert.equal(r.status,302);assert.equal(r.headers.get('location'),target);}
 assert.equal((await fetch(origin+'/api/ink/word-document',{method:'POST',headers:{...headers,Origin:origin,'Content-Type':'application/json'},body:'{}'})).status,404);
 const prepare=body=>fetch(origin+'/api/desktop/prepare',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(body)});
 assert.equal((await prepare({action:'invalid'})).status,400);
 const r=await prepare({action:'prepare-model'});assert.equal(r.status,400);assert.match((await r.json()).error,/Python/);
 const exited=once(child,'exit');child.stdin.end();assert.deepEqual(await exited,[0,null]);
});

test('Desktop preparation reports real worker progress and closing stops the worker',async(t)=>{
 const {spawnSync}=await import('node:child_process');
 const check=spawnSync('python',['-c','import sys; print(sys.executable)'],{encoding:'utf8',windowsHide:true});
 if(check.status!==0){t.skip('Python unavailable');return;}
 const python=check.stdout.trim();
 const folder=await mkdtemp(join(tmpdir(),'mathflow-progress-'));
 t.after(()=>rm(folder,{recursive:true,force:true}));
 await writeFile(join(folder,'paddleocr.py'),`import os, sys, time\nclass FormulaRecognition:\n    def __init__(self, **kw):\n        with open(os.environ['MF_TEST_PID'],'w') as f: f.write(str(os.getpid()))\n        print('Fetching 6 files:  33%|xx| 2/6', file=sys.stderr, flush=True)\n        time.sleep(1.2)\n        print('Fetching 6 files: 100%|xx| 6/6', file=sys.stderr, flush=True)\n`);
 const port=await freePort(), token=randomBytes(32).toString('hex'), origin=`http://127.0.0.1:${port}`;
 const child=spawn(process.execPath,['server.mjs'],{cwd:root,env:{...process.env,MATHFLOW_DESKTOP:'1',MATHFLOW_DESKTOP_TOKEN:token,PORT:String(port),MATHFLOW_PYTHON:python,PYTHONPATH:folder,MF_TEST_PID:join(folder,'pid')},stdio:['pipe','pipe','pipe']});
 child.stderr.resume();t.after(()=>{if(child.exitCode===null){child.stdin.end();child.kill();}});
 await new Promise((resolve,reject)=>{child.stdout.on('data',b=>{if(String(b).includes('MathFlow:'))resolve();});child.on('exit',c=>reject(Error('early exit '+c)));});
 const headers={'X-MathFlow-Desktop':token};
 const prep=fetch(origin+'/api/desktop/prepare',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:'{"action":"prepare-model"}'});
 let observed=false;
 for(let i=0;i<30;i++){
  const p=await (await fetch(origin+'/api/desktop/progress',{headers})).json();
  if(p.percent===33&&p.unit==='файлы'){observed=true;break;}
  await new Promise(r=>setTimeout(r,60));
 }
 const response=await prep;assert.equal(response.status,200);assert.equal(observed,true);
 assert.equal((await (await fetch(origin+'/api/desktop/progress',{headers})).json()).phase,'ready');
 const {readFile}=await import('node:fs/promises');const pid=Number(await readFile(join(folder,'pid'),'utf8'));
 assert.doesNotThrow(()=>process.kill(pid,0));const exited=once(child,'exit');child.stdin.end();assert.deepEqual(await exited,[0,null]);
 assert.throws(()=>process.kill(pid,0),{code:'ESRCH'});
});
