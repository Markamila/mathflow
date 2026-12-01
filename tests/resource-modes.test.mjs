import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {createServer} from 'node:net';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {mkdtemp,writeFile,readFile,copyFile,rm} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
const root=fileURLToPath(new URL('..',import.meta.url));
const freePort=async()=>{const s=createServer();s.listen(0,'127.0.0.1');await once(s,'listening');const p=s.address().port;await new Promise(r=>s.close(r));return p;};
async function waitFor(fn,timeout=8000){const until=Date.now()+timeout;while(Date.now()<until){if(await fn())return;await delay(50);}assert.fail('Timed out waiting for state');}
async function withServer(t,mode,fn){
 const local=join(root,'.venv',...(process.platform==='win32'?['Scripts','python.exe']:['bin','python']));
 const env={...process.env};for(const k of Object.keys(env))if(/^(MATHFLOW_|PYTHON|NODE_OPTIONS$)/i.test(k))delete env[k];
 const probe=spawnSync(existsSync(local)?local:'python',['-c','import sys,json;print(json.dumps(sys.executable))'],{env,encoding:'utf8',timeout:10000,windowsHide:true});
 if(probe.error?.code==='ENOENT'){t.skip('Python unavailable');return;}assert.equal(probe.status,0,probe.stderr);
 const folder=await mkdtemp(join(tmpdir(),'mathflow-resource-'));let child,exited;
 try{
  for(const f of ['server.mjs','desktop-assets.json','recognition.mjs','model-progress.mjs'])await copyFile(join(root,f),join(folder,f));
  await writeFile(join(folder,'recognition_worker.py'),`import sys,json,os,time,base64\nfrom pathlib import Path\nfolder=Path(__file__).parent\n(folder/'pid').write_text(str(os.getpid()))\nfor line in sys.stdin:\n r=json.loads(line); a=r['action']\n with (folder/'actions').open('a') as f: f.write(str(os.getpid())+' '+a+'\\n')\n if a=='recognize':\n  (folder/'recognizing').touch()\n  end=time.monotonic()+12\n  while not (folder/'continue').exists() and time.monotonic()<end: time.sleep(.03)\n result={'ready':True} if a=='prepare-model' else {'latex':'x','seconds':1,'mathml':'<math/>'} if a=='recognize' else {'docx':base64.b64encode(b'test-docx').decode()} if a=='word' else {'mathml':'<math/>'}\n print('MATHFLOW:'+json.dumps({'id':r['id'],'result':result}),flush=True)\n`);
  const port=await freePort(),token=randomBytes(32).toString('hex'),control=randomBytes(32).toString('hex'),origin=`http://127.0.0.1:${port}`;
  child=spawn(process.execPath,['server.mjs'],{cwd:folder,env:{...env,NODE_ENV:'test',MATHFLOW_IDLE_TEST_MS:'1200',MATHFLOW_DESKTOP:'1',MATHFLOW_DESKTOP_TOKEN:token,MATHFLOW_CONTROL_TOKEN:control,MATHFLOW_PYTHON:JSON.parse(probe.stdout.trim()),MATHFLOW_RESOURCE_MODE:mode,PORT:String(port)},stdio:['pipe','pipe','pipe'],windowsHide:true});
  exited=once(child,'exit');exited.catch(()=>{});let log='';child.stderr.on('data',b=>log+=b);
  await new Promise((resolve,reject)=>{let out='';child.stdout.on('data',b=>{out+=b;if(out.includes('MathFlow:'))resolve();});child.once('error',reject);child.once('exit',c=>reject(Error('server exit '+c+' '+log)));});
  const headers={'X-MathFlow-Desktop':token,'X-MathFlow-Control':control,Origin:origin,'Content-Type':'application/json'};
  const post=(path,body={})=>fetch(origin+path,{method:'POST',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
  const state=async()=> (await (await fetch(origin+'/api/ink/status',{headers})).json()).model.state;
  const pid=async()=>Number(await readFile(join(folder,'pid'),'utf8'));
  const actions=async()=> (await readFile(join(folder,'actions'),'utf8')).trim().split(/\r?\n/).map(x=>x.split(' ')[1]);
  await fn({folder,post,state,pid,actions,origin,headers});
  child.stdin.end();assert.deepEqual(await exited,[0,null]);
 }finally{if(child&&child.exitCode===null&&child.signalCode===null){child.stdin.end();const timeout=setTimeout(()=>child.kill(),3000);try{await exited;}catch{}finally{clearTimeout(timeout);}}await rm(folder,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
}
const prepare='/api/desktop/prepare',unload='/api/desktop/unload';
test('Economy starts without Python, exports while asleep, wakes on recognition and releases only after the request',{timeout:35000},async t=>withServer(t,'economy',async({folder,post,state,pid,actions,origin,headers})=>{
 assert.equal(await state(),'sleeping');assert.equal(existsSync(join(folder,'pid')),false);assert.equal((await (await fetch(origin+'/api/ink/status',{headers})).json()).busy,false);
 assert.equal((await fetch(origin+unload,{method:'POST'})).status,403);
 assert.equal(await (await post('/api/ink/word',{latex:'x'})).text(),'test-docx');assert.deepEqual(await actions(),['word']);assert.equal(await state(),'sleeping');
 const first=await pid();await waitFor(async()=>{try{process.kill(first,0);return false;}catch(e){return e.code==='ESRCH';}});assert.equal(await state(),'sleeping');
 const request=post('/api/ink/recognize',{width:10,height:10,strokes:[{x:[1,2],y:[1,2]}]});request.catch(()=>{});
 await waitFor(()=>existsSync(join(folder,'recognizing')));const active=await pid();assert.notEqual(active,first);assert.equal((await (await fetch(origin+'/api/ink/status',{headers})).json()).busy,true);
 assert.deepEqual(await actions(),['word','prepare-model','recognize']);await delay(1600);assert.doesNotThrow(()=>process.kill(active,0));assert.equal((await post(unload)).status,429);
 await writeFile(join(folder,'continue'),'');const r=await request;assert.equal(r.status,200);assert.equal((await r.json()).latex,'x');assert.equal(await state(),'ready');
 await waitFor(async()=>await state()==='sleeping');assert.throws(()=>process.kill(active,0),{code:'ESRCH'});
 assert.equal((await post(prepare,{action:'prepare-model'})).status,200);assert.equal(await state(),'ready');assert.equal((await post(unload)).status,200);assert.equal(await state(),'sleeping');
}));
test('Balanced releases after idle; performance retains Python until explicit release',{timeout:35000},async t=>{
 for(const mode of ['balanced','performance'])await withServer(t,mode,async({post,state,pid})=>{
  assert.equal(await state(),'waiting');assert.equal((await post(prepare,{action:'prepare-model'})).status,200);const p=await pid();
  if(mode==='balanced'){await waitFor(async()=>await state()==='sleeping');assert.throws(()=>process.kill(p,0),{code:'ESRCH'});}
  else{await delay(1600);assert.equal(await state(),'ready');assert.doesNotThrow(()=>process.kill(p,0));assert.equal((await post(unload)).status,200);assert.equal(await state(),'sleeping');assert.throws(()=>process.kill(p,0),{code:'ESRCH'});}
 });
});
