// Account separation for this browser only; not an access-control boundary.
export function accountKey(key) {
    const id = typeof document === 'undefined' ? '' : document.querySelector('meta[name="mathflow-account"]')?.content;
    return id ? `mathflow-account:${id}:${key}` : key;
}
//# sourceMappingURL=account-storage.js.map