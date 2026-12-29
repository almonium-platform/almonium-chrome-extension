// Runs only in the top frame of https://almonium.com.
async function createCard(card) {
    const token = document.cookie.split('; ').find(c => c.startsWith('XSRF-TOKEN='))?.split('=')[1];
    if (!token) return {status: 403};
    const response = await fetch('https://api.almonium.com/v1/cards', {
        method: 'POST',
        credentials: 'include',
        headers: {'Content-Type': 'application/json', 'ngsw-bypass': 'true', 'X-XSRF-TOKEN': decodeURIComponent(token)},
        body: JSON.stringify(card),
        signal: AbortSignal.timeout(15000),
    });
    return {status: response.status};
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== chrome.runtime.id) return;
    if (message.action === 'reviewReady') respond(true);
    if (message.action === 'createCard') {
        createCard(message.card).then(respond).catch(() => respond({status: 0}));
        return true;
    }
});
