# GitHub SLOC

A Chrome extension that shows **significant** line counts on GitHub pull requests: the usual `+/−`, minus files the repo marks `linguist-generated` in `.gitattributes`.

`+177 -169 ⌁248` means 177 added and 169 deleted lines worth reviewing, with 248 changed lines left out. Hover to see which files. The five squares cover the whole change: green and red for the lines worth reviewing, grey for the rest.

<img src="docs/header.png" width="784" alt="A pull request header with +41 -10 ⌁28 and five squares beside the branch names">

Counts appear on the PR header, each PR in the header's stack popover, a repo's PR list, and [notifications](https://github.com/notifications). The toolbar popup switches between significant counts and GitHub's own. In GitHub mode, stacks, lists and notifications show the full totals.

<img src="docs/list.png" width="704" alt="Three rows of a pull request list, each ending with its counts and squares">

This is an unofficial project. It isn't affiliated with or endorsed by GitHub.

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

Counts are cached by head commit, which is checked on every page load. A diff can also change without a new commit, such as when a stacked PR gets a new base, so totals are compared too, at most once a minute per PR. Notifications and stacks look up head commits in each repo's 25 most recently updated PRs.

These routes are undocumented, so GitHub can change them without notice. If that happens the PR header says "SLOC unavailable" beside GitHub's own count. Everything that depends on them is in `src/lib/github.js`.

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

The extension talks only to GitHub, using the session you're already signed in to. It has no analytics and sends nothing anywhere else. It keeps two things in Chrome: your choice of mode, which Chrome may sync between your browsers, and a cache of counts that is emptied when Chrome closes.

## Limits

Very large repos don't work yet. To find a repo's `.gitattributes` files, the extension asks GitHub for the repo's full file list, and GitHub can't produce one for the largest repos: `microsoft/winget-pkgs` returns an error after about ten seconds, while `torvalds/linux`, at 98,000 files, works. In such a repo the PR header says "SLOC unavailable" and lists show nothing. [Issue #5](https://github.com/jaypaik/github-sloc/issues/5) has the options for supporting them.

## Tests

`pnpm test` needs Node 21 or later, and git: the `.gitattributes` tests compare results with `git check-attr`.

## License

[MIT](LICENSE)
