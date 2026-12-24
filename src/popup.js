const { mode } = await chrome.storage.sync.get({ mode: "sloc" });
for (const input of document.getElementsByName("mode")) {
  input.checked = input.value === mode;
  input.addEventListener("change", () => chrome.storage.sync.set({ mode: input.value }));
}
