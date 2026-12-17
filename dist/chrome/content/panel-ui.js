(() => {
  const ns = (window.SongsterrHelper = window.SongsterrHelper || {});

  const OVERRIDE_DEFS = {
    loop: {
      key: "loop",
      label: "Loop (A/B)",
      kind: "popover"
    },
    speed: {
      key: "speed",
      label: "Velocidade",
      kind: "popover"
    },
    metronome: {
      key: "metronome",
      label: "Metrônomo",
      kind: "action",
      run: (api) => api.toggleMetronome()
    },
    countin: {
      key: "countin",
      label: "Contagem inicial",
      kind: "action",
      run: (api) => api.toggleCountIn()
    },
    solo: {
      key: "solo",
      label: "Solo (faixa atual)",
      kind: "action",
      run: (api) => api.toggleSolo()
    },
    mute: {
      key: "mute",
      label: "Silenciar faixa atual",
      kind: "action",
      run: (api) => api.toggleMute()
    },
    download: {
      key: "download",
      label: "Baixar tablatura (.gp)",
      kind: "action",
      run: (api) => api.downloadTab()
    },
    print: {
      key: "print",
      label: "Imprimir tablatura",
      kind: "action",
      run: (api) => api.printTab()
    }
  };

  function parseRgba(colorStr) {
    if (!colorStr || colorStr === "transparent") {
      return null;
    }
    const match = colorStr.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/i);
    if (!match) {
      return null;
    }
    const alpha = match[4] !== undefined ? parseFloat(match[4]) : 1;
    if (alpha <= 0.05) {
      return null;
    }
    return {
      r: Number(match[1]),
      g: Number(match[2]),
      b: Number(match[3]),
      a: alpha
    };
  }

  function getLuminance(rgb) {
    if (!rgb) {
      return 0;
    }
    return (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
  }

  function isDarkRgb(rgb) {
    if (!rgb) {
      return true;
    }
    return getLuminance(rgb) < 0.55;
  }

  function pickContrastingForeground(bgInfo, sampleBtn, panelStyle) {
    const dark = isDarkRgb(bgInfo.rgb);
    const fallback = dark ? "#f4f4f5" : "#18181b";
    const bgLum = getLuminance(bgInfo.rgb);

    const candidates = [];
    if (sampleBtn) {
      const btnStyle = window.getComputedStyle(sampleBtn);
      if (btnStyle?.color) {
        candidates.push(btnStyle.color);
      }
      const svgEl = sampleBtn.querySelector?.("svg");
      if (svgEl) {
        const svgStyle = window.getComputedStyle(svgEl);
        if (svgStyle?.color) {
          candidates.push(svgStyle.color);
        }
        if (svgStyle?.fill && svgStyle.fill !== "none") {
          candidates.push(svgStyle.fill);
        }
      }
    }
    if (panelStyle?.color) {
      candidates.push(panelStyle.color);
    }

    for (const candidate of candidates) {
      const parsed = parseRgba(candidate);
      if (!parsed) {
        continue;
      }
      const lum = getLuminance(parsed);
      if (Math.abs(bgLum - lum) >= 0.35) {
        return candidate;
      }
    }

    return fallback;
  }

  function resolveEffectiveBackground(el) {
    let current = el;
    let depth = 0;
    while (current && depth < 6) {
      const style = window.getComputedStyle(current);
      const parsed = parseRgba(style.backgroundColor);
      if (parsed) {
        return { css: style.backgroundColor, rgb: parsed };
      }
      current = current.parentElement;
      depth += 1;
    }
    const bodyBg = parseRgba(window.getComputedStyle(document.body).backgroundColor);
    if (bodyBg) {
      return {
        css: isDarkRgb(bodyBg) ? "rgba(24, 24, 27, 0.94)" : "rgba(255, 255, 255, 0.95)",
        rgb: bodyBg
      };
    }
    return { css: "rgba(24, 24, 27, 0.94)", rgb: { r: 24, g: 24, b: 27, a: 0.94 } };
  }

  function sampleNativeTheme(nativePanel, controls = []) {
    const sampleBtn = controls[0]?.nativeEl || null;
    const panelStyle = window.getComputedStyle(nativePanel);
    const btnStyle = sampleBtn ? window.getComputedStyle(sampleBtn) : panelStyle;
    const bgInfo = resolveEffectiveBackground(nativePanel);
    const dark = isDarkRgb(bgInfo.rgb);

    const borderWidth = parseFloat(panelStyle.borderTopWidth) || 0;
    const borderColor =
      borderWidth > 0 && panelStyle.borderTopColor !== "transparent"
        ? panelStyle.borderTopColor
        : dark
          ? "rgba(255, 255, 255, 0.14)"
          : "rgba(0, 0, 0, 0.14)";

    const radiusValue =
      panelStyle.borderRadius && panelStyle.borderRadius !== "0px"
        ? panelStyle.borderRadius
        : "12px";

    const btnRadiusValue =
      btnStyle.borderRadius && btnStyle.borderRadius !== "0px"
        ? btnStyle.borderRadius
        : "8px";

    const shadowValue =
      panelStyle.boxShadow && panelStyle.boxShadow !== "none"
        ? panelStyle.boxShadow
        : "0 12px 32px rgba(0, 0, 0, 0.42)";

    return {
      theme: dark ? "dark" : "light",
      bg: bgInfo.css,
      border: borderColor,
      text: pickContrastingForeground(bgInfo, sampleBtn, panelStyle),
      fontFamily: panelStyle.fontFamily || "system-ui, -apple-system, sans-serif",
      radius: radiusValue,
      btnRadius: btnRadiusValue,
      shadow: shadowValue,
      backdropFilter:
        panelStyle.backdropFilter && panelStyle.backdropFilter !== "none"
          ? panelStyle.backdropFilter
          : "blur(12px)"
    };
  }

  function setAttrIfChanged(el, name, value) {
    if (!el) {
      return;
    }
    if (value === null || value === undefined || value === false) {
      if (el.hasAttribute(name)) {
        el.removeAttribute(name);
      }
      return;
    }
    const str = String(value);
    if (el.getAttribute(name) !== str) {
      el.setAttribute(name, str);
    }
  }

  const NORMALIZED_NATIVE_ATTRS = [
    "disabled",
    "aria-disabled",
    "aria-haspopup",
    "aria-label",
    "title",
    "class",
    "data-tooltip",
    "data-tooltip-delay",
    "data-tooltip-content",
    "data-tooltip-placement",
    "data-tooltip-id"
  ];

  // Guarda o último valor nativo visto para cada atributo normalizado, além do
  // último valor aplicado pela extensão. Assim conseguimos restaurar o botão
  // original sem sobrescrever mudanças legítimas feitas pelo próprio site.
  const nativeAttributeSnapshots = new WeakMap();

  function normalizeNativeClass(value) {
    if (!value) {
      return null;
    }
    const tokens = value
      .split(/\s+/)
      .filter(Boolean)
      .filter((token) => !/disabled/i.test(token));
    return tokens.length > 0 ? tokens.join(" ") : null;
  }

  function applyManagedAttribute(el, record, name, desired) {
    const current = el.getAttribute(name);
    let state = record.attrs.get(name);
    if (!state) {
      state = { original: current, applied: current };
      record.attrs.set(name, state);
    } else if (current !== state.applied) {
      state.original = current;
    }

    if (current !== desired) {
      if (desired === null) {
        el.removeAttribute(name);
      } else {
        el.setAttribute(name, desired);
      }
      state.applied = desired;
    } else {
      state.applied = current;
    }
  }

  function normalizeNativeButtonAttributes(el, def) {
    if (!el || typeof el.getAttribute !== "function") {
      return;
    }
    let record = nativeAttributeSnapshots.get(el);
    if (!record) {
      record = { attrs: new Map() };
      nativeAttributeSnapshots.set(el, record);
    }

    const currentClass = el.getAttribute("class");
    if (!currentClass || /disabled/i.test(currentClass)) {
      applyManagedAttribute(el, record, "class", normalizeNativeClass(currentClass));
    }

    for (const name of NORMALIZED_NATIVE_ATTRS) {
      if (name === "class") {
        continue;
      }
      let desired = null;
      if (name === "title" || name === "aria-label") {
        desired = def?.label || null;
      }
      // O atributo title original some quando o tooltip nativo abre; sempre
      // reescrevemos para o rótulo da extensão.
      if (name === "title") {
        applyManagedAttribute(el, record, name, desired);
        continue;
      }
      if (desired !== null) {
        applyManagedAttribute(el, record, name, desired);
        continue;
      }
      if (el.hasAttribute(name)) {
        applyManagedAttribute(el, record, name, null);
      }
    }
  }

  function restoreNativeButtonAttributes(el) {
    if (!el) {
      return;
    }
    const record = nativeAttributeSnapshots.get(el);
    if (!record) {
      return;
    }
    nativeAttributeSnapshots.delete(el);
    for (const [name, state] of record.attrs.entries()) {
      const current = el.getAttribute(name);
      if (current !== state.applied) {
        // O site alterou o atributo depois da última normalização; preserva.
        continue;
      }
      if (state.original === null || state.original === undefined) {
        if (el.hasAttribute(name)) {
          el.removeAttribute(name);
        }
      } else if (current !== state.original) {
        el.setAttribute(name, state.original);
      }
    }
  }

  function clearReplacedAttributes(el) {
    if (!el) {
      return;
    }
    setAttrIfChanged(el, "data-sh-replaced", null);
    setAttrIfChanged(el, "data-sh-active", null);
    setAttrIfChanged(el, "data-sh-popover-open", null);
    setAttrIfChanged(el, "data-sh-loop-partial", null);
    setAttrIfChanged(el, "data-sh-busy", null);
    setAttrIfChanged(el, "data-sh-download-ok", null);
    setAttrIfChanged(el, "data-sh-download-error", null);
    restoreNativeButtonAttributes(el);
  }

  function formatMs(ms) {
    const totalSeconds = Math.max(0, Math.floor(Number(ms || 0) / 1000));
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${mins}:${String(secs).padStart(2, "0")}`;
  }

  class PanelController {
    constructor(callbacks = {}) {
      this.callbacks = callbacks;
      this.nativePanel = null;
      this.controls = [];
      this.replacedMap = new Map();
      this.settings = null;
      this.theme = null;
      this.api = null;
      this.apiUnsubscribe = null;
      this.apiSnapshot = null;
      this.nativeObserver = null;
      this.syncRaf = null;
      this.lastSignature = "";
      this.popoverEl = null;
      this.popoverAnchorEl = null;
      this.activePopoverKey = null;
      this.popoverOpen = false;
      this.popoverEls = null;
      this.interceptorsAttached = false;
      this.toastEl = null;
      this.toastTimer = null;
      this.downloadFeedbackTimer = null;

      this.onDocumentPointerDown = this.onDocumentPointerDown.bind(this);
      this.onDocumentClick = this.onDocumentClick.bind(this);
      this.onDocumentKeyDown = this.onDocumentKeyDown.bind(this);
      this.onSuppressNativeHover = this.onSuppressNativeHover.bind(this);
      this.onViewportChange = this.onViewportChange.bind(this);
    }

    attach(nativePanel, settings) {
      if (!nativePanel) {
        return;
      }

      const isNewPanel = this.nativePanel !== nativePanel;
      if (isNewPanel) {
        this.destroy();
        this.nativePanel = nativePanel;
      }

      this.settings = settings;
      this.refreshExtraction(false);
      this.theme = sampleNativeTheme(this.nativePanel, this.controls);
      this.ensureApiSubscription();
      this.applyBindings();
      this.installInterceptors();

      if (isNewPanel) {
        this.startObservingNativePanel();
      }
    }

    updateSettings(settings) {
      if (!this.nativePanel || !this.nativePanel.isConnected) {
        return;
      }
      this.settings = settings;
      if (
        this.popoverOpen &&
        this.activePopoverKey &&
        this.settings?.disabledOverrides?.[this.activePopoverKey]
      ) {
        if (this.toastTimer !== null) {
        window.clearTimeout(this.toastTimer);
        this.toastTimer = null;
      }
      if (this.downloadFeedbackTimer !== null) {
        window.clearTimeout(this.downloadFeedbackTimer);
        this.downloadFeedbackTimer = null;
      }
      if (this.toastEl) {
        this.toastEl.remove();
        this.toastEl = null;
      }
      this.closePopover();
      }
      this.applyBindings();
      this.syncReplacedButtonStates();
    }

    refreshExtraction(notify = true) {
      if (!this.nativePanel || !this.nativePanel.isConnected) {
        return false;
      }
      const extracted = ns.extractNativeControls(this.nativePanel);
      this.controls = extracted.controls || [];

      const replaceable = this.controls.filter((ctrl) => Boolean(OVERRIDE_DEFS[ctrl.catalogKey]));
      const sig = replaceable.map((c) => `${c.catalogKey}:${c.label}`).join("|");
      const changed = sig !== this.lastSignature;
      this.lastSignature = sig;

      if (changed && notify && typeof this.callbacks.onControlsChanged === "function") {
        this.callbacks.onControlsChanged(this.getControlSummaries());
      }
      return changed;
    }

    getControlSummaries() {
      const seen = new Set();
      const summaries = [];
      for (const ctrl of this.controls) {
        const def = OVERRIDE_DEFS[ctrl.catalogKey];
        if (!def || seen.has(ctrl.catalogKey)) {
          continue;
        }
        seen.add(ctrl.catalogKey);
        summaries.push({
          key: ctrl.catalogKey,
          label: def.label,
          nativeLabel: ctrl.nativeLabel,
          detected: true
        });
      }
      return summaries;
    }

    getReplacedCount() {
      return this.replacedMap.size;
    }

    getApi() {
      if (!this.api && typeof ns.getSongsterrApi === "function") {
        try {
          this.api = ns.getSongsterrApi();
        } catch (error) {
          console.warn("[Songsterr Helper] API indisponível:", error);
          this.api = null;
        }
      }
      return this.api || null;
    }

    ensureApiSubscription() {
      const api = this.getApi();
      if (!api || this.apiUnsubscribe) {
        return;
      }
      this.apiSnapshot = api.getSnapshot();
      this.apiUnsubscribe = api.subscribe((snapshot) => {
        this.apiSnapshot = snapshot;
        this.syncReplacedButtonStates();
        this.updatePopoverUI();
      });
    }

    applyBindings() {
      const disabledMap = this.settings?.disabledOverrides || {};
      const nextMap = new Map();

      for (const ctrl of this.controls) {
        if (!ctrl.catalogKey || !OVERRIDE_DEFS[ctrl.catalogKey]) {
          continue;
        }
        if (disabledMap[ctrl.catalogKey]) {
          continue;
        }
        if (ctrl.nativeEl?.isConnected) {
          nextMap.set(ctrl.nativeEl, ctrl);
        }
      }

      for (const prevEl of this.replacedMap.keys()) {
        if (!nextMap.has(prevEl)) {
          clearReplacedAttributes(prevEl);
          if (this.popoverAnchorEl === prevEl) {
            if (this.toastTimer !== null) {
        window.clearTimeout(this.toastTimer);
        this.toastTimer = null;
      }
      if (this.downloadFeedbackTimer !== null) {
        window.clearTimeout(this.downloadFeedbackTimer);
        this.downloadFeedbackTimer = null;
      }
      if (this.toastEl) {
        this.toastEl.remove();
        this.toastEl = null;
      }
      this.closePopover();
          }
        }
      }

      this.replacedMap = nextMap;

      if (this.popoverOpen && this.activePopoverKey) {
        const activeMatch = Array.from(this.replacedMap.values()).find(
          (ctrl) => ctrl.catalogKey === this.activePopoverKey
        );
        if (activeMatch) {
          this.popoverAnchorEl = activeMatch.nativeEl;
          this.positionPopover();
        } else {
          if (this.toastTimer !== null) {
        window.clearTimeout(this.toastTimer);
        this.toastTimer = null;
      }
      if (this.downloadFeedbackTimer !== null) {
        window.clearTimeout(this.downloadFeedbackTimer);
        this.downloadFeedbackTimer = null;
      }
      if (this.toastEl) {
        this.toastEl.remove();
        this.toastEl = null;
      }
      this.closePopover();
        }
      }

      this.syncReplacedButtonStates();
    }

    syncReplacedButtonStates() {
      const api = this.getApi();
      const snapshot = this.apiSnapshot || api?.getSnapshot?.() || null;
      const available = Boolean(snapshot?.available);
      const hasLoop = available && snapshot.loopEnd > snapshot.loopStart;
      const hasStart = available && Boolean(api?.hasLoopStart?.());

      for (const [el, ctrl] of this.replacedMap.entries()) {
        if (!el.isConnected) {
          continue;
        }
        setAttrIfChanged(el, "data-sh-replaced", ctrl.catalogKey);
        normalizeNativeButtonAttributes(el, OVERRIDE_DEFS[ctrl.catalogKey]);

        const isPopoverAnchor =
          this.popoverOpen && this.popoverAnchorEl === el;
        setAttrIfChanged(el, "data-sh-popover-open", isPopoverAnchor ? "true" : null);

        let isActive = false;
        if (available) {
          if (ctrl.catalogKey === "metronome") {
            isActive = Boolean(snapshot.metronome);
          } else if (ctrl.catalogKey === "countin") {
            isActive = Boolean(snapshot.countIn);
          } else if (ctrl.catalogKey === "loop") {
            isActive = hasLoop;
          } else if (ctrl.catalogKey === "solo") {
            isActive = Boolean(snapshot.solo);
          } else if (ctrl.catalogKey === "mute") {
            isActive = Boolean(snapshot.mute);
          }
        }
        const nativeActive = ns.isNativeControlActive ? ns.isNativeControlActive(el) : false;
        setAttrIfChanged(el, "data-sh-active", isActive && !nativeActive ? "true" : null);

        const isLoopPartial = ctrl.catalogKey === "loop" && hasStart && !hasLoop;
        setAttrIfChanged(el, "data-sh-loop-partial", isLoopPartial ? "true" : null);
      }
    }

    lookupReplacedEntry(target, allowSyncRefresh = false) {
      if (!target || !this.nativePanel) {
        return null;
      }
      const start = target.nodeType === 1 ? target : target.parentElement;
      if (!start || !this.nativePanel.contains(start)) {
        return null;
      }

      const findInMap = () => {
        let current = start;
        while (current && current !== this.nativePanel) {
          const entry = this.replacedMap.get(current);
          if (entry) {
            return entry;
          }
          current = current.parentElement;
        }
        return this.replacedMap.get(this.nativePanel) || null;
      };

      const found = findInMap();
      if (found || !allowSyncRefresh) {
        return found;
      }

      const interactiveEl = start.closest?.(
        'button, [role="button"], a[href], input[type="checkbox"]'
      );
      const isKnownControl =
        !interactiveEl ||
        !interactiveEl.isConnected ||
        ns.isPanelHandle?.(interactiveEl) ||
        this.controls.some((ctrl) => ctrl.nativeEl === interactiveEl);

      if (this.replacedMap.size > 0 && isKnownControl) {
        return null;
      }

      // Se o Preact acabou de trocar o nó antes do próximo rAF, re-extrai sincronamente.
      this.refreshExtraction(false);
      this.applyBindings();
      return findInMap();
    }

    onDocumentPointerDown(event) {
      if (event.button !== undefined && event.button !== 0) {
        return;
      }
      if (this.popoverEl?.contains(event.target)) {
        return;
      }

      const entry = this.lookupReplacedEntry(event.target, true);

      if (this.popoverOpen) {
        const clickedAnchor = this.popoverAnchorEl?.contains(event.target);
        const clickedActionButton =
          entry && OVERRIDE_DEFS[entry.catalogKey]?.kind === "action";
        if (!clickedAnchor && !clickedActionButton) {
          if (this.toastTimer !== null) {
        window.clearTimeout(this.toastTimer);
        this.toastTimer = null;
      }
      if (this.downloadFeedbackTimer !== null) {
        window.clearTimeout(this.downloadFeedbackTimer);
        this.downloadFeedbackTimer = null;
      }
      if (this.toastEl) {
        this.toastEl.remove();
        this.toastEl = null;
      }
      this.closePopover();
        }
      }

      if (entry) {
        event.stopPropagation();
        event.stopImmediatePropagation();
      }
    }

    onDocumentClick(event) {
      if (this.popoverEl?.contains(event.target)) {
        return;
      }

      const entry = this.lookupReplacedEntry(event.target, true);
      if (!entry) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      this.activateReplacedControl(entry);
    }

    onDocumentKeyDown(event) {
      if (event.key === "Escape" && this.popoverOpen) {
        event.preventDefault();
        event.stopPropagation();
        if (this.toastTimer !== null) {
        window.clearTimeout(this.toastTimer);
        this.toastTimer = null;
      }
      if (this.downloadFeedbackTimer !== null) {
        window.clearTimeout(this.downloadFeedbackTimer);
        this.downloadFeedbackTimer = null;
      }
      if (this.toastEl) {
        this.toastEl.remove();
        this.toastEl = null;
      }
      this.closePopover();
        return;
      }

      if (event.key !== "Enter" && event.key !== " ") {
        return;
      }
      if (this.popoverEl?.contains(event.target)) {
        return;
      }

      const entry = this.lookupReplacedEntry(event.target, true);
      if (!entry) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      this.activateReplacedControl(entry);
    }

    onSuppressNativeHover(event) {
      if (this.popoverEl?.contains(event.target)) {
        return;
      }
      const entry = this.lookupReplacedEntry(event.target, false);
      if (!entry) {
        return;
      }
      // Os botões substituídos não devem abrir o tooltip nativo do site
      // (especialmente mensagens de recurso indisponível / Plus).
      event.stopPropagation();
      event.stopImmediatePropagation();
    }

    onViewportChange() {
      if (this.popoverOpen) {
        this.positionPopover();
      }
    }

    installInterceptors() {
      if (this.interceptorsAttached) {
        return;
      }
      this.interceptorsAttached = true;
      document.addEventListener("pointerdown", this.onDocumentPointerDown, true);
      document.addEventListener("mousedown", this.onDocumentPointerDown, true);
      document.addEventListener("click", this.onDocumentClick, true);
      document.addEventListener("keydown", this.onDocumentKeyDown, true);
      for (const type of [
        "mouseover",
        "mouseout",
        "mouseenter",
        "mouseleave",
        "mousemove",
        "pointerover",
        "pointerout",
        "pointerenter",
        "pointerleave",
        "pointermove",
        "focusin",
        "focus"
      ]) {
        window.addEventListener(type, this.onSuppressNativeHover, true);
      }
      window.addEventListener("resize", this.onViewportChange, true);
      window.addEventListener("scroll", this.onViewportChange, true);
    }

    removeInterceptors() {
      if (!this.interceptorsAttached) {
        return;
      }
      this.interceptorsAttached = false;
      document.removeEventListener("pointerdown", this.onDocumentPointerDown, true);
      document.removeEventListener("mousedown", this.onDocumentPointerDown, true);
      document.removeEventListener("click", this.onDocumentClick, true);
      document.removeEventListener("keydown", this.onDocumentKeyDown, true);
      for (const type of [
        "mouseover",
        "mouseout",
        "mouseenter",
        "mouseleave",
        "mousemove",
        "pointerover",
        "pointerout",
        "pointerenter",
        "pointerleave",
        "pointermove",
        "focusin",
        "focus"
      ]) {
        window.removeEventListener(type, this.onSuppressNativeHover, true);
      }
      window.removeEventListener("resize", this.onViewportChange, true);
      window.removeEventListener("scroll", this.onViewportChange, true);
    }

    activateReplacedControl(ctrl) {
      const def = OVERRIDE_DEFS[ctrl.catalogKey];
      if (!def) {
        return;
      }
      if (def.kind === "popover") {
        if (this.popoverOpen && this.popoverAnchorEl === ctrl.nativeEl) {
          if (this.toastTimer !== null) {
        window.clearTimeout(this.toastTimer);
        this.toastTimer = null;
      }
      if (this.downloadFeedbackTimer !== null) {
        window.clearTimeout(this.downloadFeedbackTimer);
        this.downloadFeedbackTimer = null;
      }
      if (this.toastEl) {
        this.toastEl.remove();
        this.toastEl = null;
      }
      this.closePopover();
        } else {
          this.openControlPopover(ctrl);
        }
        return;
      }

      this.runApiAction(def.run, ctrl);
    }

    showExportToast(message, tone = "info", durationMs = 3200) {
      if (this.toastTimer !== null) {
        window.clearTimeout(this.toastTimer);
        this.toastTimer = null;
      }
      if (!this.toastEl || !this.toastEl.isConnected) {
        this.toastEl = document.createElement("div");
        this.toastEl.id = "sh-export-toast";
        this.toastEl.setAttribute("role", "status");
        this.toastEl.setAttribute("aria-live", "polite");
        (document.body || document.documentElement).appendChild(this.toastEl);
      }
      this.applyThemeVariables(this.toastEl);
      this.toastEl.setAttribute("data-tone", tone);
      this.toastEl.textContent = message;

      if (durationMs > 0) {
        this.toastTimer = window.setTimeout(() => {
          this.toastTimer = null;
          if (this.toastEl) {
            this.toastEl.remove();
            this.toastEl = null;
          }
        }, durationMs);
      }
    }

    runApiAction(actionFn, ctrl = null) {
      const api = this.getApi();
      if (!api || typeof actionFn !== "function") {
        return false;
      }

      const targetEl = ctrl?.nativeEl || null;
      const isDownload = ctrl?.catalogKey === "download";

      const flashDownloadAttr = (attrName) => {
        if (!targetEl || !targetEl.isConnected) {
          return;
        }
        if (this.downloadFeedbackTimer !== null) {
          window.clearTimeout(this.downloadFeedbackTimer);
          this.downloadFeedbackTimer = null;
        }
        setAttrIfChanged(targetEl, "data-sh-download-ok", null);
        setAttrIfChanged(targetEl, "data-sh-download-error", null);
        setAttrIfChanged(targetEl, attrName, "true");
        this.downloadFeedbackTimer = window.setTimeout(() => {
          this.downloadFeedbackTimer = null;
          if (targetEl.isConnected) {
            setAttrIfChanged(targetEl, attrName, null);
          }
        }, 1800);
      };

      let outcome = false;
      try {
        outcome = actionFn(api);
      } catch (error) {
        console.warn("[Songsterr Helper] Ação falhou:", error);
        if (isDownload) {
          flashDownloadAttr("data-sh-download-error");
          this.showExportToast(error?.message || "Erro ao gerar arquivo .gp.", "error");
        }
      }

      if (outcome && typeof outcome.then === "function") {
        if (isDownload) {
          if (targetEl?.isConnected) {
            setAttrIfChanged(targetEl, "data-sh-download-ok", null);
            setAttrIfChanged(targetEl, "data-sh-download-error", null);
            setAttrIfChanged(targetEl, "data-sh-busy", "true");
          }
          this.showExportToast("Gerando arquivo .gp...", "info", 0);
        }

        outcome
          .then((res) => {
            if (isDownload && targetEl?.isConnected) {
              setAttrIfChanged(targetEl, "data-sh-busy", null);
            }
            if (isDownload) {
              if (res?.ok) {
                flashDownloadAttr("data-sh-download-ok");
                const tracksInfo = res.trackCount
                  ? ` (${res.trackCount} ${res.trackCount === 1 ? "faixa" : "faixas"})`
                  : "";
                const partialNote = res.partial ? " — faixas parciais" : "";
                this.showExportToast(
                  `Baixado: ${res.filename}${tracksInfo}${partialNote}`,
                  "success",
                  3200
                );
              } else {
                flashDownloadAttr("data-sh-download-error");
                this.showExportToast(
                  res?.error || "Não foi possível gerar o arquivo .gp.",
                  "error",
                  3600
                );
              }
            }
            this.apiSnapshot = api.getSnapshot();
            this.syncReplacedButtonStates();
            this.updatePopoverUI();
          })
          .catch((error) => {
            console.warn("[Songsterr Helper] Ação assíncrona falhou:", error);
            if (isDownload) {
              if (targetEl?.isConnected) {
                setAttrIfChanged(targetEl, "data-sh-busy", null);
              }
              flashDownloadAttr("data-sh-download-error");
              this.showExportToast(error?.message || "Erro ao gerar arquivo .gp.", "error", 3600);
            }
          });
        return true;
      }

      this.apiSnapshot = api.getSnapshot();
      this.syncReplacedButtonStates();
      this.updatePopoverUI();
      return Boolean(outcome);
    }

    applyThemeVariables(el) {
      if (!this.theme || !el) {
        return;
      }
      el.setAttribute("data-theme", this.theme.theme);
      el.style.setProperty("--sh-bg", this.theme.bg);
      el.style.setProperty("--sh-border", this.theme.border);
      el.style.setProperty("--sh-text", this.theme.text);
      el.style.setProperty("--sh-font", this.theme.fontFamily);
      el.style.setProperty("--sh-radius", this.theme.radius);
      el.style.setProperty("--sh-btn-radius", this.theme.btnRadius);
      el.style.setProperty("--sh-shadow", this.theme.shadow);
      el.style.setProperty("--sh-blur", this.theme.backdropFilter);
    }

    openControlPopover(ctrl) {
      this.ensureApiSubscription();
      if (this.nativePanel?.isConnected) {
        this.theme = sampleNativeTheme(this.nativePanel, this.controls);
      }

      this.popoverOpen = true;
      this.popoverAnchorEl = ctrl.nativeEl;
      this.activePopoverKey = ctrl.catalogKey;

      if (!this.popoverEl || !this.popoverEl.isConnected) {
        this.popoverEl = document.createElement("div");
        this.popoverEl.id = "sh-control-popover";
        this.popoverEl.setAttribute("role", "dialog");
        document.body.appendChild(this.popoverEl);
      }

      this.popoverEl.setAttribute("data-control", ctrl.catalogKey);
      this.popoverEl.setAttribute("aria-label", OVERRIDE_DEFS[ctrl.catalogKey]?.label || "Controles");
      this.applyThemeVariables(this.popoverEl);

      if (ctrl.catalogKey === "loop") {
        this.renderLoopPopover();
      } else if (ctrl.catalogKey === "speed") {
        this.renderSpeedPopover();
      }

      this.updatePopoverUI();
      this.positionPopover();
      this.syncReplacedButtonStates();
    }

    closePopover() {
      if (!this.popoverOpen && !this.popoverEl) {
        return;
      }
      this.popoverOpen = false;
      this.popoverAnchorEl = null;
      this.activePopoverKey = null;
      this.popoverEls = null;
      if (this.popoverEl) {
        this.popoverEl.remove();
        this.popoverEl = null;
      }
      this.syncReplacedButtonStates();
    }

    createPopoverHeader(titleText) {
      const header = document.createElement("div");
      header.className = "sh-pop-header";

      const title = document.createElement("strong");
      title.textContent = titleText;

      const closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "sh-pop-close";
      closeBtn.textContent = "×";
      closeBtn.setAttribute("aria-label", "Fechar");
      closeBtn.addEventListener("click", (event) => {
        event.stopPropagation();
        if (this.toastTimer !== null) {
        window.clearTimeout(this.toastTimer);
        this.toastTimer = null;
      }
      if (this.downloadFeedbackTimer !== null) {
        window.clearTimeout(this.downloadFeedbackTimer);
        this.downloadFeedbackTimer = null;
      }
      if (this.toastEl) {
        this.toastEl.remove();
        this.toastEl = null;
      }
      this.closePopover();
      });

      header.appendChild(title);
      header.appendChild(closeBtn);
      return header;
    }

    createPopoverButton(title, content, onClick, className) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `sh-pop-btn${className ? ` ${className}` : ""}`;
      btn.title = title;
      btn.setAttribute("aria-label", title);
      if (typeof content === "string") {
        btn.textContent = content;
      } else if (content) {
        btn.appendChild(content);
      }
      btn.addEventListener("click", (event) => {
        event.stopPropagation();
        onClick(event);
      });
      return btn;
    }

    renderLoopPopover() {
      const pop = this.popoverEl;
      if (!pop) {
        return;
      }
      pop.replaceChildren();
      pop.appendChild(this.createPopoverHeader("Loop A / B"));

      const row = document.createElement("div");
      row.className = "sh-pop-row";

      const startBtn = this.createPopoverButton(
        "Marcar ponto A no cursor atual",
        "A",
        () => this.runApiAction((api) => api.markLoopStart()),
        "sh-pop-point"
      );
      const endBtn = this.createPopoverButton(
        "Marcar ponto B no cursor atual",
        "B",
        () => this.runApiAction((api) => api.markLoopEnd()),
        "sh-pop-point"
      );
      const loopIcon = ns.createBuiltinIconSvg ? ns.createBuiltinIconSvg("loop", document) : null;
      const loopBtn = this.createPopoverButton(
        "Ativar / desativar loop entre A e B",
        loopIcon || "Loop",
        () => this.runApiAction((api) => api.toggleLoop()),
        "sh-pop-loop-toggle"
      );
      const clearBtn = this.createPopoverButton(
        "Limpar pontos A/B",
        "×",
        () => this.runApiAction((api) => api.clearLoop()),
        "sh-pop-clear"
      );

      row.appendChild(startBtn);
      row.appendChild(endBtn);
      row.appendChild(loopBtn);
      row.appendChild(clearBtn);
      pop.appendChild(row);

      const countInRow = document.createElement("label");
      countInRow.className = "sh-pop-check-row";

      const countInCheckbox = document.createElement("input");
      countInCheckbox.type = "checkbox";
      countInCheckbox.addEventListener("change", () => {
        this.runApiAction((api) => api.toggleCountInBetweenLoops());
      });

      const countInText = document.createElement("span");
      countInText.textContent = "Contagem entre loops";

      countInRow.appendChild(countInCheckbox);
      countInRow.appendChild(countInText);
      pop.appendChild(countInRow);

      const statusEl = document.createElement("div");
      statusEl.className = "sh-pop-status";
      pop.appendChild(statusEl);

      this.popoverEls = {
        kind: "loop",
        startBtn,
        endBtn,
        loopBtn,
        clearBtn,
        countInCheckbox,
        statusEl
      };
    }

    renderSpeedPopover() {
      const pop = this.popoverEl;
      if (!pop) {
        return;
      }
      pop.replaceChildren();
      pop.appendChild(this.createPopoverHeader("Velocidade"));

      const stepRow = document.createElement("div");
      stepRow.className = "sh-pop-row";

      const downBtn = this.createPopoverButton(
        "Diminuir velocidade em 5%",
        "−",
        () => this.runApiAction((api) => api.nudgeSpeed(-5)),
        "sh-pop-step"
      );
      const valueBtn = this.createPopoverButton(
        "Velocidade atual — clique para voltar a 100%",
        "100%",
        () => this.runApiAction((api) => api.setSpeed(100)),
        "sh-pop-value"
      );
      const upBtn = this.createPopoverButton(
        "Aumentar velocidade em 5%",
        "+",
        () => this.runApiAction((api) => api.nudgeSpeed(5)),
        "sh-pop-step"
      );

      stepRow.appendChild(downBtn);
      stepRow.appendChild(valueBtn);
      stepRow.appendChild(upBtn);
      pop.appendChild(stepRow);

      const slider = document.createElement("input");
      slider.type = "range";
      slider.className = "sh-pop-slider";
      slider.min = "15";
      slider.max = "200";
      slider.step = "5";
      slider.value = "100";
      slider.setAttribute("aria-label", "Ajustar velocidade");
      slider.addEventListener("input", () => {
        const nextVal = Number(slider.value);
        this.runApiAction((api) => api.setSpeed(nextVal));
      });
      pop.appendChild(slider);

      const presetsRow = document.createElement("div");
      presetsRow.className = "sh-pop-presets";
      const presetValues = [50, 75, 100, 125];
      const presetBtns = presetValues.map((val) => {
        const btn = this.createPopoverButton(
          `Definir velocidade para ${val}%`,
          `${val}%`,
          () => this.runApiAction((api) => api.setSpeed(val)),
          "sh-pop-preset"
        );
        btn.dataset.speed = String(val);
        presetsRow.appendChild(btn);
        return btn;
      });
      pop.appendChild(presetsRow);

      this.popoverEls = {
        kind: "speed",
        downBtn,
        valueBtn,
        upBtn,
        slider,
        presetBtns
      };
    }

    updatePopoverUI() {
      if (!this.popoverOpen || !this.popoverEls || !this.popoverEl?.isConnected) {
        return;
      }

      const api = this.getApi();
      const snapshot = this.apiSnapshot || api?.getSnapshot?.() || null;
      const available = Boolean(snapshot?.available);

      const setActive = (btn, active) => {
        btn.classList.toggle("active", Boolean(active));
        btn.setAttribute("aria-pressed", active ? "true" : "false");
      };

      if (this.popoverEls.kind === "loop") {
        const hasLoop = available && snapshot.loopEnd > snapshot.loopStart;
        const hasStart = available && Boolean(api?.hasLoopStart?.());
        const { startBtn, endBtn, loopBtn, clearBtn, countInCheckbox, statusEl } = this.popoverEls;

        startBtn.disabled = !available;
        endBtn.disabled = !available;
        loopBtn.disabled = !available;
        clearBtn.disabled = !available || !(hasLoop || hasStart);
        countInCheckbox.disabled = !available;

        setActive(startBtn, hasStart);
        setActive(endBtn, hasLoop);
        setActive(loopBtn, hasLoop);
        countInCheckbox.checked = available && Boolean(snapshot.countInBetweenLoops);

        if (!available) {
          statusEl.textContent = "Aguardando player do Songsterr...";
        } else if (hasLoop) {
          statusEl.textContent = `Loop ativo: ${formatMs(snapshot.loopStart)} – ${formatMs(snapshot.loopEnd)}`;
        } else if (hasStart) {
          statusEl.textContent = "Ponto A marcado — marque o ponto B";
        } else {
          statusEl.textContent = "Marque A e B ou ative o loop";
        }
        return;
      }

      if (this.popoverEls.kind === "speed") {
        const speed = available ? Math.round(Number(snapshot.speed) || 100) : 100;
        const { downBtn, valueBtn, upBtn, slider, presetBtns } = this.popoverEls;

        downBtn.disabled = !available;
        valueBtn.disabled = !available;
        upBtn.disabled = !available;
        slider.disabled = !available;

        valueBtn.textContent = available ? `${speed}%` : "—";
        slider.value = String(Math.max(15, Math.min(200, speed)));

        for (const btn of presetBtns) {
          btn.disabled = !available;
          const preset = Number(btn.dataset.speed);
          setActive(btn, available && speed === preset);
        }
      }
    }

    positionPopover() {
      if (!this.popoverEl || !this.popoverAnchorEl?.isConnected) {
        return;
      }

      const anchorRect = this.popoverAnchorEl.getBoundingClientRect();
      const popRect = this.popoverEl.getBoundingClientRect();
      const vw = window.innerWidth || document.documentElement.clientWidth || 1280;
      const vh = window.innerHeight || document.documentElement.clientHeight || 720;
      const gap = 10;
      const margin = 10;

      let left = anchorRect.left + anchorRect.width / 2 - popRect.width / 2;
      let top;

      const fitsAbove = anchorRect.top - popRect.height - gap >= margin;
      const fitsBelow = anchorRect.bottom + popRect.height + gap <= vh - margin;

      if (fitsAbove && (anchorRect.top > vh / 2 || !fitsBelow)) {
        top = anchorRect.top - popRect.height - gap;
      } else if (fitsBelow) {
        top = anchorRect.bottom + gap;
      } else {
        // Painel lateral estreito: posiciona ao lado do botão
        top = anchorRect.top + anchorRect.height / 2 - popRect.height / 2;
        if (anchorRect.left + anchorRect.width / 2 >= vw / 2) {
          left = anchorRect.left - popRect.width - gap;
        } else {
          left = anchorRect.right + gap;
        }
      }

      left = Math.max(margin, Math.min(vw - popRect.width - margin, left));
      top = Math.max(margin, Math.min(vh - popRect.height - margin, top));

      this.popoverEl.style.left = `${Math.round(left)}px`;
      this.popoverEl.style.top = `${Math.round(top)}px`;
    }

    scheduleNativeSync() {
      if (this.syncRaf !== null) {
        return;
      }
      this.syncRaf = window.requestAnimationFrame(() => {
        this.syncRaf = null;
        if (!this.nativePanel || !this.nativePanel.isConnected) {
          return;
        }
        this.refreshExtraction(true);
        this.theme = sampleNativeTheme(this.nativePanel, this.controls);
        if (this.popoverEl) {
          this.applyThemeVariables(this.popoverEl);
        }
        this.applyBindings();
      });
    }

    startObservingNativePanel() {
      if (this.nativeObserver) {
        this.nativeObserver.disconnect();
      }
      if (!this.nativePanel) {
        return;
      }
      this.nativeObserver = new MutationObserver((mutations) => {
        const onlyOwnAttrs = mutations.every(
          (m) => m.type === "attributes" && m.attributeName?.startsWith("data-sh-")
        );
        if (onlyOwnAttrs) {
          return;
        }
        this.scheduleNativeSync();
      });
      this.nativeObserver.observe(this.nativePanel, {
        attributes: true,
        childList: true,
        subtree: true,
        characterData: true
      });
    }

    destroy() {
      this.removeInterceptors();
      if (this.apiUnsubscribe) {
        this.apiUnsubscribe();
        this.apiUnsubscribe = null;
      }
      if (this.syncRaf !== null) {
        window.cancelAnimationFrame(this.syncRaf);
        this.syncRaf = null;
      }
      if (this.nativeObserver) {
        this.nativeObserver.disconnect();
        this.nativeObserver = null;
      }
      if (this.toastTimer !== null) {
        window.clearTimeout(this.toastTimer);
        this.toastTimer = null;
      }
      if (this.downloadFeedbackTimer !== null) {
        window.clearTimeout(this.downloadFeedbackTimer);
        this.downloadFeedbackTimer = null;
      }
      if (this.toastEl) {
        this.toastEl.remove();
        this.toastEl = null;
      }
      this.closePopover();

      for (const el of this.replacedMap.keys()) {
        clearReplacedAttributes(el);
      }
      this.replacedMap.clear();
      this.nativePanel = null;
      this.controls = [];
      this.lastSignature = "";
    }
  }

  ns.PanelController = PanelController;
  ns.sampleNativeTheme = sampleNativeTheme;
})();
