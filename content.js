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
        host.style.cssText = 'all:initial!important;position:fixed!important;z-index:2147483647!important;display:block!important;width:max-content!important;direction:ltr!important;opacity:0!important';
        const root = host.attachShadow({mode: 'closed'});
        const style = element('link');
        style.rel = 'stylesheet';
        style.href = chrome.runtime.getURL('styles.css');
        // Unstyled, the logo would flash at full size. Opacity keeps the card focusable meanwhile.
        style.onload = style.onerror = () => host.style.removeProperty('opacity');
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
        if (!entry || Array.from(entry).length > 2000 || !range.getClientRects().length) return;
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
        const settings = await getSettings();
        if (view === current) buildCard(view.box, {entry, language, preview, settings, onClose: close});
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
        // The keyboard shortcut sends no entry and takes whatever is selected.
        if (!selection || (message.entry && selection.entry.replace(/\s+/g, ' ') !== message.entry.replace(/\s+/g, ' '))) {
            respond(false);
            return;
        }
        showCard(selection);
        respond(true);
    });
})();
