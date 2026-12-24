(() => {
  const ns = (window.SongsterrHelper = window.SongsterrHelper || {});

  let activeCleanup = null;

  function findCandidateContainerFromTarget(target) {
    if (!target || target === document.body || target === document.documentElement) {
      return null;
    }

    const vw = window.innerWidth || document.documentElement.clientWidth || 1280;
    const vh = window.innerHeight || document.documentElement.clientHeight || 720;

    let current = target;
    let depth = 0;

    while (current && current !== document.body && current !== document.documentElement && depth < 7) {
      if (current.closest?.("#sh-control-popover, #sh-structure-sidebar, #sh-structure-btn, [data-sh-injected], .sh-picker-ui")) {
        return null;
      }
      const rect = current.getBoundingClientRect();
      const reasonableSize =
        rect.width >= 32 &&
        rect.height >= 32 &&
        !(rect.width > vw * 0.85 && rect.height > vh * 0.65);

      if (reasonableSize) {
        const interactive = ns.collectInteractiveDescendants
          ? ns.collectInteractiveDescendants(current)
          : current.querySelectorAll('button, [role="button"], a[href]');
        if (interactive.length >= 2) {
          return { el: current, count: interactive.length };
        }
      }

      current = current.parentElement;
      depth += 1;
    }

    if (target.closest?.("#sh-control-popover, #sh-structure-sidebar, #sh-structure-btn, [data-sh-injected], .sh-picker-ui")) {
      return null;
    }

    const fallbackInteractive = ns.collectInteractiveDescendants
      ? ns.collectInteractiveDescendants(target)
      : [];
    return { el: target, count: fallbackInteractive.length };
  }

  function stopElementPicker() {
    if (typeof activeCleanup === "function") {
      activeCleanup();
      activeCleanup = null;
    }
  }

  function startElementPicker({ onPick, onCancel } = {}) {
    stopElementPicker();

    const banner = document.createElement("div");
    banner.className = "sh-picker-ui sh-picker-banner";

    const msg = document.createElement("span");
    msg.textContent = "Passe o mouse e clique no painel de controles do Songsterr (ESC para cancelar)";

    const info = document.createElement("span");
    info.className = "sh-picker-count";
    info.textContent = "";

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "sh-picker-cancel";
    cancelBtn.textContent = "Cancelar";

    banner.appendChild(msg);
    banner.appendChild(info);
    banner.appendChild(cancelBtn);

    const highlight = document.createElement("div");
    highlight.className = "sh-picker-ui sh-picker-highlight";

    document.documentElement.appendChild(highlight);
    document.documentElement.appendChild(banner);

    let currentCandidate = null;

    function updateHighlight(el, count) {
      if (!el) {
        highlight.style.display = "none";
        info.textContent = "";
        return;
      }
      const rect = el.getBoundingClientRect();
      highlight.style.display = "block";
      highlight.style.top = `${Math.max(0, rect.top)}px`;
      highlight.style.left = `${Math.max(0, rect.left)}px`;
      highlight.style.width = `${Math.max(0, rect.width)}px`;
      highlight.style.height = `${Math.max(0, rect.height)}px`;
      info.textContent = count > 0 ? `(${count} controles)` : "";
    }

    function handleMouseMove(event) {
      if (event.target?.closest?.(".sh-picker-ui")) {
        return;
      }
      const found = findCandidateContainerFromTarget(event.target);
      if (found) {
        currentCandidate = found.el;
        updateHighlight(found.el, found.count);
      } else {
        currentCandidate = null;
        updateHighlight(null, 0);
      }
    }

    function handleClick(event) {
      if (event.target?.closest?.(".sh-picker-cancel")) {
        event.preventDefault();
        event.stopPropagation();
        stopElementPicker();
        onCancel?.();
        return;
      }

      if (event.target?.closest?.(".sh-picker-ui")) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();

      const found = findCandidateContainerFromTarget(event.target);
      const chosen = found?.el || currentCandidate || event.target;
      const selector = ns.buildStableSelector ? ns.buildStableSelector(chosen) : "";

      stopElementPicker();
      onPick?.(chosen, selector);
    }

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        stopElementPicker();
        onCancel?.();
      }
    }

    document.addEventListener("mousemove", handleMouseMove, true);
    document.addEventListener("click", handleClick, true);
    document.addEventListener("keydown", handleKeyDown, true);

    activeCleanup = () => {
      document.removeEventListener("mousemove", handleMouseMove, true);
      document.removeEventListener("click", handleClick, true);
      document.removeEventListener("keydown", handleKeyDown, true);
      banner.remove();
      highlight.remove();
    };
  }

  ns.startElementPicker = startElementPicker;
  ns.stopElementPicker = stopElementPicker;
})();
