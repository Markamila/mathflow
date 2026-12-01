'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
// The site loads site.js as a classic browser script. The root package is ESM;
// require('./docs/assets/site.js') therefore does not expose module.exports
// reliably on modern Node. Test the actual classic script in an isolated context.
const script = path.join(__dirname, 'docs', 'assets', 'site.js');
const context = {module: {exports: {}}};
vm.runInNewContext(fs.readFileSync(script, 'utf8'), context, {filename: script, timeout: 1000});
const {chooseRelease} = context.module.exports;
const rel = (v, draft = false, complete = true) => ({tag_name: `v${v}`, draft, assets: [
  {name: `MathFlow-Setup-${v}.exe`, state: 'uploaded', size: 350000000},
  ...(complete ? [{name: `MathFlow-Setup-${v}.exe.sha256`, state: 'uploaded'},
    {name: `MathFlow-Setup-${v}.exe.update.json`, state: 'uploaded'}] : [])
]});
assert.equal(chooseRelease([]), null);
assert.equal(chooseRelease([rel('2.0.0-rc.2', true), rel('2.0.0-rc.3', false, false)]), null);
assert.equal(chooseRelease([rel('2.0.0-rc.2'), rel('2.0.0')]).version, '2.0.0');
assert.equal(chooseRelease([rel('2.0.0-rc.10'), rel('2.0.0-rc.2')]).version, '2.0.0-rc.10');
assert.equal(chooseRelease([rel('2.0.0-rc.2')]).url, 'https://github.com/Markamila/mathflow/releases/download/v2.0.0-rc.2/MathFlow-Setup-2.0.0-rc.2.exe');
assert.equal(chooseRelease([rel('evil')]), null);
assert.equal(chooseRelease([rel('2.0.0-rc.2'), rel('2.0.0-rc.3')]).url, 'https://github.com/Markamila/mathflow/releases/download/v2.0.0-rc.3/MathFlow-Setup-2.0.0-rc.3.exe');
assert.equal(chooseRelease([rel('2.0.0-rc.2'), rel('2.0.0-rc.3', true)]).version, '2.0.0-rc.2');
assert.equal(chooseRelease([rel('2.1.0-rc.1'), rel('2.0.0')]).version, '2.0.0');
assert.equal(chooseRelease([rel('2.1.0-rc.1'), rel('2.1.0')]).version, '2.1.0');
assert.equal(chooseRelease([rel('2.1.0-rc.1'), rel('2.1.0', false, false), rel('2.0.0')]).version, '2.0.0');
assert.equal(chooseRelease([{...rel('2.1.0'), prerelease:true}, rel('2.0.0')]).version, '2.0.0');
console.log('12 release selection checks passed');
