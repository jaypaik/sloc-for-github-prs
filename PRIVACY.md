# Privacy policy

SLOC for GitHub PRs is a Chrome extension that shows line counts on GitHub pull requests. This page says what it does with data.

Last updated: 24 December 2026.

## In short

The extension works inside your browser. It reads pull request data from GitHub to work out line counts, shows them to you, and sends nothing to the developer or to anyone else.

## What it reads

On GitHub pages that show pull requests, the extension asks github.com for:

- the files each pull request changes, with their line counts;
- the names of the repository's files, to find its `.gitattributes` files;
- the contents of those `.gitattributes` files;
- which commit each pull request is at.

It asks as you. Your browser attaches your GitHub session to these requests, so the extension can read only what you can already see. It never reads, stores or sends your password, cookies or tokens.

## What it does with it

It works out the line counts and draws them on the page. It uses the data for nothing else.

## What it keeps

- **Your settings**, chosen in the popup. They are saved with Chrome's synced storage, so Chrome may copy them to your other browsers if you use Chrome sync.
- **A cache of what it worked out:** each pull request's counts, the names of the files left out, and which folders hold a `.gitattributes`. It stays in the browser's memory and is emptied when Chrome closes.

## What it shares

Nothing. The extension's only requests go to github.com, the site you are already on. It has no analytics, no ads and no tracking. No data is sold or passed to anyone, and the developer never receives any.

## Limited Use

The extension's use of the data it reads complies with the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/policies), including the Limited Use requirements.

## Changes

If this policy changes, the change shows in this file's [history](https://github.com/jaypaik/sloc-for-github-prs/commits/main/PRIVACY.md).

## Questions

Open an issue at <https://github.com/jaypaik/sloc-for-github-prs/issues>.
