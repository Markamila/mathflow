import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseVisual,targets,plainToLatex,editVisual} from '../public/dist/visual-formula.js';
const pick=(source,text)=>targets(parseVisual(source)).find(t=>t.text===text);
test('corrects denominator without changing the rest of the source',()=>{
 const s=String.raw`\frac{2x+x^{2}}{x^{2}-y}`;
 assert.equal(editVisual(s,pick(s,'y'),'3').source,String.raw`\frac{2x+x^{2}}{x^{2}-3}`);
});
test('preserves nested structures and exact unedited latex',()=>{
 const s=String.raw`\frac{\sqrt[3]{x_1}}{1+\frac{a}{b}}`;
 assert.equal(editVisual(s,pick(s,'b'),'c').source,s.replace('{b}','{c}'));
 assert.equal(targets(parseVisual(s)).length,7);
});
test('unbraced scripts stay grouped when replaced',()=>{
 assert.equal(editVisual('x^2+1',pick('x^2+1','2'),'12').source,'x^{12}+1');
 assert.equal(editVisual('x_1',pick('x_1','1'),'2','after').source,'x_{12}');
});
test('templates expose empty arguments without guessing values',()=>{
 const s=editVisual('x',pick('x','x'),String.raw`\frac{}{}`).source;
 assert.equal(targets(parseVisual(s)).filter(t=>t.blank).length,2);
 const a=editVisual(s,targets(parseVisual(s))[0],'1').source;
 const b=editVisual(a,targets(parseVisual(a)).find(t=>t.blank),'2').source;
 assert.equal(b,String.raw`\frac{1}{2}`);
});
test('deletion and insertion preserve command boundaries',()=>{
 const s=String.raw`\alpha+z`;
 assert.equal(editVisual(s,pick(s,'+'),'x').source,String.raw`\alpha xz`);
 assert.equal(editVisual(s,pick(s,'+'),'').source,String.raw`\alpha z`);
 assert.equal(editVisual('xy',pick('xy','x'),plainToLatex('π')).source,String.raw`\pi y`);
});
test('unknown notation is refused, never silently discarded',()=>{
 for(const s of [String.raw`\begin{matrix}1&2\end{matrix}`,String.raw`\unknown{x}`,String.raw`\frac{x}{`,String.raw`\left(x\right)`,String.raw`x^2^3`])assert.throws(()=>parseVisual(s));
 assert.throws(()=>plainToLatex('\\frac{x}{y}'));
});
test('integrals, sums, Greek letters and scripts are rendered',()=>{
 const s=String.raw`\int_0^1 \alpha x^2\,dx+\sum_{n=1}^{3}n`;
 assert.ok(pick(s,'∫'));assert.ok(pick(s,'∑'));assert.ok(pick(s,'α'));
 assert.equal(editVisual(s,pick(s,'α'),plainToLatex('β')).source,s.replace('\\alpha','\\beta '));
});
