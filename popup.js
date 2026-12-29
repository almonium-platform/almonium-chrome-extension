const search = document.getElementById('search');
const result = document.getElementById('result');

function closeResult() {
    result.replaceChildren();
    document.body.classList.remove('searching');
    search.elements.entry.select();
}

search.addEventListener('submit', async event => {
    event.preventDefault();
    const entry = search.elements.entry.value.trim();
    if (!entry) return;
    const settings = await getSettings();
    const box = element('div', 'card');
    applyAppearance(box, settings.appearance);
    result.replaceChildren(box);
    document.body.classList.add('searching');
    // There is no page to read a language from, so start with one the reader is learning.
    buildCard(box, {entry, language: settings.accountLanguages?.learning[0] ?? 'EN', settings, onClose: closeResult});
});
