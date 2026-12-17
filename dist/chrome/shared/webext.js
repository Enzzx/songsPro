(() => {
  const raw =
    typeof globalThis.browser !== "undefined"
      ? globalThis.browser
      : typeof globalThis.chrome !== "undefined"
        ? globalThis.chrome
        : null;

  if (!raw) {
    return;
  }

  /**
   * Registers a runtime.onMessage listener compatible with both Firefox
   * and Chrome MV3 (which requires sendResponse + returning true for async replies).
   */
  function addMessageListener(handler) {
    if (!raw.runtime?.onMessage || typeof handler !== "function") {
      return;
    }

    raw.runtime.onMessage.addListener((message, sender, sendResponse) => {
      let result;
      try {
        result = handler(message, sender);
      } catch (error) {
        sendResponse({ ok: false, error: error?.message || String(error) });
        return undefined;
      }

      if (result === undefined) {
        return undefined;
      }

      if (result && typeof result.then === "function") {
        result
          .then((response) => {
            sendResponse(response);
          })
          .catch((error) => {
            sendResponse({ ok: false, error: error?.message || String(error) });
          });
        return true;
      }

      sendResponse(result);
      return undefined;
    });
  }

  globalThis.SongsterrWebExt = {
    api: raw,
    storage: raw.storage,
    runtime: raw.runtime,
    tabs: raw.tabs,
    addMessageListener
  };
})();
