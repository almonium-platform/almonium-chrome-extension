importScripts('shared.js');

const api = 'https://api.almonium.com/v1';
const app = 'https://almonium.com';
const menu = 'almoniumDiscover';

chrome.runtime.onInstalled.addListener(() => {
    chrome.contextMenus.create({
        id: menu,
        title: 'Look up with Almonium',
        contexts: ['selection'],
        documentUrlPatterns: ['https://*/*', 'http://*/*'],
    });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
    if (info.menuItemId !== menu || info.editable) return;
    const entry = info.selectionText?.trim();
    if (!entry || entry.length > 300) return;
    try {
        await chrome.tabs.sendMessage(tab.id, {action: 'showCard', entry}, {frameId: info.frameId ?? 0});
    } catch {
        // Restricted pages and tabs opened before the extension was installed.
        const {source} = await getSettings();
        const url = source === 'auto' ? app + '/discover?' + new URLSearchParams({text: entry})
            : discoverUrl(entry, source);
        await chrome.tabs.create({url});
    }
});

async function lookup({entry, source, target, context}) {
    if (!Object.hasOwn(languages, source) || !Object.hasOwn(languages, target)
        || !entry?.trim() || entry.length > 300 || context?.length > 500) {
        return {status: 400};
    }
    const params = new URLSearchParams({entry, requestEntry: 'false'});
    if (context) params.set('context', context);
    const response = await fetch(api + '/public/discover/lookup/' + source + '/' + target + '?' + params, {
        credentials: 'omit',
        signal: AbortSignal.timeout(15000),
    });
    if (response.status !== 200) return {status: response.status};
    const sheet = await response.json();
    if (!Array.isArray(sheet.senses) || !Object.hasOwn(languages, sheet.language)) return {status: 502};
    return {status: 200, sheet};
}

// The extension has no login of its own. It uses the almonium.com session.
async function account() {
    const response = await fetch(api + '/users/me', {
        credentials: 'include', cache: 'no-store', signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return {status: response.status};
    const {email} = await response.json();
    return {status: 200, email};
}

// The API accepts cookie-authenticated writes from the app's origin. Reuse its
// isolated content script, keeping the session and CSRF token off other sites.
async function save(card) {
    const member = await account();
    if (member.status !== 200) return member;

    const ready = tab => chrome.tabs.sendMessage(tab.id, {action: 'reviewReady'}).catch(() => false);
    // Never automatically retry a write, even if the tab closes mid-request.
    const write = tab => chrome.tabs.sendMessage(tab.id, {action: 'createCard', card});
    const tabs = await chrome.tabs.query({url: app + '/*', discarded: false});
    for (const tab of tabs) {
        if (await ready(tab)) return write(tab);
    }
    // A tab opened before installation won't have the content script.
    const tab = await chrome.tabs.create({url: app + '/discover', active: false});
    for (let i = 0; i < 40; i++) {
        if (await ready(tab)) return write(tab);
        await new Promise(resolve => setTimeout(resolve, 200));
    }
    return {status: 503};
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== chrome.runtime.id) return;
    let request;
    if (message.action === 'lookup') request = lookup(message);
    else if (message.action === 'save') request = save(message.card);
    else if (message.action === 'account') request = account();
    else return;
    request.then(respond).catch(() => respond({status: 0}));
    return true;
});
