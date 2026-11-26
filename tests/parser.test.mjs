import test from 'node:test';import assert from 'node:assert/strict';import {parse} from '../public/dist/parser.js';import {toLatex,toMathML} from '../public/dist/render.js';
function ast(s){const r=parse(s);assert.equal(r.status,'valid',JSON.stringify(r));return r.ast;}
for(const [s,kind] of [['2+3*4','binary'],['a/b/c','fraction'],['x_i^2','power'],['sqrt(x^2+y^2)','root'],['root(3,x)','root'],['0<x<=1','relation'],['2x(x+1)','binary'],['(-b+-sqrt(b^2-4*a*c))/(2a)','fraction'],['sin(pi/2)','function']])test(s,()=>{const a=ast(s);assert.equal(a.kind,kind);assert.ok(toLatex(a));assert.ok(toMathML(a));});
test('precedence and associativity',()=>{assert.equal(ast('2+3*4').right.op,'*');assert.equal(ast('-x^2').operand.kind,'power');assert.equal(ast('2^3^2').exponent.kind,'power');assert.equal(ast('a/b/c').numerator.kind,'fraction');assert.equal(ast('2^-3').exponent.kind,'unary');});
test('fraction serialization',()=>assert.equal(toLatex(ast('(a+b)/c')),'\\frac{a+b}{c}'));
test('ambiguous fraction',()=>assert.equal(parse('1/2x').diagnostics[0].code,'W_FRACTION'));
for(const s of ['','sqrt(','a/','x^','x_'])test('incomplete '+s,()=>assert.equal(parse(s).status,'incomplete'));
for(const s of ['x+)','2 3','x_i_j','x@2','('.repeat(100)+'x'+')'.repeat(100)])test('invalid '+s,()=>assert.equal(parse(s).status,'invalid'));
