import {test} from 'node:test';import assert from 'node:assert/strict';import {validateInk,validateLatex} from '../recognition.mjs';
const input={width:1000,height:560,strokes:[{x:[10,20],y:[20,30]}]};
test('ink preserves coordinates',()=>assert.deepEqual(validateInk(input),input));
test('empty ink rejected',()=>assert.throws(()=>validateInk({...input,strokes:[]})));
test('invalid ink rejected',()=>assert.throws(()=>validateInk({...input,strokes:[{x:[-1],y:[0]}]})));
test('latex validation',()=>{assert.equal(validateLatex('x^2'),'x^2');assert.throws(()=>validateLatex(''));});
