export type ExportPart={kind:'text'|'math';value:string};
export type ExportParagraph={style:'title'|'heading'|'body'|'formula';parts:ExportPart[]};
export async function postJson(path:string,payload:unknown):Promise<Response>{
 const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
 if(!response.ok){let message=`Ошибка сервера (${response.status})`;try{message=(await response.json()).error||message;}catch{}throw Error(message);}return response;
}
export function download(blob:Blob,name:string){const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
export async function exportDocument(paragraphs:ExportParagraph[]){const response=await postJson('/api/ink/word-document',{paragraphs});download(await response.blob(),'mathflow-document.docx');}
