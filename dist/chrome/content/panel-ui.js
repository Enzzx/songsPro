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

  const LOCK_ICON_HINT_RE =
    /(?:^|\s)(?:un)?lock(?:ed)?(?:\s|$)|padlock|cadeado|lacre|(?:^|\s)(?:plus|premium|pro)(?:\s+(?:icon|badge|lock|tag|feature|only|plan))?(?:\s|$)/i;

  const LOCK_ICON_HINT_ATTRS = [
    "class",
    "id",
    "aria-label",
    "title",
    "data-icon",
    "data-testid",
    "data-cy",
    "data-tooltip",
    "data-tooltip-content",
    "data-name",
    "data-state",
    "href",
    "xlink:href",
    "src"
  ];

  const CONTROL_SCOPE_INTERACTIVE_SELECTOR =
    'button, [role="button"], [role="switch"], [role="checkbox"], input, select, textarea, a[href]';

  const lockHiddenByControl = new WeakMap();

  function humanizeLockHint(value) {
    return String(value || "")
      .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
      .replace(/[_-]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function elementHasLockHint(el) {
    if (!el || el.nodeType !== 1) {
      return false;
    }
    for (const attr of LOCK_ICON_HINT_ATTRS) {
      const raw = el.getAttribute?.(attr);
      if (raw && LOCK_ICON_HINT_RE.test(humanizeLockHint(raw))) {
        return true;
      }
    }
    if (!el.children?.length) {
      const text = (el.textContent || "").trim();
      if (text && text.length <= 24) {
        if (/[\u{1F512}\u{1F510}]/u.test(text)) {
          return true;
        }
        if (LOCK_ICON_HINT_RE.test(humanizeLockHint(text))) {
          return true;
        }
      }
    }
    return false;
  }

  function isLockBadgeAscendable(node, scope) {
    if (!node || node === scope || node.nodeType !== 1) {
      return false;
    }
    if (
      node.matches?.(
        'button, [role="button"], [role="switch"], [role="checkbox"], input, select, textarea, a[href], [data-sh-injected]'
      )
    ) {
      return false;
    }
    if (node.closest?.(EXTENSION_UI_SELECTOR)) {
      return false;
    }
    if (node.querySelector?.(CONTROL_SCOPE_INTERACTIVE_SELECTOR)) {
      return false;
    }
    if (node.childElementCount !== 1) {
      return false;
    }
    const text = (node.textContent || "").trim();
    return text.length <= 24;
  }

  function getReplacedControlScope(el) {
    if (!el) {
      return null;
    }
    let scope = el;
    let current = el.parentElement;
    let depth = 0;
    while (
      current &&
      depth < 3 &&
      current !== document.body &&
      current !== document.documentElement
    ) {
      const interactives = current.querySelectorAll?.(CONTROL_SCOPE_INTERACTIVE_SELECTOR) || [];
      if (interactives.length > 1) {
        break;
      }
      let hasOtherReplaced = false;
      for (const node of current.querySelectorAll?.("[data-sh-replaced]") || []) {
        if (node !== el) {
          hasOtherReplaced = true;
          break;
        }
      }
      if (hasOtherReplaced) {
        break;
      }
      scope = current;
      current = current.parentElement;
      depth += 1;
    }
    return scope;
  }

  function collectLockBadgeNodes(scope, controlEl) {
    const found = new Set();
    if (!scope || !scope.querySelectorAll) {
      return found;
    }
    for (const node of scope.querySelectorAll("*")) {
      if (node === controlEl || node.closest?.(EXTENSION_UI_SELECTOR)) {
        continue;
      }
      if (!elementHasLockHint(node)) {
        continue;
      }
      let hideNode = node;
      const tag = node.tagName?.toLowerCase();
      if (tag === "use" || tag === "path") {
        const svg = node.closest?.("svg");
        if (svg && scope.contains(svg)) {
          hideNode = svg;
        }
      }
      let current = hideNode;
      let steps = 0;
      while (
        steps < 2 &&
        current.parentElement &&
        current.parentElement !== scope &&
        isLockBadgeAscendable(current.parentElement, scope)
      ) {
        current = current.parentElement;
        steps += 1;
      }
      found.add(current);
    }
    return found;
  }

  function applyLockIconSuppression(el) {
    if (!el || !el.isConnected) {
      return;
    }
    const previous = lockHiddenByControl.get(el) || { hidden: new Set(), pseudo: new Set() };
    const scope = getReplacedControlScope(el) || el;
    const nextHidden = new Set();
    for (const node of collectLockBadgeNodes(scope, el)) {
      setAttrIfChanged(node, "data-sh-lock-hidden", "true");
      nextHidden.add(node);
    }
    for (const oldNode of previous.hidden) {
      if (!nextHidden.has(oldNode)) {
        setAttrIfChanged(oldNode, "data-sh-lock-hidden", null);
      }
    }

    const nextPseudo = new Set();
    for (const candidate of scope === el ? [el] : [el, scope]) {
      if (elementHasLockHint(candidate)) {
        setAttrIfChanged(candidate, "data-sh-lock-pseudo-hidden", "true");
        nextPseudo.add(candidate);
      }
    }
    for (const oldNode of previous.pseudo) {
      if (!nextPseudo.has(oldNode)) {
        setAttrIfChanged(oldNode, "data-sh-lock-pseudo-hidden", null);
      }
    }

    lockHiddenByControl.set(el, { hidden: nextHidden, pseudo: nextPseudo });
  }

  function restoreLockIconSuppression(el) {
    if (!el) {
      return;
    }
    const record = lockHiddenByControl.get(el);
    if (!record) {
      return;
    }
    for (const node of record.hidden) {
      setAttrIfChanged(node, "data-sh-lock-hidden", null);
    }
    for (const node of record.pseudo) {
      setAttrIfChanged(node, "data-sh-lock-pseudo-hidden", null);
    }
    lockHiddenByControl.delete(el);
  }

  function clearReplacedAttributes(el) {
    if (!el) {
      return;
    }
    restoreLockIconSuppression(el);
    setAttrIfChanged(el, "data-sh-replaced", null);
    setAttrIfChanged(el, "data-sh-part-id", null);
    setAttrIfChanged(el, "data-sh-active", null);
    setAttrIfChanged(el, "data-sh-popover-open", null);
    setAttrIfChanged(el, "data-sh-loop-partial", null);
    setAttrIfChanged(el, "data-sh-busy", null);
    setAttrIfChanged(el, "data-sh-download-ok", null);
    setAttrIfChanged(el, "data-sh-download-error", null);
    restoreNativeButtonAttributes(el);
  }

  const EXTENSION_UI_SELECTOR =
    "#sh-control-popover, #sh-export-toast, #sh-structure-sidebar, #sh-structure-btn, [data-sh-injected], .sh-picker-ui";

  const MIXER_SOLO_RE =
    /\b(unsolo|solo(?:\s+(?:track|part|faixa))?|solad[oa]|ouvir(?:\s+(?:apenas|s[óo]|esta\s+faixa|faixa|track|parte))?|escutar(?:\s+(?:apenas|s[óo]|esta\s+faixa|faixa|track|parte))?|somente\s+(?:esta\s+)?faixa|listen(?:\s+(?:only|to\s+(?:this\s+)?(?:track|part)))?|headphones?|isolate|isolad[oa]|control-solo|c-solo)\b/i;

  const MIXER_MUTE_RE =
    /\b(unmute[ds]?|mute[ds]?|mutar(?:\s+(?:faixa|track|parte))?|silenciar(?:\s+(?:faixa|track|parte))?|silenciad[oa]|desativar\s+(?:som|[áa]udio|audio|faixa)|sem\s+som|mudo|volume[-_]?off|sound[-_]?off|speaker[-_]?off|audio[-_]?off|control-mute|c-mute)\b/i;

  const CURRENT_TRACK_ONLY_RE = /\b(current\s+(?:track|part)|faixa\s+atual)\b/i;

  const STRONG_MIXER_CONTEXT_SELECTOR = [
    '[role="dialog"]',
    '[role="alertdialog"]',
    '[role="menu"]',
    '[role="listbox"]',
    '[aria-modal="true"]',
    '[id*="mixer" i]',
    '[id*="tracks" i]',
    '[id*="track-panel" i]',
    '[data-testid*="mixer" i]',
    '[data-testid*="tracks" i]'
  ].join(", ");

  const MIXER_INTERACTIVE_SELECTOR = [
    "button",
    '[role="button"]',
    '[role="switch"]',
    '[role="checkbox"]',
    'input[type="checkbox"]',
    '[tabindex]:not([tabindex="-1"])'
  ].join(", ");

  const MIXER_BUTTON_QUERY_SELECTOR = [
    "button",
    '[role="button"]',
    '[role="switch"]',
    '[role="checkbox"]',
    'input[type="checkbox"]',
    '[tabindex]:not([tabindex="-1"])',
    '[aria-label*="solo" i]',
    '[aria-label*="mute" i]',
    '[aria-label*="silenc" i]',
    '[title*="solo" i]',
    '[title*="mute" i]',
    '[data-tooltip*="solo" i]',
    '[data-tooltip*="mute" i]',
    '[data-tooltip-content*="solo" i]',
    '[data-tooltip-content*="mute" i]',
    '[data-testid*="solo" i]',
    '[data-testid*="mute" i]'
  ].join(", ");

  function isStrongMixerContext(el) {
    const node = el?.nodeType === 1 ? el : el?.parentElement;
    return Boolean(node?.closest?.(STRONG_MIXER_CONTEXT_SELECTOR));
  }

  function looksLikeMixerButtonElement(el) {
    if (!el || el.nodeType !== 1) {
      return false;
    }
    if (el.matches?.(MIXER_INTERACTIVE_SELECTOR)) {
      return true;
    }
    try {
      const style = window.getComputedStyle(el);
      if (style.cursor === "pointer") {
        const rect = el.getBoundingClientRect?.();
        if (!rect || (rect.width > 0 && rect.height > 0 && rect.width <= 220 && rect.height <= 96)) {
          return true;
        }
      }
    } catch {
      // ignore
    }
    return false;
  }

  function getMixerButtonHint(el) {
    const parts = [];
    const push = (value) => {
      const text = typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
      if (text) {
        parts.push(text);
      }
    };

    push(getHintIncludingOriginalAttrs(el));
    if (!el || el.nodeType !== 1) {
      return parts.join(" | ");
    }
    for (const attr of [
      "data-action",
      "data-testid",
      "data-cy",
      "data-tooltip",
      "data-tooltip-content",
      "data-icon",
      "aria-description"
    ]) {
      push(el.getAttribute?.(attr));
    }

    // Elementos internos (ícones wrappers, spans visuais) podem carregar o rótulo.
    let count = 0;
    for (const child of el.querySelectorAll?.("[aria-label], [title], [data-tooltip], [data-tooltip-content], [data-icon]") || []) {
      if (count >= 8) {
        break;
      }
      count += 1;
      for (const attr of ["aria-label", "title", "data-tooltip", "data-tooltip-content", "data-icon"]) {
        push(child.getAttribute?.(attr));
      }
    }

    // Checkbox/label do mixer podem estar envolvidos por <label> ou ter texto associado.
    const labelEl = el.closest?.("label") || (el.labels && el.labels[0]) || null;
    if (labelEl && labelEl !== el) {
      const labelText = labelEl.textContent || "";
      if (labelText.length <= 80) {
        push(labelText);
      }
    }

    return parts.join(" | ");
  }

  function getMixerShortText(btn) {
    if (!btn) {
      return "";
    }
    let text = (btn.textContent || "").replace(/\s+/g, " ").trim().toLowerCase();
    if (!text && btn.labels && btn.labels[0]) {
      text = (btn.labels[0].textContent || "").replace(/\s+/g, " ").trim().toLowerCase();
    }
    return text.length <= 24 ? text : "";
  }

  function getHintIncludingOriginalAttrs(el) {
    const parts = [];
    const baseHint = ns.getControlHintText ? ns.getControlHintText(el) : "";
    if (baseHint) {
      parts.push(baseHint);
    }
    const record = nativeAttributeSnapshots.get(el);
    if (record?.attrs) {
      for (const attr of ["aria-label", "title", "data-tooltip", "data-tooltip-content"]) {
        const orig = record.attrs.get(attr)?.original;
        if (orig) {
          parts.push(orig);
        }
      }
    }
    return parts.join(" | ");
  }

  function classifyMixerTrackButton(btn) {
    if (!btn || btn.nodeType !== 1) {
      return null;
    }
    const replacedTag = btn.getAttribute?.("data-sh-replaced");
    if (replacedTag === "mixer-solo") {
      return "solo";
    }
    if (replacedTag === "mixer-mute") {
      return "mute";
    }
    const insideMixerContext = isStrongMixerContext(btn);
    if (replacedTag && !insideMixerContext) {
      return null;
    }

    const hint = getMixerButtonHint(btn);
    if (!insideMixerContext && CURRENT_TRACK_ONLY_RE.test(hint)) {
      return null;
    }
    const soloHint = MIXER_SOLO_RE.test(hint);
    const muteHint = MIXER_MUTE_RE.test(hint);
    if (soloHint && !muteHint) {
      return "solo";
    }
    if (muteHint && !soloHint) {
      return "mute";
    }

    // Fallback para botões compactos "S" / "M" lado a lado dentro de cada faixa.
    const shortText = getMixerShortText(btn);
    if (shortText === "s" || shortText === "m") {
      const wantOpposite = shortText === "s" ? "m" : "s";
      const wantOppositeRe = shortText === "s" ? MIXER_MUTE_RE : MIXER_SOLO_RE;
      let cur = btn.parentElement;
      for (let depth = 0; depth < 4 && cur && cur !== document.body; depth += 1) {
        const siblings = cur.querySelectorAll?.(MIXER_INTERACTIVE_SELECTOR) || [];
        if (siblings.length >= 2 && siblings.length <= 8) {
          const hasOpposite = Array.from(siblings).some((other) => {
            if (other === btn) {
              return false;
            }
            const oText = getMixerShortText(other);
            if (oText === wantOpposite) {
              return true;
            }
            return wantOppositeRe.test(getMixerButtonHint(other));
          });
          if (hasOpposite) {
            return shortText === "s" ? "solo" : "mute";
          }
        }
        cur = cur.parentElement;
      }
    }

    return null;
  }

  function extractPartIdFromDom(el) {
    if (!el || el.nodeType !== 1) {
      return null;
    }
    for (const attr of [
      "data-part-id",
      "data-track-id",
      "data-part",
      "data-partid",
      "data-track",
      "data-track-part-id"
    ]) {
      const raw = el.getAttribute?.(attr);
      if (raw !== null && raw !== undefined && raw !== "") {
        const num = Number(raw);
        if (Number.isFinite(num)) {
          return num;
        }
      }
    }
    if (el.id) {
      const m = el.id.match(/(?:track|part|mixer)[^0-9]{0,16}(\d+)\b/i) || el.id.match(/(\d+)[^0-9]*(?:track|part)\b/i);
      if (m) {
        const num = Number(m[1]);
        if (Number.isFinite(num)) {
          return num;
        }
      }
    }
    const link = el.querySelector?.('a[href*="part="], a[href*="-p"]');
    if (link) {
      const href = link.getAttribute?.("href") || "";
      const m = href.match(/[?&]part=(\d+)|-p(\d+)\b/);
      if (m) {
        const num = Number(m[1] || m[2]);
        if (Number.isFinite(num)) {
          return num;
        }
      }
    }
    return null;
  }

  function normalizeTrackName(value) {
    return String(value || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function getMixerTrackCatalog(snapshot) {
    const catalog = [];
    const seen = new Set();
    const pushTrack = (raw, fallbackId = null) => {
      const rawId = raw && typeof raw === "object" ? raw.partId ?? raw.trackId ?? raw.id : raw;
      const pid = Number(rawId ?? fallbackId);
      if (!Number.isFinite(pid) || seen.has(pid)) {
        return;
      }
      seen.add(pid);
      catalog.push({
        partId: pid,
        name: String(raw?.name || ""),
        instrument: String(raw?.instrument || "")
      });
    };

    const tracksList = Array.isArray(snapshot?.tracksList) ? snapshot.tracksList : [];
    for (const track of tracksList) {
      pushTrack(track);
    }

    const mixerTrackTypes = snapshot?.mixerTrackTypes;
    if (mixerTrackTypes && typeof mixerTrackTypes === "object") {
      for (const key of Object.keys(mixerTrackTypes)) {
        pushTrack({ partId: Number(key), name: "", instrument: "" });
      }
    }
    return catalog;
  }

  function rowMatchesAnyTrackName(rowText, tracksList) {
    const normRow = normalizeTrackName(rowText);
    if (!normRow || !Array.isArray(tracksList) || tracksList.length === 0) {
      return false;
    }
    return tracksList.some((t) => {
      const name = normalizeTrackName(t?.name);
      const instr = normalizeTrackName(t?.instrument);
      return (name && normRow.includes(name)) || (instr && normRow.includes(instr));
    });
  }

  function countMixerCandidatesIn(el, candidateSet) {
    if (!el || el.nodeType !== 1) {
      return 0;
    }
    let count = 0;
    if (candidateSet.has(el)) {
      count += 1;
    }
    for (const node of el.querySelectorAll?.(MIXER_INTERACTIVE_SELECTOR) || []) {
      if (candidateSet.has(node)) {
        count += 1;
      }
    }
    return count;
  }

  function getDirectChildContaining(parentEl, targetEl) {
    let cur = targetEl;
    while (cur && cur.parentElement && cur.parentElement !== parentEl) {
      cur = cur.parentElement;
    }
    return cur && cur.parentElement === parentEl ? cur : null;
  }

  function isRepeatingMixerRowChild(childEl, candidateSet, tracksList) {
    if (!childEl || childEl.nodeType !== 1 || candidateSet.has(childEl)) {
      return false;
    }
    if (extractPartIdFromDom(childEl) !== null) {
      return true;
    }
    const cCount = countMixerCandidatesIn(childEl, candidateSet);
    if (cCount <= 0 || cCount > 4) {
      return false;
    }
    if (cCount >= 2) {
      return true;
    }
    return rowMatchesAnyTrackName(childEl.textContent, tracksList);
  }

  function findMixerTrackRow(btn, candidateSet, tracksList) {
    let cur = btn.parentElement;
    let depth = 0;
    let fallback = null;

    while (
      cur &&
      cur.nodeType === 1 &&
      cur !== document.body &&
      cur !== document.documentElement &&
      cur.id !== "root" &&
      cur.id !== "app" &&
      cur.id !== "apptab" &&
      cur.id !== "tablature" &&
      depth < 10
    ) {
      const directChild = getDirectChildContaining(cur, btn);
      const candCount = countMixerCandidatesIn(cur, candidateSet);
      if (candCount > 8) {
        break;
      }

      // Se este nó contém várias linhas (cada filho com seu próprio Solo/Mute),
      // a linha correta é o filho direto que contém o botão clicado.
      let rowLikeChildren = 0;
      for (const child of Array.from(cur.children || [])) {
        if (isRepeatingMixerRowChild(child, candidateSet, tracksList)) {
          rowLikeChildren += 1;
        }
      }
      if (rowLikeChildren >= 2) {
        if (
          directChild &&
          directChild !== cur &&
          !candidateSet.has(directChild) &&
          countMixerCandidatesIn(directChild, candidateSet) > 0
        ) {
          return directChild;
        }
        return fallback || (directChild && !candidateSet.has(directChild) ? directChild : null);
      }

      if (extractPartIdFromDom(cur) !== null) {
        return cur;
      }
      if (rowMatchesAnyTrackName(cur.textContent, tracksList)) {
        return cur;
      }

      // Container de uma única linha (ex.: lista/diálogo com apenas 1 faixa).
      if (
        directChild &&
        directChild !== cur &&
        !candidateSet.has(directChild) &&
        candCount >= 2 &&
        countMixerCandidatesIn(directChild, candidateSet) === candCount &&
        isStrongMixerContext(cur) &&
        (extractPartIdFromDom(directChild) !== null ||
          rowMatchesAnyTrackName(directChild.textContent, tracksList) ||
          countMixerCandidatesIn(directChild, candidateSet) >= 2)
      ) {
        if (!cur.matches?.(MIXER_INTERACTIVE_SELECTOR)) {
          return directChild;
        }
      }

      fallback = cur;
      cur = cur.parentElement;
      depth += 1;
    }

    return fallback;
  }

  function resolveMixerRowsPartIds(rows, tracksList, api) {
    const trackList = Array.isArray(tracksList) ? tracksList : [];
    const validIds = new Set(
      trackList.map((t) => Number(t?.partId)).filter((n) => Number.isFinite(n))
    );
    const isValidId = (id) =>
      id !== null &&
      id !== undefined &&
      Number.isFinite(Number(id)) &&
      (validIds.size === 0 || validIds.has(Number(id)));

    const usedIds = new Set();

    // Passo 1: sondagem Preact/React + atributos DOM
    for (const row of rows) {
      let partId = null;
      const buttonEls = (row.buttons || []).map((b) => b.el).filter(Boolean);
      const probeEls = [...buttonEls, row.rowEl].filter(Boolean);
      if (typeof api?.probeTrackPartId === "function") {
        for (const probeEl of probeEls) {
          const probed = api.probeTrackPartId(probeEl);
          if (isValidId(probed) && !usedIds.has(Number(probed))) {
            partId = Number(probed);
            break;
          }
        }
      }
      if (partId === null) {
        for (const domEl of [row.rowEl, ...buttonEls]) {
          const domId = extractPartIdFromDom(domEl);
          if (isValidId(domId) && !usedIds.has(Number(domId))) {
            partId = Number(domId);
            break;
          }
        }
      }
      if (partId !== null) {
        row.partId = partId;
        usedIds.add(partId);
      }
    }

    // Passo 2a: correspondência por texto (nome/instrumento da faixa)
    for (const row of rows) {
      if (row.partId !== null && row.partId !== undefined) {
        continue;
      }
      const normRow = normalizeTrackName(
        `${row.rowEl?.textContent || ""} ${(row.buttons || [])
          .map((b) => (b.el?.textContent || "") + " " + (b.el?.getAttribute?.("aria-label") || "") + " " + (b.el?.getAttribute?.("title") || ""))
          .join(" ")}`
      );
      if (!normRow) {
        continue;
      }
      let bestTrack = null;
      let bestScore = 0;
      for (const t of trackList) {
        const pid = Number(t?.partId);
        if (!Number.isFinite(pid) || usedIds.has(pid)) {
          continue;
        }
        const tName = normalizeTrackName(t?.name);
        const tInstr = normalizeTrackName(t?.instrument);
        let score = 0;
        if (tName && normRow.includes(tName)) {
          score = Math.max(score, tName.length + 100);
        }
        if (tInstr && normRow.includes(tInstr)) {
          score = Math.max(score, tInstr.length);
        }
        if (score > bestScore) {
          bestScore = score;
          bestTrack = t;
        }
      }
      if (bestTrack) {
        const pid = Number(bestTrack.partId);
        row.partId = pid;
        usedIds.add(pid);
      }
    }

    // Passo 2b: fallback posicional para qualquer linha ainda sem partId
    for (let i = 0; i < rows.length; i += 1) {
      if (rows[i].partId !== null && rows[i].partId !== undefined) {
        continue;
      }
      const sameIdxPid = Number(trackList[i]?.partId);
      if (Number.isFinite(sameIdxPid) && !usedIds.has(sameIdxPid)) {
        rows[i].partId = sameIdxPid;
        usedIds.add(sameIdxPid);
        continue;
      }
      const nextUnused = trackList.find((t) => {
        const pid = Number(t?.partId);
        return Number.isFinite(pid) && !usedIds.has(pid);
      });
      if (nextUnused) {
        const pid = Number(nextUnused.partId);
        rows[i].partId = pid;
        usedIds.add(pid);
      }
    }

    const trackById = new Map();
    for (const t of trackList) {
      const pid = Number(t?.partId);
      if (Number.isFinite(pid)) {
        trackById.set(pid, t);
      }
    }
    for (const row of rows) {
      const meta =
        row.partId !== null && row.partId !== undefined ? trackById.get(row.partId) : null;
      row.trackName = meta?.name || meta?.instrument || "";
    }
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
      this.mixerButtonsMap = new Map();
      this.mixerObserver = null;
      this.mixerSyncRaf = null;
      this.isApplyingMixerChanges = false;
      this.lastTracksSignature = "";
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
      this.structureBtnEl = null;
      this.structureWrapEl = null;
      this.structureSidebar =
        typeof ns.StructureSidebar === "function"
          ? new ns.StructureSidebar({
              getApi: () => this.getApi(),
              onVisibilityChange: () => {
                this.syncStructureButtonState();
              }
            })
          : null;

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
      this.theme = this.samplePanelTheme();
      this.structureSidebar?.setTheme(this.theme);
      this.ensureApiSubscription();
      this.applyBindings();
      this.ensureStructureButton();
      this.installInterceptors();
      this.startObservingMixer();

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
      if (
        this.mixerButtonsMap.size > 0 ||
        this.controls.some((c) => c.catalogKey === "tracks" || c.catalogKey === "mixer")
      ) {
        summaries.push({
          key: "trackMixer",
          label: "Mixer de faixas (Solo / Silenciar)",
          nativeLabel: "Mixer de faixas",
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
      this.lastTracksSignature = this.getMixerSnapshotSignature(this.apiSnapshot);
      this.apiUnsubscribe = api.subscribe((snapshot) => {
        this.apiSnapshot = snapshot;
        this.syncReplacedButtonStates();
        const tracksSig = this.getMixerSnapshotSignature(snapshot);
        if (tracksSig !== this.lastTracksSignature) {
          this.lastTracksSignature = tracksSig;
          this.syncMixerButtons();
        } else {
          this.syncMixerButtonStates();
        }
        this.updatePopoverUI();
        this.structureSidebar?.handleSnapshot(snapshot);
      });
    }

    getMixerSnapshotSignature(snapshot) {
      return JSON.stringify({
        tracks: snapshot?.tracksList || [],
        keys: Object.keys(snapshot?.mixerTrackTypes || {}),
        currentPartId: snapshot?.currentPartId ?? null
      });
    }

    applyBindings() {
      this.syncMixerButtons();

      const disabledMap = this.settings?.disabledOverrides || {};
      const nextMap = new Map();

      for (const ctrl of this.controls) {
        if (!ctrl.catalogKey || !OVERRIDE_DEFS[ctrl.catalogKey]) {
          continue;
        }
        if (disabledMap[ctrl.catalogKey]) {
          continue;
        }
        if (this.mixerButtonsMap.has(ctrl.nativeEl)) {
          continue;
        }
        if (ctrl.nativeEl?.isConnected) {
          nextMap.set(ctrl.nativeEl, ctrl);
        }
      }

      for (const prevEl of this.replacedMap.keys()) {
        if (!nextMap.has(prevEl) && !this.mixerButtonsMap.has(prevEl)) {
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
      this.ensureStructureButton();
    }

    samplePanelTheme() {
      if (!this.nativePanel?.isConnected) {
        return this.theme;
      }
      const primaryKeys = new Set(["play", "loop", "metronome", "countin", "speed"]);
      const sampleCtrls = this.controls.filter(
        (ctrl) => primaryKeys.has(ctrl.catalogKey) && this.isVisibleControlEl(ctrl.nativeEl)
      );
      return sampleNativeTheme(
        this.nativePanel,
        sampleCtrls.length > 0 ? sampleCtrls : this.controls
      );
    }

    isVisibleControlEl(el) {
      if (!el || !el.isConnected) {
        return false;
      }
      const style = window.getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") {
        return false;
      }
      const rect = el.getBoundingClientRect();
      return rect.width >= 12 && rect.height >= 12;
    }

    pickReferenceNativeButton() {
      const PRIMARY_KEYS = ["countin", "metronome", "loop", "speed", "play"];
      const CORE_PREFERENCE = [
        "countin",
        "metronome",
        "loop",
        "speed",
        "play",
        "solo",
        "mute",
        "restart"
      ];
      const primarySet = new Set(PRIMARY_KEYS);
      const coreSet = new Set(CORE_PREFERENCE);

      const visibleCtrls = this.controls.filter((ctrl) => this.isVisibleControlEl(ctrl.nativeEl));
      if (visibleCtrls.length === 0) {
        return null;
      }

      // Prefer the last visible primary control (countin/metronome/loop/speed/play) in DOM order
      const visiblePrimary = visibleCtrls.filter((ctrl) => primarySet.has(ctrl.catalogKey));
      if (visiblePrimary.length > 0) {
        // Check if multiple primary controls share a container; pick the last one in that group
        const primaryEls = new Set(visiblePrimary.map((c) => c.nativeEl));
        let bestGroup = null;
        let bestCount = 0;

        for (const ctrl of visiblePrimary) {
          let cur = ctrl.nativeEl.parentElement;
          while (cur && cur !== this.nativePanel && this.nativePanel?.contains(cur)) {
            const count = Array.from(primaryEls).filter((el) => cur.contains(el)).length;
            if (count >= 2 && (count > bestCount || (count === bestCount && bestGroup?.contains(cur)))) {
              bestGroup = cur;
              bestCount = count;
              break;
            }
            cur = cur.parentElement;
          }
        }

        if (bestGroup) {
          const inGroup = visiblePrimary.filter((ctrl) => bestGroup.contains(ctrl.nativeEl));
          if (inGroup.length > 0) {
            return inGroup[inGroup.length - 1].nativeEl;
          }
        }
        return visiblePrimary[visiblePrimary.length - 1].nativeEl;
      }

      // Fallback: any visible core control by preference
      for (const key of CORE_PREFERENCE) {
        const found = visibleCtrls.find((ctrl) => ctrl.catalogKey === key && coreSet.has(ctrl.catalogKey));
        if (found) {
          return found.nativeEl;
        }
      }

      // Last resort: last visible control
      return visibleCtrls[visibleCtrls.length - 1].nativeEl;
    }

    resolveStructureInsertionPoint(refEl) {
      if (!this.nativePanel || !this.nativePanel.isConnected) {
        return null;
      }
      if (!refEl || !this.nativePanel.contains(refEl)) {
        return { parent: this.nativePanel, anchorChild: null, useWrapper: false };
      }

      const CORE_KEYS = new Set([
        "countin",
        "metronome",
        "loop",
        "speed",
        "play",
        "solo",
        "mute",
        "restart"
      ]);
      const visibleCtrls = this.controls.filter((ctrl) => this.isVisibleControlEl(ctrl.nativeEl));
      const visibleCoreCtrls = visibleCtrls.filter((ctrl) => CORE_KEYS.has(ctrl.catalogKey));

      // Walk up from refEl while inside nativePanel to find the first ancestor
      // that contains at least 2 visible controls (preferring 2+ core controls).
      let firstTwoVisible = null;
      let firstTwoCore = null;
      let prev = refEl;
      let cur = refEl.parentElement;

      while (cur && this.nativePanel.contains(cur)) {
        const visibleCount = visibleCtrls.filter((ctrl) => cur.contains(ctrl.nativeEl)).length;
        const coreCount = visibleCoreCtrls.filter((ctrl) => cur.contains(ctrl.nativeEl)).length;

        if (!firstTwoVisible && visibleCount >= 2) {
          firstTwoVisible = { parent: cur, anchorChild: prev };
        }
        if (!firstTwoCore && coreCount >= 2) {
          firstTwoCore = { parent: cur, anchorChild: prev };
          break;
        }
        if (cur === this.nativePanel) {
          break;
        }
        prev = cur;
        cur = cur.parentElement;
      }

      const chosen = firstTwoCore || firstTwoVisible || { parent: this.nativePanel, anchorChild: null };
      if (!chosen.anchorChild) {
        // Compute direct child of chosen.parent that equals or contains refEl
        let direct = refEl;
        while (direct && direct.parentElement && direct.parentElement !== chosen.parent) {
          direct = direct.parentElement;
        }
        if (direct && direct.parentElement === chosen.parent) {
          chosen.anchorChild = direct;
        }
      }

      const useWrapper = Boolean(chosen.anchorChild && chosen.anchorChild !== refEl);
      return {
        parent: chosen.parent,
        anchorChild: chosen.anchorChild,
        useWrapper
      };
    }

    syncStructureButtonThemeAndSize(refEl) {
      const btn = this.structureBtnEl;
      if (!btn || !btn.isConnected) {
        return;
      }
      if (this.theme) {
        btn.setAttribute("data-theme", this.theme.theme);
        btn.style.setProperty("--sh-text", this.theme.text);
        btn.style.setProperty("--sh-btn-radius", this.theme.btnRadius);
      }

      if (refEl && refEl.isConnected) {
        const refRect = refEl.getBoundingClientRect();
        const refStyle = window.getComputedStyle(refEl);
        const w = Math.round(refRect.width || parseFloat(refStyle.width) || 36);
        const h = Math.round(refRect.height || parseFloat(refStyle.height) || 36);
        const clampedW = Math.max(30, Math.min(56, w));
        const clampedH = Math.max(30, Math.min(56, h));
        btn.style.width = `${clampedW}px`;
        btn.style.height = `${clampedH}px`;
        if (refStyle.borderRadius && refStyle.borderRadius !== "0px") {
          btn.style.borderRadius = refStyle.borderRadius;
        }
      } else {
        btn.style.width = "36px";
        btn.style.height = "36px";
      }
    }

    syncStructureButtonState() {
      const btn = this.structureBtnEl;
      if (!btn || !btn.isConnected) {
        return;
      }
      const open = Boolean(this.structureSidebar?.isOpen?.());
      btn.setAttribute("aria-expanded", open ? "true" : "false");
      setAttrIfChanged(btn, "data-sh-sidebar-open", open ? "true" : null);
    }

    ensureStructureButton() {
      if (!this.nativePanel || !this.nativePanel.isConnected || !this.structureSidebar) {
        return;
      }
      const refEl = this.pickReferenceNativeButton();
      const target = this.resolveStructureInsertionPoint(refEl);
      if (!target || !target.parent) {
        return;
      }

      const mountNode = this.structureWrapEl || this.structureBtnEl;
      const alreadyCorrectParent = Boolean(
        mountNode && mountNode.isConnected && mountNode.parentElement === target.parent
      );
      const alreadyCorrectSibling = Boolean(
        alreadyCorrectParent &&
          (!target.anchorChild || mountNode.previousElementSibling === target.anchorChild)
      );
      const alreadyCorrectWrapper = Boolean(
        target.useWrapper ? this.structureWrapEl === mountNode : !this.structureWrapEl
      );

      if (alreadyCorrectParent && alreadyCorrectSibling && alreadyCorrectWrapper) {
        this.syncStructureButtonThemeAndSize(refEl);
        this.syncStructureButtonState();
        if (this.structureSidebar.isOpen()) {
          this.structureSidebar.setTheme(this.theme);
          this.structureSidebar.updatePosition(this.nativePanel);
        }
        return;
      }

      // Remove existing button/wrapper cleanly before reinserting/repositioning
      if (this.structureWrapEl) {
        this.structureWrapEl.remove();
        this.structureWrapEl = null;
      }
      if (this.structureBtnEl) {
        this.structureBtnEl.remove();
        this.structureBtnEl = null;
      }

      const btn = document.createElement("button");
      btn.type = "button";
      btn.id = "sh-structure-btn";
      btn.setAttribute("data-sh-injected", "structure");
      btn.setAttribute("title", "Estrutura da música (seções e repetições)");
      btn.setAttribute("aria-label", "Estrutura da música");
      btn.setAttribute("aria-expanded", "false");
      btn.setAttribute("aria-controls", "sh-structure-sidebar");

      const icon = ns.createBuiltinIconSvg
        ? ns.createBuiltinIconSvg("structure", document)
        : null;
      if (icon) {
        btn.appendChild(icon);
      } else {
        btn.textContent = "≡";
      }

      this.structureBtnEl = btn;

      let nodeToInsert = btn;
      if (target.useWrapper) {
        const wrap = document.createElement("div");
        wrap.className = "sh-injected-btn-wrap";
        wrap.setAttribute("data-sh-injected", "structure");
        wrap.appendChild(btn);
        this.structureWrapEl = wrap;
        nodeToInsert = wrap;
      }

      if (target.anchorChild && target.anchorChild.parentElement === target.parent) {
        target.parent.insertBefore(nodeToInsert, target.anchorChild.nextSibling);
      } else {
        const children = Array.from(target.parent.children || []).filter(
          (child) => !child.hasAttribute?.("data-sh-injected")
        );
        const last = children.length > 0 ? children[children.length - 1] : null;
        const lastIsHandle =
          last &&
          (ns.isPanelHandle?.(last) ||
            last.id === "controls-panel-handle" ||
            Boolean(last.querySelector?.("#controls-panel-handle")));
        if (lastIsHandle) {
          target.parent.insertBefore(nodeToInsert, last);
        } else {
          target.parent.appendChild(nodeToInsert);
        }
      }

      this.syncStructureButtonThemeAndSize(refEl);
      this.syncStructureButtonState();
      if (this.structureSidebar.isOpen()) {
        this.structureSidebar.setTheme(this.theme);
        this.structureSidebar.updatePosition(this.nativePanel);
      }
    }

    isStructureButtonTarget(target) {
      if (!this.structureBtnEl || !target) {
        return false;
      }
      const el = target.nodeType === 1 ? target : target.parentElement;
      if (!el) {
        return false;
      }
      return this.structureBtnEl === el || this.structureBtnEl.contains(el);
    }

    isInsideStructureSidebar(target) {
      if (!target) {
        return false;
      }
      const el = target.nodeType === 1 ? target : target.parentElement;
      return Boolean(el?.closest?.("#sh-structure-sidebar"));
    }

    toggleStructureSidebar() {
      if (!this.structureSidebar) {
        return;
      }
      this.ensureApiSubscription();
      if (this.nativePanel?.isConnected) {
        this.theme = this.samplePanelTheme();
      }
      this.structureSidebar.setTheme(this.theme);
      this.structureSidebar.toggle(this.nativePanel);
      this.syncStructureButtonState();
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
        applyLockIconSuppression(el);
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
      if (this.popoverEl?.contains(event.target) || this.isInsideStructureSidebar(event.target)) {
        return;
      }

      if (this.isStructureButtonTarget(event.target)) {
        if (this.popoverOpen) {
          this.closePopover();
        }
        event.stopPropagation();
        event.stopImmediatePropagation();
        return;
      }

      const mixerEntry = this.lookupMixerEntry(event.target, true);
      if (mixerEntry) {
        event.stopPropagation();
        event.stopImmediatePropagation();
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
      if (this.popoverEl?.contains(event.target) || this.isInsideStructureSidebar(event.target)) {
        return;
      }

      if (this.isStructureButtonTarget(event.target)) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        this.toggleStructureSidebar();
        return;
      }

      const mixerEntry = this.lookupMixerEntry(event.target, true);
      if (mixerEntry) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        this.runApiAction((api) =>
          mixerEntry.kind === "solo"
            ? api.toggleSolo(mixerEntry.partId)
            : api.toggleMute(mixerEntry.partId)
        );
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
      if (event.key === "Escape") {
        if (this.popoverOpen) {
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
        if (
          this.structureSidebar?.isOpen() &&
          (this.isInsideStructureSidebar(document.activeElement) ||
            document.activeElement === this.structureBtnEl)
        ) {
          event.preventDefault();
          event.stopPropagation();
          this.structureSidebar.close();
          this.syncStructureButtonState();
          return;
        }
      }

      if (event.key !== "Enter" && event.key !== " ") {
        return;
      }
      if (this.popoverEl?.contains(event.target) || this.isInsideStructureSidebar(event.target)) {
        return;
      }

      if (this.isStructureButtonTarget(event.target)) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        this.toggleStructureSidebar();
        return;
      }

      const mixerEntry = this.lookupMixerEntry(event.target, true);
      if (mixerEntry) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        this.runApiAction((api) =>
          mixerEntry.kind === "solo"
            ? api.toggleSolo(mixerEntry.partId)
            : api.toggleMute(mixerEntry.partId)
        );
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
      if (this.popoverEl?.contains(event.target) || this.isInsideStructureSidebar(event.target)) {
        return;
      }
      if (this.isStructureButtonTarget(event.target)) {
        event.stopPropagation();
        event.stopImmediatePropagation();
        return;
      }
      const mixerEntry = this.lookupMixerEntry(event.target, false);
      if (mixerEntry) {
        event.stopPropagation();
        event.stopImmediatePropagation();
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
      if (this.structureSidebar?.isOpen()) {
        this.structureSidebar.updatePosition(this.nativePanel);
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
      this.syncMixerButtonStates();
      this.updatePopoverUI();
      return Boolean(outcome);
    }

    syncMixerButtons() {
      const disabledMap = this.settings?.disabledOverrides || {};
      if (disabledMap.trackMixer || (disabledMap.solo && disabledMap.mute)) {
        this.isApplyingMixerChanges = true;
        try {
          for (const prevEl of this.mixerButtonsMap.keys()) {
            clearReplacedAttributes(prevEl);
          }
          this.mixerButtonsMap.clear();
        } finally {
          this.isApplyingMixerChanges = false;
        }
        return;
      }

      const body = document.body;
      if (!body || typeof body.querySelectorAll !== "function") {
        return;
      }

      const api = this.getApi();
      const snapshot = this.apiSnapshot || api?.getSnapshot?.() || null;
      const catalog = getMixerTrackCatalog(snapshot);

      const rawButtons = Array.from(body.querySelectorAll(MIXER_BUTTON_QUERY_SELECTOR));
      const candidates = [];
      const candidateSet = new Set();

      for (const btn of rawButtons) {
        if (!btn || !btn.isConnected) {
          continue;
        }
        if (btn.closest?.(EXTENSION_UI_SELECTOR)) {
          continue;
        }
        // Os botões de Solo/Mute da faixa atual ficam no painel principal; só
        // tratamos como mixer o que estiver em um diálogo/lista de faixas.
        if (this.nativePanel?.contains(btn) && !isStrongMixerContext(btn)) {
          continue;
        }
        if (!looksLikeMixerButtonElement(btn)) {
          continue;
        }
        const style = window.getComputedStyle(btn);
        if (style.display === "none" || style.visibility === "hidden") {
          continue;
        }
        const rect = btn.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) {
          continue;
        }
        if (rect.width > 320 || rect.height > 180) {
          continue;
        }
        const kind = classifyMixerTrackButton(btn);
        if (!kind) {
          continue;
        }
        candidates.push({ el: btn, kind });
        candidateSet.add(btn);
      }

      const rowsByEl = new Map();

      for (const cand of candidates) {
        const rowEl = findMixerTrackRow(cand.el, candidateSet, catalog);
        if (!rowEl) {
          continue;
        }
        let row = rowsByEl.get(rowEl);
        if (!row) {
          row = { rowEl, buttons: [], partId: null, trackName: "" };
          rowsByEl.set(rowEl, row);
        }
        row.buttons.push(cand);
      }

      const rows = Array.from(rowsByEl.values()).filter((row) => {
        const hasSolo = row.buttons.some((b) => b.kind === "solo");
        const hasMute = row.buttons.some((b) => b.kind === "mute");
        const inMixerContext =
          isStrongMixerContext(row.rowEl) ||
          row.buttons.some((b) => isStrongMixerContext(b.el));
        const matchesTrack = rowMatchesAnyTrackName(row.rowEl?.textContent, catalog);
        return inMixerContext || (hasSolo && hasMute) || matchesTrack;
      });

      rows.sort((a, b) => {
        if (!a.rowEl || !b.rowEl || a.rowEl === b.rowEl) {
          return 0;
        }
        const pos = a.rowEl.compareDocumentPosition(b.rowEl);
        return pos & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
      });

      resolveMixerRowsPartIds(rows, catalog, api);

      const nextMixerMap = new Map();
      for (const row of rows) {
        if (row.partId === null || row.partId === undefined || !Number.isFinite(row.partId)) {
          continue;
        }
        for (const cand of row.buttons) {
          if (disabledMap[cand.kind]) {
            continue;
          }
          nextMixerMap.set(cand.el, {
            kind: cand.kind,
            partId: row.partId,
            trackName: row.trackName || ""
          });
        }
      }

      this.isApplyingMixerChanges = true;
      try {
        for (const prevEl of this.mixerButtonsMap.keys()) {
          if (!nextMixerMap.has(prevEl)) {
            clearReplacedAttributes(prevEl);
          }
        }
        this.mixerButtonsMap = nextMixerMap;
        this.syncMixerButtonStates();
      } finally {
        this.isApplyingMixerChanges = false;
      }
    }

    syncMixerButtonStates() {
      const api = this.getApi();
      const snapshot = this.apiSnapshot || api?.getSnapshot?.() || null;
      const available = Boolean(snapshot?.available);
      const mixerTrackTypes = snapshot?.mixerTrackTypes || {};

      this.isApplyingMixerChanges = true;
      try {
        for (const [el, info] of this.mixerButtonsMap.entries()) {
          if (!el.isConnected) {
            continue;
          }
          const label =
            info.kind === "solo"
              ? info.trackName
                ? `Solo — ${info.trackName}`
                : "Solo"
              : info.trackName
                ? `Silenciar — ${info.trackName}`
                : "Silenciar";

          setAttrIfChanged(
            el,
            "data-sh-replaced",
            info.kind === "solo" ? "mixer-solo" : "mixer-mute"
          );
          setAttrIfChanged(el, "data-sh-part-id", String(info.partId));
          applyLockIconSuppression(el);
          normalizeNativeButtonAttributes(el, { label });

          const trackType = mixerTrackTypes[String(info.partId)] || "none";
          const isActive = available && trackType === info.kind;
          const nativeActive = ns.isNativeControlActive ? ns.isNativeControlActive(el) : false;
          setAttrIfChanged(el, "data-sh-active", isActive && !nativeActive ? "true" : null);
        }
      } finally {
        this.isApplyingMixerChanges = false;
      }
    }

    findMixerButtonFromTarget(start) {
      if (!start || start.nodeType !== 1) {
        return null;
      }

      const closest = start.closest?.(MIXER_BUTTON_QUERY_SELECTOR);
      if (
        closest &&
        closest.isConnected &&
        looksLikeMixerButtonElement(closest) &&
        classifyMixerTrackButton(closest)
      ) {
        return closest;
      }

      let cur = start;
      for (let depth = 0; depth < 8 && cur && cur.nodeType === 1; depth += 1) {
        if (
          !cur.closest?.(EXTENSION_UI_SELECTOR) &&
          looksLikeMixerButtonElement(cur) &&
          !cur.matches?.('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]') &&
          classifyMixerTrackButton(cur)
        ) {
          return cur;
        }
        cur = cur.parentElement;
      }
      return null;
    }

    lookupMixerEntry(target, allowSyncRefresh = false) {
      if (!target) {
        return null;
      }
      const start = target.nodeType === 1 ? target : target.parentElement;
      if (!start || start.closest?.(EXTENSION_UI_SELECTOR)) {
        return null;
      }

      let cur = start;
      for (let depth = 0; depth < 8 && cur && cur.nodeType === 1; depth += 1) {
        const entry = this.mixerButtonsMap.get(cur);
        if (entry) {
          return entry;
        }
        cur = cur.parentElement;
      }

      if (!allowSyncRefresh) {
        return null;
      }

      const btn = this.findMixerButtonFromTarget(start);
      if (
        !btn ||
        !btn.isConnected ||
        btn.closest?.(EXTENSION_UI_SELECTOR) ||
        this.replacedMap.has(btn)
      ) {
        return null;
      }
      if (this.nativePanel?.contains(btn) && !isStrongMixerContext(btn)) {
        return null;
      }

      this.syncMixerButtons();
      return this.mixerButtonsMap.get(btn) || null;
    }

    scheduleMixerSync() {
      if (this.mixerSyncRaf !== null) {
        return;
      }
      this.mixerSyncRaf = window.requestAnimationFrame(() => {
        this.mixerSyncRaf = null;
        if (!this.nativePanel?.isConnected) {
          return;
        }
        this.syncMixerButtons();
      });
    }

    startObservingMixer() {
      if (this.mixerObserver || typeof MutationObserver !== "function" || !document.body) {
        return;
      }
      this.mixerObserver = new MutationObserver((mutations) => {
        if (this.isApplyingMixerChanges) {
          return;
        }
        const relevant = mutations.some((m) => {
          if (m.type === "attributes" && m.attributeName?.startsWith("data-sh-")) {
            return false;
          }
          const targetEl = m.target?.nodeType === 1 ? m.target : m.target?.parentElement;
          if (!targetEl || targetEl.closest?.(EXTENSION_UI_SELECTOR)) {
            return false;
          }
          if (m.type === "childList") {
            return true;
          }
          if (targetEl === document.body || targetEl === document.documentElement) {
            return false;
          }
          return Boolean(
            targetEl.matches?.(STRONG_MIXER_CONTEXT_SELECTOR) ||
              targetEl.closest?.(STRONG_MIXER_CONTEXT_SELECTOR) ||
              targetEl.matches?.(MIXER_INTERACTIVE_SELECTOR) ||
              targetEl.querySelector?.(MIXER_BUTTON_QUERY_SELECTOR)
          );
        });
        if (!relevant) {
          return;
        }
        this.scheduleMixerSync();
      });
      this.mixerObserver.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: [
          "class",
          "style",
          "hidden",
          "aria-hidden",
          "aria-expanded",
          "open",
          "data-state"
        ]
      });
    }

    stopObservingMixer() {
      if (this.mixerObserver) {
        this.mixerObserver.disconnect();
        this.mixerObserver = null;
      }
      if (this.mixerSyncRaf !== null) {
        window.cancelAnimationFrame(this.mixerSyncRaf);
        this.mixerSyncRaf = null;
      }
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
        this.theme = this.samplePanelTheme();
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
        this.theme = this.samplePanelTheme();
        if (this.popoverEl) {
          this.applyThemeVariables(this.popoverEl);
        }
        this.structureSidebar?.setTheme(this.theme);
        if (this.structureSidebar?.isOpen()) {
          this.structureSidebar.updatePosition(this.nativePanel);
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
        const onlyOwn = mutations.every((m) => {
          if (m.type === "attributes" && m.attributeName?.startsWith("data-sh-")) {
            return true;
          }
          const targetEl = m.target?.nodeType === 1 ? m.target : m.target?.parentElement;
          if (targetEl?.closest?.("[data-sh-injected]")) {
            return true;
          }
          if (m.type === "childList") {
            const nodes = [...Array.from(m.addedNodes || []), ...Array.from(m.removedNodes || [])];
            if (
              nodes.length > 0 &&
              nodes.every(
                (node) => node?.nodeType === 1 && node.hasAttribute?.("data-sh-injected")
              )
            ) {
              return true;
            }
          }
          return false;
        });
        if (onlyOwn) {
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
      this.stopObservingMixer();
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
      this.structureSidebar?.destroy();
      if (this.structureWrapEl) {
        this.structureWrapEl.remove();
        this.structureWrapEl = null;
      }
      if (this.structureBtnEl) {
        this.structureBtnEl.remove();
        this.structureBtnEl = null;
      }

      for (const el of this.mixerButtonsMap.keys()) {
        clearReplacedAttributes(el);
      }
      this.mixerButtonsMap.clear();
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
