(() => {
    let current;
    let enabled = true;
    let appearance = 'system';
    const restyle = () => { if (current) applyAppearance(current.box, appearance); };
    getSettings().then(settings => {
        enabled = settings.isFloatingIconEnabled;
        appearance = settings.appearance;
        restyle();
    });
    systemDark.addEventListener('change', restyle);
    chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local') return;
        if (changes.appearance) {
            appearance = changes.appearance.newValue ?? 'system';
            restyle();
        }
        if (!changes.isFloatingIconEnabled) return;
        enabled = changes.isFloatingIconEnabled.newValue ?? true;
        if (!enabled && current?.launcher) close();
    });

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

    function close() {
        if (!current) return;
        clearTimeout(current.timeout);
        current.observer.disconnect();
        current.host.remove();
        current = null;
    }

    function position(view) {
        const {host, range, launcher} = view;
        const rect = range.getBoundingClientRect();
        const {width, height} = host.getBoundingClientRect();
        const left = launcher ? view.end.left - 12 : (rect.left + rect.right - width) / 2;
        const above = rect.top - height - 7;
        const below = rect.bottom + 7;
        const top = below + height > innerHeight - 8 && rect.top > innerHeight - rect.bottom ? above : below;
        host.style.setProperty('left', Math.max(8, Math.min(left, innerWidth - width - 8)) + 'px', 'important');
        host.style.setProperty('top', Math.max(8, Math.min(top, innerHeight - height - 8)) + 'px', 'important');
    }

    function mount(range, launcher) {
        close();
        const host = element('div');
        host.style.cssText = 'all:initial!important;position:fixed!important;z-index:2147483647!important;display:block!important;width:max-content!important;direction:ltr!important';
        const root = host.attachShadow({mode: 'closed'});
        const style = element('link');
        style.rel = 'stylesheet';
        style.href = chrome.runtime.getURL('styles.css');
        const box = element('div', launcher ? 'launcher' : 'card');
        applyAppearance(box, appearance);
        const rect = range.getBoundingClientRect();
        const space = Math.max(rect.top, innerHeight - rect.bottom) - 16;
        if (!launcher && space >= 300) box.style.maxHeight = Math.min(space, 545) + 'px';
        box.addEventListener('mouseup', event => event.stopPropagation());
        box.addEventListener('click', event => event.stopPropagation());
        root.append(style, box);
        const end = range.cloneRange();
        end.collapse(getSelection().focusNode === range.startContainer && getSelection().focusOffset === range.startOffset);
        const view = {host, box, range, launcher, end: end.getBoundingClientRect()};
        view.observer = new ResizeObserver(() => position(view));
        view.observer.observe(host);
        document.documentElement.append(host);
        current = view;
        return view;
    }

    // Stay inside the paragraph, including words split by emphasis or links.
    function sentence(range, entry, language) {
        const start = range.startContainer;
        const block = start.parentElement?.closest('p,li,blockquote,figcaption,td,h1,h2,h3,h4');
        let text, offset;
        if (block && block.contains(range.endContainer) && !block.querySelector('input,textarea,[contenteditable]')) {
            const before = range.cloneRange();
            before.selectNodeContents(block);
            before.setEnd(start, range.startOffset);
            offset = before.toString().length;
            text = block.innerText;
            // Rendered whitespace can differ from the DOM and hidden nodes are omitted.
            if (text.slice(offset, offset + entry.length) !== entry) {
                offset = text.indexOf(entry);
                if (offset < 0 || offset !== text.lastIndexOf(entry)) return '';
            }
        } else if (start === range.endContainer && start.nodeType === Node.TEXT_NODE) {
            text = start.data;
            offset = range.startOffset;
        } else return '';
        const segment = new Intl.Segmenter(language, {granularity: 'sentence'}).segment(text).containing(offset);
        const value = segment?.segment.trim();
        return value && value.length <= 500 && value !== entry && value.includes(entry) ? value : '';
    }

    function selected() {
        const selection = getSelection();
        if (!selection?.rangeCount || selection.isCollapsed) return;
        const range = selection.getRangeAt(0).cloneRange();
        const parent = node => node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
        const start = parent(range.startContainer);
        const blocked = el => el?.isContentEditable || el?.closest('form,input,textarea,select,[role="textbox"]');
        if (!start || [start, parent(range.endContainer), document.activeElement].some(blocked)) return;
        const entry = selection.toString().trim();
        if (!entry || entry.length > 300 || !range.getClientRects().length) return;
        const language = languageCode(start.closest('[lang]')?.lang);
        return {entry, language, range};
    }

    function showLauncher(selection) {
        const view = mount(selection.range, true);
        const trigger = button('trigger', '', () => showCard(selection));
        trigger.title = 'Look up with Almonium';
        trigger.setAttribute('aria-label', trigger.title);
        trigger.append(logo());
        trigger.onmousedown = event => event.preventDefault();
        const expire = () => {
            clearTimeout(view.timeout);
            view.timeout = setTimeout(() => { if (view === current) close(); }, 3500);
        };
        trigger.onmouseenter = trigger.onfocus = () => clearTimeout(view.timeout);
        trigger.onmouseleave = trigger.onblur = expire;
        view.box.append(trigger);
        expire();
    }

    async function showCard({entry, language, range}) {
        const preview = sentence(range, entry, language);
        const view = mount(range, false);
        const box = view.box;
        box.setAttribute('role', 'dialog');
        box.setAttribute('aria-label', 'Almonium dictionary');
        const header = element('header');
        const dismiss = button('close', '×', close);
        dismiss.setAttribute('aria-label', 'Close');
        const body = element('main');
        body.setAttribute('aria-live', 'polite');
        const footer = element('footer');
        box.append(header, body, footer);
        const settings = await getSettings();
        if (view !== current) return;
        const source = languageSelect('Reading language', settings.source === 'auto' ? language : settings.source);
        const target = languageSelect('Translation language', settings.target);
        header.append(logo(), source, element('span', '', '→'), target, dismiss);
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

        async function load() {
            const id = ++request;
            const title = element('h2', '', entry);
            title.dir = 'auto';
            body.replaceChildren(title, element('p', 'notice', 'Looking it up…'));
            footer.replaceChildren(link('Open in Discover ↗', discoverUrl(entry, source.value, context)));
            const result = await chrome.runtime.sendMessage({
                action: 'lookup', entry, source: source.value, target: target.value, context,
            }).catch(() => null);
            if (id !== request || view !== current) return;
            const sheet = result?.sheet;
            body.replaceChildren(title);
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
            meta.append(ipa);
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
            renderSenses(sheet, senses, open, ipa);
        }

        function renderSenses(sheet, senses, open, ipa) {
            const list = element('div', 'senses');
            const status = element('div', 'status');
            status.setAttribute('role', 'status');
            let chosen;
            let saving = false;
            const save = button('save', 'Save to Review', async () => {
                const sense = chosen;
                saving = true;
                updateSave();
                status.replaceChildren();
                const response = await chrome.runtime.sendMessage({
                    action: 'save', card: reviewCard(sheet, sense, context),
                }).catch(() => null);
                if (response?.status === 200 || response?.status === 201) {
                    saved.add(key(sense));
                    status.append(link('View in Review ↗', 'https://almonium.com/review'));
                } else if (response?.status === 401) {
                    status.append(link('Sign in to Almonium', 'https://almonium.com/auth'), ' then try again.');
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
                save.textContent = saving ? 'Saving…' : done ? 'Saved to Review ✓' : 'Save to Review';
                save.classList.toggle('done', done);
            }
            function choose(sense, row) {
                chosen = sense;
                const readings = sheet.pronunciations?.filter(p => p.ipa && (!p.senses?.length || p.senses.includes(sense.index))) ?? [];
                const reading = readings.find(p => p.matchesContext) ?? readings[0];
                ipa.textContent = reading?.ipa || sense.transcription || '';
                if (sense.headword) body.querySelector('h2').textContent = sense.headword;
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
        source.onchange = target.onchange = load;
        dismiss.focus({preventScroll: true});
        load();
    }

    document.addEventListener('pointerdown', event => {
        if (current && event.target !== current.host && event.button === 0) close();
    }, true);
    document.addEventListener('mouseup', event => {
        if (!enabled || event.button !== 0 || event.target === current?.host || !event.isTrusted) return;
        const selection = selected();
        if (selection) showLauncher(selection);
    });
    document.addEventListener('keyup', event => {
        if (!enabled || !event.isTrusted || !event.shiftKey || !event.key.startsWith('Arrow') || event.target === current?.host) return;
        const selection = selected();
        if (selection) showLauncher(selection);
        else close();
    });
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape') close();
    }, true);
    document.addEventListener('scroll', event => {
        if (current && event.target !== current.host) close();
    }, true);
    window.addEventListener('resize', close);
    chrome.runtime.onMessage.addListener((message, sender, respond) => {
        if (message.action !== 'showCard') return;
        const selection = selected();
        if (!selection || selection.entry.replace(/\s+/g, ' ') !== message.entry.replace(/\s+/g, ' ')) {
            respond(false);
            return;
        }
        showCard(selection);
        respond(true);
    });
})();
