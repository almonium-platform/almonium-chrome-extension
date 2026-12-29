applyAppearance(document.body, 'system');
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
    for (const key of ['source', 'target']) {
        const label = document.getElementById(key);
        const select = languageSelect(label.textContent, settings[key], key === 'source');
        select.onchange = () => chrome.storage.local.set({[key]: select.value});
        label.append(select);
    }
});

chrome.runtime.sendMessage({action: 'account'}).catch(() => null).then(result => {
    const [text, label, path] = result?.status === 200
        ? ['Saving to ' + result.email, 'Open Review ↗', '/review']
        : result?.status === 401
            ? ['Not signed in. Sign in to save words.', 'Sign in or create an account ↗', '/auth']
            : ['Couldn’t check your account.', 'Open Almonium ↗', '/discover'];
    const link = document.createElement('a');
    link.textContent = label;
    link.href = 'https://almonium.com' + path;
    link.target = '_blank';
    link.rel = 'noreferrer';
    document.getElementById('account').replaceChildren(text, link);
});
