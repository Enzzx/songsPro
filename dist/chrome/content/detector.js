(() => {
  const ns = (window.SongsterrHelper = window.SongsterrHelper || {});

  const EXTENSION_SELECTOR = "#sh-control-popover, #sh-export-toast, #sh-structure-sidebar, #sh-structure-btn, [data-sh-injected], .sh-picker-ui, .sh-download-link";
  const POPOVER_SELECTOR = '[role="dialog"], [role="menu"], [role="listbox"], [aria-modal="true"]';
  const INTERACTIVE_SELECTOR = 'button, [role="button"], a[href], input[type="checkbox"]';
  const CORE_PLAYER_KEYS = new Set([
    "play",
    "loop",
    "speed",
    "metronome",
    "countin",
    "tracks",
    "mixer",
    "chords",
    "audio",
    "transpose",
    "restart"
  ]);

  let lastDiagnostics = { tier: "none", coreButtons: 0, reason: "init" };

  function getViewportSize() {
    return {
      vw: window.innerWidth || document.documentElement.clientWidth || 1280,
      vh: window.innerHeight || document.documentElement.clientHeight || 720
    };
  }

  function isInsideExtensionUi(el) {
    return Boolean(el?.closest?.(EXTENSION_SELECTOR));
  }

  function isElementVisibleForLayout(el) {
    if (!el || !el.isConnected) {
      return false;
    }
    const style = window.getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden") {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function hasFloatingAncestor(el, maxDepth = 4) {
    let current = el;
    let depth = 0;
    while (current && current !== document.body && current !== document.documentElement && depth <= maxDepth) {
      const pos = window.getComputedStyle(current).position;
      if (pos === "fixed" || pos === "sticky" || pos === "absolute") {
        return true;
      }
      current = current.parentElement;
      depth += 1;
    }
    return false;
  }

  function enclosesLargeTablature(el) {
    if (el.querySelector?.("#tablature, #showroom")) {
      return true;
    }
    const canvases = el.querySelectorAll?.("canvas");
    if (canvases && canvases.length > 0) {
      for (const canvas of canvases) {
        const cRect = canvas.getBoundingClientRect();
        if (cRect.width > 200 && cRect.height > 200) {
          return true;
        }
      }
    }
    return false;
  }

  function isReasonablePanelContainer(el, precomputedRect) {
    if (
      !el ||
      el === document.body ||
      el === document.documentElement ||
      isInsideExtensionUi(el)
    ) {
      return false;
    }

    // A faixa superior (favoritos, modo de exibição, editor) não é o painel
    // de controles do player; evitá-la mantém a detecção no aside principal.
    if (el.closest?.("[data-controls-top-panel]")) {
      return false;
    }

    const style = window.getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden") {
      return false;
    }

    const rect = precomputedRect || el.getBoundingClientRect();
    const { vw, vh } = getViewportSize();

    if (rect.width < 32 || rect.height < 32) {
      return false;
    }

    if (rect.width > vw * 0.9 && rect.height > vh * 0.55) {
      return false;
    }

    // Rejeita barras globais largas de navegação no topo
    const tag = el.tagName?.toUpperCase();
    if ((tag === "HEADER" || tag === "NAV" || rect.top < 20) && rect.width > vw * 0.7 && rect.height < 90) {
      return false;
    }

    if (enclosesLargeTablature(el)) {
      return false;
    }

    const rawInteractives = el.querySelectorAll?.(INTERACTIVE_SELECTOR);
    if (rawInteractives && rawInteractives.length > 30) {
      return false;
    }

    return true;
  }

  function collectInteractiveDescendants(containerEl) {
    if (!containerEl) {
      return [];
    }
    const panelIsPopover = Boolean(containerEl.matches?.(POPOVER_SELECTOR));
    const raw = Array.from(containerEl.querySelectorAll(INTERACTIVE_SELECTOR));
    const accepted = [];

    for (const el of raw) {
      if (isInsideExtensionUi(el)) {
        continue;
      }

      if (!panelIsPopover) {
        const nestedPopover = el.closest(POPOVER_SELECTOR);
        if (nestedPopover && nestedPopover !== containerEl && containerEl.contains(nestedPopover)) {
          continue;
        }
      }

      // Evita capturar elemento interativo aninhado dentro de outro já capturado.
      const hasCapturedAncestor = accepted.some((parent) => parent.contains(el));
      if (hasCapturedAncestor) {
        continue;
      }

      const style = window.getComputedStyle(el);
      if (style.display === "none") {
        continue;
      }

      accepted.push(el);
    }

    return accepted;
  }

  function extractNativeControls(panelEl) {
    const elements = collectInteractiveDescendants(panelEl);
    const usedKeys = new Set();
    const controls = [];
    let handleEl = null;

    elements.forEach((el, idx) => {
      if (!handleEl && ns.isPanelHandle(el)) {
        handleEl = el;
        return;
      }

      const meta = ns.identifyControl(el, idx, usedKeys);
      controls.push({
        ...meta,
        index: controls.length,
        nativeEl: el
      });
    });

    return { controls, handleEl };
  }

  function countNavigationLinks(controls) {
    let links = 0;
    for (const ctrl of controls) {
      if (ctrl.nativeEl.tagName?.toUpperCase() === "A") {
        links += 1;
      }
    }
    return links;
  }

  function evaluateContainer(el) {
    const rect = el.getBoundingClientRect();
    const { controls } = extractNativeControls(el);
    if (controls.length < 2) {
      return null;
    }

    const { vw, vh } = getViewportSize();
    const distinctCoreKeys = new Set();
    let recognizedCount = 0;
    let svgButtons = 0;
    let hasPlay = false;
    let hasPracticeControl = false;

    for (const ctrl of controls) {
      if (ctrl.recognized) {
        recognizedCount += 1;
        if (CORE_PLAYER_KEYS.has(ctrl.catalogKey)) {
          distinctCoreKeys.add(ctrl.catalogKey);
        }
        if (ctrl.catalogKey === "play") {
          hasPlay = true;
        }
        if (["loop", "speed", "metronome", "countin"].includes(ctrl.catalogKey)) {
          hasPracticeControl = true;
        }
      }
      if (ctrl.nativeEl.querySelector?.("svg") || ns.extractShortValueText?.(ctrl.nativeEl)) {
        svgButtons += 1;
      }
    }

    const navLinks = countNavigationLinks(controls);
    const floating = hasFloatingAncestor(el, 4);
    const nearEdge =
      vw - rect.right <= 64 || vh - rect.bottom <= 64 || rect.left <= 64;

    let score = 0;
    score += distinctCoreKeys.size * 35;
    score += recognizedCount * 12;
    if (hasPlay && hasPracticeControl) {
      score += 20;
    }
    if (floating) {
      score += 15;
    }
    if (nearEdge) {
      score += 15;
    }
    score += Math.min(12, svgButtons) * 3;
    if (navLinks >= 5) {
      score -= 25;
    }

    return {
      el,
      rect,
      area: rect.width * rect.height,
      controls,
      distinctCoreCount: distinctCoreKeys.size,
      recognizedCount,
      svgButtons,
      navLinks,
      floating,
      nearEdge,
      score
    };
  }

  function findByCoreControlCluster() {
    const allButtons = Array.from(document.querySelectorAll('button, [role="button"]'));
    const coreButtons = [];

    allButtons.forEach((btn, idx) => {
      if (isInsideExtensionUi(btn) || !isElementVisibleForLayout(btn)) {
        return;
      }
      const rect = btn.getBoundingClientRect();
      if (rect.width > 260 || rect.height > 160) {
        return;
      }
      const meta = ns.identifyControl(btn, idx, null);
      if (meta.recognized && CORE_PLAYER_KEYS.has(meta.catalogKey)) {
        coreButtons.push(btn);
      }
    });

    lastDiagnostics.coreButtons = coreButtons.length;
    if (coreButtons.length < 2) {
      return null;
    }

    const candidateAncestors = new Set();
    for (const btn of coreButtons) {
      let current = btn.parentElement;
      let depth = 0;
      while (current && current !== document.body && current !== document.documentElement && depth < 7) {
        if (isReasonablePanelContainer(current)) {
          candidateAncestors.add(current);
        }
        current = current.parentElement;
        depth += 1;
      }
    }

    let best = null;
    for (const ancestor of candidateAncestors) {
      const stats = evaluateContainer(ancestor);
      if (!stats || stats.distinctCoreCount < 2) {
        continue;
      }
      if (
        !best ||
        stats.score > best.score ||
        (stats.score === best.score && stats.area < best.area)
      ) {
        best = stats;
      }
    }

    return best ? best.el : null;
  }

  function walkUpForPanelContainer(anchorEl, minControls = 2) {
    if (!anchorEl || anchorEl === document.body || anchorEl === document.documentElement) {
      return null;
    }

    const candidates = [];
    if (isReasonablePanelContainer(anchorEl)) {
      candidates.push(anchorEl);
    }

    let current = anchorEl.parentElement;
    let depth = 0;
    while (current && current !== document.body && current !== document.documentElement && depth < 7) {
      if (isReasonablePanelContainer(current)) {
        candidates.push(current);
      }
      current = current.parentElement;
      depth += 1;
    }

    let best = null;
    for (const candidate of candidates) {
      const stats = evaluateContainer(candidate);
      if (!stats || stats.controls.length < minControls) {
        continue;
      }
      if (
        !best ||
        stats.recognizedCount > best.recognizedCount ||
        (stats.recognizedCount === best.recognizedCount && stats.score > best.score) ||
        (stats.recognizedCount === best.recognizedCount &&
          stats.score === best.score &&
          stats.area < best.area)
      ) {
        best = stats;
      }
    }

    return best ? best.el : null;
  }

  function findByKnownAnchors() {
    const anchorSelectors = [
      "#controls-panel-handle",
      "#controls",
      '[id*="controls-panel" i]',
      '[data-testid*="controls" i]',
      '[id^="c-play"]',
      '[id^="control-play"]',
      'button[aria-label*="play" i]',
      'button[title*="play" i]',
      'button[aria-label*="reproduz" i]',
      'button[aria-label*="tocar" i]'
    ];

    for (const sel of anchorSelectors) {
      let anchors = [];
      try {
        anchors = Array.from(document.querySelectorAll(sel));
      } catch {
        continue;
      }
      for (const anchor of anchors) {
        if (isInsideExtensionUi(anchor) || !isElementVisibleForLayout(anchor)) {
          continue;
        }
        // Seletores amplos por "play" também casam com "Display mode"; exigir
        // que o botão seja realmente reconhecido como controle do player.
        if (sel.startsWith("button[")) {
          const meta = ns.identifyControl(anchor, 0, null);
          if (!meta.recognized || !CORE_PLAYER_KEYS.has(meta.catalogKey)) {
            continue;
          }
        }
        const candidate = walkUpForPanelContainer(anchor, 2);
        if (candidate) {
          return candidate;
        }
      }
    }
    return null;
  }

  function findByFloatingCornerHeuristic() {
    const candidates = document.querySelectorAll("aside, section, nav, footer, div");
    let best = null;

    for (const el of candidates) {
      if (!isReasonablePanelContainer(el)) {
        continue;
      }
      if (!hasFloatingAncestor(el, 4)) {
        continue;
      }
      const stats = evaluateContainer(el);
      if (!stats) {
        continue;
      }

      const isCompactBar = stats.rect.width <= 130 || stats.rect.height <= 120;
      const passesUnlabeledCornerBar =
        stats.nearEdge && isCompactBar && stats.svgButtons >= 3 && stats.navLinks <= 2;

      if (!passesUnlabeledCornerBar && stats.recognizedCount < 2) {
        continue;
      }
      if (stats.score < 22) {
        continue;
      }

      if (
        !best ||
        stats.score > best.score ||
        (stats.score === best.score && stats.area < best.area)
      ) {
        best = stats;
      }
    }

    return best ? best.el : null;
  }

  function hasOpaqueBackground(bgColor) {
    if (!bgColor || bgColor === "transparent") {
      return false;
    }
    const match = bgColor.match(/rgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+(?:\s*,\s*([\d.]+))?\s*\)/i);
    if (!match) {
      return true;
    }
    const alpha = match[1] !== undefined ? parseFloat(match[1]) : 1;
    return alpha > 0.05;
  }

  function hasVisualCardStyle(el) {
    if (!el) {
      return false;
    }
    const style = window.getComputedStyle(el);
    if (hasOpaqueBackground(style.backgroundColor)) {
      return true;
    }
    if (
      parseFloat(style.borderTopWidth) > 0 ||
      parseFloat(style.borderRightWidth) > 0 ||
      parseFloat(style.borderBottomWidth) > 0 ||
      parseFloat(style.borderLeftWidth) > 0
    ) {
      return true;
    }
    if (style.boxShadow && style.boxShadow !== "none") {
      return true;
    }
    if (style.position === "fixed" || style.position === "sticky" || style.position === "absolute") {
      return true;
    }
    return false;
  }

  function expandToVisualPanelShell(innerEl) {
    if (!innerEl) {
      return null;
    }
    let shell = innerEl;
    const baseRect = innerEl.getBoundingClientRect();
    const baseCount = collectInteractiveDescendants(innerEl).length;

    let current = innerEl.parentElement;
    let depth = 0;

    while (current && current !== document.body && current !== document.documentElement && depth < 4) {
      if (!isReasonablePanelContainer(current)) {
        break;
      }
      const rect = current.getBoundingClientRect();
      const count = collectInteractiveDescendants(current).length;

      if (
        rect.width > baseRect.width + 90 ||
        rect.height > baseRect.height + 90 ||
        count > baseCount + 2
      ) {
        break;
      }

      if (hasVisualCardStyle(current) || count > baseCount) {
        shell = current;
      }

      current = current.parentElement;
      depth += 1;
    }

    return shell;
  }

  function findNativePanel(customSelector) {
    lastDiagnostics = { tier: "none", coreButtons: 0, reason: "not_found" };

    // Tier 1: Seletor escolhido manualmente pelo usuário
    if (customSelector && typeof customSelector === "string" && customSelector.trim()) {
      try {
        const customEl = document.querySelector(customSelector.trim());
        if (customEl && !isInsideExtensionUi(customEl)) {
          const { controls } = extractNativeControls(customEl);
          if (controls.length >= 1) {
            lastDiagnostics = { tier: "custom", coreButtons: controls.length, reason: "ok" };
            return customEl;
          }
        }
      } catch {
        // Seletor inválido — continua para detecção automática
      }
    }

    // Tier 2: Agrupamento bottom-up por controles principais do player
    const clusterPanel = findByCoreControlCluster();
    if (clusterPanel) {
      lastDiagnostics.tier = "core-cluster";
      lastDiagnostics.reason = "ok";
      return expandToVisualPanelShell(clusterPanel);
    }

    // Tier 3: Âncoras conhecidas do Songsterr com subida completa até o painel
    const anchorPanel = findByKnownAnchors();
    if (anchorPanel) {
      lastDiagnostics.tier = "anchors";
      lastDiagnostics.reason = "ok";
      return expandToVisualPanelShell(anchorPanel);
    }

    // Tier 4: Fallback heurístico para barra flutuante compacta nos cantos
    const cornerPanel = findByFloatingCornerHeuristic();
    if (cornerPanel) {
      lastDiagnostics.tier = "floating-corner";
      lastDiagnostics.reason = "ok";
      return expandToVisualPanelShell(cornerPanel);
    }

    return null;
  }

  function getDetectionDiagnostics() {
    return { ...lastDiagnostics };
  }

  ns.findNativePanel = findNativePanel;
  ns.extractNativeControls = extractNativeControls;
  ns.collectInteractiveDescendants = collectInteractiveDescendants;
  ns.expandToVisualPanelShell = expandToVisualPanelShell;
  ns.getDetectionDiagnostics = getDetectionDiagnostics;
})();
