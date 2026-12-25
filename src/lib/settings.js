/**
 * What the popup can change, and the value each starts at. Kept in `chrome.storage.sync`.
 * `stack`, `list`, `home` and `notification` are the places counts can be turned off, named as content.js names them.
 * `list` also covers the pull request inbox.
 */
export const DEFAULTS = { enabled: true, mode: "sloc", stack: true, list: true, home: true, notification: true };
