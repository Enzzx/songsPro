if (typeof globalThis.SongsterrWebExt === "undefined" && typeof importScripts === "function") {
  importScripts("../shared/webext.js");
}

const ext = globalThis.SongsterrWebExt;

const DEFAULT_SETTINGS = {
  enabled: true,
  blockSitePopups: true,
  disabledOverrides: {},
  discoveredControls: [],
  customPanelSelector: ""
};

async function getMergedSettings() {
  const stored = await ext.storage.local.get(Object.keys(DEFAULT_SETTINGS));
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    disabledOverrides:
      stored.disabledOverrides && typeof stored.disabledOverrides === "object"
        ? stored.disabledOverrides
        : {},
    discoveredControls: Array.isArray(stored.discoveredControls)
      ? stored.discoveredControls
      : []
  };
}

ext.runtime.onInstalled.addListener(async () => {
  const current = await ext.storage.local.get(Object.keys(DEFAULT_SETTINGS));
  const missing = {};

  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    if (current[key] === undefined) {
      missing[key] = value;
    }
  }

  if (Object.keys(missing).length > 0) {
    await ext.storage.local.set(missing);
  }
});

ext.addMessageListener((message, sender) => {
  if (message?.type === "GET_SETTINGS") {
    return getMergedSettings();
  }

  if (message?.type === "GET_STATUS") {
    return getMergedSettings().then((settings) => ({
      ...settings,
      tabUrl: sender.tab?.url ?? null
    }));
  }

  if (message?.type === "RESET_SETTINGS") {
    return ext.storage.local
      .set({
        blockSitePopups: DEFAULT_SETTINGS.blockSitePopups,
        disabledOverrides: {},
        customPanelSelector: ""
      })
      .then(() => getMergedSettings());
  }

  return undefined;
});
