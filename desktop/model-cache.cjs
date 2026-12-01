'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const MODELS=Object.freeze({
 'PP-FormulaNet-S':'Быстрая — PP-FormulaNet-S',
 'PP-FormulaNet_plus-S':'Быстрая улучшенная — Plus-S',
 'PP-FormulaNet_plus-M':'Сбалансированная — Plus-M',
 'PP-FormulaNet_plus-L':'Точная — Plus-L',
 'UniMERNet':'Альтернативная — UniMERNet'
});
const cacheHome=()=>path.join(os.homedir(),'.paddlex');
function modelPath(home,name){if(!Object.hasOwn(MODELS,name))throw Error('Неизвестная модель.');return path.join(home,'official_models',name);}
async function statOrNull(p){try{return await fs.lstat(p);}catch(e){if(e.code==='ENOENT')return null;throw e;}}
async function assertDirectory(p){const s=await statOrNull(p);if(!s)return false;if(!s.isDirectory()||s.isSymbolicLink())throw Error('Небезопасный путь кеша: '+p);return true;}
async function inspect(home,name){
 const target=modelPath(home,name);let bytes=0,files=0;const top=new Set();
 try{
  for(const p of [home,path.dirname(target),target])if(!await assertDirectory(p))return {name,state:'missing',bytes:0,files:0,removable:false};
  let visited=0;
  async function walk(dir){for(const entry of await fs.readdir(dir)){if(++visited>20000)throw Error('Слишком много файлов в кеше.');const p=path.join(dir,entry),s=await fs.lstat(p);if(s.isSymbolicLink())throw Error('Кеш содержит ссылку.');if(s.isDirectory())await walk(p);else if(s.isFile()){bytes+=s.size;files++;if(dir===target&&s.size>0)top.add(entry);}else throw Error('Необычный тип файла в кеше.');}}
  await walk(target);
  const looksComplete=(top.has('inference.json')||top.has('inference.pdmodel'))&&top.has('inference.pdiparams')&&(top.has('inference.yml')||top.has('inference.yaml'));
  return {name,state:looksComplete?'cached':'partial',bytes,files,removable:true};
 }catch(e){return {name,state:'unknown',bytes:null,files:null,removable:false,error:String(e.message)};}
}
async function list(home=cacheHome()){return Promise.all(Object.keys(MODELS).map(name=>inspect(home,name)));}
async function remove(home,name,selected){
 if(name===selected)throw Error('Сначала выберите другую модель.');
 const target=modelPath(home,name);const info=await inspect(home,name);
 if(!info.removable)throw Error('Кеш отсутствует или содержит небезопасные ссылки.');
 // Recheck the directory chain and remove only the exact allowlisted model directory.
 for(const p of [home,path.dirname(target),target])if(!await assertDirectory(p))throw Error('Кеш изменился. Повторите проверку.');
 await fs.rm(target,{recursive:true,force:false,maxRetries:2,retryDelay:100});
 return info.bytes;
}
module.exports={MODELS,cacheHome,inspect,list,remove,modelPath};
