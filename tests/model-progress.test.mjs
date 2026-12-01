import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseModelProgress,friendlyError} from '../model-progress.mjs';
import resource from '../desktop/resources.cjs';
const GiB=1024**3;
test('model recommendation uses total and currently free memory',()=>{
 assert.equal(resource.recommend(4*GiB,3*GiB),'PP-FormulaNet-S');
 assert.equal(resource.recommend(16*GiB,2*GiB),'PP-FormulaNet-S');
 assert.equal(resource.recommend(16*GiB,8*GiB),'PP-FormulaNet_plus-M');
 assert.equal(resource.resources(16*GiB,7.5*GiB).free,7.5);
});
test('download percentage comes from real loader output, not guessed',()=>{
 assert.deepEqual(parseModelProgress('Fetching 6 files:  33%|██| 2/6'),{phase:'download',percent:33,unit:'файлы',message:'Скачиваем модель…'});
 assert.equal(parseModelProgress('Download complete: 235MB, 5.92MB/s'),null);
 assert.equal(parseModelProgress('Reconstruction complete: 100%|████| 264MB / 264MB').unit,'восстановление файлов');
 assert.equal(parseModelProgress('Using official model (PP-FormulaNet-S)').percent,null);
 assert.equal(parseModelProgress('Model files already exist. Using cached files.').phase,'loading');
 assert.equal(parseModelProgress('MATHFLOW_PHASE:recognizing').phase,'recognizing');
 assert.equal(parseModelProgress('Fetching 6 files: 101%'),null);
 assert.equal(parseModelProgress('unrelated log 52%'),null);
});
test('common errors get useful Russian explanations',()=>{
 assert.match(friendlyError('RuntimeError: bad_alloc'),/памяти/);
 assert.match(friendlyError('OSError: No space left on device'),/места/);
 assert.match(friendlyError('ModuleNotFoundError: paddle'),/компоненты/);
 assert.match(friendlyError('ConnectionError: network unreachable'),/интернет/);
 assert.match(friendlyError('unexpected error'),/журнале/);
 assert.equal(friendlyError('Модель не распознала формулу.'),'Модель не распознала формулу.');
});
