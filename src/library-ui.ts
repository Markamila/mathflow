import {accountKey} from './account-storage.js';
import {postJson} from './export-client.js';
import {safeMathML} from './mathml.js';
import {parseVisual, targets, type Part} from './visual-formula.js';

// Offline display only: never rewrite stored LaTeX or invent unsupported symbols.
export function formulaPreview(latex:string):Element {
 if(latex.length>512)throw Error('Слишком длинная формула для списка');
 const tree=parseVisual(latex);
 if(targets(tree).some(t=>t.blank)) throw Error('Неполная формула');
 const ns='http://www.w3.org/1998/Math/MathML';
 const render=(part:Part):Element=>{const node=document.createElementNS(ns,part.tag);if(part.text!==undefined)node.textContent=part.text;if(part.tag==='mspace')node.setAttribute('width','0.25em');for(const child of part.children)node.append(render(child));return node;};
 const math=document.createElementNS(ns,'math');math.setAttribute('display','block');math.append(render(tree));return math;
}
import {LIBRARY_KEY,emptyLibrary,readLibrary,putEntry,historyEntry,filterEntries,addToQueue,validLatex,matchingEntry,toggleFormulaFavorite,type Entry,type LibraryState} from './library.js';
const get=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
export class FormulaLibrary {
 state:LibraryState=emptyLibrary();
 private storageOK=true;
 private recentMath=new Map<string,string>();
 private selected:string|null=null;
 private title=get<HTMLInputElement>('lib-title');
 private folder=get<HTMLInputElement>('lib-folder');
 private search=get<HTMLInputElement>('lib-search');
 private mode=get<HTMLSelectElement>('lib-mode');
 private folders=get<HTMLSelectElement>('lib-folders');
 private list=get('lib-list');
 private status=get('lib-status');
 private save=get<HTMLButtonElement>('lib-save');
 constructor(private hooks:{current:()=>string; load:(latex:string)=>boolean; queueChanged:()=>void; changed?:()=>void; busy:()=>boolean}){
  try{this.state=readLibrary(localStorage.getItem(accountKey(LIBRARY_KEY)));}catch{this.storageOK=false;this.message('Хранилище недоступно или повреждено. Изменения будут только в памяти; прежние данные не перезаписываются.');}
  this.save.onclick=()=>this.saveCurrent();this.search.oninput=()=>this.render();this.mode.onchange=()=>this.render();get('lib-all').onclick=()=>{this.mode.value='all';this.render();};get('lib-favorites').onclick=()=>{this.mode.value='favorites';this.render();};this.folders.onchange=()=>this.render();
  get('lib-new').onclick=()=>{this.resetSelection();this.message('Поля названия и папки очищены.');};
  get('lib-backup').onclick=()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(this.state,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='mathflow-library.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);};
  const file=get<HTMLInputElement>('lib-file');get('lib-import').onclick=()=>file.click();file.onchange=async()=>{const selected=file.files?.[0];file.value='';if(!selected||this.hooks.busy())return;try{if(selected.size>8_000_000)throw Error('Файл слишком большой.');const next=readLibrary(await selected.text());if(this.hooks.busy())return;if(!confirm('Заменить текущую библиотеку и список Word данными из резервной копии?'))return;this.resetSelection();this.storageOK=true;this.commit(next);this.hooks.queueChanged();this.message('Резервная копия восстановлена.');}catch(e){this.message(e instanceof Error?e.message:String(e));}};
  this.render();
 }
 private message(text:string){this.status.textContent=text+(this.storageOK?'':' (Локальное сохранение отключено.)');}
 private commit(next:LibraryState){this.state=next;if(this.storageOK){try{localStorage.setItem(accountKey(LIBRARY_KEY),JSON.stringify(next));}catch{this.storageOK=false;this.message('Не удалось записать библиотеку. Скачай резервную копию.');}}this.render();this.hooks.changed?.();}
 resetSelection(){this.selected=null;this.title.value='';this.folder.value='';this.save.textContent='Сохранить название и папку';}
 record(latex:string,mathml?:string){if(mathml){this.recentMath.set(latex.trim(),mathml);if(this.recentMath.size>20)this.recentMath.delete(this.recentMath.keys().next().value!);}this.resetSelection();const existing=matchingEntry(this.state,latex);if(existing){this.selected=existing.id;this.title.value=existing.title;this.folder.value=existing.folder;}try{const next=historyEntry(this.state,latex,crypto.randomUUID(),Date.now());if(next!==this.state)this.commit(next);}catch(e){this.message(String(e instanceof Error?e.message:e));}}
 private saveCurrent(){if(this.hooks.busy())return;const latex=this.hooks.current().trim();if(!validLatex(latex)){this.message('Нет формулы для сохранения или она слишком длинная.');return;}const old=matchingEntry(this.state,latex,this.selected);const now=Date.now();try{const entry:Entry={id:old?.id??crypto.randomUUID(),latex,title:this.title.value.trim(),folder:this.folder.value.trim(),favorite:old?.favorite??false,saved:true,createdAt:old?.createdAt??now,updatedAt:now};this.commit(putEntry(this.state,entry));this.selected=entry.id;this.save.textContent='Обновить название и папку';this.message('Формула сохранена.');}catch(e){this.message(e instanceof Error?e.message:String(e));}}
 isFavorite(latex:string){return matchingEntry(this.state,latex,this.selected)?.favorite===true;}
 toggleCurrentFavorite(){if(this.hooks.busy())return;try{this.commit(toggleFormulaFavorite(this.state,this.hooks.current(),crypto.randomUUID(),Date.now(),this.selected));}catch(e){this.message(e instanceof Error?e.message:String(e));throw e;}}
 queueAdd(latex:string){try{this.commit(addToQueue(this.state,latex));this.hooks.queueChanged();return true;}catch(e){this.message(e instanceof Error?e.message:String(e));return false;}}
 queueRemove(index:number){this.commit({...this.state,queue:this.state.queue.filter((_,i)=>i!==index)});this.hooks.queueChanged();}
 private button(label:string,fn:()=>void){const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=fn;return b;}
 private fillPreview(target:HTMLElement,latex:string){
  target.removeAttribute('title');
  try{const xml=this.recentMath.get(latex);if(xml){try{target.replaceChildren(safeMathML(xml));return;}catch{}}target.replaceChildren(formulaPreview(latex));}catch{target.textContent=latex;target.title='LaTeX — откройте формулу для полного предпросмотра';}
 }
 private renderRecent(){
  const list=get('recent-list');if(!list)return;list.replaceChildren();
  const entries=filterEntries(this.state,'','all',null).slice(0,4);
  for(const e of entries){const b=this.button('',()=>{if(!this.hooks.load(e.latex))return;this.selected=e.id;this.title.value=e.title;this.folder.value=e.folder;this.save.textContent='Обновить название и папку';this.hooks.changed?.();});b.className='recent-entry';b.setAttribute('aria-label','Открыть формулу: '+(e.title||e.latex));const formula=document.createElement('span');formula.className='recent-expression';this.fillPreview(formula,e.latex);const meta=document.createElement('span');meta.className='recent-meta';meta.textContent=(e.favorite?'★ · ':'')+new Date(e.updatedAt).toLocaleString('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});b.append(formula,meta);list.append(b);}
  if(!entries.length){const p=document.createElement('p');p.className='hint';p.textContent='Распознанные формулы появятся здесь.';list.append(p);}
 }
 private render(){get('lib-all').setAttribute('aria-pressed',String(this.mode.value==='all'));get('lib-favorites').setAttribute('aria-pressed',String(this.mode.value==='favorites'));this.renderRecent();const selectedFolder=this.folders.value;this.folders.replaceChildren(new Option('Все папки','*'),new Option('Без папки',''));for(const f of [...new Set(this.state.entries.map(e=>e.folder).filter(Boolean))].sort((a,b)=>a.localeCompare(b)))this.folders.add(new Option(f,'folder:'+f));this.folders.value=Array.from(this.folders.options).some(o=>o.value===selectedFolder)?selectedFolder:'*';const f=this.folders.value;const mode=this.mode.value as 'all'|'saved'|'history'|'favorites';const entries=filterEntries(this.state,this.search.value,mode,f==='*'?null:f===''?'':f.slice(7));this.list.replaceChildren();get('lib-count').textContent=`${entries.length} из ${this.state.entries.length}`;for(const e of entries){const item=document.createElement('article');item.className='lib-item';const title=document.createElement('strong');title.textContent=e.title||'Без названия';const meta=document.createElement('div');meta.className='hint';meta.textContent=[e.folder||'Без папки',new Date(e.updatedAt).toLocaleString('ru-RU')].join(' · ');const code=document.createElement('code');code.textContent=e.latex;const actions=document.createElement('div');actions.className='actions';const star=this.button(e.favorite?'★ Избранное':'☆ В избранное',()=>{this.commit(putEntry(this.state,{...e,favorite:!e.favorite}));});star.setAttribute('aria-pressed',String(e.favorite));actions.append(this.button('Открыть',()=>{if(!this.hooks.load(e.latex))return;this.selected=e.id;this.title.value=e.title;this.folder.value=e.folder;this.save.textContent='Обновить название и папку';this.message('Формула открыта.');this.hooks.changed?.();}),star,this.button('Копировать LaTeX',()=>{void Promise.resolve().then(()=>navigator.clipboard.writeText(e.latex)).then(()=>this.message('LaTeX скопирован.')).catch(()=>this.message('Буфер обмена недоступен. Откройте формулу для копирования.'));}),this.button('+ В Word',()=>{if(this.hooks.busy())return;if(this.queueAdd(e.latex))this.message('Добавлено в список для Word.');}),this.button('Удалить',()=>{if(!confirm('Удалить эту формулу из списка?'))return;if(this.selected===e.id)this.resetSelection();this.commit({...this.state,entries:this.state.entries.filter(x=>x.id!==e.id)});this.message('Формула удалена.');}));const display=document.createElement('div');display.className='library-preview';this.fillPreview(display,e.latex);const show=this.button('Показать формулу',()=>{if(this.hooks.busy())return;show.disabled=true;void postJson('/api/ink/preview',{latex:e.latex}).then(r=>r.json()).then(d=>display.replaceChildren(safeMathML(d.mathml))).catch(err=>{display.textContent=String(err);}).finally(()=>{show.disabled=false;});});actions.prepend(show);const source=document.createElement('details');const summary=document.createElement('summary');summary.textContent='LaTeX';source.append(summary,code);item.append(title,meta,display,source,actions);this.list.append(item);}if(!entries.length){const p=document.createElement('p');p.className='hint';p.textContent='Нет формул в этом списке.';this.list.append(p);}}
}
