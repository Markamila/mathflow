import test from 'node:test';import assert from 'node:assert/strict';import {splitInline,isDoc,sample} from '../public/dist/document.js';
test('mixed text',()=>assert.deepEqual(splitInline('Решите \\(x^2=4\\).'),[{kind:'text',text:'Решите '},{kind:'math',text:'x^2=4'},{kind:'text',text:'.'}]));
test('multiple formulas',()=>assert.equal(splitInline('\\(a\\) и \\(b\\)').filter(x=>x.kind==='math').length,2));
test('unclosed delimiter stays text',()=>assert.deepEqual(splitInline('Текст \\(x'),[{kind:'text',text:'Текст '},{kind:'text',text:'\\(x'}]));
test('currency stays text',()=>assert.deepEqual(splitInline('$100'),[{kind:'text',text:'$100'}]));
test('valid sample',()=>assert.ok(isDoc(sample())));
test('invalid and duplicate blocks rejected',()=>{const d=sample();d.blocks.push(d.blocks[0]);assert.equal(isDoc(d),false);assert.equal(isDoc({version:2}),false);});
