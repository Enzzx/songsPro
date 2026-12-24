const ext = globalThis.SongsterrWebExt;

const REPLACEABLE_CONTROLS = [
  { key: "loop", label: "Loop (A/B)" },
  { key: "speed", label: "Velocidade" },
  { key: "metronome", label: "Metrônomo" },
  { key: "countin", label: "Contagem inicial" },
  { key: "solo", label: "Solo (faixa atual)" },
  { key: "mute", label: "Silenciar faixa atual" },
  { key: "trackMixer", label: "Mixer de faixas (Solo / Silenciar)" },
  { key: "download", label: "Baixar tablatura (.gp)" },
  { key: "print", label: "Imprimir tablatura" }
];

const DEFAULT_SETTINGS = {
  enabled: true,
  blockSitePopups: true,
  disabledOverrides: {},
  discoveredControls: []
};

const toggleEl = document.getElementById("enabled-toggle");
const blockPopupsToggleEl = document.getElementById("block-popups-toggle");
const badgeEl = document.getElementById("site-badge");
const statusEl = document.getElementById("status-text");
const enableAllBtn = document.getElementById("enable-all");
const controlsListEl = document.getElementById("controls-list");
const pickPanelBtn = document.getElementById("pick-panel");
const optionsBtn = document.getElementById("open-options");

let currentSettings = { ...DEFAULT_SETTINGS };
let discoveredControls = [];
let pagePanelFound = false;
let blockedPopupsCount = 0;
let activeSongsterrTabId = null;

function isSongsterrUrl(url) {
  if (!url) {
    return false;
  }
  try {
    const parsed = new URL(url);
    return parsed.hostname === "songsterr.com" || parsed.hostname.endsWith(".songsterr.com");
  } catch {
    return false;
  }
}

function getDetectedKeysSet() {
  const keys = new Set();
  for (const ctrl of discoveredControls || []) {
    if (ctrl?.key) {
      keys.add(ctrl.key);
    }
  }
  return keys;
}

function updateStatusSummary() {
  if (activeSongsterrTabId === null) {
    return;
  }
  if (!currentSettings.enabled) {
    statusEl.textContent = "Extensão pausada nesta aba do Songsterr.";
    return;
  }
  if (pagePanelFound) {
    const detectedKeys = getDetectedKeysSet();
    const disabledMap = currentSettings.disabledOverrides || {};
    const activeCount = REPLACEABLE_CONTROLS.filter(
      (item) => detectedKeys.has(item.key) && !disabledMap[item.key]
    ).length;
    const blockedSuffix =
      currentSettings.blockSitePopups && blockedPopupsCount > 0
        ? ` ${blockedPopupsCount} ${
            blockedPopupsCount === 1 ? "popup bloqueado" : "popups bloqueados"
          }.`
        : "";
    statusEl.textContent = `Painel detectado (${activeCount} ${
      activeCount === 1 ? "botão substituído" : "botões substituídos"
    } 1 para 1).${blockedSuffix}`;
  } else {
    statusEl.textContent =
      "Painel ainda não detectado nesta página. Se você já está numa cifra, clique em 'Selecionar painel' abaixo e clique no painel de controles da cifra.";
  }
}

function renderControlsList() {
  controlsListEl.replaceChildren();
  const disabledMap = currentSettings.disabledOverrides || {};
  const detectedKeys = getDetectedKeysSet();

  for (const item of REPLACEABLE_CONTROLS) {
    const row = document.createElement("label");
    row.className = "control-item";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = !disabledMap[item.key];
    checkbox.addEventListener("change", async () => {
      const nextDisabled = { ...(currentSettings.disabledOverrides || {}) };
      if (checkbox.checked) {
        delete nextDisabled[item.key];
      } else {
        nextDisabled[item.key] = true;
      }
      currentSettings.disabledOverrides = nextDisabled;
      await ext.storage.local.set({ disabledOverrides: nextDisabled });
      updateStatusSummary();
    });

    const labelSpan = document.createElement("span");
    labelSpan.className = "control-label";
    labelSpan.textContent = item.label;

    const pill = document.createElement("span");
    const isDetected = detectedKeys.has(item.key);
    pill.className = `control-pill${isDetected ? " detected" : ""}`;
    pill.textContent = isDetected ? "No painel" : "Não detectado";

    row.appendChild(checkbox);
    row.appendChild(labelSpan);
    row.appendChild(pill);
    controlsListEl.appendChild(row);
  }
}

async function initPopup() {
  const stored = await ext.storage.local.get(Object.keys(DEFAULT_SETTINGS));
  currentSettings = {
    ...DEFAULT_SETTINGS,
    ...stored,
    blockSitePopups: stored.blockSitePopups !== false,
    disabledOverrides:
      stored.disabledOverrides && typeof stored.disabledOverrides === "object"
        ? stored.disabledOverrides
        : {},
    discoveredControls: Array.isArray(stored.discoveredControls) ? stored.discoveredControls : []
  };

  toggleEl.checked = Boolean(currentSettings.enabled);
  blockPopupsToggleEl.checked = currentSettings.blockSitePopups !== false;
  discoveredControls = currentSettings.discoveredControls;

  const [activeTab] = await ext.tabs.query({ active: true, currentWindow: true });
  const onSongsterr = isSongsterrUrl(activeTab?.url);

  if (onSongsterr && activeTab?.id !== undefined) {
    activeSongsterrTabId = activeTab.id;
    badgeEl.textContent = "Songsterr";
    badgeEl.classList.add("active");
    pickPanelBtn.disabled = false;

    try {
      const state = await ext.tabs.sendMessage(activeTab.id, { type: "GET_PAGE_STATE" });
      if (state?.ok) {
        pagePanelFound = Boolean(state.panelFound);
        blockedPopupsCount = Number(state.blockedPopupsCount) || 0;
        if (Array.isArray(state.controls)) {
          discoveredControls = state.controls;
        }
        updateStatusSummary();
      }
    } catch {
      statusEl.textContent = "Recarregue a aba do Songsterr se acabou de instalar a extensão.";
    }
  } else {
    activeSongsterrTabId = null;
    pagePanelFound = false;
    badgeEl.textContent = "Fora do site";
    pickPanelBtn.disabled = true;
    statusEl.textContent = "Abra uma cifra em songsterr.com para interagir com o painel.";
  }

  renderControlsList();
}

toggleEl.addEventListener("change", async () => {
  const enabled = toggleEl.checked;
  currentSettings.enabled = enabled;
  await ext.storage.local.set({ enabled });
  statusEl.textContent = enabled ? "Extensão ativada." : "Extensão pausada.";
});

blockPopupsToggleEl.addEventListener("change", async () => {
  const blockSitePopups = blockPopupsToggleEl.checked;
  currentSettings.blockSitePopups = blockSitePopups;
  await ext.storage.local.set({ blockSitePopups });
  updateStatusSummary();
  if (!pagePanelFound || !currentSettings.enabled) {
    statusEl.textContent = blockSitePopups
      ? "Bloqueio de popups do site ativado."
      : "Bloqueio de popups do site desativado.";
  }
});

enableAllBtn.addEventListener("click", async () => {
  currentSettings.disabledOverrides = {};
  await ext.storage.local.set({ disabledOverrides: {} });
  renderControlsList();
  updateStatusSummary();
});

pickPanelBtn.addEventListener("click", async () => {
  if (activeSongsterrTabId === null) {
    return;
  }
  try {
    await ext.tabs.sendMessage(activeSongsterrTabId, { type: "START_PICKER" });
    window.close();
  } catch {
    statusEl.textContent = "Não foi possível ativar o seletor nesta aba.";
  }
});

optionsBtn.addEventListener("click", () => {
  ext.runtime.openOptionsPage();
});

ext.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "local") {
    return;
  }
  if (changes.enabled) {
    currentSettings.enabled = Boolean(changes.enabled.newValue);
    toggleEl.checked = currentSettings.enabled;
    updateStatusSummary();
  }
  if (changes.blockSitePopups) {
    currentSettings.blockSitePopups = changes.blockSitePopups.newValue !== false;
    blockPopupsToggleEl.checked = currentSettings.blockSitePopups;
    updateStatusSummary();
  }
  if (changes.disabledOverrides) {
    currentSettings.disabledOverrides = changes.disabledOverrides.newValue || {};
    renderControlsList();
    updateStatusSummary();
  }
  if (changes.discoveredControls && Array.isArray(changes.discoveredControls.newValue)) {
    discoveredControls = changes.discoveredControls.newValue;
    renderControlsList();
    updateStatusSummary();
  }
});

initPopup().catch((error) => {
  statusEl.textContent = "Erro ao carregar estado.";
  console.error("[Songsterr Helper] Erro no popup:", error);
});
