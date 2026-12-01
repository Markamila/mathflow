import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../public/ink.html',import.meta.url),'utf8');
const menu=readFileSync(new URL('../desktop/main.cjs',import.meta.url),'utf8');
test('Single workspace retains input, result, formula list and tutorial without document editor',()=>{
 for(const id of ['workspace','nav-ink','nav-photo','nav-library','help-tour','welcome-tour','ink-panel','photo-panel','preview','recent-list','lib-list','word','word-all','save-formula'])assert.equal((html.match(new RegExp(`id="${id}"`,'g'))||[]).length,1,id);
 assert.doesNotMatch(html,/id="send-doc"|id="new-doc"|href="\/page"|href="\/"/);
 assert.doesNotMatch(menu,/label:'Документы'|label:'Сканирование'/);
});
test('One instance of each display control in the single workspace',()=>{
 for(const id of ['settings-panel','interface-mode','display-size','display-contrast','theme'])assert.equal((html.match(new RegExp(`id="${id}"`,'g'))||[]).length,1,id);
 assert.match(html,/\/dist\/accessibility\.js/);
});
const css=readFileSync(new URL('../public/workspace.css',import.meta.url),'utf8');
const ink=readFileSync(new URL('../src/ink.ts',import.meta.url),'utf8');
test('Workspace shell explicitly overrides the shared body display and fixes sidebar to its own grid cell',()=>{
 assert.match(css,/body\.ink-screen\.single-workspace\s*\{\s*display:grid;/);
 assert.match(css,/body\.single-workspace>\.workspace-sidebar\s*\{grid-column:1;grid-row:2;/);
 assert.match(css,/body\.ink-screen\.single-workspace>main\s*\{grid-column:2;grid-row:2;/);
 assert.match(css,/scrollbar-gutter:stable/);
});
test('Navigation no longer forces page scrolling; formula list uses a modal',()=>{
 assert.doesNotMatch(ink,/scrollIntoView\s*\(|scrollTo\s*\(/);
 assert.match(html,/<dialog[^>]*id="library-options"/);
 assert.match(ink,/libraryDialog\.showModal\(\)/);
 assert.match(ink,/focus\(\{preventScroll:true\}\)/);
 assert.doesNotMatch(html,/id="mode-ink"|id="mode-photo"/);
});

test('Only one formula navigation entry and two filters; tutorial can be reopened',()=>{
 assert.doesNotMatch(html,/id="nav-history"|option value="history"|option value="saved"/);
 for(const id of ['lib-all','lib-favorites','tour-close','tour-skip','tour-next','tour-back'])assert.match(html,new RegExp(`id="${id}"`));
 assert.match(html,/<dialog[^>]*id="welcome-tour"/);
 assert.match(ink,/initTour\(/);
});
