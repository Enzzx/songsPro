(() => {
  const ns = (window.SongsterrHelper = window.SongsterrHelper || {});

  const CONTROL_CATALOG = [
    {
      key: "solo",
      label: "Solo (faixa atual)",
      essential: false,
      patterns:
        /\b(solo(?:\s+(?:track|part|faixa(?:\s+atual)?))?|solad[oa]|reproduzir\s+faixa\s+atual\s+em\s+solo|tocar\s+faixa\s+atual\s+em\s+solo|control-solo|c-solo)\b/i
    },
    {
      key: "mute",
      label: "Silenciar faixa atual",
      essential: false,
      patterns:
        /\b(unmute[ds]?|mute[ds]?|silenciar(?:\s+(?:faixa(?:\s+atual)?|track))?|mutar(?:\s+faixa(?:\s+atual)?)?|silenciad[oa]|control-mute|c-mute)\b/i
    },
    {
      key: "play",
      label: "Reproduzir / Pausar",
      essential: true,
      patterns: /\b(play|pause|reproduz\w*|pausar|stop|tocar|iniciar|control-play|c-play)\b/i
    },
    {
      key: "restart",
      label: "Voltar ao início",
      essential: false,
      patterns: /\b(restart|rewind|beginning|back\s+to\s+(?:start|beginning)|previous|in[ií]cio|voltar|retroced\w*|recome[çc]ar|c-restart|c-rewind)\b/i
    },
    {
      key: "loop",
      label: "Loop",
      essential: true,
      patterns: /\b(loop|repeat|repetir|la[çc]o|control-loop|c-loop)\b/i
    },
    {
      key: "speed",
      label: "Velocidade",
      essential: true,
      patterns: /\b(speed|tempo|bpm|velocidade|andamento|control-speed|c-speed|c-tempo)\b|(?:^|[\s|])\d{2,3}%(?:$|[\s|])|(?:^|[\s|])\d+(?:\.\d+)?x(?:$|[\s|])/i
    },
    {
      key: "metronome",
      label: "Metrônomo",
      essential: true,
      patterns: /\b(metronome|metr[ôo]nomo|click\s*track|control-metronome|c-metronome)\b/i
    },
    {
      key: "countin",
      label: "Contagem inicial",
      essential: false,
      patterns: /\b(count[\s-]?in|contagem|control-countin|c-count-?in)\b/i
    },
    {
      key: "tracks",
      label: "Instrumentos / Faixas",
      essential: true,
      patterns: /\b(tracks?|instruments?|faixas?|guitars?|bass|drums?|vocals?|control-track|c-tracks?|c-instrument)\b/i
    },
    {
      key: "mixer",
      label: "Mixer / Volume",
      essential: true,
      patterns: /\b(mixer|volume|audio\s*mix|control-mixer|c-mixer|c-volume)\b/i
    },
    {
      key: "audio",
      label: "Áudio / Synth / Original",
      essential: false,
      patterns: /\b(synth|sintetizador|original|youtube|backing|audio\s*source|som|c-audio|c-synth)\b/i
    },
    {
      key: "chords",
      label: "Acordes / Cifra",
      essential: false,
      patterns: /\b(chords?|acordes?|cifras?|control-chord|c-chords?)\b/i
    },
    {
      key: "fretboard",
      label: "Braço / Fretboard",
      essential: false,
      patterns: /\b(fretboard|bra[çc]o|neck|c-fretboard)\b/i
    },
    {
      key: "transpose",
      label: "Transpor / Afinação",
      essential: false,
      patterns: /\b(transpose|pitch|tuning|afina[çc][ãa]o|capo|semitones?|tom|c-transpose|c-pitch|c-tuning)\b/i
    },
    {
      key: "fullscreen",
      label: "Tela cheia",
      essential: false,
      patterns: /\b(fullscreen|full[\s-]?screen|tela\s*cheia|control-fullscreen|c-fullscreen)\b/i
    },
    {
      key: "download",
      label: "Baixar tablatura (.gp)",
      essential: false,
      patterns:
        /\b(download(?:\s+(?:tab|tablature))?|baixar(?:\s+(?:tablatura|cifra))?|export(?:ar)?(?:\s+(?:tablatura|cifra))?|salvar\s+(?:tablatura|cifra)|control-export|control-download|c-export|c-download)\b/i
    },
    {
      key: "print",
      label: "Imprimir tablatura",
      essential: false,
      patterns: /\b(print|imprimir|control-print|c-print)\b/i
    },
    {
      key: "favorite",
      label: "Favoritar",
      essential: false,
      patterns: /\b(favorites?|fav|star|bookmark|favorit\w*)\b/i
    },
    {
      key: "edit",
      label: "Editar",
      essential: false,
      patterns: /\b(edit|editar|revisions?)\b/i
    },
    {
      key: "share",
      label: "Compartilhar",
      essential: false,
      patterns: /\b(share|compartilhar)\b/i
    },
    {
      key: "settings",
      label: "Configurações",
      essential: false,
      patterns: /\b(settings?|config\w*|more|options?|op[çc][õo]es|prefer[êe]ncias|c-settings?|c-more)\b/i
    }
  ];

  const SAFE_SVG_TAGS = new Set([
    "svg",
    "g",
    "path",
    "circle",
    "rect",
    "line",
    "polyline",
    "polygon",
    "ellipse",
    "defs",
    "lineargradient",
    "radialgradient",
    "stop",
    "clippath",
    "mask",
    "use",
    "title"
  ]);

  const SAFE_SVG_ATTRS = new Set([
    "viewbox",
    "width",
    "height",
    "fill",
    "fill-opacity",
    "fill-rule",
    "clip-rule",
    "stroke",
    "stroke-width",
    "stroke-linecap",
    "stroke-linejoin",
    "stroke-dasharray",
    "stroke-dashoffset",
    "stroke-opacity",
    "opacity",
    "d",
    "cx",
    "cy",
    "r",
    "rx",
    "ry",
    "x",
    "y",
    "x1",
    "y1",
    "x2",
    "y2",
    "points",
    "transform",
    "xmlns",
    "preserveaspectratio",
    "offset",
    "stop-color",
    "stop-opacity",
    "aria-hidden"
  ]);

  function normalizeText(value) {
    return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
  }

  function getDirectShortText(el) {
    if (!el) {
      return "";
    }
    const text = normalizeText(el.textContent || "");
    return text.length > 0 && text.length <= 40 ? text : "";
  }

  function getControlHintText(el) {
    if (!el) {
      return "";
    }
    const parts = [];
    const attrs = [
      "id",
      "aria-label",
      "title",
      "data-testid",
      "data-cy",
      "name",
      "data-tooltip",
      "data-tooltip-content"
    ];
    for (const attr of attrs) {
      const val = normalizeText(el.getAttribute?.(attr));
      if (val) {
        parts.push(val);
      }
    }

    // Se o elemento pai imediato envolve apenas este botão (ex.: <div id="c-play"><button/></div>),
    // aproveita os atributos identificadores do wrapper.
    const parent = el.parentElement;
    if (parent && parent.tagName !== "BODY" && parent.tagName !== "HTML") {
      const siblingInteractives = parent.querySelectorAll?.('button, [role="button"], a[href]');
      if (siblingInteractives && siblingInteractives.length === 1) {
        for (const attr of [
          "id",
          "aria-label",
          "title",
          "data-testid",
          "data-tooltip",
          "data-tooltip-content"
        ]) {
          const pVal = normalizeText(parent.getAttribute?.(attr));
          if (pVal) {
            parts.push(pVal);
          }
        }
      }
    }

    const svg = el.querySelector?.("svg");
    if (svg) {
      for (const attr of ["data-icon", "aria-label"]) {
        const sVal = normalizeText(svg.getAttribute?.(attr));
        if (sVal) {
          parts.push(sVal);
        }
      }
      const svgTitle = svg.querySelector?.("title");
      if (svgTitle) {
        const titleText = normalizeText(svgTitle.textContent);
        if (titleText) {
          parts.push(titleText);
        }
      }
      const useEl = svg.querySelector?.("use");
      if (useEl) {
        const href = normalizeText(useEl.getAttribute?.("href") || useEl.getAttribute?.("xlink:href"));
        if (href) {
          parts.push(href.replace(/^#/, ""));
        }
      }
    }

    const shortText = getDirectShortText(el);
    if (shortText) {
      parts.push(shortText);
    }

    return parts.join(" | ");
  }

  function isPanelHandle(el) {
    if (!el) {
      return false;
    }
    if (el.id === "controls-panel-handle") {
      return true;
    }
    const hint = getControlHintText(el);
    if (!hint) {
      return false;
    }
    const isHandleHint = /controls?-?panel-?handle|collapse|fold|recolher|expandir/i.test(hint);
    if (!isHandleHint) {
      return false;
    }
    // Não confundir com um controle real de reprodução/loop/etc.
    const playbackMatch = CONTROL_CATALOG.some((entry) => entry.patterns.test(hint));
    return !playbackMatch;
  }

  function slugify(text) {
    return normalizeText(text)
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 32);
  }

  function ensureUniqueKey(baseKey, usedKeys) {
    if (!usedKeys || typeof usedKeys.has !== "function" || typeof usedKeys.add !== "function") {
      return baseKey;
    }
    if (!usedKeys.has(baseKey)) {
      usedKeys.add(baseKey);
      return baseKey;
    }
    let counter = 2;
    while (usedKeys.has(`${baseKey}-${counter}`)) {
      counter += 1;
    }
    const unique = `${baseKey}-${counter}`;
    usedKeys.add(unique);
    return unique;
  }

  function getFriendlyNativeLabel(el, fallbackIndex) {
    const aria = normalizeText(el.getAttribute?.("aria-label"));
    if (aria) {
      return aria;
    }
    const title = normalizeText(el.getAttribute?.("title"));
    if (title) {
      return title;
    }
    const parent = el.parentElement;
    if (parent && parent.tagName !== "BODY" && parent.tagName !== "HTML") {
      const siblingInteractives = parent.querySelectorAll?.('button, [role="button"], a[href]');
      if (siblingInteractives && siblingInteractives.length === 1) {
        const pAria = normalizeText(parent.getAttribute?.("aria-label"));
        if (pAria) {
          return pAria;
        }
        const pTitle = normalizeText(parent.getAttribute?.("title"));
        if (pTitle) {
          return pTitle;
        }
      }
    }
    const svgTitle = normalizeText(el.querySelector?.("svg > title")?.textContent);
    if (svgTitle) {
      return svgTitle;
    }
    const shortText = getDirectShortText(el);
    if (shortText) {
      return shortText;
    }
    return `Controle ${fallbackIndex + 1}`;
  }

  function identifyControl(el, index, usedKeys) {
    const hint = getControlHintText(el);
    const nativeLabel = getFriendlyNativeLabel(el, index);

    for (const item of CONTROL_CATALOG) {
      if (item.patterns.test(hint)) {
        const key = ensureUniqueKey(item.key, usedKeys);
        return {
          key,
          catalogKey: item.key,
          label: item.label,
          nativeLabel,
          essential: item.essential,
          recognized: true
        };
      }
    }

    const rawSlug = slugify(
      el.getAttribute?.("data-testid") ||
        el.getAttribute?.("aria-label") ||
        el.getAttribute?.("title") ||
        getDirectShortText(el) ||
        el.id
    );
    const baseKey = rawSlug ? `custom-${rawSlug}` : `control-${index}`;
    const key = ensureUniqueKey(baseKey, usedKeys);

    return {
      key,
      catalogKey: null,
      label: nativeLabel,
      nativeLabel,
      essential: false,
      recognized: false
    };
  }

  function extractShortValueText(el) {
    if (!el) {
      return "";
    }
    const candidates = [];
    const text = normalizeText(el.textContent || "");
    if (text && text.length <= 12) {
      candidates.push(text);
    }

    const children = el.querySelectorAll?.("span, div, strong, b") || [];
    for (const child of children) {
      if (child.closest("svg")) {
        continue;
      }
      const childText = normalizeText(child.textContent || "");
      if (childText && childText.length <= 12) {
        candidates.push(childText);
      }
    }

    for (const candidate of candidates) {
      if (/^(\d{1,3}%|\d+(\.\d+)?x|\d{2,3}\s*bpm|\d{1,3}|[A-G][#b]?)$/i.test(candidate)) {
        return candidate;
      }
    }

    if (text && text.length <= 8 && !el.querySelector?.("svg")) {
      return text;
    }
    return "";
  }

  const SVG_SHAPE_TAGS = new Set([
    "path",
    "circle",
    "rect",
    "line",
    "polyline",
    "polygon",
    "ellipse"
  ]);

  function normalizeSvgPaint(paintVal) {
    if (!paintVal) {
      return "";
    }
    const trimmed = String(paintVal).trim();
    if (!trimmed || trimmed === "none" || trimmed === "transparent" || trimmed === "rgba(0, 0, 0, 0)") {
      return "none";
    }
    if (trimmed === "currentColor") {
      return "currentColor";
    }
    const rgbMatch = trimmed.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/i);
    if (rgbMatch) {
      const r = Number(rgbMatch[1]);
      const g = Number(rgbMatch[2]);
      const b = Number(rgbMatch[3]);
      const a = rgbMatch[4] !== undefined ? parseFloat(rgbMatch[4]) : 1;
      if (a <= 0.05) {
        return "none";
      }
      if (Math.max(r, g, b) - Math.min(r, g, b) <= 24) {
        return "currentColor";
      }
    }
    return trimmed;
  }

  function isVisiblePaintAttr(val) {
    if (!val) {
      return false;
    }
    const lower = String(val).trim().toLowerCase();
    return lower !== "" && lower !== "none" && lower !== "transparent" && lower !== "rgba(0, 0, 0, 0)";
  }

  function hasVisibleSvgPaint(svgEl) {
    if (!svgEl || typeof svgEl.querySelectorAll !== "function") {
      return false;
    }
    const shapes = Array.from(
      svgEl.querySelectorAll("path, circle, rect, line, polyline, polygon, ellipse, use")
    );
    for (const shape of shapes) {
      if (shape.tagName?.toLowerCase() === "use") {
        // Referências externas de sprite não são inlinadas pelo sanitizador.
        // Só consideramos um <use> visível se ele apontar para um símbolo local.
        const href = (
          shape.getAttribute?.("href") ||
          shape.getAttribute?.("xlink:href") ||
          ""
        ).trim();
        if (href.startsWith("#")) {
          return true;
        }
        continue;
      }
      const fillAttr = shape.getAttribute?.("fill");
      const strokeAttr = shape.getAttribute?.("stroke");
      if (isVisiblePaintAttr(fillAttr) || isVisiblePaintAttr(strokeAttr)) {
        return true;
      }
    }
    return false;
  }

  function inlineUseElement(origUse, doc, depth, viewBoxHintRef) {
    if (!origUse || depth >= 3 || typeof doc?.getElementById !== "function") {
      return null;
    }
    const rawHref = (
      origUse.getAttribute?.("href") ||
      origUse.getAttribute?.("xlink:href") ||
      ""
    ).trim();
    if (!rawHref.startsWith("#")) {
      return null;
    }
    const refId = rawHref.slice(1);
    if (!refId) {
      return null;
    }
    const refTarget = doc.getElementById(refId);
    if (!refTarget) {
      return null;
    }

    const refTag = refTarget.tagName ? refTarget.tagName.toLowerCase() : "";
    if (viewBoxHintRef && !viewBoxHintRef.value) {
      const symVb = refTarget.getAttribute?.("viewBox");
      if (symVb) {
        viewBoxHintRef.value = symVb;
      }
    }

    const x = parseFloat(origUse.getAttribute?.("x") || "0") || 0;
    const y = parseFloat(origUse.getAttribute?.("y") || "0") || 0;

    if (refTag === "symbol" || refTag === "svg" || refTag === "g") {
      const group = doc.createElementNS("http://www.w3.org/2000/svg", "g");
      if (x !== 0 || y !== 0) {
        group.setAttribute("transform", `translate(${x} ${y})`);
      }
      for (const child of Array.from(refTarget.childNodes || [])) {
        if (child.nodeType === 1) {
          const sanitizedChild = sanitizeSvgNode(child, doc, depth + 1, viewBoxHintRef);
          if (sanitizedChild) {
            group.appendChild(sanitizedChild);
          }
        }
      }
      return group.childNodes.length > 0 ? group : null;
    }

    const single = sanitizeSvgNode(refTarget, doc, depth + 1, viewBoxHintRef);
    if (single && (x !== 0 || y !== 0)) {
      const group = doc.createElementNS("http://www.w3.org/2000/svg", "g");
      group.setAttribute("transform", `translate(${x} ${y})`);
      group.appendChild(single);
      return group;
    }
    return single;
  }

  function sanitizeSvgNode(origNode, doc, depth = 0, viewBoxHintRef = null) {
    const tag = origNode.tagName ? origNode.tagName.toLowerCase() : "";
    if (!SAFE_SVG_TAGS.has(tag)) {
      return null;
    }

    if (tag === "use") {
      // Só mantém <use> se conseguirmos inlinar o símbolo local. Referências
      // externas (sprites do Songsterr) ficariam invisíveis no painel.
      const inlined = inlineUseElement(origNode, doc, depth, viewBoxHintRef);
      return inlined || null;
    }

    const clean = doc.createElementNS("http://www.w3.org/2000/svg", tag === "svg" ? "svg" : tag);

    for (const attr of Array.from(origNode.attributes || [])) {
      const lowerName = attr.name.toLowerCase();
      if (lowerName.startsWith("on") || lowerName === "class" || lowerName === "style") {
        continue;
      }
      if (lowerName === "href" || lowerName === "xlink:href") {
        const val = attr.value.trim();
        if (!val.startsWith("#")) {
          continue;
        }
        clean.setAttribute("href", val);
        if (typeof clean.setAttributeNS === "function") {
          clean.setAttributeNS("http://www.w3.org/1999/xlink", "xlink:href", val);
        }
        continue;
      }
      if (SAFE_SVG_ATTRS.has(lowerName)) {
        clean.setAttribute(attr.name, attr.value);
      }
    }

    const computed =
      typeof window !== "undefined" && typeof window.getComputedStyle === "function"
        ? window.getComputedStyle(origNode)
        : null;

    if (SVG_SHAPE_TAGS.has(tag)) {
      const rawFillAttr = origNode.getAttribute?.("fill");
      if (rawFillAttr === "currentColor") {
        clean.setAttribute("fill", "currentColor");
      } else if (computed?.fill) {
        const normalizedFill = normalizeSvgPaint(computed.fill);
        if (normalizedFill) {
          clean.setAttribute("fill", normalizedFill);
        }
      } else if (!rawFillAttr) {
        clean.setAttribute("fill", "currentColor");
      } else if (rawFillAttr === "#000" || rawFillAttr === "#000000" || rawFillAttr.toLowerCase() === "black") {
        clean.setAttribute("fill", "currentColor");
      }

      if (computed?.stroke) {
        const normalizedStroke = normalizeSvgPaint(computed.stroke);
        if (normalizedStroke && normalizedStroke !== "none") {
          clean.setAttribute("stroke", normalizedStroke);
          const sw = parseFloat(computed.strokeWidth);
          if (sw > 0 && !clean.getAttribute("stroke-width")) {
            clean.setAttribute("stroke-width", computed.strokeWidth);
          }
        }
      } else if (clean.getAttribute("stroke")) {
        const normalizedAttrStroke = normalizeSvgPaint(clean.getAttribute("stroke"));
        if (normalizedAttrStroke) {
          clean.setAttribute("stroke", normalizedAttrStroke);
        }
      }
    } else if (tag === "svg" && computed?.fill) {
      const rootFill = normalizeSvgPaint(computed.fill);
      if (rootFill) {
        clean.setAttribute("fill", rootFill);
      }
    }

    for (const child of Array.from(origNode.childNodes || [])) {
      if (child.nodeType === 1) {
        const sanitizedChild = sanitizeSvgNode(child, doc, depth + 1, viewBoxHintRef);
        if (sanitizedChild) {
          clean.appendChild(sanitizedChild);
        }
      } else if (child.nodeType === 3 && tag === "title") {
        clean.appendChild(doc.createTextNode(child.textContent || ""));
      }
    }

    return clean;
  }

  function parseNumericDimension(raw) {
    if (!raw) {
      return null;
    }
    const match = String(raw).trim().match(/^(\d+(?:\.\d+)?)(?:px)?$/i);
    if (!match) {
      return null;
    }
    const num = Number(match[1]);
    return num > 0 ? num : null;
  }

  function cloneSanitizedSvg(nativeEl) {
    if (!nativeEl || typeof nativeEl.querySelector !== "function") {
      return null;
    }
    const svg = nativeEl.querySelector("svg");
    if (!svg) {
      return null;
    }
    const doc = nativeEl.ownerDocument || document;
    const viewBoxHintRef = { value: "" };
    const sanitized = sanitizeSvgNode(svg, doc, 0, viewBoxHintRef);
    if (!sanitized) {
      return null;
    }

    if (!sanitized.getAttribute("viewBox")) {
      if (viewBoxHintRef.value) {
        sanitized.setAttribute("viewBox", viewBoxHintRef.value);
      } else {
        const w = parseNumericDimension(sanitized.getAttribute("width"));
        const h = parseNumericDimension(sanitized.getAttribute("height"));
        if (w && h) {
          sanitized.setAttribute("viewBox", `0 0 ${w} ${h}`);
        } else if (typeof svg.getBoundingClientRect === "function") {
          const rect = svg.getBoundingClientRect();
          if (rect && rect.width >= 8 && rect.height >= 8) {
            sanitized.setAttribute("viewBox", `0 0 ${Math.round(rect.width)} ${Math.round(rect.height)}`);
          } else {
            sanitized.setAttribute("viewBox", "0 0 24 24");
          }
        } else {
          sanitized.setAttribute("viewBox", "0 0 24 24");
        }
      }
    }

    sanitized.removeAttribute("width");
    sanitized.removeAttribute("height");
    sanitized.setAttribute("aria-hidden", "true");

    if (!hasVisibleSvgPaint(sanitized)) {
      return null;
    }

    return sanitized;
  }

  const BUILTIN_ICON_DEFS = {
    play: [{ tag: "polygon", attrs: { points: "7,5 19,12 7,19", fill: "currentColor" } }],
    restart: [
      { tag: "rect", attrs: { x: "5", y: "6", width: "2.5", height: "12", rx: "1", fill: "currentColor" } },
      { tag: "polygon", attrs: { points: "18,6 9,12 18,18", fill: "currentColor" } }
    ],
    loop: [
      { tag: "path", attrs: { d: "M17 2l4 4-4 4", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round" } },
      { tag: "path", attrs: { d: "M3 11V9a4 4 0 0 1 4-4h14", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round" } },
      { tag: "path", attrs: { d: "M7 22l-4-4 4-4", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round" } },
      { tag: "path", attrs: { d: "M21 13v2a4 4 0 0 1-4 4H3", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round" } }
    ],
    speed: [
      { tag: "path", attrs: { d: "M12 4a9 9 0 0 0-9 9c0 2.6 1.1 5 2.9 6.6h12.2A9 9 0 0 0 21 13a9 9 0 0 0-9-9z", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linejoin": "round" } },
      { tag: "line", attrs: { x1: "12", y1: "13", x2: "16.5", y2: "8.5", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round" } },
      { tag: "circle", attrs: { cx: "12", cy: "13", r: "1.6", fill: "currentColor" } }
    ],
    metronome: [
      { tag: "path", attrs: { d: "M7 20L10.5 4h3L17 20H7z", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linejoin": "round" } },
      { tag: "line", attrs: { x1: "12", y1: "16", x2: "18", y2: "7", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round" } }
    ],
    countin: [
      { tag: "circle", attrs: { cx: "12", cy: "13", r: "8", fill: "none", stroke: "currentColor", "stroke-width": "2" } },
      { tag: "line", attrs: { x1: "12", y1: "13", x2: "12", y2: "8.5", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round" } },
      { tag: "line", attrs: { x1: "9.5", y1: "2.5", x2: "14.5", y2: "2.5", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round" } }
    ],
    tracks: [
      { tag: "path", attrs: { d: "M9 18V5l11-2v13", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round" } },
      { tag: "circle", attrs: { cx: "6.5", cy: "18", r: "2.5", fill: "currentColor" } },
      { tag: "circle", attrs: { cx: "17.5", cy: "16", r: "2.5", fill: "currentColor" } }
    ],
    mixer: [
      { tag: "line", attrs: { x1: "6", y1: "4", x2: "6", y2: "20", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round" } },
      { tag: "circle", attrs: { cx: "6", cy: "9", r: "2.2", fill: "currentColor" } },
      { tag: "line", attrs: { x1: "12", y1: "4", x2: "12", y2: "20", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round" } },
      { tag: "circle", attrs: { cx: "12", cy: "15", r: "2.2", fill: "currentColor" } },
      { tag: "line", attrs: { x1: "18", y1: "4", x2: "18", y2: "20", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round" } },
      { tag: "circle", attrs: { cx: "18", cy: "10", r: "2.2", fill: "currentColor" } }
    ],
    audio: [
      { tag: "polygon", attrs: { points: "4,9 9,9 14,5 14,19 9,15 4,15", fill: "currentColor" } },
      { tag: "path", attrs: { d: "M17.5 8.5a5 5 0 0 1 0 7", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round" } }
    ],
    chords: [
      { tag: "rect", attrs: { x: "5", y: "4", width: "14", height: "16", rx: "2", fill: "none", stroke: "currentColor", "stroke-width": "2" } },
      { tag: "line", attrs: { x1: "9.5", y1: "4", x2: "9.5", y2: "20", stroke: "currentColor", "stroke-width": "1.6" } },
      { tag: "line", attrs: { x1: "14.5", y1: "4", x2: "14.5", y2: "20", stroke: "currentColor", "stroke-width": "1.6" } },
      { tag: "line", attrs: { x1: "5", y1: "10", x2: "19", y2: "10", stroke: "currentColor", "stroke-width": "1.6" } },
      { tag: "circle", attrs: { cx: "9.5", cy: "14", r: "1.6", fill: "currentColor" } }
    ],
    fretboard: [
      { tag: "rect", attrs: { x: "3", y: "6", width: "18", height: "12", rx: "2", fill: "none", stroke: "currentColor", "stroke-width": "2" } },
      { tag: "line", attrs: { x1: "9", y1: "6", x2: "9", y2: "18", stroke: "currentColor", "stroke-width": "1.6" } },
      { tag: "line", attrs: { x1: "15", y1: "6", x2: "15", y2: "18", stroke: "currentColor", "stroke-width": "1.6" } },
      { tag: "circle", attrs: { cx: "12", cy: "12", r: "1.8", fill: "currentColor" } }
    ],
    transpose: [
      { tag: "path", attrs: { d: "M7 4v16M7 4l-3 3M7 4l3 3", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round" } },
      { tag: "path", attrs: { d: "M17 20V4M17 20l-3-3M17 20l3-3", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round" } }
    ],
    fullscreen: [
      { tag: "path", attrs: { d: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round" } }
    ],
    print: [
      { tag: "path", attrs: { d: "M6 9V4h12v5M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linejoin": "round" } },
      { tag: "rect", attrs: { x: "6", y: "14", width: "12", height: "6", fill: "none", stroke: "currentColor", "stroke-width": "2" } }
    ],
    favorite: [
      { tag: "path", attrs: { d: "M12 20.5l-7.2-6.8a4.7 4.7 0 0 1 6.7-6.6L12 7.6l.5-.5a4.7 4.7 0 0 1 6.7 6.6z", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linejoin": "round" } }
    ],
    edit: [
      { tag: "path", attrs: { d: "M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3z", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linejoin": "round" } }
    ],
    share: [
      { tag: "circle", attrs: { cx: "18", cy: "5", r: "2.5", fill: "currentColor" } },
      { tag: "circle", attrs: { cx: "6", cy: "12", r: "2.5", fill: "currentColor" } },
      { tag: "circle", attrs: { cx: "18", cy: "19", r: "2.5", fill: "currentColor" } },
      { tag: "line", attrs: { x1: "8.2", y1: "10.8", x2: "15.8", y2: "6.2", stroke: "currentColor", "stroke-width": "2" } },
      { tag: "line", attrs: { x1: "8.2", y1: "13.2", x2: "15.8", y2: "17.8", stroke: "currentColor", "stroke-width": "2" } }
    ],
    settings: [
      { tag: "circle", attrs: { cx: "12", cy: "12", r: "3", fill: "none", stroke: "currentColor", "stroke-width": "2" } },
      { tag: "path", attrs: { d: "M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M18.4 5.6l-1.8 1.8M7.4 16.6l-1.8 1.8", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round" } }
    ],
    structure: [
      { tag: "circle", attrs: { cx: "4.5", cy: "6.5", r: "1.6", fill: "currentColor" } },
      { tag: "line", attrs: { x1: "9", y1: "6.5", x2: "20.5", y2: "6.5", stroke: "currentColor", "stroke-width": "2.2", "stroke-linecap": "round" } },
      { tag: "circle", attrs: { cx: "4.5", cy: "12", r: "1.6", fill: "currentColor" } },
      { tag: "line", attrs: { x1: "9", y1: "12", x2: "20.5", y2: "12", stroke: "currentColor", "stroke-width": "2.2", "stroke-linecap": "round" } },
      { tag: "circle", attrs: { cx: "4.5", cy: "17.5", r: "1.6", fill: "currentColor" } },
      { tag: "line", attrs: { x1: "9", y1: "17.5", x2: "20.5", y2: "17.5", stroke: "currentColor", "stroke-width": "2.2", "stroke-linecap": "round" } }
    ],
    default: [
      { tag: "circle", attrs: { cx: "8", cy: "8", r: "2", fill: "currentColor" } },
      { tag: "circle", attrs: { cx: "16", cy: "8", r: "2", fill: "currentColor" } },
      { tag: "circle", attrs: { cx: "8", cy: "16", r: "2", fill: "currentColor" } },
      { tag: "circle", attrs: { cx: "16", cy: "16", r: "2", fill: "currentColor" } }
    ]
  };

  function createBuiltinIconSvg(catalogKey, doc = document) {
    const defs =
      (catalogKey && BUILTIN_ICON_DEFS[catalogKey]) || BUILTIN_ICON_DEFS.default;
    if (!defs || !doc?.createElementNS) {
      return null;
    }
    const svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    for (const def of defs) {
      const shape = doc.createElementNS("http://www.w3.org/2000/svg", def.tag);
      for (const [k, v] of Object.entries(def.attrs)) {
        shape.setAttribute(k, v);
      }
      svg.appendChild(shape);
    }
    return svg;
  }

  function isNativeControlActive(el) {
    if (!el) {
      return false;
    }
    if (el.getAttribute?.("aria-pressed") === "true") {
      return true;
    }
    if (el.getAttribute?.("aria-checked") === "true") {
      return true;
    }
    if (el.getAttribute?.("data-active") === "true") {
      return true;
    }
    const dataState = (el.getAttribute?.("data-state") || "").toLowerCase();
    if (dataState === "on" || dataState === "active" || dataState === "checked" || dataState === "open") {
      return true;
    }
    try {
      if (el.matches?.("input:checked")) {
        return true;
      }
    } catch {
      // ignore invalid selector contexts
    }
    const className = typeof el.className === "string" ? el.className : "";
    if (/(^|[\s_-])(active|selected|checked|enabled|is-active|is-on)([\s_-]|$)/i.test(className)) {
      return true;
    }
    return false;
  }

  function escapeCssIdent(ident) {
    if (typeof CSS !== "undefined" && typeof CSS.escape === "function") {
      return CSS.escape(ident);
    }
    return String(ident).replace(/([ !"#$%&'()*+,./:;<=>?@[\\\]^`{|}~])/g, "\\$1");
  }

  function isLikelyRandomId(id) {
    if (!id) {
      return true;
    }
    if (/^[a-z0-9]{12,}$/i.test(id) && !/[_-]/.test(id)) {
      return true;
    }
    if (/^(:r\d+:|ember\d+|react-)/i.test(id)) {
      return true;
    }
    return false;
  }

  function buildStableSelector(el) {
    if (!el || el.nodeType !== 1) {
      return "";
    }
    const doc = el.ownerDocument || document;

    if (el.id && !isLikelyRandomId(el.id)) {
      const sel = `#${escapeCssIdent(el.id)}`;
      try {
        if (doc.querySelectorAll(sel).length === 1) {
          return sel;
        }
      } catch {
        // continue
      }
    }

    const testId = el.getAttribute?.("data-testid");
    if (testId) {
      const sel = `[data-testid="${escapeCssIdent(testId)}"]`;
      try {
        if (doc.querySelectorAll(sel).length === 1) {
          return sel;
        }
      } catch {
        // continue
      }
    }

    const ariaLabel = el.getAttribute?.("aria-label");
    if (ariaLabel) {
      const sel = `${el.tagName.toLowerCase()}[aria-label="${ariaLabel.replace(/"/g, '\\"')}"]`;
      try {
        if (doc.querySelectorAll(sel).length === 1) {
          return sel;
        }
      } catch {
        // continue
      }
    }

    const parts = [];
    let current = el;
    let depth = 0;

    while (current && current.nodeType === 1 && current !== doc.body && depth < 6) {
      if (current !== el && current.id && !isLikelyRandomId(current.id)) {
        parts.unshift(`#${escapeCssIdent(current.id)}`);
        break;
      }

      const tag = current.tagName.toLowerCase();
      let index = 1;
      let sibling = current.previousElementSibling;
      while (sibling) {
        if (sibling.tagName.toLowerCase() === tag) {
          index += 1;
        }
        sibling = sibling.previousElementSibling;
      }
      parts.unshift(`${tag}:nth-of-type(${index})`);
      current = current.parentElement;
      depth += 1;
    }

    if (parts.length === 0) {
      return "";
    }
    if (!parts[0].startsWith("#")) {
      parts.unshift("body");
    }
    return parts.join(" > ");
  }

  const REPLACEABLE_CONTROLS_META = [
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

  const REPLACEABLE_CONTROL_KEYS = REPLACEABLE_CONTROLS_META.map((item) => item.key);

  ns.CONTROL_CATALOG = CONTROL_CATALOG;
  ns.REPLACEABLE_CONTROL_KEYS = REPLACEABLE_CONTROL_KEYS;
  ns.REPLACEABLE_CONTROLS_META = REPLACEABLE_CONTROLS_META;
  ns.getControlHintText = getControlHintText;
  ns.isPanelHandle = isPanelHandle;
  ns.identifyControl = identifyControl;
  ns.extractShortValueText = extractShortValueText;
  ns.cloneSanitizedSvg = cloneSanitizedSvg;
  ns.createBuiltinIconSvg = createBuiltinIconSvg;
  ns.isNativeControlActive = isNativeControlActive;
  ns.buildStableSelector = buildStableSelector;
})();
