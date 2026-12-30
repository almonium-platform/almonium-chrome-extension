const {test} = require('node:test');
const assert = require('node:assert/strict');
const {chromium} = require('playwright');

const sentence = 'We sat on the bank and watched the boats.';
const sheet = {
    entry: 'bank', language: 'EN',
    senses: [
        {index: 1, translations: ['банк'], definition: 'a financial institution'},
        {index: 2, key: '4d6e4a89-ad7a-5664-a70e-9db86e47ba3a', translations: ['берег'], definition: 'beside a river'},
    ],
};

async function browser(t) {
    const context = await chromium.launchPersistentContext('', {
        channel: 'chromium', headless: true,
        args: ['--disable-extensions-except=' + process.cwd(), '--load-extension=' + process.cwd()],
        viewport: {width: 440, height: 660},
    });
    t.after(() => context.close());
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    const popup = await context.newPage();
    await popup.goto(new URL('/popup.html', worker.url()).href);
    await popup.getByLabel('Translate to').selectOption('UK');
    const page = await context.newPage();
    await page.route('https://article.test/', route => route.fulfill({
        contentType: 'text/html',
        body: `<html lang="en-GB"><style>*{font:20px monospace}button{display:none}</style>
            <input value="bank"><div contenteditable>bank</div><p>${sentence}</p></html>`,
    }));

    // Inspect the closed shadow tree from Chrome's extension world. Drive all
    // interactions with browser input so normal selection and dismissal run.
    const cdp = await context.newCDPSession(page);
    let contextId;
    cdp.on('Runtime.executionContextCreated', ({context: world}) => {
        if (world.name === require('../manifest.json').name) contextId = world.id;
    });
    await cdp.send('Runtime.enable');
    await page.goto('https://article.test/');
    await page.waitForLoadState('networkidle');
    async function read(selector, property = 'textContent') {
        const expression = 'chrome.dom.openOrClosedShadowRoot(document.documentElement.lastElementChild)'
            + '?.querySelector(' + JSON.stringify(selector) + ' )?.' + property;
        const {result, exceptionDetails} = await cdp.send('Runtime.evaluate', {expression, contextId, returnByValue: true});
        assert.equal(exceptionDetails, undefined);
        return result.value;
    }
    async function wait(selector, expected) {
        for (let i = 0; i < 100; i++) {
            const value = await read(selector);
            if (value != null && (!expected || value.includes(expected))) return;
            await page.waitForTimeout(50);
        }
        assert.fail('Missing ' + selector + ' in ' + await read('main'));
    }
    async function click(selector) {
        await wait(selector);
        await page.waitForTimeout(60);
        const rect = await read(selector, 'getBoundingClientRect().toJSON()');
        assert.ok(rect.left >= 0 && rect.right <= 440 && rect.top >= 0 && rect.bottom <= 660, selector);
        await page.mouse.click(rect.x + rect.width / 2, rect.y + rect.height / 2);
    }
    const select = () => page.locator('p').dblclick({position: {x: 190, y: 10}});
    return {context, popup, page, read, wait, click, select};
}

test('selection, optional context, sense-specific save and signed-out recovery', async t => {
    const {context, popup, page, click, wait, read, select} = await browser(t);
    const lookups = [];
    const writes = [];
    let signedIn = false;
    await context.route('https://almonium.com/discover', route => route.fulfill({contentType: 'text/html', body: '<html></html>'}));
    await context.route('https://api.almonium.com/v1/**', async route => {
        const request = route.request();
        const url = new URL(request.url());
        if (url.pathname.endsWith('/users/me')) return route.fulfill({status: signedIn ? 200 : 401, json: {email: 'reader@example.test'}});
        if (url.pathname.endsWith('/cards')) {
            writes.push(request);
            return route.fulfill({status: 201, headers: {
                'Access-Control-Allow-Origin': 'https://almonium.com',
                'Access-Control-Allow-Credentials': 'true',
            }, json: {id: 1}});
        }
        lookups.push(url);
        return route.fulfill({json: sheet});
    });
    await popup.reload();
    await popup.getByText('Not signed in').waitFor();
    assert.equal(await popup.locator('#account a').getAttribute('href'), 'https://almonium.com/auth');
    await page.bringToFront();
    await select();
    await wait('.trigger');
    assert.equal(lookups.length, 0);
    await click('.trigger');
    await wait('.sense');
    assert.equal(lookups[0].pathname, '/v1/public/discover/lookup/EN/UK');
    assert.equal(lookups[0].searchParams.get('entry'), 'bank');
    assert.equal(lookups[0].searchParams.has('context'), false);
    await click('section button');
    await wait('section button', 'Remove sentence');
    assert.equal(lookups[1].searchParams.get('context'), sentence);
    await click('.sense:nth-child(2)');
    assert.equal(new URL(await read('footer a', 'href')).searchParams.get('senseId'), sheet.senses[1].key);
    await click('.save');
    await wait('.status', 'Sign in');
    assert.equal(writes.length, 0);
    signedIn = true;
    await context.addCookies([{name: 'XSRF-TOKEN', value: 'fixture', domain: '.almonium.com', path: '/', secure: true}]);
    await click('.save');
    await wait('.save', 'Saved');
    assert.equal(await read('.status a', 'href'), 'https://almonium.com/review');
    await popup.reload();
    await popup.getByText('Saving to reader@example.test').waitFor();
    await page.bringToFront();
    assert.equal(writes.length, 1);
    assert.equal(writes[0].headers()['x-xsrf-token'], 'fixture');
    assert.equal(writes[0].headers().origin, 'https://almonium.com');
    const card = writes[0].postDataJSON();
    assert.equal(card.sourceContext, sentence);
    assert.equal(card.senseKey, sheet.senses[1].key);
    assert.deepEqual(card.translations, [{translation: 'берег'}]);
    await page.keyboard.press('Escape');
    assert.equal(await read('.card'), undefined);
});

test('settings update open pages, editable selections stay private, failed lookups can retry', async t => {
    const {context, popup, page, read, click, select, wait} = await browser(t);
    let count = 0;
    await context.route('https://api.almonium.com/v1/**', route => ++count === 1
        ? route.fulfill({status: 503}) : route.fulfill({json: {...sheet, senses: []}}));
    await page.locator('input').dblclick();
    assert.equal(await read('.trigger'), undefined);
    await page.locator('[contenteditable]').dblclick();
    assert.equal(await read('.trigger'), undefined);
    const toggle = popup.getByRole('checkbox');
    await toggle.uncheck();
    await select();
    assert.equal(await read('.trigger'), undefined);
    await toggle.check();
    await select();
    await click('.trigger');
    await wait('main', 'Try again');
    const looks = async () => [await read('.card', 'classList.contains("dark")'), await popup.evaluate(() => document.body.classList.contains('dark'))];
    const appearance = popup.getByLabel('Appearance');
    for (const [choice, system, dark] of [['system', 'light', false], ['dark', 'light', true], ['light', 'dark', false], ['system', 'dark', true]]) {
        await Promise.all([page, popup].map(p => p.emulateMedia({colorScheme: system})));
        await appearance.selectOption(choice);
        await page.waitForTimeout(150);
        assert.deepEqual(await looks(), [dark, dark], choice + ' on ' + system);
    }
    await click('main button');
    await wait('main', 'No dictionary entry');
    assert.equal(count, 2);
});

test('popup search, account languages and a save finished after signing in', async t => {
    const {context, popup} = await browser(t);
    const worker = context.serviceWorkers()[0];
    let signedIn = false;
    const lookups = [];
    const writes = [];
    await context.route('https://almonium.com/discover', route => route.fulfill({contentType: 'text/html', body: '<html></html>'}));
    await context.route('https://api.almonium.com/v1/**', route => {
        const url = new URL(route.request().url());
        if (url.pathname.endsWith('/users/me')) return route.fulfill({status: signedIn ? 200 : 401, json: {
            email: 'reader@example.test', fluentLangs: ['PL'], learners: [{language: 'DE', active: true}],
        }});
        if (url.pathname.endsWith('/cards')) {
            writes.push(route.request().postDataJSON());
            return route.fulfill({status: 201, headers: {
                'Access-Control-Allow-Origin': 'https://almonium.com', 'Access-Control-Allow-Credentials': 'true',
            }, json: {id: 1}});
        }
        lookups.push(url.pathname);
        return route.fulfill({json: sheet});
    });
    const badge = () => worker.evaluate(() => chrome.action.getBadgeText({}));
    const find = async word => {
        await popup.getByRole('searchbox').fill(word);
        await popup.getByRole('button', {name: 'Look up'}).click();
        await popup.locator('.sense').first().waitFor();
    };
    await popup.bringToFront();
    await popup.reload();
    await popup.getByText('Not signed in').waitFor();
    await popup.getByLabel('Appearance').selectOption('dark');
    await find('bank');
    assert.match(await popup.locator('.card').getAttribute('class'), /dark/);
    assert.match(lookups.at(-1), /EN\/UK$/);
    await popup.getByRole('button', {name: 'Swap languages'}).click();
    await popup.waitForTimeout(200);
    assert.match(lookups.at(-1), /UK\/EN$/);
    await popup.getByRole('button', {name: 'Save to Review'}).click();
    await popup.getByText('We’ll keep this word ready').waitFor();
    assert.equal(await badge(), '1');
    assert.equal(writes.length, 0);

    signedIn = true;
    await context.addCookies([{name: 'XSRF-TOKEN', value: 'fixture', domain: '.almonium.com', path: '/', secure: true}]);
    // Forget the explicit choice: the account's fluent and learning languages take over.
    await worker.evaluate(() => chrome.storage.local.remove('target'));
    await popup.reload();
    await popup.getByRole('button', {name: 'Finish saving'}).click();
    await popup.getByText('Saved to Review ✓').waitFor();
    assert.equal(writes.length, 1);
    assert.equal(writes[0].entry, 'bank');
    assert.equal(await badge(), '');
    assert.equal(await popup.getByLabel('Translate to').inputValue(), 'PL');
    await find('bank');
    assert.match(lookups.at(-1), /DE\/PL$/);
    // The same card, still open elsewhere, must not be written twice.
    const again = await popup.evaluate(card => chrome.runtime.sendMessage({action: 'save', card}), writes[0]);
    assert.equal(again.status, 200);
});

test('the welcome page opens on install and looks words up; the shortcut reaches a selection', async t => {
    const {context, page, select, wait} = await browser(t);
    await context.route('https://api.almonium.com/v1/**', route => route.request().url().includes('/users/me')
        ? route.fulfill({status: 401}) : route.fulfill({json: sheet}));
    const worker = context.serviceWorkers()[0];
    const welcome = context.pages().find(p => p.url().endsWith('/welcome.html'));
    assert.ok(welcome);
    await welcome.bringToFront();
    await welcome.reload();
    await welcome.getByText('Not signed in').waitFor();
    await welcome.locator('.sample').dblclick({position: {x: 125, y: 32}});
    assert.equal(await welcome.evaluate(() => document.documentElement.lastElementChild.tagName), 'DIV');

    await page.bringToFront();
    await select();
    await worker.evaluate(async () => {
        const [tab] = await chrome.tabs.query({active: true, lastFocusedWindow: true});
        chrome.commands.onCommand.dispatch('look-up', tab);
    });
    await wait('.sense');
});

test('the icon never appears before its styles', async t => {
    const {page, select, wait} = await browser(t);
    await page.bringToFront();
    // Record every state the page could paint, from the moment the icon is added.
    await page.evaluate(() => {
        window.seen = [];
        const record = () => {
            const host = document.documentElement.lastElementChild;
            if (host.tagName === 'DIV') window.seen.push([getComputedStyle(host).opacity, Math.round(host.getBoundingClientRect().width)]);
        };
        new MutationObserver(record).observe(document.documentElement, {childList: true, attributes: true, subtree: true});
        (function frame() { record(); requestAnimationFrame(frame); })();
    });
    await select();
    await wait('.trigger');
    await page.waitForTimeout(300);
    const visible = (await page.evaluate(() => window.seen)).filter(([opacity]) => opacity !== '0');
    assert.ok(visible.length);
    assert.deepEqual([...new Set(visible.map(([, width]) => width))], [36]);
});

test('almonium.com keeps its own word cards: no icon there, and saving still has its script', async t => {
    const {context, page, select, wait} = await browser(t);
    const body = `<html lang="en"><style>*{font:20px monospace}</style><p>${sentence}</p></html>`;
    await context.route(/^https:\/\/(www\.)?almonium\.com\//, route => route.fulfill({contentType: 'text/html', body}));
    await page.bringToFront();
    // The same gesture on an ordinary page shows the icon.
    await select();
    await wait('.trigger');
    for (const url of ['https://www.almonium.com/', 'https://almonium.com/read']) {
        await page.goto(url);
        await select();
        assert.equal(await page.evaluate(() => getSelection().toString().trim()), 'bank');
        await page.waitForTimeout(500);
        assert.equal(await page.evaluate(() => document.documentElement.lastElementChild.tagName), 'BODY');
    }
    assert.equal(await context.serviceWorkers()[0].evaluate(async () => {
        const [tab] = await chrome.tabs.query({url: 'https://almonium.com/*'});
        return chrome.tabs.sendMessage(tab.id, {action: 'reviewReady'});
    }), true);
});

test('sentence translation is explicit, signed in, and sends only the selection through the app', async t => {
    const {context, popup} = await browser(t);
    let signedIn = false;
    const requests = [];
    const entry = sentence.repeat(10);
    await context.route('https://almonium.com/discover', route => route.fulfill({contentType: 'text/html', body: '<html></html>'}));
    await context.route('https://api.almonium.com/v1/**', route => {
        const request = route.request();
        if (request.url().endsWith('/users/me')) return route.fulfill({status: signedIn ? 200 : 401, json: {}});
        if (request.method() === 'GET' && !request.url().includes('/lookup/')) return route.fulfill({json: {}});
        requests.push(request);
        return route.fulfill({status: requests.length === 1 ? 429 : 200, headers: {
            'Access-Control-Allow-Origin': 'https://almonium.com',
            'Access-Control-Allow-Credentials': 'true',
        }, json: {lines: ['Ми сиділи на березі.']}});
    });
    await popup.locator('[name=entry]').fill(entry);
    await popup.locator('[name=entry]').press('Enter');
    const action = popup.getByRole('button', {name: 'Translate with Google'});
    await action.waitFor({timeout: 3000});
    await action.click();
    await popup.locator('.passage a').waitFor({timeout: 3000});
    assert.equal(requests.length, 0);
    signedIn = true;
    await context.addCookies([{name: 'XSRF-TOKEN', value: 'fixture', domain: '.almonium.com', path: '/', secure: true}]);
    await action.click();
    await popup.getByText('Translation limit reached.', {exact: false}).waitFor({timeout: 5000});
    await action.click();
    await popup.getByText('Ми сиділи на березі.').waitFor({timeout: 3000});
    assert.equal(await popup.locator('.passage img').evaluate(img => img.naturalWidth > 0), true);
    assert.equal(requests.length, 2);
    for (const req of requests) {
        assert.equal(req.url(), 'https://api.almonium.com/v1/extension/translate/EN/UK');
        assert.equal(req.headers()['x-xsrf-token'], 'fixture');
        assert.equal(req.headers().origin, 'https://almonium.com');
        assert.deepEqual(req.postDataJSON(), [entry]);
    }
    await popup.getByLabel('Swap languages').click();
    assert.equal(await popup.locator('.passage img').count(), 0);
    assert.equal(requests.length, 2);
});

test('inline sentences stay local until requested and can still be looked up as expressions', async t => {
    const {context, page, click, wait, read} = await browser(t);
    const requests = [];
    await context.route('https://api.almonium.com/v1/**', route => {
        const url = new URL(route.request().url());
        if (url.pathname.includes('/lookup/') || url.pathname.includes('/translate/')) requests.push(url);
        return route.fulfill({json: sheet});
    });
    await page.bringToFront();
    await page.locator('p').click({clickCount: 3});
    await click('.trigger');
    await wait('.passage button', 'Translate with Google');
    assert.equal(await read('h2'), sentence);
    assert.equal(requests.length, 0);
    await click('footer button');
    await wait('.sense');
    assert.equal(requests.length, 1);
    assert.equal(requests[0].pathname, '/v1/public/discover/lookup/EN/UK');
    assert.equal(requests[0].searchParams.get('entry'), sentence);
    await wait('.passage button', 'Translate with Google');
});
