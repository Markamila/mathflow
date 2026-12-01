export type Entry = { id:string; latex:string; title:string; folder:string; favorite:boolean; saved:boolean; createdAt:number; updatedAt:number };
export type LibraryState = {version:1; entries:Entry[]; queue:string[]};
export const LIBRARY_KEY='mathflow-library-v1';
export const MAX_ENTRIES=250;
export const MAX_QUEUE=50;
export const MAX_LATEX=8000;
export const emptyLibrary=():LibraryState=>({version:1,entries:[],queue:[]});
export function validLatex(value:unknown):value is string {return typeof value==='string'&&value.trim().length>0&&value.length<=MAX_LATEX;}
function entryValid(value:unknown):value is Entry {
 if(!value||typeof value!=='object')return false;
 const e=value as Entry;
 return typeof e.id==='string'&&e.id.length>0&&e.id.length<=100&&validLatex(e.latex)&&typeof e.title==='string'&&e.title.length<=120&&typeof e.folder==='string'&&e.folder.length<=80&&typeof e.favorite==='boolean'&&typeof e.saved==='boolean'&&Number.isFinite(e.createdAt)&&Number.isFinite(e.updatedAt);
}
export function readLibrary(raw:string|null):LibraryState {
 if(raw===null)return emptyLibrary();
 const value=JSON.parse(raw) as Partial<LibraryState>|null;
 if(!value||value.version!==1||!Array.isArray(value.entries)||value.entries.length>MAX_ENTRIES||!value.entries.every(entryValid)||new Set(value.entries.map(e=>e.id)).size!==value.entries.length||!Array.isArray(value.queue)||value.queue.length>MAX_QUEUE||!value.queue.every(validLatex))throw Error('Не удалось прочитать библиотеку. Исходные данные не изменены.');
 return {version:1,entries:value.entries,queue:value.queue};
}
export function putEntry(state:LibraryState, entry:Entry):LibraryState {
 if(!entryValid(entry))throw Error('Некорректные данные формулы.');
 let entries=state.entries.filter(e=>e.id!==entry.id);
 if(entries.length>=MAX_ENTRIES){const oldest=entries.filter(e=>!e.saved&&!e.favorite).sort((a,b)=>a.updatedAt-b.updatedAt)[0];if(!oldest)throw Error('Библиотека заполнена. Удали ненужные формулы.');entries=entries.filter(e=>e.id!==oldest.id);}
 return {...state,entries:[entry,...entries]};
}
export function historyEntry(state:LibraryState,latex:string,id:string,now:number):LibraryState {
 if(!validLatex(latex))return state;
 const existing=state.entries.find(e=>e.latex===latex.trim());
 return putEntry(state,existing?{...existing,updatedAt:now}:{id,latex:latex.trim(),title:'',folder:'',saved:false,favorite:false,createdAt:now,updatedAt:now});
}
export function filterEntries(state:LibraryState, query:string, mode:'all'|'saved'|'history'|'favorites', folder:string|null):Entry[]{
 const q=query.trim().toLocaleLowerCase();
 return state.entries.filter(e=>(mode==='all'||(mode==='saved'&&e.saved)||(mode==='history'&&!e.saved)||(mode==='favorites'&&e.favorite))&&(folder===null||e.folder===folder)&&(!q||[e.title,e.folder,e.latex].some(s=>s.toLocaleLowerCase().includes(q)))).sort((a,b)=>b.updatedAt-a.updatedAt);
}
export function addToQueue(state:LibraryState,latex:string):LibraryState {
 if(!validLatex(latex))throw Error('Введи корректный LaTeX длиной до 8000 символов.');
 if(state.queue.length>=MAX_QUEUE)throw Error('В списке уже 50 формул.');
 return {...state,queue:[...state.queue,latex.trim()]};
}

// Reuse existing entries, including the old saved/history records.
export function matchingEntry(state:LibraryState,latex:string,selected?:string|null):Entry|undefined {
 const matches=state.entries.filter(e=>e.latex===latex.trim());
 return matches.find(e=>e.id===selected)??matches.find(e=>e.favorite)??matches.find(e=>e.saved)??matches[0];
}
export function toggleFormulaFavorite(state:LibraryState,latex:string,id:string,now:number,selected?:string|null):LibraryState {
 if(!validLatex(latex))throw Error('Нет формулы для сохранения или она слишком длинная.');
 const existing=matchingEntry(state,latex,selected);
 return putEntry(state,existing?{...existing,favorite:!existing.favorite}:{id,latex:latex.trim(),title:'',folder:'',favorite:true,saved:false,createdAt:now,updatedAt:now});
}
