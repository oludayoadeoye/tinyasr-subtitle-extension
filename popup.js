const defaults = { enabled: true, showEN: true, showET: true, mode: "auto", sourceLang: "en", fontSize: 22 };
const ids = Object.keys(defaults);
chrome.storage.sync.get(defaults, (s) => {
  for (const id of ids) {
    const el = document.getElementById(id);
    if (el.type === "checkbox") el.checked = s[id]; else el.value = s[id];
    el.addEventListener("change", save);
    el.addEventListener("input", save);
  }
});
function save() {
  const settings = {};
  for (const id of ids) {
    const el = document.getElementById(id);
    settings[id] = el.type === "checkbox" ? el.checked
      : id === "fontSize" ? Number(el.value) : el.value;
  }
  chrome.storage.sync.set(settings);
  chrome.runtime.sendMessage({ type: "SETTINGS_CHANGED", settings });
}
