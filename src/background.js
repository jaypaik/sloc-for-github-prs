// Lets content scripts use session storage, so tabs share one in-memory cache.
const shareCache = () =>
  chrome.storage.session.setAccessLevel({ accessLevel: "TRUSTED_AND_UNTRUSTED_CONTEXTS" });

/** Draws the toolbar icon: as it is while the extension is on, in grey while it is off. */
async function drawIcon() {
  const { enabled } = await chrome.storage.sync.get({ enabled: true });
  const imageData = {};
  for (const size of [16, 48]) {
    const icon = await createImageBitmap(await (await fetch(chrome.runtime.getURL(`icons/${size}.png`))).blob());
    const canvas = new OffscreenCanvas(size, size).getContext("2d");
    canvas.drawImage(icon, 0, 0);
    const pixels = canvas.getImageData(0, 0, size, size);
    // Each pixel is red, green, blue, alpha. Grey is the three colors' brightness, with alpha left alone.
    for (let i = 0; !enabled && i < pixels.data.length; i += 4) {
      const [red, green, blue] = pixels.data.subarray(i, i + 3);
      pixels.data.fill(0.299 * red + 0.587 * green + 0.114 * blue, i, i + 3);
    }
    imageData[size] = pixels;
  }
  chrome.action.setIcon({ imageData });
  // Grey alone is easy to miss, so the tooltip says it too.
  chrome.action.setTitle({ title: enabled ? "SLOC for GitHub PRs" : "SLOC for GitHub PRs (off)" });
}

chrome.runtime.onStartup.addListener(shareCache);
chrome.runtime.onInstalled.addListener(() => {
  shareCache();
  chrome.storage.local.clear(); // version 0.1 kept a GitHub token here
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "sync" && changes.enabled) drawIcon();
});
shareCache();
drawIcon(); // an icon set from here lasts only until the browser restarts
