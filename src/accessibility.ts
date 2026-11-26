import {accountKey} from './account-storage.js';
export const sizes = ['normal','large','extra'] as const;
export type Size = typeof sizes[number];
export type InterfaceMode = 'standard' | 'simple';
export interface Display {size:Size; contrast:boolean}
export interface InterfaceSettings {mode:InterfaceMode; standard:Display; simple:Display}
export const DISPLAY_KEY='mathflow-display-v1';
export const INTERFACE_KEY='mathflow-interface-v1';
export function readDisplay(raw:string|null): Display {
  const defaults = {size:'normal' as Size,contrast:false};
  try {
    const data = JSON.parse(raw ?? 'null');
    if (!data || typeof data !== 'object') return defaults;
    return {size:sizes.includes(data.size)?data.size:'normal',contrast:data.contrast===true};
  } catch {return defaults;}
}
export function readInterface(raw:string|null, legacy:string|null=null): InterfaceSettings {
  const old=readDisplay(legacy);
  const defaults:InterfaceSettings={mode:'standard',standard:{size:'normal',contrast:false},simple:{size:'large',contrast:false}};
  if(legacy!==null){defaults.standard={...old};defaults.simple={size:old.size==='extra'?'extra':'large',contrast:old.contrast};}
  try{
    const value=JSON.parse(raw??'null');
    if(!value||typeof value!=='object')return defaults;
    const profile=(v:unknown,fallback:Display):Display=>{
      if(!v||typeof v!=='object')return fallback;
      const d=v as Partial<Display>;
      return {size:d.size&&sizes.includes(d.size)?d.size:fallback.size,contrast:typeof d.contrast==='boolean'?d.contrast:fallback.contrast};
    };
    return {mode:value.mode==='simple'?'simple':'standard',standard:profile(value.standard,defaults.standard),simple:profile(value.simple,defaults.simple)};
  }catch{return defaults;}
}
export function initDisplay(){
  const size=document.querySelector<HTMLSelectElement>('#display-size');
  const contrast=document.querySelector<HTMLInputElement>('#display-contrast');
  const mode=document.querySelector<HTMLSelectElement>('#interface-mode');
  const description=document.querySelector<HTMLElement>('#mode-description');
  if(!size||!contrast||!mode)return;
  let raw:string|null=null,legacy:string|null=null;
  try{raw=localStorage.getItem(accountKey(INTERFACE_KEY));legacy=localStorage.getItem(accountKey(DISPLAY_KEY));}catch{}
  let settings=readInterface(raw,legacy);
  // Reuse the former ink theme key so existing preferences migrate automatically.
  const theme=document.querySelector<HTMLButtonElement>('#theme');
  const themeKey=accountKey('mathflow-ink-theme');
  let dark=false;
  try{dark=localStorage.getItem(themeKey)==='dark';}catch{}
  const applyTheme=()=>{
    document.documentElement.dataset.theme=dark?'dark':'light';
    if(theme){theme.setAttribute('aria-pressed',String(dark));theme.textContent=dark?'☀ Светлая тема':'☾ Тёмная тема';}
    document.dispatchEvent(new Event('mathflow-display-change'));
  };
  theme?.addEventListener('click',()=>{dark=!dark;try{localStorage.setItem(themeKey,dark?'dark':'light');}catch{}applyTheme();});
  applyTheme();
  const persist=()=>{try{localStorage.setItem(accountKey(INTERFACE_KEY),JSON.stringify(settings));}catch{}};
  const apply=(switching:boolean)=>{
    const profile=settings[settings.mode];
    mode.value=settings.mode;size.value=profile.size;contrast.checked=profile.contrast;
    size.options[0]!.textContent=settings.mode==='simple'?'Обычный (18)':'Обычный (16)';
    document.documentElement.dataset.interfaceMode=settings.mode;
    document.documentElement.dataset.displaySize=profile.size;
    document.documentElement.dataset.contrast=profile.contrast?'high':'normal';
    if(description)description.textContent=settings.mode==='simple'?'Крупные кнопки и только главные действия. Остальные инструменты можно раскрыть.':'Все инструменты на виду. Размер текста и контраст можно настроить.';
    if(switching)for(const details of document.querySelectorAll<HTMLDetailsElement>('details[data-mode-disclosure]'))details.open=settings.mode==='standard';
    persist();document.dispatchEvent(new Event('mathflow-display-change'));
  };
  mode.addEventListener('change',()=>{settings={...settings,mode:mode.value==='simple'?'simple':'standard'};apply(true);});
  const change=()=>{settings={...settings,[settings.mode]:readDisplay(JSON.stringify({size:size.value,contrast:contrast.checked}))};apply(false);};
  size.addEventListener('change',change);contrast.addEventListener('change',change);apply(true);
  // Links to collapsed sections remain usable, including direct #library URLs.
  const reveal=(hash:string)=>{if(!hash.startsWith('#'))return;const target=document.getElementById(hash.slice(1));const parent=target?.closest<HTMLDetailsElement>('details[data-mode-disclosure]');if(parent)parent.open=true;};
  document.addEventListener('click',e=>{const target=e.target;if(target instanceof Element){const link=target.closest<HTMLAnchorElement>('a[href^="#"]');if(link)reveal(link.hash);}});
  window.addEventListener('hashchange',()=>reveal(location.hash));reveal(location.hash);
}
if(typeof document!=='undefined')initDisplay();
