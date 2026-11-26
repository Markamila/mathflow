import {randomBytes,createHash,createPublicKey,verify} from 'node:crypto';
const random=()=>randomBytes(32).toString('base64url');
const digest=s=>createHash('sha256').update(s).digest('base64url');
const readCookie=(req,name)=>String(req.headers.cookie||'').split(';').map(v=>v.trim()).find(v=>v.startsWith(name+'='))?.slice(name.length+1)||'';
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
export function createAuth({clientId='',clientSecret='',origin,fetcher=fetch,now=Date.now}={}){
 if(Boolean(clientId)!==Boolean(clientSecret))throw Error('Set both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET');
 const enabled=Boolean(clientId); const base=new URL(origin);
 if(base.origin!==origin||!(base.protocol==='https:'||base.protocol==='http:'&&['localhost','127.0.0.1'].includes(base.hostname)))throw Error('Invalid OAuth origin');
 const secure=base.protocol==='https:';const callback=origin+'/auth/google/callback';
 const pending=new Map(),sessions=new Map();
 const cookie=(name,value,age)=>`${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure?'; Secure':''}`;
 const clear=(map)=>{for(const [k,v] of map)if(v.expires<=now())map.delete(k);};
 const getUser=req=>{const key=readCookie(req,'mf_session');const s=sessions.get(key);if(!s||s.expires<=now()){sessions.delete(key);return null;}return s.user;};
 const redirect=(res,url,cookies=[])=>{res.writeHead(303,{'Location':url,'Cache-Control':'no-store','Referrer-Policy':'no-referrer','Set-Cookie':cookies});res.end();};
 const fail=(res,msg)=>redirect(res,'/login?error='+encodeURIComponent(msg),[cookie('mf_oauth','',0)]);
 async function json(url,opts={}){const r=await fetcher(url,{...opts,redirect:'error',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('Google request failed');return r.json();}
 async function identity(token,nonce){
  if(typeof token!=='string'||token.length>16000)throw Error('Missing ID token');
  const parts=token.split('.');if(parts.length!==3)throw Error('Invalid ID token');
  const [h,p,s]=parts;const header=JSON.parse(Buffer.from(h,'base64url'));const claims=JSON.parse(Buffer.from(p,'base64url'));
  if(header.alg!=='RS256'||typeof header.kid!=='string')throw Error('Invalid JWT header');
  const keys=await json('https://www.googleapis.com/oauth2/v3/certs');const jwk=keys.keys.find(k=>k.kid===header.kid&&k.kty==='RSA'&&(!k.alg||k.alg==='RS256'));
  if(!jwk||!verify('RSA-SHA256',Buffer.from(h+'.'+p),createPublicKey({key:jwk,format:'jwk'}),Buffer.from(s,'base64url')))throw Error('Invalid signature');
  const seconds=Math.floor(now()/1000);
  if(!['https://accounts.google.com','accounts.google.com'].includes(claims.iss)||claims.aud!==clientId||claims.azp&&claims.azp!==clientId||claims.nonce!==nonce||!Number.isFinite(claims.exp)||claims.exp<=seconds||!Number.isFinite(claims.iat)||claims.iat>seconds+60||typeof claims.sub!=='string'||!claims.sub||claims.sub.length>255)throw Error('Invalid claims');
  return {id:digest('google:'+claims.sub),name:typeof claims.name==='string'?claims.name.slice(0,120):'Google'};
 }
 async function handle(req,res,path){
  if(!enabled)return false;
  if(path==='/login'&&req.method==='GET'){
   if(getUser(req)){redirect(res,'/ink');return true;}
   const hasError=new URL(req.url,origin).searchParams.has('error');
   res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; style-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",'Referrer-Policy':'no-referrer'});
   res.end(`<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Вход — MathFlow</title><link rel="stylesheet" href="/login.css"><main><div class="logo">M</div><h1>Добро пожаловать в MathFlow</h1><p>Рисуйте формулы и переносите их в Word.</p>${hasError?'<p role="alert">Не удалось войти через Google. Попробуйте ещё раз.</p>':''}<a class="login" href="/auth/google">Войти через Google</a><p class="note">Мы не получаем ваш пароль Google. Документы сохраняются в браузере. При онлайн-распознавании изображения передаются на сервер MathFlow.</p></main></html>`);return true;
  }
  if(path==='/auth/google'&&req.method==='GET'){
   clear(pending);if(pending.size>=1000){res.writeHead(429);res.end('Try again later');return true;}
   pending.delete(readCookie(req,'mf_oauth'));const key=random(),state=random(),nonce=random(),verifier=random();pending.set(key,{state,nonce,verifier,expires:now()+600000});
   const query=new URLSearchParams({client_id:clientId,redirect_uri:callback,response_type:'code',scope:'openid profile',state,nonce,code_challenge:digest(verifier),code_challenge_method:'S256',prompt:'select_account'});
   redirect(res,'https://accounts.google.com/o/oauth2/v2/auth?'+query,[cookie('mf_oauth',key,600)]);return true;
  }
  if(path==='/auth/google/callback'&&req.method==='GET'){
   const key=readCookie(req,'mf_oauth'),flow=pending.get(key);pending.delete(key);const q=new URL(req.url,origin).searchParams;
   if(!flow||flow.expires<=now()||q.get('state')!==flow.state||!q.get('code')||q.has('error')){fail(res,'login');return true;}
   try{const data=await json('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({code:q.get('code'),client_id:clientId,client_secret:clientSecret,redirect_uri:callback,grant_type:'authorization_code',code_verifier:flow.verifier})});
    const user=await identity(data.id_token,flow.nonce);clear(sessions);if(sessions.size>=5000)throw Error('Session limit');sessions.delete(readCookie(req,'mf_session'));const session=random();sessions.set(session,{user,expires:now()+30*86400000});redirect(res,'/ink',[cookie('mf_oauth','',0),cookie('mf_session',session,30*86400)]);
   }catch{fail(res,'login');}return true;
  }
  if(path==='/auth/logout'&&req.method==='POST'){
   if(req.headers.origin!==origin){res.writeHead(403);res.end('Forbidden');return true;}sessions.delete(readCookie(req,'mf_session'));redirect(res,'/login',[cookie('mf_session','',0)]);return true;
  }
  return false;
 }
 return {enabled,getUser,handle,decorate(html,user){return html.replace('</head>',`<meta name="mathflow-account" content="${user.id}"><link rel="stylesheet" href="/login.css"></head>`).replace('</header>',`</header><div class="mf-account"><span>Аккаунт: ${escape(user.name)}</span><form action="/auth/logout" method="post"><button>Выйти</button></form></div>`);}};
}
