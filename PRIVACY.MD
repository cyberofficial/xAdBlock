# xAdBlock Privacy Policy

**Effective date:** December 26, 2026  
**Applies to:** xAdBlock Chrome extension, version 1.2.0 and later

## Summary

xAdBlock is a Chrome extension with one purpose: hide promoted posts and promoted trends on X (x.com). It is designed to work entirely on your device. The developer does not operate any servers for xAdBlock, and the extension makes no network requests of its own.

xAdBlock does not collect, sell, transmit, or share your personal data.

This policy covers the xAdBlock Chrome extension only. It does not apply to X, Twitter, GitHub, or any other website or service.

## Data xAdBlock handles

### 1. Local settings and counters

xAdBlock stores a small amount of settings data in `chrome.storage.local` on your device:

- `enabled`: whether the extension is turned on
- `mode`: the selected operating mode, either `active` or `passive`
- `blockedCount`: a local count of promoted items hidden or filtered

This data is used only to remember your settings and display the counters in the toolbar popup. It is not linked to your identity and is not transmitted anywhere.

### 2. X page content processed in your browser

When you visit a page on x.com or twitter.com, xAdBlock processes page content locally so it can hide promoted posts and promoted trends:

- In Active and Passive modes, it reads the page DOM to identify promoted posts, promoted trends, and the elements that contain them.
- In Active mode, it also reads X GraphQL timeline responses in page memory to identify and remove promoted entries before X renders them.

This processing can involve content that appears on the X page, such as post text, account names or handles, and promoted-content metadata. The content is processed transiently in your browser and is not stored, logged, transmitted, or shared by xAdBlock. It is used only to hide promoted content.

### 3. Network requests blocked in Active mode

In Active mode, xAdBlock uses Chrome's `declarativeNetRequest` API to block requests that match two static rules:

- X ad impression sidecar requests containing `promoted_content/log.json`
- X ad measurement requests under `ads-api.x.com/measurement/`

xAdBlock matches these requests by URL and domain, and blocks matching requests before they leave the browser. xAdBlock does not receive, log, store, or transmit the contents of these requests.

### What xAdBlock does not collect

xAdBlock does not collect your name, email address, account credentials, authentication cookies, browsing history, search history, precise location, contacts, financial or payment information, health information, or analytics data. It does not use analytics, telemetry, advertising identifiers, or tracking pixels, and it does not load remote code.

## How xAdBlock uses data

xAdBlock uses the limited data described above only to:

1. Provide its single purpose: hiding promoted posts and promoted trends on X.
2. Remember whether the extension is on and which mode you selected.
3. Show local block counters in the popup.

xAdBlock does not use data for advertising, profiling, creditworthiness, lending, research, or any other unrelated purpose.

## Sharing and disclosure

xAdBlock does not sell, rent, trade, or share your data with the developer or with any third party.

There are no third-party recipients of data from xAdBlock. The extension does not send data to any server. It does not use Google APIs to collect or transmit user data.

Your use of X and GitHub is governed by those services' own privacy policies. xAdBlock does not send data to X or GitHub.

## Chrome Web Store Limited Use disclosure

The use of information received from Google APIs will adhere to the Chrome Web Store User Data Policy, including the Limited Use requirements.

xAdBlock's use of user data is limited to providing its single purpose. xAdBlock does not transfer or disclose user data to any third party, does not use or transfer user data for personalized advertising, does not sell user data, and does not allow the developer or any other human to read user data.

## Permissions

| Permission | Why xAdBlock needs it |
| --- | --- |
| `storage` | Stores the local on/off setting, Active or Passive mode, and the local `blockedCount` counter. |
| `declarativeNetRequest` | Blocks X ad impression and measurement sidecar requests while Active mode is on. |
| `https://x.com/*` and `https://twitter.com/*` | Runs the content scripts that filter timeline responses and hide promoted posts and promoted trends. |
| `https://api.x.com/*` and `https://api.twitter.com/*` | Allows the Active mode network rules to apply to X's ad impression sidecar requests. |
| `https://ads-api.x.com/*` | Allows the Active mode network rules to apply to X's ad measurement requests. |

The extension does not run on or access any other websites.

## Data retention and deletion

- The settings and `blockedCount` counter remain in `chrome.storage.local` until you uninstall xAdBlock.
- The popup's **Reset total** button clears only the `blockedCount` counter.
- Uninstalling xAdBlock removes its local extension storage through Chrome.
- Page content processed for filtering is held in memory only for as long as needed to complete the operation. It is not retained by xAdBlock.
- xAdBlock has no servers and keeps no server-side data, so there is no remote data to request or delete.

## Security

xAdBlock processes data locally in your browser, does not make network requests of its own, and does not load remote code. Because xAdBlock does not transmit user data, there are no user-data transmissions to secure. The extension's source code is available for review at [github.com/cyberofficial/xAdBlock](https://github.com/cyberofficial/xAdBlock).

## Changes to this policy

If xAdBlock's data practices change, this policy will be updated before the change takes effect. The effective date at the top of this page will be revised. The current version is maintained in the project repository at [github.com/cyberofficial/xAdBlock](https://github.com/cyberofficial/xAdBlock).

## Contact

Questions about this policy can be opened as an issue at [github.com/cyberofficial/xAdBlock/issues](https://github.com/cyberofficial/xAdBlock/issues).

## Affiliation

xAdBlock is not affiliated with, endorsed by, or sponsored by X Corp. X and Twitter are trademarks of their respective owners.
