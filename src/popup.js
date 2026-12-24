import { DEFAULTS } from "./lib/settings.js";

const settings = await chrome.storage.sync.get(DEFAULTS);
const rest = document.getElementById("rest");
rest.disabled = !settings.enabled;

// Each input is named for the setting it changes. The two radios share "mode".
for (const input of document.querySelectorAll("input")) {
  const isChoice = input.type === "radio";
  input.checked = isChoice ? input.value === settings.mode : settings[input.name];
  input.addEventListener("change", () => {
    chrome.storage.sync.set({ [input.name]: isChoice ? input.value : input.checked });
    if (input.name === "enabled") rest.disabled = !input.checked;
  });
}
