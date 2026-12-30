# Almonium for Chrome

Select a word or phrase on a web page, then click the Almonium icon, press Alt+A or choose **Look up with Almonium** from the right-click menu. You can also type a word in the toolbar popup. The inline card uses [Discover](https://almonium.com/discover) to show meanings, translations, examples, pronunciation and frequency when available.

## Try it

1. Open `chrome://extensions`, enable **Developer mode**, and choose **Load unpacked**. Select this directory or the extracted release folder. No build or npm install is needed.
2. Refresh any tabs already open. A welcome page opens on install with language settings and a sentence to practise on. Defaults come from the page's nearest language tag, then your Almonium account's fluent language or Chrome's display language. Change or swap the languages on the card for one lookup. Recent and account languages are listed first.
3. Try selecting **bank** in “We sat on the bank and watched the boats.” Choose the riverbank meaning. **Use this sentence** includes the preview in the lookup and subsequent save. When Discover recognizes the context it can put the matching meaning first.
4. Choose **Save to Review** to keep that meaning, or **Discover** to open the full entry. The extension has no separate login: it saves to the account signed in at [Almonium](https://almonium.com/auth) in the same Chrome profile. The toolbar popup shows which account that is. Press Escape, click elsewhere or scroll the page to dismiss.

Set **Appearance** in the popup to System, Light or Dark. The floating icon is optional. Right-click still works when it is off. Inline lookup runs on ordinary HTTP(S) pages in the top frame. Chrome restricts injection on some pages. The right-click action can open Discover in a new tab when the page has no content script.

## Data flow

- Selection alone makes no request. The extension skips forms and editable fields and limits selections to 2,000 characters. The sentence preview is local until explicitly included, with a 500-character limit. The page URL, title and browsing history are never included.
- Select a sentence or paste it into the popup, then choose **Translate with Google**. A sentence opens locally. A short phrase can offer both a dictionary lookup and a translation. Translation requires a signed-in account and sends only the selected text and language pair through the same Almonium tab as saving, to `POST /v1/extension/translate/{source}/{target}`. There is no automatic retry. New results are private to that account. Reader, Discover and Chrome share 10,000 new characters per rolling day and 20 new requests per minute. Cached results are free.
- The service worker calls the production `GET /v1/public/discover/lookup/{source}/{target}` endpoint without cookies. It sets `requestEntry=false` to avoid requesting new dictionary entries while browsing. Language, icon and appearance preferences live in Chrome local storage.
- Opening the welcome page or toolbar popup and saving all check `GET /v1/users/me` with the existing browser session. The email is shown and not stored. The account's fluent and learning languages are kept in local storage until a check finds the reader signed out. A save made while signed out waits in session storage, which Chrome clears on exit, and is only sent when the reader chooses **Finish saving**. A content script on almonium.com sends the chosen sense and optional sentence to `POST /v1/cards` with the app's CSRF header. The worker opens Discover in a background tab if it cannot reuse an Almonium tab. No session tokens are stored by the extension.
- **Listen** uses Chrome's speech voices, local ones first. Google may receive the word when Chrome offers only an online voice.
- The extension has never been published to the Chrome Web Store.

## Development

`card.js` draws the dictionary card everywhere. `content.js` places it on web pages and the welcome page, and `popup.js` in the toolbar. `settings.js` runs the controls the popup and welcome page share.

After changes, reload the extension on `chrome://extensions` and refresh the test page. The language list in `shared.js` mirrors `almonium-fe/src/app/models/language.enum.ts`.

With Node 20+ run `npm ci`, `npx playwright install chromium`, then `npm test`. The tests load the unpacked extension in a temporary Chromium profile with intercepted API requests. They need no account and create no real cards.
