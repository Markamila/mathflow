import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readDisplay} from '../public/dist/accessibility.js';
test('readability defaults',()=>assert.deepEqual(readDisplay(null),{size:'normal',contrast:false}));
test('readability preferences restore',()=>assert.deepEqual(readDisplay('{"size":"extra","contrast":true}'),{size:'extra',contrast:true}));
test('invalid preferences are safe',()=>{for(const raw of ['{','null','[]','{"size":"huge","contrast":"true"}'])assert.deepEqual(readDisplay(raw),{size:'normal',contrast:false});});

import {readInterface} from '../public/dist/accessibility.js';
test('interface profiles default independently',()=>assert.deepEqual(readInterface(null),{mode:'standard',standard:{size:'normal',contrast:false},simple:{size:'large',contrast:false}}));
test('legacy readability settings migrate',()=>assert.deepEqual(readInterface(null,'{"size":"extra","contrast":true}'),{mode:'standard',standard:{size:'extra',contrast:true},simple:{size:'extra',contrast:true}}));
test('both profiles are restored without overriding each other',()=>assert.deepEqual(readInterface('{"mode":"simple","standard":{"size":"normal","contrast":false},"simple":{"size":"extra","contrast":true}}'),{mode:'simple',standard:{size:'normal',contrast:false},simple:{size:'extra',contrast:true}}));
test('corrupt interface settings use safe defaults',()=>{for(const raw of ['{','null','[]','{"mode":"bad","standard":{"size":"huge","contrast":"yes"},"simple":42}'])assert.deepEqual(readInterface(raw),readInterface(null));});
