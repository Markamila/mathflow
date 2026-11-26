// Account separation for this browser only; not an access-control boundary.
export function accountKey(key:string):string {
  const id=typeof document==='undefined'?'':document.querySelector<HTMLMetaElement>('meta[name="mathflow-account"]')?.content;
  return id ? `mathflow-account:${id}:${key}` : key;
}
