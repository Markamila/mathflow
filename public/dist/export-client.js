export async function postJson(path, payload) {
    const response = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    if (!response.ok) {
        let message = `Ошибка сервера (${response.status})`;
        try {
            message = (await response.json()).error || message;
        }
        catch { }
        throw Error(message);
    }
    return response;
}
export function download(blob, name) { const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000); }
export async function exportDocument(paragraphs) { const response = await postJson('/api/ink/word-document', { paragraphs }); download(await response.blob(), 'mathflow-document.docx'); }
//# sourceMappingURL=export-client.js.map