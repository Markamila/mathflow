import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
test('Desktop launch opens editor and records timing before background preparation',()=>{
 const main=read('desktop/main.cjs');const launch=main.slice(main.indexOf('async function launch()'));
 assert.match(launch,/await openEditor\(\);\s*if\(quitting\)return;\s*metric\('workspaceLoaded',[^;]+;\s*if\(resourceMode==='economy'\)[^\n]+\s*else void prepare\(\)\.then/);
 assert.doesNotMatch(launch,/await prepare\(\)/);
 const prepare=main.slice(main.indexOf('async function prepare('),main.indexOf('async function unload()'));
 assert.match(prepare,/metric\('modelReady'/);assert.doesNotMatch(prepare,/win\.setTitle|await showError/);
});
test('Workspace displays model state separately and does not lock canvas during preparation',()=>{
 const html=read('public/ink.html'),source=read('src/ink.ts');
 for(const id of ['model-preparation','model-progress','model-help','model-retry'])assert.equal((html.match(new RegExp('id="'+id+'"','g'))||[]).length,1);
 assert.match(source,/configured=r\.configured===true&&\(!desktopMode\|\|r\.model\?\.state==='ready'\|\|modelSleeping\)/);
 assert.match(source,/recognize\.disabled=busy\|\|!configured/);
 assert.match(source,/photoRecognize\.disabled=busy\|\|!configured/);
 assert.match(source,/const locked=\(\)=>busy&&!autoRunning/);
 assert.match(source,/if\(wasReady!==configured\)update\(\)/);
});
test('Retry click is wired only on the local editor, not remote pages',()=>{
 const preload=read('desktop/preload.cjs');
 function run(origin){let ready,click;const sent=[];runInNewContext(preload,{
  require:()=>({ipcRenderer:{on(){},send(...args){sent.push(args);}}}),
  window:{addEventListener(_e,cb){ready=cb;}},location:{origin,protocol:'http:',pathname:'/ink'},
  document:{documentElement:{dataset:{theme:'light'}},getElementById(id){assert.equal(id,'model-retry');return {addEventListener(_e,cb){click=cb;}};}},
  MutationObserver:class{observe(){}}
 });ready();click?.();return sent;}
 assert.deepEqual(run('http://127.0.0.1:37642'),[['mathflow-theme-changed','light'],['mathflow-retry-model']]);
 assert.deepEqual(run('http://example.com'),[]);
 const main=read('desktop/main.cjs');assert.match(main,/ipcMain\.on\('mathflow-retry-model',event=>\{\s*if\([^\n]+event\.sender!==win\.webContents[^\n]+event\.senderFrame!==win\.webContents\.mainFrame[^\n]+!localURL/);
});
