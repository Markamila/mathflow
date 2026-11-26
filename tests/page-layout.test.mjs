import {test} from 'node:test';import assert from 'node:assert/strict';import {proposeRegions,orderedRegions} from '../public/dist/page-layout.js';import {stabilizeStroke} from '../public/dist/stabilize.js';
function image(w,h,rects){const a=new Uint8ClampedArray(w*h*4).fill(255);for(const [l,t,r,b] of rects)for(let y=t;y<b;y++)for(let x=l;x<r;x++){const i=(y*w+x)*4;a[i]=a[i+1]=a[i+2]=0;}return a;}
test('two horizontal groups remain separate',()=>{const w=200,h=160;assert.equal(proposeRegions(image(w,h,[[20,10,80,30],[20,100,150,120]]),w,h).length,2);});
test('larger gap joins fraction components',()=>{const w=200,h=120;assert.equal(proposeRegions(image(w,h,[[50,5,100,20],[30,35,120,40],[50,55,100,75]]),w,h,24).length,1);});
test('blank page yields no regions',()=>assert.deepEqual(proposeRegions(image(100,100,[]),100,100),[]));
test('region order is top then left',()=>{const a={left:20,top:10,right:30,bottom:20},b={left:0,top:10,right:10,bottom:20};assert.deepEqual(orderedRegions([a,b]),[b,a]);});
test('smoothing keeps endpoints and does not mutate input',()=>{const s={x:[0,5,10],y:[0,1,0],width:4};const r=stabilizeStroke(s);assert.deepEqual(r.x,s.x);assert.equal(r.y[1],.5);assert.equal(s.y[1],1);});
test('smoothing preserves sharp corners',()=>{const s={x:[0,10,10],y:[0,0,10]};assert.deepEqual(stabilizeStroke(s),s);});
