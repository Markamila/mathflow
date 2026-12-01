import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {runInNewContext} from 'node:vm';
import {formulaPreview} from '../public/dist/library-ui.js';
const require=createRequire(import.meta.url);
const {selectReleases,names}=require('../desktop/updates.cjs');
const version=require('../desktop/package.json').version;
test('2.1 stable upgrades 2.0 and RC; stable channel ignores prereleases and downgrades',()=>{
 const stable='2.0.0',rc='2.1.0-rc.1';assert.equal(version,'2.1.0');
 const release=(v,prerelease)=>({tag_name:'v'+v,draft:false,prerelease,assets:Object.values(names(v)).map(name=>({name,state:'uploaded'}))});
 assert.equal(selectReleases([release(stable,false)],'2.0.0-rc.3')[0].version,stable);
 assert.deepEqual(selectReleases([release(rc,true)],stable),[]);
 assert.equal(selectReleases([release(version,false)],stable)[0].version,version);
 assert.equal(selectReleases([release(version,false)],rc)[0].version,version);
 assert.deepEqual(selectReleases([release(version,true)],stable),[]);
 assert.deepEqual(selectReleases([release(stable,false),release(rc,true),release(version,false),release('2.2.0-alpha.1',true)],version),[]);
 assert.equal(selectReleases([release(version,false),release('2.2.0-alpha.1',true)],stable)[0].version,version);
});
test('Offline preview creates MathML from saved source; unsupported notation is not rewritten',()=>{
 const previous=globalThis.document;
 globalThis.document={createElementNS(ns,tag){assert.equal(ns,'http://www.w3.org/1998/Math/MathML');return {tag,children:[],attrs:{},setAttribute(k,v){this.attrs[k]=v;},append(n){this.children.push(n);}};}};
 try{
  const math=formulaPreview('\\frac{x^{2}+1}{x-3}');assert.equal(math.tag,'math');
  const frac=math.children[0].children[0];assert.equal(frac.tag,'mfrac');assert.equal(frac.children[0].children[0].tag,'msup');
  assert.throws(()=>formulaPreview('\\begin{matrix}1&2\\end{matrix}'));
  assert.throws(()=>formulaPreview('\\frac{}{x}'));
  assert.throws(()=>formulaPreview('x'.repeat(513)));
 }finally{if(previous===undefined)delete globalThis.document;else globalThis.document=previous;}
});
const preload=readFileSync(new URL('../desktop/preload.cjs',import.meta.url),'utf8');
function runPreload(origin,protocol,pathname,search,theme){
 const sent=[];let observer,ready;const root={dataset:{theme}};
 runInNewContext(preload,{require:()=>({ipcRenderer:{on(){},send(...args){sent.push(args);}}}),window:{addEventListener(_name,fn){ready=fn;}},location:{origin,protocol,pathname,search},document:{documentElement:root},URLSearchParams,MutationObserver:class{constructor(fn){observer=fn;}observe(){}}});ready();return{root,sent,change(t){root.dataset.theme=t;observer?.();}};
}
test('Startup preload applies theme and only local editor sends valid theme updates',()=>{
 const splash=runPreload('null','file:','/startup.html','?theme=dark','light');assert.equal(splash.root.dataset.theme,'dark');assert.equal(splash.sent.length,0);
 const editor=runPreload('http://127.0.0.1:37642','http:','/ink','','dark');editor.change('dark');editor.change('invalid');editor.change('light');assert.deepEqual(editor.sent,[['mathflow-theme-changed','dark'],['mathflow-theme-changed','light']]);
 const remote=runPreload('https://example.com','https:','/ink','','dark');remote.change('light');assert.equal(remote.sent.length,0);
});
