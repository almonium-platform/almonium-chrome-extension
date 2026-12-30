# Almonium for the Chrome Web Store

Upload only `dist/almonium-chrome.zip` using **New item** in the [Developer Dashboard](https://chrome.google.com/webstore/devconsole). The store kit contains that ZIP plus the materials below. Keep the kit out of the upload field.

## Store listing

| Field | Value |
| --- | --- |
| Name from manifest | Almonium – Dictionary & Vocabulary Builder |
| Summary from manifest | Look up words and phrases on web pages, compare translations, and save the meaning you need to your Almonium review cards. |
| Version | 2.0.2 |
| Language and category | English, Education |
| Detailed description | Paste [description.txt](description.txt) as plain text |
| Homepage | https://almonium.com/discover |
| Privacy policy | https://almonium.com/privacy-policy |
| Support | support@almonium.com. Enable the store support hub. Leave the optional support URL blank unless a dedicated help page is available. |
| Publisher | Almonium LLC, subject to account verification |
| Distribution recommendation | Free, public, all supported regions. Use deferred publishing to control launch. No purchase is required for lookup or basic saving. |
| Adult content | No |
| Remote code | No. All executable code ships in the ZIP. The API returns dictionary data, translations and save results. |

## Upload the artwork

Use [the 128 px icon](../icons/icon128.png) and these [listing images](images/) in order. The three screenshots show the actual extension on an original sample article. The first uses a live result. The dark example uses illustrative dictionary data to demonstrate the interface.

1. [Compare meanings and choose the riverbank](images/01-choose-a-meaning.png)
2. [Select text and see the floating icon](images/02-select-a-word.png)
3. [Include a sentence in dark mode](images/03-include-the-sentence.png)

Upload the [440 × 280 small tile](images/promo-small.png) and [1400 × 560 marquee](images/promo-marquee.png) to their respective optional promotional slots. No video is needed.

## Before submitting

- Register or select the company publisher, verify the contact email, enable two-step verification and complete any identity, trader and payment disclosures the dashboard requests.
- Check the [live extension section](https://almonium.com/privacy-policy#chrome-extension) in a signed-out browser. Complete [Privacy practices](privacy.md) against the deployed services.
- Load the extracted upload ZIP in a fresh Chrome profile. Follow [reviewer-instructions.txt](reviewer-instructions.txt) and confirm a real save with a dedicated, onboarded test account with English as a learning language. Ensure that account can sign in without access to a personal inbox. Put credentials only in the dashboard’s private test fields.
- Paste the reviewer instructions into Test instructions. Confirm visibility and countries, preview the listing and submit for review. With deferred publishing, publish within 30 days of approval.

## Rebuilding from the extension repository

Run `npm ci`, `npx playwright install chromium`, `npm test` and `bash store/package.sh`. The script needs zip and unzip. It creates a fresh runtime ZIP and a separate listing kit under dist. Bump the manifest version for each subsequent upload and refresh copy and screenshots whenever the behavior changes.

[Publishing](https://developer.chrome.com/docs/webstore/publish) · [Listing fields](https://developer.chrome.com/docs/webstore/cws-dashboard-listing) · [Image sizes](https://developer.chrome.com/docs/webstore/images) · [Test instructions](https://developer.chrome.com/docs/webstore/cws-dashboard-test-instructions)
