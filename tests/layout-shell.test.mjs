import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../public/ink.html',import.meta.url),'utf8');
const menu=readFileSync(new URL('../desktop/main.cjs',import.meta.url),'utf8');
test('Single workspace retains input, result, history and library without document editor',()=>{
 for(const id of ['workspace','nav-ink','nav-photo','nav-library','nav-history','ink-panel','photo-panel','preview','recent-list','lib-list','word','word-all','save-formula'])assert.equal((html.match(new RegExp(`id="${id}"`,'g'))||[]).length,1,id);
 assert.doesNotMatch(html,/id="send-doc"|id="new-doc"|href="\/page"|href="\/"/);
 assert.doesNotMatch(menu,/label:'Документы'|label:'Сканирование'/);
});
test('One instance of each display control in the single workspace',()=>{
 for(const id of ['settings-panel','interface-mode','display-size','display-contrast','theme'])assert.equal((html.match(new RegExp(`id="${id}"`,'g'))||[]).length,1,id);
 assert.match(html,/\/dist\/accessibility\.js/);
});
