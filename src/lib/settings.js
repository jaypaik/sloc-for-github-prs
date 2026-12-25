/**
 * What the popup can change, and the value each starts at. Kept in `chrome.storage.sync`.
 * `stack`, `list`, `inbox` and `notification` are the places counts can be turned off, named as content.js names them.
 */
export const DEFAULTS = { enabled: true, mode: "sloc", stack: true, list: true, inbox: true, notification: true };
