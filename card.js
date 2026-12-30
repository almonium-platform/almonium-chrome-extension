function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
}

function button(className, label, click) {
    const node = element('button', className, label);
    node.type = 'button';
    node.addEventListener('click', click);
    return node;
}

function link(label, url) {
    const node = element('a', '', label);
    node.href = url;
    node.target = '_blank';
    node.rel = 'noopener noreferrer';
    return node;
}

function logo() {
    const image = element('img');
    image.src = chrome.runtime.getURL('icons/icon48.png');
    image.alt = '';
    return image;
}

// Chrome's own voices, as on almonium.com. Some of them run online.
function voiceFor(tag) {
    const wanted = tag.toLowerCase();
    const base = wanted.split('-')[0];
    const voices = speechSynthesis.getVoices().map(voice => ({voice, lang: voice.lang.toLowerCase().replace('_', '-')}))
        .filter(({lang}) => lang.split('-')[0] === base);
    const rank = ({voice, lang}) => (lang === wanted ? 2 : 0) + (voice.localService ? 1 : 0);
    return voices.sort((a, b) => rank(b) - rank(a))[0]?.voice;
}

function speakerIcon() {
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('viewBox', '0 0 24 24');
    const path = document.createElementNS(icon.namespaceURI, 'path');
    path.setAttribute('d', 'M4 9.5v5h3.5L12 19V5L7.5 9.5zM15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11');
    icon.append(path);
    return icon;
}

function prepareSpeaker(node, text, tag) {
    node.dataset.text = text;
    node.dataset.lang = tag;
    const update = () => {
        const voice = voiceFor(node.dataset.lang);
        node.hidden = !voice;
        node.title = voice?.localService === false ? 'Listen (Chrome’s online voice)' : 'Listen';
        node.setAttribute('aria-label', 'Listen');
    };
    update();
    // Chrome loads its voices after the first request.
    if (node.hidden) speechSynthesis.addEventListener('voiceschanged', update, {once: true});
}

function speak(node) {
    const voice = voiceFor(node.dataset.lang);
    if (!voice) return;
    const utterance = new SpeechSynthesisUtterance(node.dataset.text);
    utterance.voice = voice;
    utterance.lang = voice.lang;
    speechSynthesis.cancel();
    speechSynthesis.speak(utterance);
}

// The dictionary card, shared by web pages, the toolbar popup and the welcome page.
function buildCard(box, {entry, language, preview = '', settings, onClose}) {
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Almonium dictionary');
    const header = element('header');
    const dismiss = button('close', '×', onClose);
    dismiss.setAttribute('aria-label', 'Close');
    const body = element('main');
    body.setAttribute('aria-live', 'polite');
    const footer = element('footer');
    box.append(header, body, footer);
    const source = languageSelect('Reading language', settings.source === 'auto' ? language : settings.source, settings);
    const target = languageSelect('Translation language', settings.target, settings);
    const swap = button('swap', '⇄', () => {
        [source.value, target.value] = [target.value, source.value];
        load();
    });
    swap.title = 'Swap languages';
    swap.setAttribute('aria-label', swap.title);
    header.append(logo(), source, swap, target, dismiss);
    let context = '';
    let request = 0;
    let chosenKey;
    const saved = new Set();

    function addContext(sheet) {
        const section = element('section');
        const quote = element('blockquote');
        const index = preview.indexOf(entry);
        quote.append(preview.slice(0, index), element('mark', '', entry), preview.slice(index + entry.length));
        quote.dir = 'auto';
        const toggle = button('text', context ? 'Remove sentence' : 'Use this sentence', () => {
            context = context ? '' : preview;
            load();
        });
        toggle.title = context ? 'Look up the selection alone' : 'Send this sentence to Almonium for context and include it in Review';
        section.append(quote, toggle);
        if (sheet.resolutionStatus === 'matched') section.append(element('small', '', 'Context match first'));
        body.append(section);
    }

    function translationAction() {
        const section = element('div', 'passage');
        if (source.value === target.value) {
            section.append(element('small', '', 'Choose another translation language to translate with Google.'));
            return section;
        }
        const status = element('div', 'notice');
        const translate = button('text', 'Translate with Google', async event => {
            if (!event.isTrusted || translate.disabled) return;
            translate.disabled = true;
            status.textContent = 'Translating…';
            const result = await chrome.runtime.sendMessage({
                action: 'translate', entry, source: source.value, target: target.value,
            }).catch(() => null);
            if (!section.isConnected) return;
            translate.disabled = false;
            if (result?.translation) {
                const text = element('p', '', result.translation);
                text.dir = 'auto';
                text.lang = target.value;
                const credit = link('', 'https://translate.google.com/');
                const image = element('img');
                image.src = chrome.runtime.getURL('icons/google-translate-color.png');
                image.alt = 'Translated by Google';
                credit.append(image);
                section.replaceChildren(text, credit);
            } else if (result?.status === 401) {
                status.replaceChildren(link('Sign in to Almonium', 'https://almonium.com/auth#sign-in'), ' and try again.');
            } else {
                status.textContent = result?.status === 429 ? 'Translation limit reached. Try again later.'
                    : 'Translation unavailable. Try again.';
            }
        });
        section.append(translate, status);
        return section;
    }

    let lookupPhrase = false;
    async function load() {
        const id = ++request;
        const title = element('h2', '', entry);
        title.dir = 'auto';
        const passage = entry.length > 80 || entry.split(/\s+/).length > 3 || /[.!?…。！？]["»”’)]?$/u.test(entry);
        body.replaceChildren(title);
        footer.replaceChildren(link('Open in Discover ↗', discoverUrl(entry, source.value, context)));
        if (passage && !lookupPhrase) {
            title.className = 'sentence';
            body.append(translationAction());
            if (entry.length <= 300) footer.prepend(button('text', 'Look up as a phrase', () => {
                lookupPhrase = true;
                load();
            }));
            return;
        }
        body.append(element('p', 'notice', 'Looking it up…'));
        const result = await chrome.runtime.sendMessage({
            action: 'lookup', entry, source: source.value, target: target.value, context,
        }).catch(() => null);
        if (id !== request || !box.isConnected) return;
        const sheet = result?.sheet;
        body.replaceChildren(title);
        if (passage || /\s/.test(entry)) body.append(translationAction());
        if (!sheet) {
            const message = result?.status === 429 ? 'Too many lookups. Try again shortly.'
                : result?.status === 202 ? 'This entry is being written.' : 'Couldn’t reach Discover.';
            body.append(element('p', 'notice', message), button('text', 'Try again', load));
            return;
        }
        const senses = sheet.senses.filter(s => s.translations?.length || s.definition);
        const first = senses[0];
        title.textContent = first?.headword || sheet.entry;
        title.lang = sheet.language;
        if (sheet.language !== source.value) {
            body.prepend(element('small', '', 'Found in ' + languages[sheet.language]));
        }
        const meta = element('div', 'meta');
        const ipa = element('span', 'ipa');
        const speaker = button('speaker', '', () => speak(speaker));
        speaker.append(speakerIcon());
        speaker.hidden = true;
        meta.append(ipa, speaker);
        if (sheet.frequency?.band) meta.append(element('span', 'band', sheet.frequency.band));
        body.append(meta);
        if (preview) addContext(sheet);
        const open = link('Discover ↗', discoverUrl(entry, sheet.language, context));
        footer.replaceChildren(open);
        if (!first) {
            body.append(element('p', 'notice', sheet.miss?.kind === 'NAME' ? 'This looks like a name.' : 'No dictionary entry found.'));
            for (const word of sheet.miss?.suggestions?.slice(0, 3) ?? []) {
                body.append(link(word, discoverUrl(word, sheet.language)));
            }
            return;
        }
        renderSenses(sheet, senses, open, ipa, speaker);
    }

    function renderSenses(sheet, senses, open, ipa, speaker) {
        const list = element('div', 'senses');
        const status = element('div', 'status');
        status.setAttribute('role', 'status');
        let chosen;
        let saving = false;
        let finishing = false;
        const save = button('save', 'Save to Review', async () => {
            const sense = chosen;
            saving = true;
            finishing = false;
            updateSave();
            status.replaceChildren();
            const response = await chrome.runtime.sendMessage({
                action: 'save', card: reviewCard(sheet, sense, context),
            }).catch(() => null);
            if (response?.status === 200 || response?.status === 201) {
                saved.add(key(sense));
                status.append(link('View in Review ↗', 'https://almonium.com/review'));
            } else if (response?.status === 401) {
                status.append(link('Sign in to Almonium', 'https://almonium.com/auth'), ' and come back. We’ll keep this word ready.');
                onReturn(sense);
            } else {
                status.textContent = 'Save couldn’t be confirmed. Check Review before trying again.';
            }
            saving = false;
            updateSave();
        });
        const key = sense => sense.key || [sheet.language, sheet.entry, sense.index].join('/');
        function updateSave() {
            const done = saved.has(key(chosen));
            save.disabled = saving || done;
            save.textContent = saving ? 'Saving…' : done ? 'Saved to Review ✓' : finishing ? 'Finish saving' : 'Save to Review';
            save.classList.toggle('done', done);
        }
        // Signing in happens in another tab. Offer the save again, but leave the click to the reader.
        function onReturn(sense) {
            document.addEventListener('visibilitychange', async function check() {
                if (!save.isConnected || chosen !== sense || saved.has(key(sense))) {
                    document.removeEventListener('visibilitychange', check);
                    return;
                }
                if (document.visibilityState !== 'visible') return;
                const result = await chrome.runtime.sendMessage({action: 'account'}).catch(() => null);
                if (result?.status !== 200 || chosen !== sense || saving || saved.has(key(sense))) return;
                document.removeEventListener('visibilitychange', check);
                finishing = true;
                status.textContent = 'You’re signed in.';
                updateSave();
            });
        }
        function choose(sense, row) {
            chosen = sense;
            finishing = false;
            const readings = sheet.pronunciations?.filter(p => p.ipa && (!p.senses?.length || p.senses.includes(sense.index))) ?? [];
            const reading = readings.find(p => p.matchesContext) ?? readings[0];
            ipa.textContent = reading?.ipa || sense.transcription || '';
            if (sense.headword) body.querySelector('h2').textContent = sense.headword;
            prepareSpeaker(speaker, reading?.form || sense.headword || sheet.entry, reading?.variety || sheet.language);
            for (const item of list.children) item.setAttribute('aria-pressed', String(item === row));
            open.href = discoverUrl(entry, sheet.language, context, sense.key);
            status.replaceChildren();
            updateSave();
        }
        for (const [index, sense] of senses.entries()) {
            const row = button('sense', '', () => {
                chosenKey = sense.key;
                choose(sense, row);
            });
            const copy = element('span', 'copy');
            const translation = sense.translations.join(', ');
            const meaning = element('strong', '', translation || sense.definition);
            meaning.dir = 'auto';
            copy.append(meaning);
            if (translation && sense.definition) copy.append(element('span', 'definition', sense.definition));
            if (sense.examples?.[0]?.text) copy.append(element('em', '', sense.examples[0].text));
            const tag = [sense.partOfSpeech?.toLowerCase(), sense.cefr].filter(Boolean).join(' · ');
            row.append(element('span', 'number', String(index + 1)), copy, element('small', '', tag));
            list.append(row);
        }
        body.append(list);
        footer.replaceChildren(status, save, open);
        const selectedIndex = chosenKey ? senses.findIndex(s => s.key === chosenKey) : -1;
        const index = Math.max(0, selectedIndex);
        choose(senses[index], list.children[index]);
    }
    source.onchange = target.onchange = event => {
        rememberLanguage(event.target.value);
        load();
    };
    dismiss.focus({preventScroll: true});
    load();
}
