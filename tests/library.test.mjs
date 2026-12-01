import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyLibrary,readLibrary,putEntry,historyEntry,filterEntries,addToQueue,matchingEntry,toggleFormulaFavorite,MAX_ENTRIES,MAX_QUEUE,MAX_LATEX} from '../public/dist/library.js';
const entry=(id,props={})=>({id,latex:'x^2',title:'Степень',folder:'Алгебра',favorite:false,saved:true,createdAt:1,updatedAt:1,...props});
test('library round trip includes queue and metadata',()=>{const s=addToQueue(putEntry(emptyLibrary(),entry('a',{favorite:true})), 'x+1');assert.deepEqual(readLibrary(JSON.stringify(s)),s);});
test('invalid or corrupt backup is rejected',()=>{for(const raw of ['oops','null','{}','{"version":2,"entries":[],"queue":[]}',JSON.stringify({...emptyLibrary(),entries:[entry('a'),entry('a')]})])assert.throws(()=>readLibrary(raw));});
test('history deduplicates expressions without losing saved metadata',()=>{const s=putEntry(emptyLibrary(),entry('a',{favorite:true}));const n=historyEntry(s,' x^2 ','b',3);assert.equal(n.entries.length,1);assert.equal(n.entries[0].id,'a');assert.equal(n.entries[0].favorite,true);assert.equal(n.entries[0].updatedAt,3);});
test('history retains original recognition after saving corrected result',()=>{const s=historyEntry(emptyLibrary(),'x+2','a',1);const n=putEntry(s,entry('b',{latex:'x+3'}));assert.equal(n.entries.length,2);assert.equal(n.entries.find(e=>e.id==='a').saved,false);});
test('search and folder filters and modes combine',()=>{let s=putEntry(emptyLibrary(),entry('a',{favorite:true}));s=putEntry(s,entry('b',{title:'Корень',folder:'Геометрия'}));s=historyEntry(s,'y','c',3);assert.deepEqual(filterEntries(s,'СТЕП','favorites','Алгебра').map(e=>e.id),['a']);assert.deepEqual(filterEntries(s,'','history',null).map(e=>e.id),['c']);assert.equal(filterEntries(s,'','saved',null).length,2);assert.equal(filterEntries(s,'','all','Геометрия').length,1);});
test('updating saved formula retains one record by id',()=>{let s=putEntry(emptyLibrary(),entry('a'));s=putEntry(s,entry('a',{latex:'y',folder:'Тригонометрия'}));assert.equal(s.entries.length,1);assert.equal(s.entries[0].latex,'y');});
test('capacity evicts oldest unsaved history but protects favorites and saved',()=>{let s=emptyLibrary();for(let i=0;i<MAX_ENTRIES;i++)s=putEntry(s,entry(String(i),{saved:i<2,favorite:i===2,updatedAt:i}));s=putEntry(s,entry('new'));assert.equal(s.entries.length,MAX_ENTRIES);assert(s.entries.some(e=>e.id==='0'));assert(s.entries.some(e=>e.id==='2'));assert(!s.entries.some(e=>e.id==='3'));});
test('capacity refuses to discard saved entries',()=>{let s=emptyLibrary();for(let i=0;i<MAX_ENTRIES;i++)s=putEntry(s,entry(String(i)));assert.throws(()=>putEntry(s,entry('new')));});
test('queue preserves order and allows duplicates and limits',()=>{let s=emptyLibrary();for(let i=0;i<MAX_QUEUE;i++)s=addToQueue(s,String(i%2));assert.deepEqual(s.queue.slice(0,4),['0','1','0','1']);assert.throws(()=>addToQueue(s,'x'));assert.throws(()=>addToQueue(emptyLibrary(),' '.repeat(2)));assert.throws(()=>addToQueue(emptyLibrary(),'x'.repeat(MAX_LATEX+1)));});

test('favorite toggle reuses recognized history entry and retains old metadata and queue',()=>{
 let s=addToQueue(putEntry(emptyLibrary(),entry('old',{saved:true})), 'x+1');
 const n=toggleFormulaFavorite(s,' x^2 ','new',10);
 assert.equal(n.entries.length,1);assert.deepEqual(n.entries[0],{...s.entries[0],favorite:true});assert.deepEqual(n.queue,s.queue);
 const restored=readLibrary(JSON.stringify(n));const off=toggleFormulaFavorite(restored,'x^2','new',11);
 assert.deepEqual(off,s);
});
test('favorite toggle inserts edited formula without deleting original history',()=>{
 const s=historyEntry(emptyLibrary(),'x+2','a',1);const n=toggleFormulaFavorite(s,'x+3','b',2);
 assert.equal(n.entries.length,2);assert.equal(matchingEntry(n,'x+3')?.favorite,true);assert.equal(matchingEntry(n,'x+2')?.favorite,false);
 assert.equal(toggleFormulaFavorite(n,'x+3','c',3).entries.length,2);
});
test('legacy duplicates are preserved and selected entry is preferred',()=>{
 const s=putEntry(putEntry(emptyLibrary(),entry('a',{favorite:true})),entry('b',{title:'Old title'}));
 const n=toggleFormulaFavorite(s,'x^2','new',10,'b');assert.equal(n.entries.length,2);assert.equal(matchingEntry(n,'x^2','b').favorite,true);assert.equal(matchingEntry(n,'x^2','b').title,'Old title');assert.equal(matchingEntry(n,'x^2','a').favorite,true);
});
