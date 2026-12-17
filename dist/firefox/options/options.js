const ext = globalThis.SongsterrWebExt;

const DEFAULT_OPTIONS = {
  enabled: true,
  blockSitePopups: true,
  customPanelSelector: ""
};

const enabledOption = document.getElementById("enabled-option");
const blockPopupsOption = document.getElementById("block-popups-option");
const selectorOption = document.getElementById("selector-option");
const clearSelectorBtn = document.getElementById("clear-selector");
const resetDefaultsBtn = document.getElementById("reset-defaults");
const savedEl = document.getElementById("saved");

let savedTimer = null;

function showSaved(msg = "Preferências salvas.") {
  savedEl.textContent = msg;
  if (savedTimer) {
    clearTimeout(savedTimer);
  }
  savedTimer = setTimeout(() => {
    savedEl.textContent = "";
  }, 1800);
}

async function loadOptions() {
  const stored = await ext.storage.local.get(Object.keys(DEFAULT_OPTIONS));
  const merged = { ...DEFAULT_OPTIONS, ...stored };

  enabledOption.checked = Boolean(merged.enabled);
  blockPopupsOption.checked = merged.blockSitePopups !== false;
  selectorOption.value = merged.customPanelSelector || "";
  clearSelectorBtn.disabled = !merged.customPanelSelector;
}

enabledOption.addEventListener("change", async () => {
  await ext.storage.local.set({ enabled: enabledOption.checked });
  showSaved();
});

blockPopupsOption.addEventListener("change", async () => {
  await ext.storage.local.set({ blockSitePopups: blockPopupsOption.checked });
  showSaved();
});

clearSelectorBtn.addEventListener("click", async () => {
  await ext.storage.local.set({ customPanelSelector: "" });
  selectorOption.value = "";
  clearSelectorBtn.disabled = true;
  showSaved("Detecção automática restaurada.");
});

resetDefaultsBtn.addEventListener("click", async () => {
  await ext.runtime.sendMessage({ type: "RESET_SETTINGS" });
  await loadOptions();
  showSaved("Padrões restaurados.");
});

loadOptions();
