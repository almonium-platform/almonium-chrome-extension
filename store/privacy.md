# Privacy practices

## Single purpose

Help readers learn vocabulary from text they select on web pages by showing dictionary meanings and requested sentence translations in place and letting them save a chosen meaning to Almonium for review.

## Permission justifications

### storage

Remember the reading language, translation language, floating icon and appearance preferences, plus recent languages and the fluent and learning languages from the signed-in Almonium account, in chrome.storage.local on this device. Hold one card in chrome.storage.session while the reader signs in to save it. Chrome clears that when it closes. The extension does not store passwords or session tokens.

### contextMenus

Offer “Look up with Almonium” for selected text on HTTP and HTTPS pages, including when the floating icon is disabled.

### Host access

Readers can select words on any ordinary HTTP or HTTPS page. A top-frame content script reads the selection, nearby sentence and language tag locally to position the icon and show the dictionary card. It needs to detect selections before a toolbar click. Selecting text alone sends nothing. A lookup sends the selected text and languages to api.almonium.com. The sentence is sent only if the reader chooses to include it. The extension does not transmit the original page address, title or browsing history.

Access to api.almonium.com allows dictionary lookups and session checks when the welcome page or toolbar popup opens or a card is saved or a translation requested. Access to almonium.com lets the extension find or open an Almonium tab and save a card or request a translation using the site's own session and anti-forgery token. Only the bundled stylesheet, icons and Google attribution images are exposed to ordinary pages.

## Data usage

Policy URL — https://almonium.com/privacy-policy

Proposed selections for the publisher to verify against the dashboard definitions and deployed data flows follow.

| Category | Recommended answer and reason |
| --- | --- |
| Website content | Yes. Selected text, optional sentence and language information go to Almonium for lookup and, if chosen, review. |
| Personally identifiable information | Yes. The welcome page and toolbar popup display the signed-in account email without storing it. Saves are linked to that account, and the service uses a pseudonymous requester identifier for lookup counts. |
| Authentication information | Yes. Existing session cookies and an anti-forgery token authenticate account checks, translation requests and saves. |
| Location | Yes. The service uses the network IP address to derive a guest identifier. No GPS permission is requested. |
| User activity | Yes. The service records lookup actions, timestamps and outcomes. Pointer and keyboard events for positioning and dismissal stay local. |
| Web history | No. The extension does not collect the addresses or titles of visited source pages. Opening Discover creates an Almonium URL that can contain lookup text. |
| Financial or payment information, health information, personal communications | No dedicated collection. The extension cannot classify arbitrary selected text. Review these categories again if targeting messages, medical records or payment workflows. |

## Publisher checks before certification

- Verify which services receive selections. Almonium's own dictionary supplies the meanings and word frequency, so a lookup is not passed to an outside dictionary or frequency service.
- Only “Translate with Google” requests translation. On a cache miss Almonium sends the selected text and languages to Google Cloud Translation. The backend stores a digest, translation, requester, time, product, character count and model for reuse, quota enforcement and usage reporting. New extension translations are account-private. The extension does not persist them.
- Listen uses Chrome's speech voices. When only an online voice exists for the language, Chrome sends the word to Google. This happens only when the reader clicks Listen.
- The lookup log retains short normalized queries and hashed requester identifiers for about 90 days. Daily counts retain query text without the identifier. Check retention, access controls and deletion handling for potentially sensitive text.
- Check direct visits and navigation within Discover with analytics enabled. Search text and optional context appear in the browser address. Confirm Google Analytics and PostHog events exclude both, including referrer and session properties.
- Confirm there is no prohibited sale or transfer, unrelated use, advertising use or use for credit decisions. Verify human access restrictions and that all processors comply with Limited Use. Only the publisher should make the dashboard certifications.

[Privacy fields](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy) · [Limited Use](https://developer.chrome.com/docs/webstore/program-policies/limited-use) · [Disclosure requirements](https://developer.chrome.com/docs/webstore/program-policies/disclosure-requirements)

## Website statement

Check the [live Chrome extension section](https://almonium.com/privacy-policy#chrome-extension) for the Limited Use commitment. Confirm the publisher checks above before making the dashboard certifications.
