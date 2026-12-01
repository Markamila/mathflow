import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('..',import.meta.url));
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const token=()=>randomBytes(32).toString('hex');
function run(env){return spawn(process.execPath,['server.mjs'],{cwd:root,env:{...process.env,MATHFLOW_DESKTOP:'1',MATHFLOW_DESKTOP_TOKEN:token(),MATHFLOW_CONTROL_TOKEN:token(),...env},stdio:['pipe','pipe','pipe'],windowsHide:true});}
test('Desktop refuses missing or identical control token',async()=>{
 for(const env of [{MATHFLOW_CONTROL_TOKEN:''},{MATHFLOW_CONTROL_TOKEN:'a'.repeat(64),MATHFLOW_DESKTOP_TOKEN:'a'.repeat(64)}]){
  const child=run(env);const [code]=await once(child,'exit');assert.notEqual(code,0);
 }
});
test('Occupied port fails closed without readiness announcement',async()=>{
 const socket=createServer();socket.listen(0,'127.0.0.1');await once(socket,'listening');
 try{const child=run({PORT:String(socket.address().port)});let stdout='',stderr='';child.stdout.on('data',b=>stdout+=b);child.stderr.on('data',b=>stderr+=b);const [code]=await once(child,'close');assert.notEqual(code,0);assert.doesNotMatch(stdout,/MathFlow:/);assert.match(stderr,/EADDRINUSE/);}finally{await new Promise(r=>socket.close(r));}
});
test('Electron waits for its own server before authenticated probe; native commands have separate credentials',()=>{
 const main=read('desktop/main.cjs');assert.match(main,/if\(bound\)\{try \{const r=await fetch\(ORIGIN\+'\/health'/);assert.match(main,/bound=startupOutput\.split/);assert.doesNotMatch(main,/\.desktopToken/);
 assert.match(main,/MATHFLOW_CONTROL_TOKEN:controlToken/);assert.match(main,/delete details\.requestHeaders\[key\]/);assert.match(main,/if\(localURL\(details\.url\)&&ready\)/);assert.match(main,/will-redirect/);assert.match(main,/will-attach-webview/);assert.match(main,/partition:'mathflow-model-manager'/);
 assert.equal((main.match(/'X-MathFlow-Control':controlToken/g)||[]).length,2);
 assert.match(read('desktop/preload.cjs'),/location\.pathname==='\/ink'/);
});
