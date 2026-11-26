import {test} from 'node:test';import assert from 'node:assert/strict';import {rectangle,selectStrokes} from '../public/dist/selection.js';
const a={x:[10,20],y:[10,20]}, b={x:[30,40],y:[10,20]}, crossing={x:[10,40],y:[10,20]};
test('reverse selection produces normalized rectangle',()=>assert.deepEqual(rectangle({x:25,y:30},{x:0,y:0}),{left:0,top:0,right:25,bottom:30}));
test('selects only complete strokes without clipping',()=>assert.deepEqual(selectStrokes([a,b,crossing],rectangle({x:0,y:0},{x:25,y:30})),[a]));
test('empty region returns no strokes',()=>assert.deepEqual(selectStrokes([a,b],rectangle({x:60,y:60},{x:70,y:70})),[]));
