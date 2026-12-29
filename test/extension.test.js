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
