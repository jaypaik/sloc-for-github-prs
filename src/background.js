// Lets content scripts use session storage, so tabs share one in-memory cache.
const shareCache = () =>
  chrome.storage.session.setAccessLevel({ accessLevel: "TRUSTED_AND_UNTRUSTED_CONTEXTS" });

chrome.runtime.onStartup.addListener(shareCache);
chrome.runtime.onInstalled.addListener(() => {
  shareCache();
  chrome.storage.local.clear(); // version 0.1 kept a GitHub token here
});
shareCache();
