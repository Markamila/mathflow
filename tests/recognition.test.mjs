import {test} from 'node:test';import assert from 'node:assert/strict';import {validateInk,validateLatex} from '../recognition.mjs';
const input={width:1000,height:560,strokes:[{x:[10,20],y:[20,30]}]};
test('ink preserves coordinates',()=>assert.deepEqual(validateInk(input),input));
test('empty ink rejected',()=>assert.throws(()=>validateInk({...input,strokes:[]})));
test('invalid ink rejected',()=>assert.throws(()=>validateInk({...input,strokes:[{x:[-1],y:[0]}]})));
test('latex validation',()=>{assert.equal(validateLatex('x^2'),'x^2');assert.throws(()=>validateLatex(''));});

import {validateFormulas} from '../recognition.mjs';
test('multiple formulas preserve order',()=>assert.deepEqual(validateFormulas(['x^2','a/b']),['x^2','a/b']));
test('multiple formula limits',()=>{for(const value of [[],[''],Array(51).fill('x')])assert.throws(()=>validateFormulas(value));});
test('valid pen thickness is preserved',()=>{const drawn={...input,strokes:[{...input.strokes[0],width:8}]};assert.deepEqual(validateInk(drawn),drawn);});
test('invalid pen thickness is rejected',()=>{for(const width of [0,13,3.5,'4',null])assert.throws(()=>validateInk({...input,strokes:[{...input.strokes[0],width}]}));});
test('alternate recognition method passes through validation',()=>{assert.deepEqual(validateInk({...input,variant:'normalized'}),{...input,variant:'normalized'});assert.deepEqual(validateInk({...input,variant:'original'}),{...input,variant:'original'});assert.throws(()=>validateInk({...input,variant:'invalid'}));});
