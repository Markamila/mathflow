'use strict';
// Only the pinned release key can authorize an installer. No unsigned fallback.
const crypto=require('node:crypto');
const fs=require('node:fs');
const fsp=require('node:fs/promises');
const path=require('node:path');
const {Transform,Readable}=require('node:stream');
const {pipeline}=require('node:stream/promises');
const REPO='Markamila/mathflow';
const RELEASES=`https://api.github.com/repos/${REPO}/releases?per_page=50`;
const MAX_INSTALLER=2*1024**3;
function versionParts(v){
  const m=typeof v==='string'&&/^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})(?:-(alpha|beta|rc)\.(0|[1-9]\d{0,8}))?$/.exec(v);
  return m?[+m[1],+m[2],+m[3],m[4]?['alpha','beta','rc'].indexOf(m[4]):3,+(m[5]||0)]:null;
}
function compare(a,b){const x=versionParts(a),y=versionParts(b);if(!x||!y)throw Error('Invalid version');for(let i=0;i<x.length;i++)if(x[i]!==y[i])return Math.sign(x[i]-y[i]);return 0;}
function names(v){if(!versionParts(v))throw Error('Invalid version');const installer=`MathFlow-Setup-${v}.exe`;return {installer,manifest:`${installer}.update.json`};}
function assetURL(v,name){return `https://github.com/${REPO}/releases/download/v${v}/${name}`;}
function selectReleases(releases,current){
  if(!Array.isArray(releases)||!versionParts(current))throw Error('Invalid releases response');
  const prerelease=current.includes('-');
  return releases.flatMap(r=>{const v=typeof r?.tag_name==='string'&&r.tag_name.startsWith('v')?r.tag_name.slice(1):'';
    if(!versionParts(v)||r.draft!==false||(!prerelease&&(r.prerelease||v.includes('-')))||compare(v,current)<=0||!Array.isArray(r.assets))return [];
    const n=names(v);if(![n.manifest,n.installer].every(name=>r.assets.some(a=>a.name===name&&a.state==='uploaded')))return [];
    return [{version:v,...n}];
  }).sort((a,b)=>compare(b.version,a.version));
}
function validatePayload(p,version){
  if(!p||p.schema!==1||p.repository!==REPO||p.platform!=='win32-x64'||p.version!==version||p.filename!==names(version).installer||!Number.isSafeInteger(p.size)||p.size<1||p.size>MAX_INSTALLER||!(/^[0-9a-f]{64}$/).test(p.sha256))throw Error('Invalid signed update metadata');
  return p;
}
function decode64(s){if(typeof s!=='string'||!s.length||s.length>32768||!/^[A-Za-z0-9+/]+={0,2}$/.test(s))throw Error('Invalid signature envelope');const b=Buffer.from(s,'base64');if(b.toString('base64')!==s)throw Error('Invalid base64');return b;}
function verifyEnvelope(envelope,publicKey,version){
  if(envelope?.algorithm!=='Ed25519')throw Error('Invalid signature algorithm');
  const bytes=decode64(envelope.payload),sig=decode64(envelope.signature);const key=crypto.createPublicKey(publicKey);
  if(key.asymmetricKeyType!=='ed25519'||sig.length!==64||!crypto.verify(null,bytes,key,sig))throw Error('Update signature invalid');
  return validatePayload(JSON.parse(bytes.toString('utf8')),version);
}
function signEnvelope(p,privateKey){validatePayload(p,p.version);const bytes=Buffer.from(JSON.stringify(p));return {algorithm:'Ed25519',payload:bytes.toString('base64'),signature:crypto.sign(null,bytes,privateKey).toString('base64')};}
function trustedURL(value){const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&['api.github.com','github.com','release-assets.githubusercontent.com','objects.githubusercontent.com','github-releases.githubusercontent.com'].includes(u.hostname);}
async function get(url,signal,fetcher=fetch){
  // Follow only HTTPS redirects within the known GitHub release service.
  for(let i=0;i<6;i++){
    if(!trustedURL(url))throw Error('Untrusted update URL');
    const response=await fetcher(url,{redirect:'manual',signal,headers:{'User-Agent':'MathFlow-Desktop','Accept':url.startsWith('https://api.github.com/')?'application/vnd.github+json':'*/*'}});
    if([301,302,303,307,308].includes(response.status)){const dest=response.headers.get('location');await response.body?.cancel();if(!dest)throw Error('Missing redirect');url=new URL(dest,url).href;continue;}
    if(!response.ok){await response.body?.cancel();throw Error(`GitHub HTTP ${response.status}`);}return response;
  }throw Error('Too many redirects');
}
async function jsonLimited(url,max,signal,fetcher){const r=await get(url,signal,fetcher);let size=0;const chunks=[];for await(const chunk of r.body){size+=chunk.length;if(size>max)throw Error('Update metadata too large');chunks.push(Buffer.from(chunk));}return JSON.parse(Buffer.concat(chunks).toString('utf8'));}
async function check(current,key,signal=AbortSignal.timeout(20000),fetcher=fetch){
  const releases=await jsonLimited(RELEASES,4*1024**2,signal,fetcher);const candidates=selectReleases(releases,current);
  if(!candidates.length)return null;
  const item=candidates[0];const envelope=await jsonLimited(assetURL(item.version,item.manifest),32768,signal,fetcher);
  return verifyEnvelope(envelope,key,item.version);
}
async function digestFile(file){const h=crypto.createHash('sha256');let size=0;for await(const b of fs.createReadStream(file)){size+=b.length;h.update(b);}return {size,sha256:h.digest('hex')};}
async function verifyFile(file,p){const d=await digestFile(file);if(d.size!==p.size||d.sha256!==p.sha256)throw Error('Installer checksum mismatch');return true;}
async function download(p,folder,onProgress=()=>{},signal=AbortSignal.timeout(30*60*1000),fetcher=fetch){
  validatePayload(p,p.version);const dir=await fsp.mkdtemp(path.join(folder,'update-'));const file=path.join(dir,p.filename),partial=file+'.part';
  try{const response=await get(assetURL(p.version,p.filename),signal,fetcher);let size=0;const hash=crypto.createHash('sha256');
    await pipeline(Readable.fromWeb(response.body),new Transform({transform(chunk,_enc,cb){size+=chunk.length;if(size>p.size)return cb(Error('Installer size exceeded'));hash.update(chunk);onProgress(size,p.size);cb(null,chunk);}}),fs.createWriteStream(partial,{flags:'wx',mode:0o600}),{signal});
    if(size!==p.size||hash.digest('hex')!==p.sha256)throw Error('Installer checksum mismatch');await fsp.rename(partial,file);return file;
  }catch(e){await fsp.rm(dir,{recursive:true,force:true}).catch(()=>{});throw e;}
}
module.exports={REPO,versionParts,compare,names,assetURL,selectReleases,verifyEnvelope,signEnvelope,validatePayload,check,digestFile,verifyFile,download,trustedURL};
