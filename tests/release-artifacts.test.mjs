import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {generateKeyPairSync,createHash} from 'node:crypto';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {verifyRelease}=require('../desktop/verify-release.cjs');
const u=require('../desktop/updates.cjs');
const version='2.0.0-rc.3';
const bytes=Buffer.from('fixture installer, not executable');
const {privateKey,publicKey}=generateKeyPairSync('ed25519');
const key=publicKey.export({type:'spki',format:'pem'});
const {installer,manifest}=u.names(version);
const p={schema:1,repository:u.REPO,platform:'win32-x64',version,filename:installer,size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};
async function fixture(fn){
 const folder=await mkdtemp(join(tmpdir(),'mf-release-'));
 try{
  await writeFile(join(folder,installer),bytes);
  await writeFile(join(folder,installer+'.sha256'),`${p.sha256}  ${installer}\r\n`);
  await writeFile(join(folder,manifest),JSON.stringify(u.signEnvelope(p,privateKey)));
  await fn(folder);
 }finally{await rm(folder,{recursive:true,force:true});}
}
test('RC3 artifacts verify with the RC2-compatible public key protocol',()=>fixture(async folder=>{
 assert.deepEqual(await verifyRelease(folder,version,key),p);
 assert.equal(u.selectReleases([{tag_name:'v'+version,draft:false,prerelease:true,assets:[installer,manifest].map(name=>({name,state:'uploaded'}))}],'2.0.0-rc.2')[0].version,version);
}));
test('Release verifier rejects a modified executable',()=>fixture(async folder=>{
 await writeFile(join(folder,installer),Buffer.alloc(bytes.length));
 await assert.rejects(verifyRelease(folder,version,key),/checksum/);
}));
test('Release verifier rejects a mismatched SHA-256 sidecar',()=>fixture(async folder=>{
 await writeFile(join(folder,installer+'.sha256'),`${'0'.repeat(64)}  ${installer}\n`);
 await assert.rejects(verifyRelease(folder,version,key),/sidecar/);
}));
test('Release verifier rejects another signing key and missing assets',()=>fixture(async folder=>{
 const other=generateKeyPairSync('ed25519').publicKey.export({type:'spki',format:'pem'});
 await assert.rejects(verifyRelease(folder,version,other),/signature/);
 await rm(join(folder,manifest));
 await assert.rejects(verifyRelease(folder,version,key),/ENOENT/);
}));
