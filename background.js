importScripts('shared.js');

const api = 'https://api.almonium.com/v1';
const app = 'https://almonium.com';
const menu = 'almoniumDiscover';

chrome.runtime.onInstalled.addListener(({reason}) => {
    if (reason === 'install') chrome.tabs.create({url: 'welcome.html'});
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
    if (!entry || Array.from(entry).length > 2000) return;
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

chrome.commands.onCommand.addListener(async (command, tab) => {
    if (command !== 'look-up') return;
    const shown = tab?.id && await chrome.tabs.sendMessage(tab.id, {action: 'showCard'}, {frameId: 0}).catch(() => false);
    // Nothing selected, or a page Chrome keeps extensions out of: offer the search box.
    if (!shown) await chrome.action.openPopup().catch(() => {});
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
    if (response.status === 401) await chrome.storage.local.remove('accountLanguages');
    if (!response.ok) return {status: response.status};
    const {email, fluentLangs, learners} = await response.json();
    await chrome.storage.local.set({accountLanguages: {
        fluent: fluentLangs ?? [],
        learning: learners?.filter(learner => learner.active !== false).map(learner => learner.language) ?? [],
    }});
    return {status: 200, email};
}

// A save that needs a sign-in waits in memory until the reader finishes or drops
// it, or Chrome closes. Kept as text because storage reorders object keys.
async function setPending(card) {
    if (card) await chrome.storage.session.set({pending: card});
    else await chrome.storage.session.remove('pending');
    await chrome.action.setBadgeBackgroundColor({color: '#872657'});
    await chrome.action.setBadgeText({text: card ? '1' : ''});
}

// The API accepts cookie-authenticated writes from the app's origin. Reuse its
// isolated content script, keeping the session and CSRF token off other sites.
async function save(card) {
    const member = await account();
    const text = JSON.stringify(card);
    if (member.status === 401) await setPending(text);
    if (member.status !== 200) return member;
    const {pending, finished} = await chrome.storage.session.get(['pending', 'finished']);
    // Already finished from the popup while the card on the page was still open.
    if (text === finished) return {status: 200};
    if (text === pending) {
        await setPending(null);
        const result = await write(card);
        if (result.status === 200 || result.status === 201) await chrome.storage.session.set({finished: text});
        return result;
    }
    return write(card);
}

async function translate({entry, source, target}) {
    if (typeof entry !== 'string' || !entry.trim() || Array.from(entry).length > 2000
        || source === target || !Object.hasOwn(languages, source) || !Object.hasOwn(languages, target)) {
        return {status: 400};
    }
    const {status} = await account();
    if (status !== 200) return {status};
    return sendToApp({action: 'translateSelection', entry, source, target});
}

function write(card) {
    return sendToApp({action: 'createCard', card});
}

async function sendToApp(message) {
    const ready = tab => chrome.tabs.sendMessage(tab.id, {action: 'reviewReady'}).catch(() => false);
    // Never automatically retry a write, even if the tab closes mid-request.
    const send = tab => chrome.tabs.sendMessage(tab.id, message);
    const tabs = await chrome.tabs.query({url: app + '/*', discarded: false});
    for (const tab of tabs) {
        if (await ready(tab)) return send(tab);
    }
    // A tab opened before installation won't have the content script.
    const tab = await chrome.tabs.create({url: app + '/discover', active: false});
    for (let i = 0; i < 40; i++) {
        if (await ready(tab)) return send(tab);
        await new Promise(resolve => setTimeout(resolve, 200));
    }
    return {status: 503};
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== chrome.runtime.id) return;
    let request;
    if (message.action === 'lookup') request = lookup(message);
    else if (message.action === 'translate') request = translate(message);
    else if (message.action === 'save') request = save(message.card);
    else if (message.action === 'account') request = account();
    else if (message.action === 'pending') request = chrome.storage.session.get('pending');
    else if (message.action === 'savePending') {
        request = chrome.storage.session.get('pending').then(({pending}) => pending ? save(JSON.parse(pending)) : {status: 404});
    } else if (message.action === 'dropPending') request = setPending(null).then(() => ({status: 200}));
    else return;
    request.then(respond).catch(() => respond({status: 0}));
    return true;
});
