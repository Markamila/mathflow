'use strict';
// Run only on the release maintainer's PC. Private key never enters the repo.
const fs=require('node:fs');const path=require('node:path');const os=require('node:os');const crypto=require('node:crypto');
const {REPO,names,signEnvelope,verifyEnvelope,digestFile}=require('./updates.cjs');
const keyDir=path.join(process.env.LOCALAPPDATA||os.homedir(),'MathFlowReleaseSigning');
const privatePath=path.join(keyDir,'ed25519-private.pem');
const trustPath=path.join(__dirname,'update-trust.json');
function getPublic(){const privateKey=crypto.createPrivateKey(fs.readFileSync(privatePath));if(privateKey.asymmetricKeyType!=='ed25519')throw Error('Expected Ed25519 key');return {privateKey,publicKey:crypto.createPublicKey(privateKey).export({type:'spki',format:'pem'}).toString()};}
function validateKey(){const keys=getPublic();const existing=JSON.parse(fs.readFileSync(trustPath,'utf8'));if(existing.publicKey!==keys.publicKey)throw Error('Signing key mismatch. Restore original key; do not replace trust anchor.');return keys;}
async function main(){const cmd=process.argv[2];if(cmd==='init'){
  if(fs.existsSync(trustPath)&&!fs.existsSync(privatePath))throw Error('Public trust key exists but private key missing. Restore private key from backup.');
  if(!fs.existsSync(privatePath)){fs.mkdirSync(keyDir,{recursive:true,mode:0o700});const {privateKey}=crypto.generateKeyPairSync('ed25519');fs.writeFileSync(privatePath,privateKey.export({type:'pkcs8',format:'pem'}),{flag:'wx',mode:0o600});}
  const {publicKey}=getPublic();if(!fs.existsSync(trustPath))fs.writeFileSync(trustPath,JSON.stringify({publicKey},null,2)+'\n',{flag:'wx'});validateKey();console.log('Release signing key ready. Back up privately: '+privatePath);console.log('Public trust key: '+trustPath);return;
}if(cmd==='check'){validateKey();console.log('Release signing key matches pinned public key.');return;}
if(cmd==='sign'){
  const {privateKey,publicKey}=validateKey();const version=require('./package.json').version;const n=names(version);const file=path.resolve(__dirname,'release',n.installer);const {sha256,size}=await digestFile(file);
  const manifest={schema:1,repository:REPO,platform:'win32-x64',version,filename:n.installer,size,sha256};const envelope=signEnvelope(manifest,privateKey);verifyEnvelope(envelope,publicKey,version);fs.writeFileSync(path.join(__dirname,'release',n.manifest),JSON.stringify(envelope,null,2)+'\n');console.log('Signed update manifest: '+n.manifest);return;
}throw Error('Usage: node desktop/release-sign.cjs init|check|sign');}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
