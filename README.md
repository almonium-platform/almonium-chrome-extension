# Almonium for Chrome

Select a word or phrase on a web page, then click the Almonium icon or choose **Look up with Almonium** from the right-click menu. The inline card uses [Discover](https://almonium.com/discover) to show meanings, translations, examples, pronunciation and frequency when available.

## Try it

1. Open `chrome://extensions`, enable **Developer mode**, and choose **Load unpacked**. Select this directory or the extracted release folder. No build or npm install is needed.
2. Refresh any tabs already open. In the toolbar popup choose the languages you read and translate into. Defaults come from the page's nearest language tag and Chrome's display language, with English as fallback. Change either language on the card for one lookup.
3. Try selecting **bank** in “We sat on the bank and watched the boats.” Choose the riverbank meaning. **Use this sentence** includes the preview in the lookup and subsequent save. When Discover recognizes the context it can put the matching meaning first.
4. Choose **Save to Review** to keep that meaning, or **Discover** to open the full entry. The extension has no separate login: it saves to the account signed in at [Almonium](https://almonium.com/auth) in the same Chrome profile. The toolbar popup shows which account that is. Press Escape, click elsewhere or scroll the page to dismiss.

Set **Appearance** in the popup to System, Light or Dark. The floating icon is optional. Right-click still works when it is off. Inline lookup runs on ordinary HTTP(S) pages in the top frame. Chrome restricts injection on some pages. The right-click action can open Discover in a new tab when the page has no content script.

## Data flow

- Selection alone makes no request. The extension skips forms and editable fields and limits selections to 300 characters. The sentence preview is local until explicitly included, with a 500-character limit. The page URL, title and browsing history are never included.
- The service worker calls the production `GET /v1/public/discover/lookup/{source}/{target}` endpoint without cookies. It sets `requestEntry=false` to avoid requesting new dictionary entries while browsing. Language, icon and appearance preferences live in Chrome local storage.
- Opening the toolbar popup and saving both check `GET /v1/users/me` with the existing browser session. The popup shows the account email and does not store it. A content script on almonium.com sends the chosen sense and optional sentence to `POST /v1/cards` with the app's CSRF header. The worker opens Discover in a background tab if it cannot reuse an Almonium tab. No session tokens are stored by the extension.
- The extension has never been published to the Chrome Web Store.

## Development

After changes, reload the extension on `chrome://extensions` and refresh the test page. The language list in `shared.js` mirrors `almonium-fe/src/app/models/language.enum.ts`.

With Node 20+ run `npm ci`, `npx playwright install chromium`, then `npm test`. The tests load the unpacked extension in a temporary Chromium profile with intercepted API requests. They need no account and create no real cards.
