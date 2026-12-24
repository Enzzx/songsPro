(() => {
  const ext = globalThis.SongsterrWebExt;
  const ns = (window.SongsterrHelper = window.SongsterrHelper || {});
  const ROOT_ATTR = "data-songsterr-helper-active";

  const DEFAULT_SETTINGS = {
    enabled: true,
    blockSitePopups: true,
    disabledOverrides: {},
    discoveredControls: [],
    customPanelSelector: ""
  };

  let settings = { ...DEFAULT_SETTINGS };
  let lastUrl = location.href;
  let scanTimer = null;
  let retryTimers = [];
  let bodyObserver = null;
  let lastDiscoveredJson = "";
  let lastLoggedNotFoundUrl = "";
  let pickerActive = false;

  const controller = new ns.PanelController({
    onControlsChanged: (controls) => {
      persistDiscoveredControls(controls).catch((err) => {
        console.error("[Songsterr Helper] Falha ao salvar controles detectados:", err);
      });
    }
  });

  const popupBlocker = typeof ns.SitePopupBlocker === "function"
    ? new ns.SitePopupBlocker()
    : null;

  function mergeSettings(raw) {
    return {
      ...DEFAULT_SETTINGS,
      ...raw,
      blockSitePopups: raw?.blockSitePopups !== false,
      disabledOverrides:
        raw?.disabledOverrides && typeof raw.disabledOverrides === "object"
          ? raw.disabledOverrides
          : {},
      discoveredControls: Array.isArray(raw?.discoveredControls) ? raw.discoveredControls : []
    };
  }

  async function loadSettings() {
    const raw = await ext.storage.local.get(Object.keys(DEFAULT_SETTINGS));
    settings = mergeSettings(raw);
    lastDiscoveredJson = JSON.stringify(settings.discoveredControls || []);
  }

  async function persistDiscoveredControls(controls) {
    const serialized = JSON.stringify(controls || []);
    if (serialized === lastDiscoveredJson) {
      return;
    }
    lastDiscoveredJson = serialized;
    settings.discoveredControls = controls;
    await ext.storage.local.set({ discoveredControls: controls });
  }

  function applyRootAttribute() {
    if (document.documentElement) {
      if (settings.enabled) {
        document.documentElement.setAttribute(ROOT_ATTR, "true");
      } else {
        document.documentElement.removeAttribute(ROOT_ATTR);
      }
    }
    popupBlocker?.setEnabled(Boolean(settings.enabled && settings.blockSitePopups));
  }

  function clearRetryTimers() {
    for (const id of retryTimers) {
      window.clearTimeout(id);
    }
    retryTimers = [];
  }

  function runScan() {
    scanTimer = null;
    applyRootAttribute();

    if (!settings.enabled || pickerActive) {
      controller.destroy();
      return;
    }

    const panel = ns.findNativePanel(settings.customPanelSelector);
    if (!panel) {
      controller.destroy();
      if (
        location.pathname.includes("/a/wsa/") &&
        lastLoggedNotFoundUrl !== location.href
      ) {
        lastLoggedNotFoundUrl = location.href;
        console.info(
          "[Songsterr Helper] Painel não detectado automaticamente nesta URL.",
          ns.getDetectionDiagnostics?.()
        );
      }
      return;
    }

    clearRetryTimers();
    controller.attach(panel, settings);
    persistDiscoveredControls(controller.getControlSummaries()).catch(() => {});
  }

  function scheduleScan(delayMs = 200) {
    if (scanTimer !== null) {
      window.clearTimeout(scanTimer);
    }
    scanTimer = window.setTimeout(runScan, delayMs);
  }

  function scheduleRetryScans() {
    clearRetryTimers();
    const delays = [250, 900, 2000, 4000];
    for (const delay of delays) {
      const id = window.setTimeout(() => {
        if (!settings.enabled || pickerActive || controller.nativePanel?.isConnected) {
          return;
        }
        runScan();
      }, delay);
      retryTimers.push(id);
    }
  }

  function isOwnMutation(mutation) {
    if (mutation.type === "attributes") {
      if (mutation.attributeName?.startsWith("data-sh-")) {
        return true;
      }
      if (
        mutation.attributeName === "class" &&
        mutation.target?.classList?.contains("sh-blocked-popup")
      ) {
        return true;
      }
    }
    const target = mutation.target;
    if (
      target?.nodeType === 1 &&
      target.closest?.("#sh-control-popover, #sh-export-toast, #sh-structure-sidebar, #sh-structure-btn, [data-sh-injected], .sh-picker-ui, .sh-download-link")
    ) {
      return true;
    }
    if (
      target?.nodeType === 3 &&
      target.parentElement?.closest?.(
        "#sh-control-popover, #sh-export-toast, #sh-structure-sidebar, #sh-structure-btn, [data-sh-injected], .sh-picker-ui, .sh-download-link"
      )
    ) {
      return true;
    }
    return false;
  }

  function launchPicker() {
    if (pickerActive) {
      return;
    }
    pickerActive = true;
    controller.destroy();

    ns.startElementPicker({
      onPick: async (chosenEl, selector) => {
        pickerActive = false;
        if (selector) {
          settings.customPanelSelector = selector;
          await ext.storage.local.set({ customPanelSelector: selector });
        }
        if (settings.enabled && chosenEl?.isConnected) {
          controller.attach(chosenEl, settings);
          persistDiscoveredControls(controller.getControlSummaries()).catch(() => {});
        } else {
          scheduleScan(50);
        }
      },
      onCancel: () => {
        pickerActive = false;
        scheduleScan(50);
      }
    });
  }

  function startBodyObserver() {
    if (bodyObserver) {
      bodyObserver.disconnect();
    }
    if (!document.body) {
      return;
    }

    bodyObserver = new MutationObserver((mutations) => {
      if (location.href !== lastUrl) {
        lastUrl = location.href;
        lastLoggedNotFoundUrl = "";
        controller.destroy();
        popupBlocker?.resetPageCount();
        if (settings.enabled && settings.blockSitePopups) {
          popupBlocker?.scan(document.body);
        }
        scheduleRetryScans();
        return;
      }

      const relevant = mutations.some((m) => !isOwnMutation(m));
      if (!relevant) {
        return;
      }

      if (settings.enabled && !pickerActive && !controller.nativePanel?.isConnected) {
        scheduleScan(200);
      }
    });

    bodyObserver.observe(document.body, { childList: true, subtree: true });
  }

  ext.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") {
      return;
    }

    const changedKeys = Object.keys(changes);
    if (changedKeys.length === 1 && changedKeys[0] === "discoveredControls") {
      return;
    }

    const next = { ...settings };
    for (const [key, change] of Object.entries(changes)) {
      if (key in DEFAULT_SETTINGS) {
        next[key] = change.newValue !== undefined ? change.newValue : DEFAULT_SETTINGS[key];
      }
    }
    settings = mergeSettings(next);
    applyRootAttribute();

    if (!settings.enabled) {
      controller.destroy();
      return;
    }

    if (changes.customPanelSelector) {
      controller.destroy();
      scheduleScan(50);
      return;
    }

    if (controller.nativePanel?.isConnected) {
      controller.updateSettings(settings);
    } else {
      scheduleScan(50);
    }
  });

  ext.addMessageListener((message) => {
    if (message?.type === "PING_CONTENT" || message?.type === "GET_PAGE_STATE") {
      if (settings.enabled && !pickerActive && !controller.nativePanel?.isConnected) {
        runScan();
      }
      const panelFound = Boolean(controller.nativePanel?.isConnected);
      const controls = panelFound
        ? controller.getControlSummaries()
        : settings.discoveredControls || [];
      const replacedCount = panelFound ? controller.getReplacedCount() : 0;
      return Promise.resolve({
        ok: true,
        enabled: Boolean(settings.enabled),
        blockSitePopups: Boolean(settings.blockSitePopups),
        blockedPopupsCount: popupBlocker ? popupBlocker.getBlockedCount() : 0,
        panelFound,
        controlCount: controls.length,
        replacedCount,
        controls,
        customPanelSelector: settings.customPanelSelector || "",
        diagnostics: ns.getDetectionDiagnostics?.() || null,
        url: location.href
      });
    }

    if (message?.type === "START_PICKER") {
      launchPicker();
      return Promise.resolve({ ok: true });
    }

    if (message?.type === "CLEAR_CUSTOM_SELECTOR") {
      settings.customPanelSelector = "";
      return ext.storage.local.set({ customPanelSelector: "" }).then(() => {
        controller.destroy();
        scheduleScan(50);
        return { ok: true };
      });
    }

    return undefined;
  });

  window.addEventListener("popstate", () => {
    lastUrl = location.href;
    lastLoggedNotFoundUrl = "";
    controller.destroy();
    popupBlocker?.resetPageCount();
    if (settings.enabled && settings.blockSitePopups) {
      popupBlocker?.scan(document.body);
    }
    scheduleRetryScans();
  });

  window.addEventListener("hashchange", () => {
    lastUrl = location.href;
    scheduleRetryScans();
  });

  loadSettings()
    .then(() => {
      applyRootAttribute();
      startBodyObserver();
      scheduleRetryScans();
    })
    .catch((error) => {
      console.error("[Songsterr Helper] Erro ao inicializar:", error);
    });
})();
