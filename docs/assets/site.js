'use strict';
// Download only from a published release in the fixed official repository.
const repo = 'Markamila/mathflow';
const releaseBase = `https://github.com/${repo}/releases`;
function parseVersion(tag) {
  const m = /^v(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})(?:-(alpha|beta|rc)\.(0|[1-9]\d{0,8}))?$/.exec(tag || '');
  return m ? [+m[1], +m[2], +m[3], m[4] ? ['alpha','beta','rc'].indexOf(m[4]) : 3, +(m[5] || 0)] : null;
}
function compareVersions(a,b) { for(let i=0;i<5;i++){if(a[i]!==b[i])return a[i]-b[i];} return 0; }
function chooseRelease(releases) {
  if(!Array.isArray(releases)) throw new Error('Invalid release list');
  return releases.flatMap(r => {
    const parts=parseVersion(r?.tag_name);
    if(!parts || r.draft!==false || !Array.isArray(r.assets)) return [];
    const version=r.tag_name.slice(1), name=`MathFlow-Setup-${version}.exe`;
    const asset=r.assets.find(a=>a.name===name && a.state==='uploaded' && Number.isSafeInteger(a.size) && a.size>0 && a.size<=2*1024**3);
    if(!asset || ![`${name}.sha256`,`${name}.update.json`].every(n=>r.assets.some(a=>a.name===n && a.state==='uploaded'))) return [];
    // The website does not verify Ed25519. The installed app verifies updates separately.
    return [{parts,version,stable:parts[3]===3 && r.prerelease!==true,size:asset.size,url:`${releaseBase}/download/${r.tag_name}/${name}`}];
  }).sort((a,b)=>Number(b.stable)-Number(a.stable)||compareVersions(b.parts,a.parts))[0] || null;
}
async function updateRelease(){
  const status=document.querySelector('[data-status]');
  if(!status)return;
  try{
    const response=await fetch(`https://api.github.com/repos/${repo}/releases?per_page=50`,{signal:AbortSignal.timeout(7000),headers:{Accept:'application/vnd.github+json'},credentials:'omit'});
    if(!response.ok)throw new Error('GitHub unavailable');
    const release=chooseRelease(await response.json());
    if(!release){status.textContent=status.dataset.pending;return;}
    document.querySelectorAll('[data-download]').forEach(a=>{a.href=release.url;});
    const meta=document.querySelector('[data-version]');
    const locale=document.documentElement.lang;
    const unit=locale==='en'?'MiB':'МиБ';
    const mb=new Intl.NumberFormat(locale,{maximumFractionDigits:1}).format(release.size/1048576);
    meta.textContent=`MathFlow ${release.version} · Windows x64 · ${mb} ${unit}`;
    status.textContent=status.dataset.available;
  }catch{status.textContent=status.dataset.unavailable;}
}
if(typeof document!=='undefined'){
  const gallery=document.querySelector('#gallery');
  if(gallery && typeof gallery.showModal==='function'){
    document.querySelectorAll('[data-shot]').forEach(a=>a.addEventListener('click',event=>{
      if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
      event.preventDefault();
      const img=gallery.querySelector('img');
      img.src=a.href;img.alt=a.querySelector('img').alt;
      gallery.querySelector('#gallery-title').textContent=img.alt;
      gallery.showModal();
    }));
    gallery.addEventListener('click',e=>{if(e.target===gallery)gallery.close();});
  }
  updateRelease();
}
if(typeof module!=='undefined')module.exports={chooseRelease,parseVersion,compareVersions};
