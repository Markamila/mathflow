import {parseModelProgress} from './model-progress.mjs';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('.',import.meta.url));
const python=process.env.MATHFLOW_PYTHON || (process.platform==='win32'?root+'.venv/Scripts/python.exe':root+'.venv/bin/python');
export const configured=()=>existsSync(python);
export function validateInk(input){
 const {width,height,strokes}=input??{};
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width>4000||height>4000||!Array.isArray(strokes)||!strokes.length||strokes.length>300)throw Error('Нарисуй формулу (до 300 штрихов).');
 let count=0;
 for(const s of strokes){if(!s||!Array.isArray(s.x)||!Array.isArray(s.y)||!s.x.length||s.x.length!==s.y.length)throw Error('Некорректный штрих.');if(s.width!==undefined&&(!Number.isInteger(s.width)||s.width<2||s.width>12))throw Error('Некорректная толщина штриха.');count+=s.x.length;if(count>25000)throw Error('Слишком много точек.');if(s.x.some(x=>!Number.isFinite(x)||x<0||x>width)||s.y.some(y=>!Number.isFinite(y)||y<0||y>height))throw Error('Координаты за пределами холста.');}
 if(input.variant!==undefined && !['original','normalized'].includes(input.variant))throw Error('Неизвестный способ распознавания.');
 return {width,height,strokes,...(input.variant!==undefined?{variant:input.variant}:{})};
}
export function validatePhoto(input){
 const image=input?.image;
 if(typeof image!=='string'||!image.length||image.length>8_000_000||image.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(image))throw Error('Некорректное или слишком большое фото.');
 const bytes=Buffer.from(image,'base64');
 if(bytes.length<4||bytes[0]!==255||bytes[1]!==216||bytes[2]!==255||bytes.toString('base64')!==image)throw Error('Ожидается изображение JPEG.');
 return {image};
}
export function validateLatex(value){if(typeof value!=='string'||!value.trim()||value.length>8000)throw Error('Введи LaTeX (до 8000 символов).');return value;}
export function validateFormulas(values){if(!Array.isArray(values)||!values.length||values.length>50)throw Error("Добавь от 1 до 50 формул.");return values.map(validateLatex);}
export function validateParagraphs(values){
 if(!Array.isArray(values)||!values.length||values.length>2000)throw Error('Документ должен содержать от 1 до 2000 абзацев.');
 let total=0;return values.map(p=>{if(!p||!['title','heading','body','formula'].includes(p.style)||!Array.isArray(p.parts)||!p.parts.length||p.parts.length>500)throw Error('Некорректный абзац.');const parts=p.parts.map(part=>{if(!part||!['math','text'].includes(part.kind)||typeof part.value!=='string'||part.value.length>20000)throw Error('Некорректный текст или формула.');total+=part.value.length;if(total>300000)throw Error('Документ слишком большой.');return {kind:part.kind,value:part.kind==='math'?validateLatex(part.value):part.value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'')};});if(p.style==='formula'&&(parts.length!==1||parts[0].kind!=='math'))throw Error('Ожидается одна формула.');return {style:p.style,parts};});
}
let worker=null, pending=null, serial=0, workerFamily=null, formulaPrepared=false;
export const workerRunning=()=>worker!==null;
export const formulaReady=()=>worker!==null&&workerFamily==='formula'&&formulaPrepared;
let progress={phase:'idle',percent:null,unit:null,message:'Готово к работе.'};
export const modelProgress=()=>({...progress});

function fail(child,message){if(worker!==child)return;worker=null;workerFamily=null;formulaPrepared=false;if(pending){const p=pending;pending=null;clearTimeout(p.timer);progress={phase:'error',percent:null,unit:null,message:'Операция остановлена.'};p.reject(Error(message));}try{child.kill();}catch(e){console.error(e);}}
function workerEnvironment(){const env={...process.env,PYTHONIOENCODING:'utf-8'};for(const key of Object.keys(env))if(/^MATHFLOW_(DESKTOP|CONTROL)_TOKEN$/i.test(key))delete env[key];return env;}
function start(){if(worker)return worker;if(!configured())throw Error('Не найден Python в .venv.');const child=spawn(python,['-u',root+'recognition_worker.py'],{cwd:root,stdio:['pipe','pipe','pipe'],windowsHide:true,env:workerEnvironment()});worker=child;let tail='';child.stderr.on('data',data=>{process.stderr.write(data);const lines=(tail+data.toString()).split(/[\r\n]/);tail=lines.pop().slice(-4096);for(const line of [...lines,tail]){const next=parseModelProgress(line);if(next&&worker===child&&pending)progress=next;}});child.stdin.on('error',()=>fail(child,'Не удалось передать данные Python.'));child.on('error',e=>fail(child,'Не удалось запустить Python: '+e.message));child.on('exit',()=>fail(child,'Python завершился. Проверь сообщения терминала.'));createInterface({input:child.stdout}).on('line',line=>{if(worker!==child||!line.startsWith('MATHFLOW:'))return;let data;try{data=JSON.parse(line.slice(9));}catch{return;}if(!pending||data.id!==pending.id)return;const p=pending;pending=null;clearTimeout(p.timer);progress={phase:data.error?'error':'ready',percent:null,unit:null,message:data.error?'Операция не завершена.':'Готово к работе.'};if(data.error){if(p.action==='prepare-model')formulaPrepared=false;p.reject(Error(data.error));}else{if(['prepare-model','recognize','recognize-photo'].includes(p.action))formulaPrepared=true;p.resolve(data.result);}});return child;}
export async function runLocal(action,input){if(pending)throw Error('Дождись окончания текущего запроса.');const payload=action==='prepare-model'?{}:action==='prepare-text'?{lang:input?.lang==='en'?'en':'ru'}:action==='recognize'?validateInk(input):action==='recognize-photo'?validatePhoto(input):action==='word-document'?{paragraphs:validateParagraphs(input?.paragraphs)}:action==='recognize-text'?{...validatePhoto(input),lang:input?.lang==='en'?'en':'ru'}:action==='word-all'?{formulas:validateFormulas(input?.formulas)}:{latex:validateLatex(input?.latex)};const family=['prepare-model','recognize','recognize-photo'].includes(action)?'formula':['prepare-text','recognize-text'].includes(action)?'text:'+payload.lang:null;
if(process.env.MATHFLOW_DESKTOP==='1'&&family&&worker&&workerFamily&&workerFamily!==family){const old=worker;await new Promise(resolve=>{old.once('exit',resolve);fail(old,'Переключение модели.');});}
const child=start();if(family)workerFamily=family;if(action==='prepare-model')formulaPrepared=false;return new Promise((resolve,reject)=>{const id=++serial;progress={phase:'loading',percent:null,unit:null,message:action.startsWith('prepare')?'Подготавливаем модель…':'Выполняем операцию…'};const timer=setTimeout(()=>fail(child,'Python не ответил вовремя. Проверь терминал и повтори.'),process.env.MATHFLOW_DESKTOP==='1'?30*60*1000:180000);pending={id,timer,resolve,reject,action};child.stdin.write(JSON.stringify({id,action,...payload})+'\n');});}
export function stopWorker(){if(worker)fail(worker,'Сервер остановлен.');}
export async function shutdownWorker(){const child=worker;if(!child)return;const done=new Promise(resolve=>{child.once('exit',resolve);child.once('error',resolve);});fail(child,'Сервер остановлен.');if(process.env.MATHFLOW_DESKTOP==='1'){await done;return;}let timer;try{await Promise.race([done,new Promise(resolve=>{timer=setTimeout(resolve,2500);})]);}finally{clearTimeout(timer);}}
