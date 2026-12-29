// Controls shared by the toolbar popup and the welcome page.
applyAppearance(document.body, 'system');

function renderLanguages(settings) {
    for (const key of ['source', 'target']) {
        const label = document.getElementById(key);
        const select = languageSelect(label.dataset.label, settings[key], settings, key === 'source');
        select.onchange = async () => {
            await chrome.storage.local.set({[key]: select.value});
            await rememberLanguage(select.value);
        };
        label.replaceChildren(label.dataset.label, select);
    }
}

getSettings().then(settings => {
    const appearance = document.getElementById('appearance');
    const restyle = () => applyAppearance(document.body, appearance.value);
    appearance.value = settings.appearance;
    appearance.onchange = () => {
        restyle();
        chrome.storage.local.set({appearance: appearance.value});
    };
    systemDark.addEventListener('change', restyle);
    restyle();
    const enabled = document.getElementById('enabled');
    enabled.checked = settings.isFloatingIconEnabled;
    enabled.onchange = () => chrome.storage.local.set({isFloatingIconEnabled: enabled.checked});
    renderLanguages(settings);
    showAccount();
});

chrome.commands.getAll().then(commands => {
    const shortcut = commands.find(command => command.name === 'look-up')?.shortcut;
    const node = document.getElementById('shortcut');
    if (shortcut) node.querySelector('kbd').textContent = shortcut;
    node.hidden = !shortcut;
});

async function showAccount() {
    const box = document.getElementById('account');
    const result = await chrome.runtime.sendMessage({action: 'account'}).catch(() => null);
    const [text, label, path] = result?.status === 200
        ? ['Saving to ' + result.email, 'Open Review ↗', '/review']
        : result?.status === 401
            ? ['Not signed in. Sign in to save words.', 'Sign in or create an account ↗', '/auth']
            : ['Couldn’t check your account.', 'Open Almonium ↗', '/discover'];
    box.replaceChildren(text, link(label, 'https://almonium.com' + path));
    // The account's languages may have just arrived.
    if (result?.status === 200 && !document.activeElement?.closest('#source, #target')) renderLanguages(await getSettings());
    const {pending} = await chrome.runtime.sendMessage({action: 'pending'}).catch(() => null) ?? {};
    if (pending) showPending(box, JSON.parse(pending).entry, result?.status === 200);
}

function showPending(box, entry, signedIn) {
    const row = element('div', 'pending');
    const word = element('strong', '', entry);
    word.dir = 'auto';
    const drop = button('text', 'Discard', async () => {
        await chrome.runtime.sendMessage({action: 'dropPending'});
        row.remove();
    });
    const finish = button('text', 'Finish saving', async () => {
        finish.disabled = drop.disabled = true;
        finish.textContent = 'Saving…';
        const result = await chrome.runtime.sendMessage({action: 'savePending'}).catch(() => null);
        row.replaceChildren(result?.status === 200 || result?.status === 201 ? 'Saved to Review ✓'
            : result?.status === 401 ? 'Sign in first, then open this again.'
                : 'Save couldn’t be confirmed. Check Review before trying again.');
    });
    row.append(element('span', '', signedIn ? 'Ready to save ' : 'Waiting for sign-in: '), word);
    if (signedIn) row.append(finish);
    row.append(drop);
    box.append(row);
}

// Back from signing in on another tab.
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') showAccount();
});
