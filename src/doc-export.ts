import {splitInline,type Doc} from './document.js';
import {parse} from './parser.js';import {toLatex} from './render.js';
import type {ExportParagraph,ExportPart} from './export-client.js';
function formula(value:string):ExportPart{const result=parse(value);if(result.status!=='valid')throw Error('Исправьте формулу: '+value.slice(0,100));return {kind:'math',value:toLatex(result.ast)};}
function mixed(value:string):ExportPart[]{return splitInline(value).map(p=>p.kind==='math'?formula(p.text):{kind:'text',value:p.text});}
export function documentParagraphs(doc:Doc,student:boolean):ExportParagraph[]{const result:ExportParagraph[]=[];const add=(style:ExportParagraph['style'],parts:ExportPart[])=>{if(parts.length)result.push({style,parts});};const text=(value:string)=>({kind:'text' as const,value});
 if(doc.title.trim())add('title',[text(doc.title)]);if(doc.topic.trim())add('body',[text(doc.topic)]);let n=0;
 for(const block of doc.blocks){if(block.kind==='task'){add('heading',[text(`Задача ${++n}`)]);add('body',mixed(block.statement));if(!student)for(const [key,label] of [['hint','Подсказка'],['solution','Решение'],['answer','Ответ']] as const){if(block[key].trim())add('body',[text(label+': '),...mixed(block[key])]);}}else if(block.text.trim()){if(block.kind==='latex')add('formula',[{kind:'math',value:block.text}]);else if(block.kind==='math')add('formula',[formula(block.text)]);else if(block.kind==='heading')add('heading',[text(block.text)]);else add('body',mixed(block.text));}}
 if(!result.length)throw Error('Документ пуст.');return result;
}
