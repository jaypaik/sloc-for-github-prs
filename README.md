# SLOC for GitHub PRs

<img src="docs/banner.svg" alt="SLOC for GitHub PRs: significant lines of code on pull requests">

A Chrome extension that shows **significant lines of code** (SLOC) on GitHub pull requests: the usual `+/−` counts, minus files the repo marks `linguist-generated` in `.gitattributes`.

`+177 -169 ⌁248` means 177 significant lines added and 169 deleted, with 248 changed lines left out as generated. Hover to see which files. The five squares cover the whole change: green and red for the significant lines, striped grey for the rest.

This is an unofficial project. It isn't affiliated with or endorsed by GitHub.

## Where counts appear

### Pull request header

In place of GitHub's default count:

<img src="docs/header.png" width="784" alt="A pull request header with +41 -10 ⌁28 and five squares beside the branch names">

On the classic pull request page, GitHub's count is at the end of the tab row instead, and the significant count takes its place there.

> [!NOTE]
> GitHub shows no line counts in the places below. The extension adds them.

### Stacked pull requests

On each pull request in a [stack](https://docs.github.com/en/pull-requests/how-tos/stacked-pull-requests):

<img src="docs/stack.png" width="784" alt="A stack of five pull requests, each row ending with its counts and squares">

### Pull request lists

On each row of a repo's pull request list:

<img src="docs/list.png" width="784" alt="Five rows of a pull request list, each ending with its counts and squares">

And on every list under [github.com/pulls](https://github.com/pulls), your inbox included:

<img src="docs/inbox.png" width="784" alt="Four rows of a pull request inbox with example data, each with its counts and squares after the date">

### Home page

On each pull request in the "Pull requests" section of your [home page](https://github.com/):

<img src="docs/home.png" width="784" alt="The Pull requests section of a home page with example data, each of its four rows ending with its counts and squares">

### Notifications

On pull requests in [notifications](https://github.com/notifications):

<img src="docs/notifications.png" width="784" alt="Four pull request notifications with example data, each showing its counts and squares">

## Settings

The toolbar popup has three settings.

- **Count:** significant lines, or all lines, which is GitHub's default and includes every changed line. With all lines, the header is left as GitHub draws it, and the other places show the full totals.
- **Also show on:** a switch each for stacks, pull request lists, the home page and notifications. A place that is switched off makes no requests.
- **On or off:** the switch at the top. While the extension is off it makes no requests, leaves GitHub's pages as they are, and its toolbar icon is grey.

## Install

Open `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked**, and pick this folder.

There is no token to set up: the extension uses the GitHub session you're already signed in to, so it sees what you can see. There is no build step and there are no dependencies. After editing a file, reload the extension from `chrome://extensions`, then reload any open GitHub tabs.

## How it works

The extension requests the same JSON that GitHub's own pages load:

| Request | Used for |
| --- | --- |
| `/{owner}/{repo}/pull/{n}/changes` | Per-file counts and the head commit |
| `/{owner}/{repo}/tree-list/HEAD` | Which folders have a `.gitattributes`, shared by every PR based on the default branch |
| `/{owner}/{repo}/tree-list/{head}` | The same for a PR based on another branch, such as a stacked PR |
| `/{owner}/{repo}/raw/{head}/.gitattributes` | The rules, as of the PR's head commit |
| The PR list's own URL | Head commits for every PR in the list, in one request |
| `/{owner}/{repo}/pull/{n}/page_data/header` | The head commit of a PR that no list covers |
| `/{owner}/{repo}/pull/{n}/page_data/diffstat` | GitHub's totals, about 300 bytes |

Counts are cached by head commit, which is checked on every page load. A diff can also change without a new commit, such as when a stacked PR gets a new base, so totals are compared too, at most once a minute per PR. Stacks, the inbox, the home page and notifications look up head commits in each repo's 25 most recently updated PRs.

These routes are undocumented, so GitHub can change them without notice. If that happens the PR header says "SLOC unavailable" beside GitHub's default count. Everything that depends on them is in `src/lib/github.js`.

If GitHub can't list a repo's files, or starts limiting requests, the extension leaves that repo alone for five minutes before asking again. A request that gets no answer is given up after 30 seconds.

- `src/content.js` finds where counts belong and draws them.
- `src/lib/cache.js` keeps results in memory until Chrome closes.
- `src/lib/gitattributes.js` applies git's matching rules.

## What counts as generated

Only what `.gitattributes` says. GitHub also collapses some files by itself, such as `package-lock.json`. Those are counted here unless you add them:

```gitattributes
package-lock.json linguist-generated
```

## Privacy

The extension works inside your browser and sends nothing to the developer or to anyone else.

- **What it reads:** on GitHub pages that show pull requests, it asks github.com for the files each pull request changes, the repository's file names and its `.gitattributes` files. It asks with the session you're already signed in to, and never reads or stores your password, cookies or tokens.
- **What it does with it:** works out the line counts and draws them on the page. Nothing else.
- **What it keeps:** your settings, which Chrome may sync between your browsers, and a cache of counts that is emptied when Chrome closes.
- **What it shares:** nothing. Its only requests go to github.com, and it has no analytics.

Its use of this data complies with the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/policies), including the Limited Use requirements.

The full policy is in [PRIVACY.md](PRIVACY.md).

## Limits

Very large repos don't work yet. To find a repo's `.gitattributes` files, the extension asks GitHub for the repo's full file list, and GitHub can't produce one for the largest repos: `microsoft/winget-pkgs` returns an error after about ten seconds, while `torvalds/linux`, at 98,000 files, works. In such a repo the PR header says "SLOC unavailable" and lists show nothing. [Issue #5](https://github.com/jaypaik/sloc-for-github-prs/issues/5) has the options for supporting them.

## Tests

`pnpm test` needs Node 21 or later, and git: the `.gitattributes` tests compare results with `git check-attr`.

## Releases

Pushing a tag such as `v0.2.0` runs the tests and publishes a GitHub release with a zip of the extension. The tag has to match the version in `manifest.json` and `package.json`.

## Acknowledgements

The concept is inspired by [aklinker1/github-better-line-counts](https://github.com/aklinker1/github-better-line-counts), an extension that also leaves generated files out of GitHub's line counts.

## License

[MIT](LICENSE)
