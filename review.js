// Runs only in the top frame of https://almonium.com.
async function post({action, source, target, entry, card}) {
    const token = document.cookie.split('; ').find(c => c.startsWith('XSRF-TOKEN='))?.split('=')[1];
    if (!token) return {status: 403};
    const translating = action === 'translateSelection';
    const path = translating ? '/extension/translate/' + encodeURIComponent(source) + '/' + encodeURIComponent(target) : '/cards';
    const response = await fetch('https://api.almonium.com/v1' + path, {
        method: 'POST',
        credentials: 'include',
        headers: {'Content-Type': 'application/json', 'ngsw-bypass': 'true', 'X-XSRF-TOKEN': decodeURIComponent(token)},
        body: JSON.stringify(translating ? [entry] : card),
        signal: AbortSignal.timeout(15000),
    });
    if (translating && response.ok) {
        const {lines} = await response.json();
        return Array.isArray(lines) && lines.length === 1 && typeof lines[0] === 'string' && lines[0].trim()
            ? {status: 200, translation: lines[0]} : {status: 502};
    }
    return {status: response.status};
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== chrome.runtime.id) return;
    if (message.action === 'reviewReady') respond(true);
    if (message.action === 'createCard' || message.action === 'translateSelection') {
        post(message).then(respond).catch(() => respond({status: 0}));
        return true;
    }
});
