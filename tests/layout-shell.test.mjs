import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const pages=['ink','index','page'].map(name=>readFileSync(new URL(`../public/${name}.html`,import.meta.url),'utf8'));
const header=html=>html.match(/<header class="mf-header">.*?<\/header>/s)?.[0].replace(/ aria-current="page"/g,'');
const settings=html=>html.match(/<div class="display-settings".*?<\/div>/s)?.[0];
test('All workspace pages share the same navigation order and markup',()=>{
 assert.ok(header(pages[0]));for(const html of pages){assert.equal(header(html),header(pages[0]));assert.equal((html.match(/aria-current="page"/g)||[]).length,1);}
});
test('All workspace pages share identical display and theme controls',()=>{
 assert.ok(settings(pages[0]));for(const html of pages){assert.equal(settings(html),settings(pages[0]));assert.equal((html.match(/id="theme"/g)||[]).length,1);assert.match(html,/\/dist\/accessibility\.js/);}
});
