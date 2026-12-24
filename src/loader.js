// Content scripts can't be modules themselves, but they can import one.
import(chrome.runtime.getURL("src/content.js"));
