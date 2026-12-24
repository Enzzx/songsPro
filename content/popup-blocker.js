(() => {
  const ns = (window.SongsterrHelper = window.SongsterrHelper || {});

  const BLOCK_ATTR = "data-sh-block-popups";
  const POPUP_BLOCKED_ATTR = "data-sh-popup-blocked";
  const SYNC_BLOCKED_ATTR = "data-sh-sync-blocked";
  const HIDDEN_CLASS = "sh-blocked-popup";
  const ACTIVE_PLAYHEAD_CLASS = "sh-playhead-active";

  // Diálogos funcionais do próprio site que nunca devem ser confundidos com
  // anúncios/popups de sincronização (o texto do download cita "Original audio"
  // e "Switch to Songsterr Engine", mas é uma ação legítima do usuário).
  const FUNCTIONAL_LAYER_SELECTOR = [
    "#download_modal",
    '[id^="download_edits_"]',
    '[data-tab-control="print"]',
    '[class*="sQ9C_a_print"]',
    '[id*="mixer" i]',
    '[id*="tracks-panel" i]',
    '[data-testid*="mixer" i]',
    '[data-testid*="tracks" i]'
  ].join(", ");

  const EXPLICIT_POPUP_SELECTOR = [
    "#promo",
    "#showroom_header",
    "#showroom_footer",
    "#showroom[data-ad-status]",
    '[class*="ConstraintsModal" i]',
    "ins.adsbygoogle",
    'iframe[src*="doubleclick"]',
    'iframe[src*="googlesyndication"]',
    'iframe[src*="adservice"]',
    '[id^="google_ads_iframe"]',
    "[data-google-query-id]"
  ].join(", ");

  const CANDIDATE_SELECTOR = [
    '[role="dialog"]',
    '[role="alertdialog"]',
    '[aria-modal="true"]',
    '[id*="modal" i]',
    '[id*="popup" i]',
    '[id*="promo" i]',
    '[class*="modal" i]',
    '[class*="popup" i]',
    '[class*="dialog" i]',
    '[class*="banner" i]',
    '[class*="promo" i]',
    '[class*="toast" i]',
    '[class*="paywall" i]',
    '[class*="upsell" i]',
    '[class*="interstitial" i]',
    '[class*="adcontainer" i]'
  ].join(", ");

  const SYNC_TEXT_RE =
    /\b(out\s+of\s+sync|sync\s+pause|continue\s+with\s+(?:sync|pauses)|audio\s+sync|uninterrupted\s+playback|playing\s+with\s+pauses|playback\s+paused|still\s+playing|keep\s+playing|continue\s+playing|sincroniza\w*|fora\s+de\s+sincronia|pausa\s+de\s+sincronia|continuar\s+tocando|continuar\s+com\s+pausas|reprodu[çc][ãa]o\s+pausada|sem\s+interrup[çc][õo]es)\b|\b(?:original\s+audio|[áa]udio\s+original)\b[\s\S]{0,160}\b(plus|pause|pausa|limit|limite|interrupt|interromp|upgrade|switch|unlock|desbloque)\b/i;

  const AD_TEXT_RE =
    /\b(songsterr\s*plus|upgrade\s+to\s+plus|get\s+plus|try\s+plus|unlock\s+plus|go\s+plus|remove\s+ads|without\s+ads|ad[-\s]?free|continue\s+with\s+ads|disable\s+(?:your\s+)?ad\s*block|support\s+songsterr|support\s+the\s+free\s+version|ads?\s+help\s+us|hide\s+for\s+\d+\s*(?:min|minutes?)|remove\s+them\s+forever|free\s+trial|subscribe\s+now|special\s+offer|assine\s+o?\s*plus|obter\s+plus|experimente\s+o?\s*plus|remover\s+an[úu]ncios|sem\s+an[úu]ncios|continuar\s+com\s+an[úu]ncios|desative\s+o?\s*bloqueador|apoie\s+o?\s*songsterr|an[úu]ncios\s+ajudam|ocultar\s+por\s+\d+\s*(?:min|minutos?)|vers[ãa]o\s+gratuita|teste\s+gr[áa]tis|assinar\s+agora|oferta\s+especial)\b/i;

  const AD_ATTR_RE =
    /(?:^|[\s_-])(promo|paywall|upsell|plus[-_]?modal|upgrade[-_]?modal|constraintsmodal|adblock|adcontainer|adslot|google_ads|adsbygoogle|showroom_(?:header|footer))(?:$|[\s_-])/i;

  const BACKDROP_ATTR_RE =
    /(?:^|[\s_-])(overlay|backdrop|scrim|shade|dim|mask)(?:$|[\s_-])/i;

  const PROTECTED_TAGS = new Set([
    "HTML",
    "BODY",
    "MAIN",
    "HEADER",
    "NAV",
    "FOOTER",
    "SVG",
    "CANVAS"
  ]);

  const PROTECTED_IDS = new Set([
    "root",
    "app",
    "apptab",
    "tablature",
    "controls",
    "controls-panel-handle",
    "control-play",
    "player",
    "cursor",
    "playhead",
    "hide-layer-overlay"
  ]);

  const PROTECTED_ATTR_RE =
    /(?:^|[\s_-])(cursor|playhead|tablature|measure|stave|staff|at-cursor|at-highlight|at-selection)(?:$|[\s_-])/i;

  const UNSAFE_BUTTON_RE =
    /\b(upgrade|subscribe|get\s+plus|try\s+plus|go\s+plus|unlock|buy|pricing|plan|trial|plus|premium|spend|credits?|bonus|assine|assinar|comprar|obter|experimentar|desbloquear|plano|pagar|gastar|começar\s+teste|iniciar\s+teste)\b/i;

  // Nunca acionar controles que trocam a fonte de áudio (Original -> Synth)
  // ou que gastam créditos/tempo bônus. O modal de limites do Songsterr tem um
  // botão "Use Synth" antes do link "continue with sync pauses"; clicar no
  // primeiro fazia a reprodução trocar sozinha para síntese.
  const FORBIDDEN_ACTION_RE =
    /\b(use\s+synth|switch\s+to\s+synth|synth(?:\s+audio)?|audio\s+synth)\b|s[ií]ntese|sintetiz|s[ií]ntesis|sintesi|синтез|sentez|合成|erzeugt|g[eé]n[eé]r[eé]/i;

  const SYNC_CONTINUE_BUTTON_RE =
    /\b(continue(?:\s+(?:with|playing|to|now|reading))?|keep\s+playing|resume(?:\s+playback)?|play(?:ing)?\s+with\s+pauses|prosseguir|seguir(?:\s+tocando)?|continuar(?:\s+com\s+pausas(?:\s+de\s+sincroniza\w*)?)?|tocar\s+com\s+pausas|retomar(?:\s+a\s+reprodu[çc][ãa]o)?|ok|got\s+it|entendi|entendido)\b|continuar\s+con\s+pausas|continuer\s+avec\s+des\s+pauses|mit\s+synchronisationspausen\s+fortfahren|fortfahren|continua\s+con\s+pause|riprendi|продолжить|возобновить|devam\s+et|senkronizasyon\s+duraklamalar[ıi]\s+ile\s+devam\s+et|同期の一時停止を伴って続行|続行|동기화\s+일시\s+정지를\s+포함|계속|继续/i;

  const DISMISS_BUTTON_RE =
    /^([×✕x]|close|dismiss|not\s+now|no,?\s*thanks|maybe\s+later|skip|cancel|ok|got\s+it|fechar|dispensar|agora\s+n[ãa]o|n[ãa]o,?\s*obrigad[oa]|mais\s+tarde|pular|entendi)$/i;

  const AFFIRMATIVE_BUTTON_RE =
    /\b(continue|continuar|prosseguir|seguir|ok|got\s+it|entendi|entendido|sim|yes|claro|sure|accept|aceitar|allow|permitir|hide\s+for|ocultar\s+por|agree|concordo|dismiss|fechar|close|skip|pular)\b/i;

  const PRIMARY_BUTTON_HINT_RE =
    /(primary|cta|confirm|accept|continue|action|submit|main)/i;

  function normalizeText(value) {
    return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
  }

  function isPlayheadUse(el) {
    const href = el.getAttribute?.("href") || el.getAttribute?.("xlink:href") || "";
    return /cursor|playhead/i.test(href);
  }

  /**
   * O banner de anúncio do topo do Songsterr é renderizado dentro de #showroom
   * (com data-ad-status e um botão "Hide banner"). #showroom também existe em
   * outros layouts, então só tratamos como anúncio quando há marcadores claros.
   */
  function isAdBannerHost(el) {
    if (!el || el.nodeType !== 1) {
      return false;
    }
    if (!["showroom", "showroom_header", "showroom_footer", "promo"].includes(el.id)) {
      return false;
    }
    if (el.hasAttribute("data-ad-status")) {
      return true;
    }
    return Boolean(
      el.querySelector?.(
        '[aria-label*="banner" i], [id*="_ATF_" i], [id*="google_ads" i], ins.adsbygoogle, iframe[src*="doubleclick"], iframe[src*="googlesyndication"], iframe[src*="adservice"], iframe[id*="google_ads"]'
      )
    );
  }

  /**
   * Camadas de fundo (overlay/backdrop) acompanham os modais do site e continuam
   * interceptando cliques mesmo quando o modal é escondido. Só reconhecemos
   * camadas que cubram praticamente a tela inteira.
   */
  function isBackdropOverlay(el) {
    if (!el || el.nodeType !== 1 || !el.isConnected) {
      return false;
    }
    if (el === document.body || el === document.documentElement) {
      return false;
    }
    if (isProtectedElement(el)) {
      return false;
    }
    const hint = getAttrHintString(el);
    if (!hint || !BACKDROP_ATTR_RE.test(hint)) {
      return false;
    }
    if (normalizeText(el.textContent || "").length > 0) {
      return false;
    }
    if (el.querySelector?.('button, [role="button"], a[href], input, canvas, svg')) {
      return false;
    }
    const style =
      typeof window !== "undefined" && typeof window.getComputedStyle === "function"
        ? window.getComputedStyle(el)
        : null;
    if (!style || (style.position !== "fixed" && style.position !== "absolute")) {
      return false;
    }
    const rect = el.getBoundingClientRect?.();
    if (!rect) {
      return false;
    }
    const vw = window.innerWidth || document.documentElement?.clientWidth || 1280;
    const vh = window.innerHeight || document.documentElement?.clientHeight || 720;
    return rect.width >= vw * 0.7 && rect.height >= vh * 0.7;
  }

  function isProtectedElement(el) {
    if (!el || el.nodeType !== 1 || !el.isConnected) {
      return true;
    }

    const tag = el.tagName?.toUpperCase();
    if (PROTECTED_TAGS.has(tag)) {
      return true;
    }

    if (PROTECTED_IDS.has(el.id)) {
      return true;
    }

    if (el.closest?.("#sh-control-popover, #sh-export-toast, #sh-structure-sidebar, #sh-structure-btn, [data-sh-injected], .sh-picker-ui, .sh-download-link")) {
      return true;
    }

    if (
      el.closest?.(FUNCTIONAL_LAYER_SELECTOR) ||
      el.querySelector?.(FUNCTIONAL_LAYER_SELECTOR)
    ) {
      return true;
    }

    if (el.closest?.("#controls, [data-controls-top-panel]")) {
      return true;
    }

    const showroomHost = el.closest?.("#showroom") || null;
    const isShowroomAd = isAdBannerHost(el) || isAdBannerHost(showroomHost);

    if (!isShowroomAd && el.closest?.("#tablature, #showroom")) {
      return true;
    }

    const ownAttrHint = `${el.id || ""} ${typeof el.className === "string" ? el.className : ""}`;
    if (PROTECTED_ATTR_RE.test(ownAttrHint)) {
      return true;
    }

    if (
      el.querySelector?.(
        '#tablature, #showroom, #controls, #controls-panel-handle, #control-play, [id^="c-play"], [data-controls-top-panel], use[href*="cursor" i], use[href*="playhead" i], [id*="cursor" i], [class*="cursor" i], [id*="playhead" i], [class*="playhead" i], [data-sh-replaced], input[type="password"], input[type="range"], textarea'
      )
    ) {
      return true;
    }

    const canvases = el.querySelectorAll?.("canvas");
    if (canvases && canvases.length > 0) {
      for (const canvas of canvases) {
        const rect = canvas.getBoundingClientRect?.();
        if (rect && rect.width > 200 && rect.height > 200) {
          return true;
        }
      }
    }

    const svgs = el.querySelectorAll?.("svg");
    if (svgs && svgs.length > 0) {
      if (svgs.length >= 3) {
        return true;
      }
      for (const svg of svgs) {
        const rect = svg.getBoundingClientRect?.();
        if (rect && rect.width > 180 && rect.height > 60) {
          return true;
        }
      }
    }

    return false;
  }

  function getAttrHintString(el) {
    const parts = [];
    if (el.id) {
      parts.push(el.id);
    }
    if (typeof el.className === "string" && el.className) {
      parts.push(el.className);
    }
    const testId = el.getAttribute?.("data-testid");
    if (testId) {
      parts.push(testId);
    }
    return parts.join(" ");
  }

  function classifySitePopup(el) {
    if (!el || isProtectedElement(el)) {
      return null;
    }

    const rawText = normalizeText(el.textContent || "");
    if (rawText.length > 0 && rawText.length <= 1800 && SYNC_TEXT_RE.test(rawText)) {
      return "sync";
    }

    if (el.matches?.('[class*="ConstraintsModal" i]')) {
      return "sync";
    }

    if (isAdBannerHost(el)) {
      return "ad";
    }

    if (el.matches?.(EXPLICIT_POPUP_SELECTOR)) {
      return "ad";
    }

    const attrHint = getAttrHintString(el);
    if (attrHint && AD_ATTR_RE.test(attrHint)) {
      return "ad";
    }

    if (rawText.length > 0 && rawText.length <= 1800 && AD_TEXT_RE.test(rawText)) {
      return "ad";
    }

    return null;
  }

  function getButtonLabel(btn) {
    return normalizeText(
      [
        btn.getAttribute?.("aria-label"),
        btn.getAttribute?.("title"),
        btn.textContent
      ]
        .filter(Boolean)
        .join(" ")
    );
  }

  function getButtonInputLabel(btn) {
    return normalizeText(btn?.value || btn?.getAttribute?.("value") || "");
  }

  function getButtonLabelAll(btn) {
    const base = getButtonLabel(btn);
    const inputLabel = getButtonInputLabel(btn);
    return inputLabel && !base.includes(inputLabel) ? `${base} ${inputLabel}`.trim() : base;
  }

  function isForbiddenPopupControl(el) {
    if (!el) {
      return true;
    }
    const label = getButtonLabelAll(el);
    const hint = `${typeof el.className === "string" ? el.className : ""} ${
      el.id || ""
    } ${el.getAttribute?.("data-testid") || ""}`;
    return (
      (label && (UNSAFE_BUTTON_RE.test(label) || FORBIDDEN_ACTION_RE.test(label))) ||
      (hint && FORBIDDEN_ACTION_RE.test(hint))
    );
  }

  function findSyncContinueControl(containerEl) {
    if (!containerEl || typeof containerEl.querySelectorAll !== "function") {
      return null;
    }

    // Inclui links (<a>) porque no modal de limites do Songsterr o ato de
    // continuar com o áudio Original é um <a> "continue with sync pauses",
    // enquanto "Use Synth" é um <button>.
    const controls = containerEl.querySelectorAll(
      'button, [role="button"], a, [role="link"], input[type="button"], input[type="submit"]'
    );

    for (const control of Array.from(controls)) {
      if (!control || !control.isConnected || isForbiddenPopupControl(control)) {
        continue;
      }
      if (
        control.disabled ||
        control.getAttribute?.("aria-disabled") === "true"
      ) {
        continue;
      }
      const label = getButtonLabelAll(control);
      if (!label || !SYNC_CONTINUE_BUTTON_RE.test(label)) {
        continue;
      }
      if (control.tagName?.toUpperCase() === "A") {
        const href = (control.getAttribute?.("href") || "").trim();
        // Evita acionar links de navegação/upgrade; o link de continuar do
        // Songsterr usa href vazio, # ou javascript: e apenas fecha o modal via JS.
        if (href && !href.startsWith("#") && !/^javascript:/i.test(href)) {
          continue;
        }
      }
      return control;
    }

    return null;
  }

  function findSafeDismissButton(containerEl, kind) {
    if (!containerEl || typeof containerEl.querySelectorAll !== "function") {
      return null;
    }

    if (kind === "sync" || containerEl.matches?.('[class*="ConstraintsModal" i]')) {
      const continueControl = findSyncContinueControl(containerEl);
      if (continueControl) {
        return continueControl;
      }
    }

    const candidates = Array.from(
      containerEl.querySelectorAll(
        'button, [role="button"], input[type="button"], input[type="submit"]'
      )
    ).filter((btn) => {
      if (!btn || !btn.isConnected) {
        return false;
      }
      if (btn.disabled || btn.getAttribute?.("aria-disabled") === "true") {
        return false;
      }
      if (btn.tagName?.toUpperCase() === "A" || btn.closest?.("a[href]")) {
        return false;
      }
      if (isForbiddenPopupControl(btn)) {
        return false;
      }
      return true;
    });

    const dismissBtn = candidates.find((btn) => {
      const label = getButtonLabelAll(btn);
      const aria = normalizeText(btn.getAttribute?.("aria-label") || "");
      const text = normalizeText(btn.textContent || "");
      return (
        btn.hasAttribute?.("data-dismiss") ||
        DISMISS_BUTTON_RE.test(text) ||
        DISMISS_BUTTON_RE.test(aria) ||
        /\b(close|fechar|dismiss)\b/i.test(aria) ||
        /\b(close|fechar|dismiss)\b/i.test(label)
      );
    });
    if (dismissBtn) {
      return dismissBtn;
    }

    const affirmativeBtn = candidates.find((btn) =>
      AFFIRMATIVE_BUTTON_RE.test(getButtonLabelAll(btn))
    );
    if (affirmativeBtn) {
      return affirmativeBtn;
    }

    const primaryBtn = candidates.find((btn) => {
      const hint = `${typeof btn.className === "string" ? btn.className : ""} ${
        btn.getAttribute?.("data-testid") || ""
      }`;
      return (
        btn.getAttribute?.("type") === "submit" ||
        PRIMARY_BUTTON_HINT_RE.test(hint) ||
        PRIMARY_BUTTON_HINT_RE.test(getButtonLabelAll(btn))
      );
    });
    if (primaryBtn) {
      return primaryBtn;
    }

    // Sem ação segura reconhecida, melhor apenas esconder o modal do que
    // clicar em um botão desconhecido (pode trocar o áudio ou gastar créditos).
    return null;
  }

  const PAGE_SCROLL_STYLE_PROPS = [
    "overflow",
    "overflow-x",
    "overflow-y",
    "position",
    "top",
    "height",
    "padding-right",
    "margin-right",
    "pointer-events",
    "overscroll-behavior",
    "touch-action"
  ];

  const MODAL_LOCK_CLASS_RE =
    /(modal|dialog|popup|overlay|scroll[-_]?lock|no[-_]?scroll|noscroll|overflow[-_]?hidden|lock[-_]?scroll)/i;

  function hasVisibleFunctionalDialog() {
    const nodes = document.querySelectorAll?.(FUNCTIONAL_LAYER_SELECTOR);
    if (!nodes || nodes.length === 0) {
      return false;
    }
    for (const el of nodes) {
      if (!el || !el.isConnected) {
        continue;
      }
      if (el.classList?.contains(HIDDEN_CLASS) || el.closest?.(`.${HIDDEN_CLASS}`)) {
        continue;
      }
      if (el.hasAttribute?.("hidden")) {
        continue;
      }
      const style =
        typeof window !== "undefined" && typeof window.getComputedStyle === "function"
          ? window.getComputedStyle(el)
          : null;
      if (style && (style.display === "none" || style.visibility === "hidden")) {
        continue;
      }
      return true;
    }
    return false;
  }

  function readInlineStyleSnapshot(el) {
    const snapshot = {
      style: {},
      classes: new Set(),
      computedOverflowY: "",
      computedPosition: ""
    };
    if (!el) {
      return snapshot;
    }
    if (el.style) {
      for (const prop of PAGE_SCROLL_STYLE_PROPS) {
        snapshot.style[prop] = {
          value: el.style.getPropertyValue(prop),
          priority: el.style.getPropertyPriority(prop)
        };
      }
    }
    if (el.classList) {
      for (const token of el.classList) {
        snapshot.classes.add(token);
      }
    }
    if (typeof window !== "undefined" && typeof window.getComputedStyle === "function") {
      try {
        const computed = window.getComputedStyle(el);
        snapshot.computedOverflowY = computed?.overflowY || "";
        snapshot.computedPosition = computed?.position || "";
      } catch {
        // ignore
      }
    }
    return snapshot;
  }

  function capturePageScrollState() {
    return {
      html: readInlineStyleSnapshot(document.documentElement),
      body: readInlineStyleSnapshot(document.body),
      hasBody: Boolean(document.body)
    };
  }

  function isElementScrollLocked(el, snapshot) {
    if (
      !el ||
      typeof window === "undefined" ||
      typeof window.getComputedStyle !== "function"
    ) {
      return false;
    }
    try {
      const computed = window.getComputedStyle(el);
      const overflowLocked =
        snapshot?.computedOverflowY !== "hidden" && computed?.overflowY === "hidden";
      const positionLocked =
        snapshot?.computedPosition !== "fixed" && computed?.position === "fixed";
      return Boolean(overflowLocked || positionLocked);
    } catch {
      return false;
    }
  }

  function restoreInlineStyleSnapshot(el, snapshot) {
    if (!el || !snapshot) {
      return;
    }
    if (el.style && snapshot.style) {
      for (const prop of PAGE_SCROLL_STYLE_PROPS) {
        const entry = snapshot.style[prop];
        if (!entry) {
          continue;
        }
        if (
          el.style.getPropertyValue(prop) === entry.value &&
          el.style.getPropertyPriority(prop) === entry.priority
        ) {
          continue;
        }
        if (entry.value) {
          el.style.setProperty(prop, entry.value, entry.priority);
        } else {
          el.style.removeProperty(prop);
        }
      }
    }
    if (el.classList && snapshot.classes) {
      for (const token of Array.from(el.classList)) {
        if (!snapshot.classes.has(token) && MODAL_LOCK_CLASS_RE.test(token)) {
          el.classList.remove(token);
        }
      }
      // CSS Modules ofuscados podem aplicar overflow: hidden / position: fixed
      // sem palavras-chave reconhecíveis no nome da classe.
      if (isElementScrollLocked(el, snapshot)) {
        for (const token of Array.from(el.classList)) {
          if (snapshot.classes.has(token)) {
            continue;
          }
          el.classList.remove(token);
          if (!isElementScrollLocked(el, snapshot)) {
            break;
          }
        }
      }
    }
  }

  function releasePageScrollLocks(pageScrollState) {
    if (!pageScrollState || hasVisibleFunctionalDialog()) {
      return;
    }
    restoreInlineStyleSnapshot(document.documentElement, pageScrollState.html);
    if (pageScrollState.hasBody && document.body) {
      restoreInlineStyleSnapshot(document.body, pageScrollState.body);
    }
  }

  function findScrollContainer(el) {
    const start = el || document.getElementById?.("tablature");
    let node = start?.parentElement || null;
    while (node && node !== document.body && node !== document.documentElement) {
      const style =
        typeof window !== "undefined" && typeof window.getComputedStyle === "function"
          ? window.getComputedStyle(node)
          : null;
      const overflowY = style?.overflowY || "";
      if (
        (overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay") &&
        node.scrollHeight > node.clientHeight + 20
      ) {
        return node;
      }
      node = node.parentElement;
    }
    return window;
  }

  function getScrollTop(container) {
    if (!container || container === window) {
      return (
        window.scrollY ??
        window.pageYOffset ??
        document.documentElement?.scrollTop ??
        document.body?.scrollTop ??
        0
      );
    }
    return container.scrollTop || 0;
  }

  function getViewportMetrics(container) {
    if (!container || container === window) {
      const docEl = document.documentElement;
      const viewportHeight = window.innerHeight || docEl?.clientHeight || 720;
      const scrollHeight = Math.max(
        docEl?.scrollHeight || 0,
        document.body?.scrollHeight || 0
      );
      return {
        viewportHeight,
        maxScrollTop: Math.max(0, scrollHeight - viewportHeight),
        containerTop: 0
      };
    }
    const rect = container.getBoundingClientRect?.();
    const viewportHeight = container.clientHeight || rect?.height || 720;
    const scrollHeight = container.scrollHeight || viewportHeight;
    return {
      viewportHeight,
      maxScrollTop: Math.max(0, scrollHeight - viewportHeight),
      containerTop: rect ? rect.top : 0
    };
  }

  function scrollContainerTo(container, top) {
    const targetTop = Math.max(0, Math.round(top));
    if (!container) {
      return;
    }
    if (typeof container.scrollTo === "function") {
      try {
        container.scrollTo({ top: targetTop, behavior: "smooth" });
        return;
      } catch {
        try {
          container.scrollTo(0, targetTop);
          return;
        } catch {
          // fallback below
        }
      }
    }
    if (container === window) {
      if (document.documentElement) {
        document.documentElement.scrollTop = targetTop;
      }
      if (document.body) {
        document.body.scrollTop = targetTop;
      }
    } else {
      container.scrollTop = targetTop;
    }
  }

  function getFixedTopOcclusion(viewportHeight) {
    const candidates = document.querySelectorAll?.("header, [data-controls-top-panel]");
    let maxBottom = 0;
    if (candidates) {
      for (const el of candidates) {
        if (!el || !el.isConnected || el.closest?.(`.${HIDDEN_CLASS}`)) {
          continue;
        }
        const style =
          typeof window !== "undefined" && typeof window.getComputedStyle === "function"
            ? window.getComputedStyle(el)
            : null;
        if (!style || (style.position !== "fixed" && style.position !== "sticky")) {
          continue;
        }
        const rect = el.getBoundingClientRect?.();
        if (!rect || rect.height <= 0 || rect.width <= 0) {
          continue;
        }
        if (rect.top <= 16 && rect.bottom > 0 && rect.bottom <= viewportHeight * 0.35) {
          if (rect.bottom > maxBottom) {
            maxBottom = rect.bottom;
          }
        }
      }
    }
    if (maxBottom > 0) {
      return Math.max(72, Math.min(180, Math.round(maxBottom + 16)));
    }
    return Math.max(84, Math.round(viewportHeight * 0.12));
  }

  function getPlayheadRect(use) {
    if (!use || !use.isConnected) {
      return null;
    }
    const rect = use.getBoundingClientRect?.();
    if (rect && (rect.width > 0 || rect.height > 0)) {
      return rect;
    }
    const svg = use.closest?.("svg");
    const svgRect = svg?.getBoundingClientRect?.();
    if (svgRect && (svgRect.width > 0 || svgRect.height > 0)) {
      return svgRect;
    }
    return null;
  }

  function isFullscreenBackdropWrapper(el, modalEl) {
    if (!el || !modalEl || isProtectedElement(el)) {
      return false;
    }
    if (!modalEl.matches?.('[role="dialog"], [role="alertdialog"], [aria-modal="true"]')) {
      return false;
    }
    const elementChildren = Array.from(el.childNodes || []).filter((n) => n.nodeType === 1);
    if (elementChildren.length !== 1 || elementChildren[0] !== modalEl) {
      return false;
    }
    const style =
      typeof window !== "undefined" && typeof window.getComputedStyle === "function"
        ? window.getComputedStyle(el)
        : null;
    if (!style || style.position !== "fixed") {
      return false;
    }
    const rect = el.getBoundingClientRect?.();
    const vw = window.innerWidth || document.documentElement?.clientWidth || 1280;
    const vh = window.innerHeight || document.documentElement?.clientHeight || 720;
    return Boolean(rect && rect.width >= vw * 0.8 && rect.height >= vh * 0.8);
  }

  function findModalActionContext(el, kind) {
    const modalSelector =
      '[role="dialog"], [role="alertdialog"], [aria-modal="true"], [class*="ConstraintsModal" i], [class*="Modal" i], [class*="modal" i]';
    let root = el;

    try {
      const closest = el.closest?.(modalSelector);
      if (closest && closest !== el && !isProtectedElement(closest)) {
        root = closest;
      }
    } catch {
      // ignore invalid selector contexts
    }

    let button = findSafeDismissButton(root, kind);
    let current = root;
    let depth = 0;

    while (!button && current?.parentElement && depth < 3) {
      const parent = current.parentElement;
      if (
        !parent ||
        parent === document.body ||
        parent === document.documentElement ||
        isProtectedElement(parent)
      ) {
        break;
      }
      current = parent;
      depth += 1;
      button = findSafeDismissButton(current, kind);
      if (button) {
        root = current;
      }
    }

    return { root, button };
  }

  class SitePopupBlocker {
    constructor(callbacks = {}) {
      this.callbacks = callbacks;
      this.enabled = false;
      this.observer = null;
      this.scanTimer = null;
      this.resumeTimer = null;
      this.hiddenElements = new Set();
      this.dismissedButtons = new WeakSet();
      this.countedElements = new WeakSet();
      this.blockedCount = 0;
      this.api = null;
      this.apiUnsubscribe = null;
      this.lastPlayingAt = 0;
      this.lastUserPauseAt = 0;
      this.lastResumeAt = 0;
      this.isApplyingChanges = false;
      this.userListenersAttached = false;
      this.playheadObserver = null;
      this.activePlayhead = null;
      this.activePlayheads = new Set();
      this.pageScrollBaseline = null;
      this.hasBlockedModal = false;
      this.followTimer = null;
      this.scrollLockTimers = [];
      this.dismissRetryTimers = [];
      this.lastPlayheadActivityAt = 0;
      this.playheadActivityCount = 0;
      this.lastFollowScrollAt = 0;
      this.lastFollowCheckAt = 0;
      this.pendingFollowSwitch = false;
      this.scrollTopAtSwitch = null;
      this.userScrollPauseUntil = 0;

      this.onUserKeyDown = this.onUserKeyDown.bind(this);
      this.onUserClick = this.onUserClick.bind(this);
      this.onUserScrollIntent = this.onUserScrollIntent.bind(this);
    }

    getApi() {
      if (!this.api && typeof ns.getSongsterrApi === "function") {
        try {
          this.api = ns.getSongsterrApi();
        } catch {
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
      const initial = api.getSnapshot?.();
      if (initial?.playing) {
        this.lastPlayingAt = Date.now();
      }
      this.apiUnsubscribe = api.subscribe((snapshot) => {
        if (snapshot?.playing) {
          this.lastPlayingAt = Date.now();
          if (this.hasBlockedModal) {
            this.schedulePlayheadFollow(false);
          }
        }
      });
    }

    onUserScrollIntent() {
      this.userScrollPauseUntil = Date.now() + 4000;
    }

    onUserKeyDown(event) {
      const tag = event.target?.tagName?.toUpperCase();
      const isEditable =
        tag === "INPUT" || tag === "TEXTAREA" || event.target?.isContentEditable;
      if (isEditable) {
        return;
      }
      if (event.key === " " || event.code === "Space") {
        this.lastUserPauseAt = Date.now();
        this.userScrollPauseUntil = 0;
        return;
      }
      if (
        event.key === "PageUp" ||
        event.key === "PageDown" ||
        event.key === "Home" ||
        event.key === "End" ||
        event.key === "ArrowUp" ||
        event.key === "ArrowDown"
      ) {
        this.onUserScrollIntent();
      }
    }

    onUserClick(event) {
      if (
        event.target?.closest?.(
          '[data-sh-replaced="play"], #control-play, [id^="control-play"], [id^="c-play"], button[aria-label*="play" i], button[aria-label*="pause" i], button[aria-label*="reproduz" i], button[aria-label*="pausar" i]'
        )
      ) {
        this.lastUserPauseAt = Date.now();
        this.userScrollPauseUntil = 0;
        return;
      }
      if (
        event.target?.closest?.(
          '[data-sh-replaced="restart"], [data-sh-replaced="loop"], #tablature'
        )
      ) {
        this.userScrollPauseUntil = 0;
      }
    }

    attachUserListeners() {
      if (this.userListenersAttached) {
        return;
      }
      this.userListenersAttached = true;
      document.addEventListener("keydown", this.onUserKeyDown, true);
      document.addEventListener("click", this.onUserClick, true);
      window.addEventListener("wheel", this.onUserScrollIntent, {
        capture: true,
        passive: true
      });
      window.addEventListener("touchmove", this.onUserScrollIntent, {
        capture: true,
        passive: true
      });
    }

    detachUserListeners() {
      if (!this.userListenersAttached) {
        return;
      }
      this.userListenersAttached = false;
      document.removeEventListener("keydown", this.onUserKeyDown, true);
      document.removeEventListener("click", this.onUserClick, true);
      window.removeEventListener("wheel", this.onUserScrollIntent, true);
      window.removeEventListener("touchmove", this.onUserScrollIntent, true);
    }

    markActivePlayhead(use) {
      if (!use || !use.isConnected) {
        return;
      }
      const now = Date.now();
      const didSwitch = this.activePlayhead !== use;
      this.lastPlayheadActivityAt = now;
      this.playheadActivityCount += 1;

      if (didSwitch || !use.classList?.contains(ACTIVE_PLAYHEAD_CLASS)) {
        for (const el of this.activePlayheads) {
          if (el !== use) {
            el.classList?.remove(ACTIVE_PLAYHEAD_CLASS);
          }
        }
        this.activePlayheads.clear();
        use.classList?.add(ACTIVE_PLAYHEAD_CLASS);
        this.activePlayheads.add(use);
        this.activePlayhead = use;
      }

      if (this.hasBlockedModal) {
        this.schedulePlayheadFollow(didSwitch);
      }
    }

    ensurePageScrollBaseline() {
      if (!this.pageScrollBaseline) {
        this.pageScrollBaseline = capturePageScrollState();
        return;
      }
      if (!this.pageScrollBaseline.hasBody && document.body) {
        this.pageScrollBaseline.body = readInlineStyleSnapshot(document.body);
        this.pageScrollBaseline.hasBody = true;
      }
    }

    findFallbackActivePlayhead() {
      if (this.activePlayhead && this.activePlayhead.isConnected) {
        return this.activePlayhead;
      }
      const tabUses = document.querySelectorAll?.("#tablature use");
      const uses =
        tabUses && tabUses.length > 0
          ? tabUses
          : document.querySelectorAll?.("use") || [];
      let visibleFallback = null;
      for (const use of uses) {
        if (!isPlayheadUse(use)) {
          continue;
        }
        if (use.classList?.contains(ACTIVE_PLAYHEAD_CLASS)) {
          return use;
        }
        if (
          !visibleFallback &&
          use.style?.getPropertyValue?.("visibility") !== "hidden"
        ) {
          visibleFallback = use;
        }
      }
      return visibleFallback;
    }

    isPlaybackActiveForFollow(now) {
      const api = this.getApi();
      const snapshot = api?.getSnapshot?.();
      if (snapshot?.available) {
        return Boolean(snapshot.playing);
      }
      return (
        this.playheadActivityCount >= 2 &&
        now - this.lastPlayheadActivityAt <= 1500
      );
    }

    schedulePlayheadFollow(isSwitch = false) {
      if (!this.enabled || !this.hasBlockedModal) {
        return;
      }
      const now = Date.now();
      if (now < this.userScrollPauseUntil) {
        return;
      }

      if (isSwitch) {
        if (!this.pendingFollowSwitch) {
          const playhead = this.findFallbackActivePlayhead();
          const container = findScrollContainer(playhead);
          this.scrollTopAtSwitch = getScrollTop(container);
        }
        this.pendingFollowSwitch = true;
        if (this.followTimer !== null) {
          window.clearTimeout(this.followTimer);
        }
        this.followTimer = window.setTimeout(() => {
          this.followTimer = null;
          const wasSwitch = this.pendingFollowSwitch;
          this.pendingFollowSwitch = false;
          this.followActivePlayhead(wasSwitch);
        }, 120);
        return;
      }

      if (this.followTimer !== null || now - this.lastFollowCheckAt < 240) {
        return;
      }
      this.followTimer = window.setTimeout(() => {
        this.followTimer = null;
        const wasSwitch = this.pendingFollowSwitch;
        this.pendingFollowSwitch = false;
        this.followActivePlayhead(wasSwitch);
      }, 160);
    }

    followActivePlayhead(isSwitch = false) {
      const now = Date.now();
      this.lastFollowCheckAt = now;

      if (!this.enabled || !this.hasBlockedModal || hasVisibleFunctionalDialog()) {
        this.scrollTopAtSwitch = null;
        return false;
      }
      if (now < this.userScrollPauseUntil || !this.isPlaybackActiveForFollow(now)) {
        this.scrollTopAtSwitch = null;
        return false;
      }

      this.ensurePageScrollBaseline();
      releasePageScrollLocks(this.pageScrollBaseline);

      const playhead = this.findFallbackActivePlayhead();
      if (!playhead) {
        this.scrollTopAtSwitch = null;
        return false;
      }

      const container = findScrollContainer(playhead);
      const currentScrollTop = getScrollTop(container);
      const switchBaseline = this.scrollTopAtSwitch;
      this.scrollTopAtSwitch = null;

      // Se a rolagem nativa do Songsterr já acompanhou a troca de linha,
      // não interfere com uma segunda rolagem.
      if (
        isSwitch &&
        switchBaseline !== null &&
        Math.abs(currentScrollTop - switchBaseline) > 10 &&
        now - this.lastFollowScrollAt > 500
      ) {
        return false;
      }

      const rect = getPlayheadRect(playhead);
      if (!rect) {
        return false;
      }

      const { viewportHeight, maxScrollTop, containerTop } =
        getViewportMetrics(container);
      const relTop = rect.top - containerTop;
      const relBottom = rect.bottom - containerTop;
      const topMargin =
        container === window ? getFixedTopOcclusion(viewportHeight) : 24;
      const bottomMargin = Math.max(88, Math.round(viewportHeight * 0.16));
      const bottomLimit = Math.min(
        viewportHeight - bottomMargin,
        Math.round(viewportHeight * 0.62)
      );

      const needsFollow =
        relTop < topMargin ||
        relBottom > bottomLimit ||
        relTop > Math.round(viewportHeight * 0.5);

      if (!needsFollow) {
        return false;
      }

      const idealTop = Math.max(
        topMargin + 12,
        Math.round(viewportHeight * 0.28)
      );
      const targetScrollTop = Math.max(
        0,
        Math.min(maxScrollTop, currentScrollTop + (relTop - idealTop))
      );
      const delta = Math.abs(targetScrollTop - currentScrollTop);

      if (delta < 24) {
        return false;
      }

      const isLargeJump = delta > viewportHeight * 0.4;
      if (!isLargeJump && now - this.lastFollowScrollAt < 320) {
        return false;
      }

      this.lastFollowScrollAt = now;
      scrollContainerTo(container, targetScrollTop);
      return true;
    }

    clearPendingFollowAndRetryTimers() {
      if (this.followTimer !== null) {
        window.clearTimeout(this.followTimer);
        this.followTimer = null;
      }
      for (const id of this.scrollLockTimers) {
        window.clearTimeout(id);
      }
      this.scrollLockTimers = [];
      for (const id of this.dismissRetryTimers) {
        window.clearTimeout(id);
      }
      this.dismissRetryTimers = [];
    }

    scheduleScrollLockRelease() {
      this.ensurePageScrollBaseline();
      releasePageScrollLocks(this.pageScrollBaseline);
      for (const delay of [120, 350]) {
        const id = window.setTimeout(() => {
          const idx = this.scrollLockTimers.indexOf(id);
          if (idx !== -1) {
            this.scrollLockTimers.splice(idx, 1);
          }
          if (!this.enabled) {
            return;
          }
          this.ensurePageScrollBaseline();
          releasePageScrollLocks(this.pageScrollBaseline);
        }, delay);
        this.scrollLockTimers.push(id);
      }
    }

    scheduleModalDismissRetry(popupRoot, kind) {
      if (!popupRoot) {
        return;
      }
      for (const delay of [60, 220]) {
        const id = window.setTimeout(() => {
          const idx = this.dismissRetryTimers.indexOf(id);
          if (idx !== -1) {
            this.dismissRetryTimers.splice(idx, 1);
          }
          if (!this.enabled || !popupRoot.isConnected) {
            return;
          }
          const context = findModalActionContext(popupRoot, kind);
          const dismissBtn = context.button;
          if (!dismissBtn || this.dismissedButtons.has(dismissBtn)) {
            return;
          }
          this.dismissedButtons.add(dismissBtn);
          try {
            dismissBtn.click();
          } catch {
            // ignore
          }
          if (kind === "sync") {
            this.maybeResumePlayback();
          }
        }, delay);
        this.dismissRetryTimers.push(id);
      }
    }

    clearActivePlayhead() {
      for (const el of this.activePlayheads) {
        el.classList?.remove(ACTIVE_PLAYHEAD_CLASS);
      }
      this.activePlayheads.clear();
      this.activePlayhead = null;
    }

    /**
     * O Songsterr esconde o cursor da cifra (visibility: hidden inline nos <use> do
     * playhead) enquanto o modal de sincronização está aberto. Como a extensão
     * esconde esse modal, o cursor precisa voltar a aparecer; caso contrário ele
     * "desaparece" depois de alguns segundos de música.
     *
     * Só o playhead do compasso atual continua recebendo atualizações de
     * "transform" pelo site, então é ele que marcamos como ativo (os compassos
     * antigos e futuros permanecem ocultos, como no comportamento nativo).
     */
    startPlayheadWatch() {
      if (this.playheadObserver || typeof MutationObserver !== "function") {
        return;
      }
      const root = document.documentElement;
      if (!root) {
        return;
      }

      this.playheadObserver = new MutationObserver((mutations) => {
        if (!this.enabled) {
          return;
        }
        for (const mutation of mutations) {
          if (mutation.type !== "attributes" || mutation.attributeName !== "transform") {
            continue;
          }
          const target = mutation.target;
          if (target?.nodeType === 1 && isPlayheadUse(target)) {
            this.markActivePlayhead(target);
          }
        }
      });

      this.playheadObserver.observe(root, {
        attributes: true,
        attributeFilter: ["transform"],
        subtree: true
      });

      const alreadyVisible = Array.from(document.querySelectorAll("use")).find(
        (use) => isPlayheadUse(use) && use.style?.getPropertyValue?.("visibility") !== "hidden"
      );
      if (alreadyVisible) {
        this.markActivePlayhead(alreadyVisible);
      }
    }

    stopPlayheadWatch() {
      if (this.playheadObserver) {
        this.playheadObserver.disconnect();
        this.playheadObserver = null;
      }
      this.clearActivePlayhead();
    }

    setEnabled(enabled) {
      const next = Boolean(enabled);
      if (next === this.enabled) {
        if (next && document.documentElement) {
          document.documentElement.setAttribute(BLOCK_ATTR, "true");
        }
        return;
      }

      this.enabled = next;
      this.isApplyingChanges = true;
      try {
        if (next) {
          document.documentElement?.setAttribute(BLOCK_ATTR, "true");
          this.pageScrollBaseline = capturePageScrollState();
          this.ensureApiSubscription();
          this.attachUserListeners();
          this.startObserver();
          this.startPlayheadWatch();
          this.scan(document.body || document.documentElement);
        } else {
          document.documentElement?.removeAttribute(BLOCK_ATTR);
          document.documentElement?.removeAttribute(POPUP_BLOCKED_ATTR);
          document.documentElement?.removeAttribute(SYNC_BLOCKED_ATTR);
          this.stopObserver();
          this.stopPlayheadWatch();
          this.detachUserListeners();
          this.clearPendingFollowAndRetryTimers();
          this.pageScrollBaseline = null;
          this.hasBlockedModal = false;
          this.pendingFollowSwitch = false;
          this.scrollTopAtSwitch = null;
          this.playheadActivityCount = 0;
          this.lastPlayheadActivityAt = 0;
          this.lastFollowScrollAt = 0;
          this.lastFollowCheckAt = 0;
          this.userScrollPauseUntil = 0;
          if (this.scanTimer !== null) {
            window.clearTimeout(this.scanTimer);
            this.scanTimer = null;
          }
          if (this.resumeTimer !== null) {
            window.clearTimeout(this.resumeTimer);
            this.resumeTimer = null;
          }
          if (this.apiUnsubscribe) {
            this.apiUnsubscribe();
            this.apiUnsubscribe = null;
          }
          for (const el of this.hiddenElements) {
            el.classList?.remove(HIDDEN_CLASS);
          }
          this.hiddenElements.clear();
          this.countedElements = new WeakSet();
          this.blockedCount = 0;
        }
      } finally {
        this.isApplyingChanges = false;
      }
    }

    hideElement(el) {
      if (!el || el.nodeType !== 1 || this.hiddenElements.has(el)) {
        return false;
      }
      el.classList.add(HIDDEN_CLASS);
      this.hiddenElements.add(el);
      return true;
    }

    /**
     * Sinaliza no <html> que um popup foi realmente removido. Os efeitos
     * compensatórios no CSS (desfoque e cursor da cifra) só são aplicados
     * nesse caso, para que a página permaneça 100% original quando não há
     * popup bloqueado.
     */
    markPopupBlocked(kind, isModal) {
      const root = document.documentElement;
      if (!root) {
        return;
      }
      if (isModal || kind === "sync") {
        this.hasBlockedModal = true;
        root.setAttribute(POPUP_BLOCKED_ATTR, "true");
      }
      if (kind === "sync") {
        root.setAttribute(SYNC_BLOCKED_ATTR, "true");
      }
      this.startPlayheadWatch();
    }

    handlePopupMatch(el, kind) {
      if (!el || !kind) {
        return false;
      }
      if (this.hiddenElements.has(el) || el.classList?.contains(HIDDEN_CLASS)) {
        return false;
      }

      this.ensurePageScrollBaseline();

      const isModalDialog = Boolean(
        el.matches?.(
          '[role="dialog"], [role="alertdialog"], [aria-modal="true"], [class*="ConstraintsModal" i]'
        ) || kind === "sync"
      );

      let popupRoot = el;
      let needsDismissRetry = false;
      if (isModalDialog) {
        const context = findModalActionContext(el, kind);
        popupRoot = context.root || el;
        const dismissBtn = context.button;
        if (dismissBtn && !this.dismissedButtons.has(dismissBtn)) {
          this.dismissedButtons.add(dismissBtn);
          try {
            dismissBtn.click();
          } catch {
            // ignore
          }
        } else if (!dismissBtn) {
          needsDismissRetry = true;
        }
      }

      // Um anúncio interno (ex.: adContainer) deve esconder o slot inteiro.
      const adHost = popupRoot.closest?.(
        "#showroom[data-ad-status], #showroom_header, #showroom_footer, #promo"
      );
      const target = adHost && isAdBannerHost(adHost) ? adHost : popupRoot;

      this.isApplyingChanges = true;
      try {
        this.hideElement(target);
        const parent = target.parentElement;
        if (isFullscreenBackdropWrapper(parent, target)) {
          this.hideElement(parent);
        }
        if (isModalDialog) {
          this.hideBackdropSiblings(target);
          if (document.activeElement?.closest?.(`.${HIDDEN_CLASS}`)) {
            document.activeElement.blur?.();
          }
        }
      } finally {
        this.isApplyingChanges = false;
      }

      if (isModalDialog) {
        // Desfaz travas de rolagem/pointer-events que o modal tenha aplicado
        // em <html>/<body> (inclusive de forma assíncrona), para a cifra continuar
        // rolando e acompanhando a reprodução.
        this.scheduleScrollLockRelease();
      }
      if (needsDismissRetry) {
        this.scheduleModalDismissRetry(popupRoot, kind);
      }

      this.markPopupBlocked(kind, isModalDialog);

      if (!this.countedElements.has(target)) {
        this.countedElements.add(target);
        this.blockedCount += 1;
        this.callbacks.onBlockedCountChanged?.(this.blockedCount);
      }

      if (kind === "sync") {
        this.maybeResumePlayback();
      }

      if (isModalDialog || kind === "sync") {
        this.schedulePlayheadFollow(true);
      }

      return true;
    }

    /**
     * Esconde camadas de fundo do modal (ex.: _3M8MNa_overlay) que ficam como
     * irmãs do diálogo e continuam bloqueando os cliques na cifra.
     */
    hideBackdropSiblings(el) {
      let node = el;
      for (let depth = 0; depth < 2 && node?.parentElement; depth += 1) {
        const parent = node.parentElement;
        if (
          !parent ||
          parent === document.body ||
          parent === document.documentElement ||
          parent.id === "apptab" ||
          parent.id === "app" ||
          parent.id === "root"
        ) {
          return;
        }
        let hidAny = false;
        for (const sibling of Array.from(parent.children)) {
          if (sibling === node || sibling.contains(node) || node.contains(sibling)) {
            continue;
          }
          if (!isBackdropOverlay(sibling)) {
            continue;
          }
          if (this.hideElement(sibling)) {
            hidAny = true;
          }
        }
        if (hidAny) {
          return;
        }
        node = parent;
      }
    }

    maybeResumePlayback() {
      const api = this.getApi();
      if (!api) {
        return;
      }
      const now = Date.now();
      const snapshot = api.getSnapshot?.();
      if (snapshot?.playing) {
        this.lastPlayingAt = now;
      }

      const recentlyPlaying = now - this.lastPlayingAt <= 2500;
      const userPausedRecently = now - this.lastUserPauseAt <= 1500;
      const onCooldown = now - this.lastResumeAt < 1500;

      if (!recentlyPlaying || userPausedRecently || onCooldown) {
        return;
      }

      if (this.resumeTimer !== null) {
        window.clearTimeout(this.resumeTimer);
      }

      this.resumeTimer = window.setTimeout(() => {
        this.resumeTimer = null;
        if (!this.enabled) {
          return;
        }
        const currentApi = this.getApi();
        const snap = currentApi?.getSnapshot?.();
        if (!snap?.available || snap.playing) {
          return;
        }
        if (Date.now() - this.lastUserPauseAt <= 1500) {
          return;
        }
        this.lastResumeAt = Date.now();
        currentApi.setPlaying?.(true);
      }, 80);
    }

    collectCandidates(root) {
      if (!root || root.nodeType !== 1) {
        return [];
      }
      const found = new Set();
      if (root.matches?.(EXPLICIT_POPUP_SELECTOR) || root.matches?.(CANDIDATE_SELECTOR)) {
        found.add(root);
      }
      if (typeof root.querySelectorAll === "function") {
        for (const el of root.querySelectorAll(EXPLICIT_POPUP_SELECTOR)) {
          found.add(el);
        }
        for (const el of root.querySelectorAll(CANDIDATE_SELECTOR)) {
          found.add(el);
        }
      }
      return Array.from(found);
    }

    scan(root = document.body) {
      if (!this.enabled || !root) {
        return 0;
      }
      const candidates = this.collectCandidates(root);
      let newlyBlocked = 0;

      for (const candidate of candidates) {
        if (this.hiddenElements.has(candidate)) {
          continue;
        }
        // Um popup já escondido não deve contar de novo por seus elementos internos.
        if (candidate.closest?.(`.${HIDDEN_CLASS}`)) {
          continue;
        }
        const kind = classifySitePopup(candidate);
        if (kind && this.handlePopupMatch(candidate, kind)) {
          newlyBlocked += 1;
        }
      }

      return newlyBlocked;
    }

    scheduleScan(delayMs = 40) {
      if (!this.enabled || this.scanTimer !== null) {
        return;
      }
      this.scanTimer = window.setTimeout(() => {
        this.scanTimer = null;
        if (this.enabled) {
          this.scan(document.body || document.documentElement);
        }
      }, delayMs);
    }

    startObserver() {
      this.stopObserver();
      const target = document.body || document.documentElement;
      if (!target || typeof MutationObserver !== "function") {
        return;
      }

      this.observer = new MutationObserver((mutations) => {
        if (!this.enabled || this.isApplyingChanges) {
          return;
        }

        let needsFullScan = false;
        for (const mutation of mutations) {
          const mTarget = mutation.target;
          if (
            mTarget?.nodeType === 1 &&
            (mTarget.classList?.contains(HIDDEN_CLASS) ||
              mTarget.closest?.("#sh-control-popover, .sh-picker-ui"))
          ) {
            continue;
          }
          if (mutation.type === "attributes" && mutation.attributeName?.startsWith("data-sh-")) {
            continue;
          }
          if (mutation.type === "childList" && mutation.addedNodes?.length) {
            for (const added of mutation.addedNodes) {
              if (added.nodeType === 1 && !added.closest?.("#sh-control-popover, .sh-picker-ui")) {
                this.scan(added);
              }
            }
          } else {
            needsFullScan = true;
          }
        }

        if (needsFullScan) {
          this.scheduleScan(40);
        }
      });

      this.observer.observe(target, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["hidden", "aria-hidden", "role", "aria-modal", "data-ad-status"]
      });
    }

    stopObserver() {
      if (this.observer) {
        this.observer.disconnect();
        this.observer = null;
      }
    }

    resetPageCount() {
      this.isApplyingChanges = true;
      try {
        this.clearPendingFollowAndRetryTimers();
        for (const el of this.hiddenElements) {
          el.classList?.remove(HIDDEN_CLASS);
        }
        this.hiddenElements.clear();
        this.countedElements = new WeakSet();
        this.blockedCount = 0;
        this.hasBlockedModal = false;
        this.pendingFollowSwitch = false;
        this.scrollTopAtSwitch = null;
        this.playheadActivityCount = 0;
        this.lastPlayheadActivityAt = 0;
        this.lastFollowScrollAt = 0;
        this.lastFollowCheckAt = 0;
        this.userScrollPauseUntil = 0;
        document.documentElement?.removeAttribute(POPUP_BLOCKED_ATTR);
        document.documentElement?.removeAttribute(SYNC_BLOCKED_ATTR);
        // Mantém o observador de playhead ativo entre navegações SPA; apenas
        // limpa a marcação dos nós antigos.
        this.clearActivePlayhead();
      } finally {
        this.isApplyingChanges = false;
      }
    }

    getBlockedCount() {
      return this.blockedCount;
    }

    destroy() {
      this.setEnabled(false);
    }
  }

  ns.SitePopupBlocker = SitePopupBlocker;
  ns.classifySitePopup = classifySitePopup;
  ns.findSafeDismissButton = findSafeDismissButton;
})();
