(() => {
  const ns = (window.SongsterrHelper = window.SongsterrHelper || {});

  const USER_SCROLL_GUARD_MS = 2800;
  const DOM_SCAN_DEBOUNCE_MS = 350;

  function normalizeText(value) {
    return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
  }

  function stripAccents(value) {
    return String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
  }

  function getTopHeaderBottom(vh) {
    const candidates = document.querySelectorAll("header, [data-controls-top-panel]");
    let maxBottom = 0;
    for (const el of candidates) {
      if (!el || !el.isConnected) continue;
      if (el.closest?.("#sh-structure-sidebar, .sh-blocked-popup")) continue;
      const style = window.getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") continue;
      if (style.position !== "fixed" && style.position !== "sticky") continue;
      const rect = el.getBoundingClientRect();
      if (rect.height <= 0 || rect.width <= 0) continue;
      if (rect.top <= 16 && rect.bottom > 0 && rect.bottom <= vh * 0.25) {
        if (rect.bottom > maxBottom) {
          maxBottom = rect.bottom;
        }
      }
    }
    return Math.max(0, Math.min(88, Math.round(maxBottom)));
  }

  function estimateStaffTopY(svg, svgRect) {
    let minY = Infinity;
    let maxY = -Infinity;
    const minLineWidth = Math.max(40, (svgRect.width || 300) * 0.25);

    const lines = svg.querySelectorAll("line");
    for (const line of lines) {
      const y1 = parseFloat(line.getAttribute("y1"));
      const y2 = parseFloat(line.getAttribute("y2"));
      const x1 = parseFloat(line.getAttribute("x1"));
      const x2 = parseFloat(line.getAttribute("x2"));
      if (!Number.isFinite(y1) || !Number.isFinite(y2) || !Number.isFinite(x1) || !Number.isFinite(x2)) {
        continue;
      }
      if (Math.abs(y1 - y2) <= 1.5 && Math.abs(x2 - x1) >= minLineWidth) {
        if (y1 < minY) minY = y1;
        if (y1 > maxY) maxY = y1;
      }
    }

    if (Number.isFinite(minY)) {
      return { staffTopY: minY, staffBottomY: Number.isFinite(maxY) ? maxY : minY + 60, inSvgCoords: true };
    }

    // Fallback: horizontal staff lines drawn as <path d="M x y H x2 ..."> or <path d="M x y L x2 y">
    const paths = svg.querySelectorAll("path");
    for (const path of paths) {
      const d = path.getAttribute("d") || "";
      const hMatch = d.match(/^M\s*(-?[\d.]+)[,\s]+(-?[\d.]+)\s*[Hh]\s*(-?[\d.]+)/);
      if (hMatch) {
        const y = parseFloat(hMatch[2]);
        const len = Math.abs(parseFloat(hMatch[3]) - parseFloat(hMatch[1]));
        if (Number.isFinite(y) && len >= minLineWidth) {
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
        continue;
      }
      const lMatch = d.match(/^M\s*(-?[\d.]+)[,\s]+(-?[\d.]+)\s*[Ll]\s*(-?[\d.]+)[,\s]+(-?[\d.]+)/);
      if (lMatch) {
        const y1 = parseFloat(lMatch[2]);
        const y2 = parseFloat(lMatch[4]);
        const len = Math.abs(parseFloat(lMatch[3]) - parseFloat(lMatch[1]));
        if (Number.isFinite(y1) && Number.isFinite(y2) && Math.abs(y1 - y2) <= 1.5 && len >= minLineWidth) {
          if (y1 < minY) minY = y1;
          if (y1 > maxY) maxY = y1;
        }
      }
    }

    if (Number.isFinite(minY)) {
      return { staffTopY: minY, staffBottomY: Number.isFinite(maxY) ? maxY : minY + 60, inSvgCoords: true };
    }

    // Last resort: use viewport-space top 45% of the SVG box
    return {
      staffTopY: svgRect.top + svgRect.height * 0.45,
      staffBottomY: svgRect.top + svgRect.height * 0.9,
      inSvgCoords: false
    };
  }

  function isExcludedDomLabel(text, trackNamesSet) {
    if (!text || text.length < 2 || text.length > 48) {
      return true;
    }
    if (/^\d+$/.test(text) || /^[\d\s.\-/x×()]+$/i.test(text)) {
      return true;
    }
    // Tempo markings like "= 120", "♩= 94", "120 bpm"
    if (/(?:[♩♪♫𝅗𝅥𝅘𝅥𝅮]\s*=|=\s*\d{2,3}\b|\bbpm\b)/i.test(text)) {
      return true;
    }
    // Tuning / TAB labels
    if (/^(?:tab|t\s+a\s+b|std|standard|drop\s+[a-g][#b]?|capo\s*\d*)$/i.test(text)) {
      return true;
    }
    const lower = stripAccents(text).toLowerCase();
    if (trackNamesSet.has(lower)) {
      return true;
    }
    return false;
  }

  function readTextCoord(el) {
    const x = parseFloat(el.getAttribute("x"));
    const y = parseFloat(el.getAttribute("y"));
    if (Number.isFinite(x) && Number.isFinite(y)) {
      return { x, y, valid: true };
    }
    return { x: 0, y: 0, valid: false };
  }

  function scanDomTablatureSections(totalMeasures, tracksMeta) {
    const root = document.getElementById("tablature");
    const validator = ns.SongStructure?.isValidSectionTextCandidate;
    if (!root || typeof validator !== "function") {
      return [];
    }

    const trackNamesSet = new Set();
    if (Array.isArray(tracksMeta)) {
      for (const t of tracksMeta) {
        if (t?.name) trackNamesSet.add(stripAccents(normalizeText(t.name)).toLowerCase());
        if (t?.instrument) trackNamesSet.add(stripAccents(normalizeText(t.instrument)).toLowerCase());
      }
    }

    const found = [];
    const genericCandidates = [];
    const seenEl = new Set();

    // 1. HTML marker nodes inside #tablature
    const htmlMarkers = root.querySelectorAll(
      '[class*="marker" i], [class*="section" i], [data-marker]'
    );
    for (const el of htmlMarkers) {
      if (el.closest?.("#sh-structure-sidebar, .sh-blocked-popup")) continue;
      if (seenEl.has(el)) continue;
      const text = normalizeText(el.getAttribute?.("data-marker") || el.textContent);
      if (isExcludedDomLabel(text, trackNamesSet)) continue;
      if (validator(text, true) || validator(text, false)) {
        seenEl.add(el);
        found.push({
          label: text,
          measureIndex: -1,
          scrollEl: el,
          isKeyword: validator(text, true)
        });
      }
    }

    // 2. SVG systems inside #tablature — only inspect <text> positioned ABOVE the staff
    const svgs = Array.from(root.querySelectorAll("svg"));
    const systemSvgs = svgs.filter((svg) => {
      const rect = svg.getBoundingClientRect?.();
      return rect && rect.width >= 150 && rect.height >= 40;
    });

    systemSvgs.forEach((svg, svgIdx) => {
      const svgRect = svg.getBoundingClientRect();
      const { staffTopY, inSvgCoords } = estimateStaffTopY(svg, svgRect);
      const texts = Array.from(svg.querySelectorAll("text"));
      if (texts.length === 0) return;

      // Collect bar numbers inside this SVG to map X positions -> 0-based measureIndex
      const barNumbers = [];
      for (const t of texts) {
        const raw = normalizeText(t.textContent);
        if (!/^\d{1,4}$/.test(raw)) continue;
        const num = Number(raw);
        if (!(num >= 1 && (totalMeasures <= 0 || num <= totalMeasures))) continue;
        const coord = readTextCoord(t);
        const yCheck = inSvgCoords && coord.valid ? coord.y : t.getBoundingClientRect().bottom;
        const aboveOrNearTop = yCheck <= staffTopY + 14;
        if (aboveOrNearTop) {
          barNumbers.push({
            num,
            x: coord.valid ? coord.x : t.getBoundingClientRect().left
          });
        }
      }
      barNumbers.sort((a, b) => a.x - b.x);

      const mapTextToMeasure = (t, coord) => {
        const x = coord.valid ? coord.x : t.getBoundingClientRect().left;
        if (barNumbers.length > 0) {
          // Pick closest bar number at or just to the left of x
          let best = barNumbers[0];
          for (const b of barNumbers) {
            if (b.x <= x + 12) {
              best = b;
            } else {
              break;
            }
          }
          return Math.max(0, best.num - 1);
        }
        if (totalMeasures > 0 && systemSvgs.length > 0) {
          const frac = (svgIdx + Math.min(0.95, Math.max(0, x / Math.max(1, svgRect.width)))) / systemSvgs.length;
          return Math.max(0, Math.min(totalMeasures - 1, Math.floor(frac * totalMeasures)));
        }
        return svgIdx;
      };

      for (const t of texts) {
        if (seenEl.has(t)) continue;
        const text = normalizeText(t.textContent);
        if (isExcludedDomLabel(text, trackNamesSet)) continue;

        const coord = readTextCoord(t);
        const tRect = t.getBoundingClientRect();
        const isAboveStaff =
          inSvgCoords && coord.valid
            ? coord.y <= staffTopY + 2
            : tRect.bottom <= staffTopY + 2;
        if (!isAboveStaff) {
          continue;
        }

        const isKeyword = validator(text, true);
        const isGeneric = !isKeyword && validator(text, false);
        if (!isKeyword && !isGeneric) {
          continue;
        }

        const measureIndex = mapTextToMeasure(t, coord);
        seenEl.add(t);
        const entry = {
          label: text,
          measureIndex,
          scrollEl: t,
          isKeyword
        };
        if (isKeyword) {
          found.push(entry);
        } else {
          genericCandidates.push(entry);
        }
      }
    });

    // Apply sparse lyric guard to generic DOM labels
    const maxGeneric = Math.max(24, Math.floor((totalMeasures || 80) * 0.3));
    if (genericCandidates.length > 0 && genericCandidates.length <= maxGeneric) {
      let streak = 1;
      let dense = false;
      const sortedG = genericCandidates
        .slice()
        .sort((a, b) => a.measureIndex - b.measureIndex);
      for (let i = 1; i < sortedG.length; i += 1) {
        if (
          sortedG[i].measureIndex >= 0 &&
          sortedG[i].measureIndex === sortedG[i - 1].measureIndex + 1
        ) {
          streak += 1;
          if (streak >= 4) {
            dense = true;
            break;
          }
        } else {
          streak = 1;
        }
      }
      if (!dense) {
        found.push(...genericCandidates);
      }
    }

    return found.sort((a, b) => a.measureIndex - b.measureIndex);
  }

  class StructureSidebar {
    constructor(options = {}) {
      this.getApi = options.getApi || (() => ns.getSongsterrApi?.() || null);
      this.onVisibilityChange = options.onVisibilityChange || null;

      this.el = null;
      this.listEl = null;
      this.subtitleEl = null;
      this.activeTargets = [];

      this.opened = false;
      this.theme = null;
      this.analysis = null;
      this.mergedSections = [];
      this.lastKey = "";
      this.lastActiveTargetKey = "";
      this.lastUserScrollAt = 0;
      this.nativePanelRef = null;
      this.fetchToken = 0;
      this.fetchedTrack0Parts = new Map();
      this.tabObserver = null;
      this.domScanTimer = null;

      this.onListScroll = this.onListScroll.bind(this);
    }

    isOpen() {
      return Boolean(this.opened && this.el?.isConnected);
    }

    setTheme(theme) {
      this.theme = theme || null;
      if (this.el && this.theme) {
        this.applyThemeVariables(this.el);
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
      el.style.setProperty("--sh-btn-radius", this.theme.btnRadius);
      el.style.setProperty("--sh-blur", this.theme.backdropFilter);
    }

    ensureElement() {
      if (this.el && this.el.isConnected) {
        return this.el;
      }

      const aside = document.createElement("aside");
      aside.id = "sh-structure-sidebar";
      aside.setAttribute("role", "complementary");
      aside.setAttribute("aria-label", "Seções da música");
      aside.setAttribute("data-sh-injected", "sidebar");
      aside.setAttribute("data-side", "right");

      const header = document.createElement("div");
      header.className = "sh-ss-header";

      const titleWrap = document.createElement("div");
      titleWrap.className = "sh-ss-title-wrap";

      const title = document.createElement("strong");
      title.className = "sh-ss-title";
      title.textContent = "Seções";

      const subtitle = document.createElement("div");
      subtitle.className = "sh-ss-subtitle";
      subtitle.textContent = "";

      titleWrap.appendChild(title);
      titleWrap.appendChild(subtitle);

      const closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "sh-ss-close";
      closeBtn.textContent = "×";
      closeBtn.setAttribute("aria-label", "Fechar");
      closeBtn.title = "Fechar";
      closeBtn.addEventListener("click", (event) => {
        event.stopPropagation();
        this.close();
      });

      header.appendChild(titleWrap);
      header.appendChild(closeBtn);

      const list = document.createElement("div");
      list.className = "sh-ss-list";
      list.addEventListener("scroll", this.onListScroll, { passive: true });

      aside.appendChild(header);
      aside.appendChild(list);

      document.body.appendChild(aside);

      this.el = aside;
      this.subtitleEl = subtitle;
      this.listEl = list;

      if (this.theme) {
        this.applyThemeVariables(aside);
      }

      return aside;
    }

    onListScroll() {
      this.lastUserScrollAt = Date.now();
    }

    startTabObserver() {
      if (this.tabObserver) {
        return;
      }
      const root = document.getElementById("tablature");
      if (!root) {
        return;
      }
      this.tabObserver = new MutationObserver(() => {
        if (!this.opened || !this.el?.isConnected) {
          return;
        }
        if (this.domScanTimer !== null) {
          window.clearTimeout(this.domScanTimer);
        }
        this.domScanTimer = window.setTimeout(() => {
          this.domScanTimer = null;
          if (!this.opened || !this.el?.isConnected || !this.analysis) {
            return;
          }
          const api = this.getApi();
          const context = api?.readSongStructureContext?.();
          if (context) {
            this.mergeAndRender(this.analysis, context);
          }
        }, DOM_SCAN_DEBOUNCE_MS);
      });
      this.tabObserver.observe(root, { childList: true, subtree: true });
    }

    stopTabObserver() {
      if (this.domScanTimer !== null) {
        window.clearTimeout(this.domScanTimer);
        this.domScanTimer = null;
      }
      if (this.tabObserver) {
        this.tabObserver.disconnect();
        this.tabObserver = null;
      }
    }

    open(nativePanel = null) {
      if (nativePanel) {
        this.nativePanelRef = nativePanel;
      }
      this.ensureElement();
      this.opened = true;
      this.updatePosition(this.nativePanelRef);
      this.refresh(false);
      this.startTabObserver();

      void this.el.offsetWidth;
      this.el.setAttribute("data-open", "true");

      if (typeof this.onVisibilityChange === "function") {
        this.onVisibilityChange(true);
      }
    }

    close() {
      if (!this.opened && !this.el) {
        return;
      }
      this.opened = false;
      this.lastActiveTargetKey = "";
      this.stopTabObserver();
      if (this.el) {
        this.el.setAttribute("data-open", "false");
        const target = this.el;
        window.setTimeout(() => {
          if (!this.opened && this.el === target && target.isConnected) {
            target.remove();
            this.el = null;
            this.listEl = null;
            this.subtitleEl = null;
            this.activeTargets = [];
          }
        }, 180);
      }
      if (typeof this.onVisibilityChange === "function") {
        this.onVisibilityChange(false);
      }
    }

    toggle(nativePanel = null) {
      if (this.opened) {
        this.close();
      } else {
        this.open(nativePanel);
      }
      return this.opened;
    }

    updatePosition(nativePanel = null) {
      if (nativePanel) {
        this.nativePanelRef = nativePanel;
      }
      if (!this.el || !this.el.isConnected) {
        return;
      }

      const vw = window.innerWidth || document.documentElement.clientWidth || 1280;
      const vh = window.innerHeight || document.documentElement.clientHeight || 720;
      const topPx = getTopHeaderBottom(vh);
      let bottomPx = 0;
      let side = "right";

      const panel = this.nativePanelRef;
      if (panel && panel.isConnected) {
        const rect = panel.getBoundingClientRect();
        const isVerticalRightDock =
          rect.height > rect.width * 1.2 && rect.left + rect.width / 2 > vw / 2;

        if (isVerticalRightDock) {
          side = "left";
        } else {
          side = "right";
          if (rect.right > vw - 296 && rect.top > vh * 0.5) {
            bottomPx = Math.max(0, Math.round(vh - rect.top));
          }
        }
      }

      this.el.setAttribute("data-side", side);
      this.el.style.top = `${topPx}px`;
      this.el.style.bottom = `${bottomPx}px`;
      if (side === "left") {
        this.el.style.left = "0px";
        this.el.style.right = "auto";
      } else {
        this.el.style.right = "0px";
        this.el.style.left = "auto";
      }
    }

    buildContextKey(context) {
      const mCount = Array.isArray(context?.partCurrent?.measures)
        ? context.partCurrent.measures.length
        : 0;
      return [
        context?.songId || 0,
        context?.revisionId || 0,
        context?.currentPartId ?? "none",
        context?.transpose || 0,
        mCount
      ].join("|");
    }

    buildSnapshotKey(snapshot) {
      return [
        snapshot?.songId || 0,
        snapshot?.revisionId || 0,
        snapshot?.currentPartId ?? "none",
        snapshot?.transpose || 0,
        snapshot?.measuresCount || 0
      ].join("|");
    }

    handleSnapshot(snapshot) {
      if (!this.opened || !this.el?.isConnected || !snapshot?.available) {
        return;
      }
      const snapKey = this.buildSnapshotKey(snapshot);
      if (this.lastKey && snapKey !== this.lastKey) {
        this.refresh(false);
        return;
      }
      this.updateActiveTarget(snapshot.cursor, Boolean(snapshot.playing));
    }

    refresh(force = false) {
      if (!this.el || !this.el.isConnected) {
        return;
      }

      const api = this.getApi();
      const analyzer = ns.SongStructure;
      if (!api || !analyzer) {
        this.renderMessage("Analisador indisponível nesta página.");
        return;
      }

      const context = api.readSongStructureContext?.();
      if (!context || !Array.isArray(context.partCurrent?.measures) || context.partCurrent.measures.length === 0) {
        this.subtitleEl.textContent = "";
        this.renderMessage("Aguardando carregamento da cifra...");
        return;
      }

      const ctxKey = this.buildContextKey(context);
      if (!force && ctxKey === this.lastKey && this.analysis) {
        const snap = api.getSnapshot?.();
        if (snap?.available) {
          this.updateActiveTarget(snap.cursor, Boolean(snap.playing));
        }
        return;
      }

      this.lastKey = ctxKey;
      const cacheKey = `${context.songId || 0}:${context.revisionId || 0}`;
      const cachedTrack0 = this.fetchedTrack0Parts.get(cacheKey);
      const extraHarmonicParts = cachedTrack0 ? [cachedTrack0] : [];

      const result = analyzer.analyzeSongStructure(context, { extraHarmonicParts });
      this.analysis = result;
      this.mergeAndRender(result, context);

      const snap = api.getSnapshot?.();
      if (snap?.available) {
        this.updateActiveTarget(snap.cursor, Boolean(snap.playing));
      }

      // If active track isn't Track 0 and fewer than 2 sections were found, fetch Track 0 once
      const track0 = Array.isArray(context.tracksMeta) ? context.tracksMeta[0] : null;
      const track0Id = track0?.partId ?? 0;
      const isNotTrack0 =
        context.currentPartId !== null &&
        context.currentPartId !== undefined &&
        Number(context.currentPartId) !== Number(track0Id);
      const jsonCount = result.hasMarkers ? result.sections.length : 0;
      if (isNotTrack0 && jsonCount < 2 && !cachedTrack0 && typeof api.fetchSinglePart === "function") {
        this.maybeFetchTrack0(api, analyzer, context, ctxKey, cacheKey, track0Id);
      }
    }

    maybeFetchTrack0(api, analyzer, context, expectedKey, cacheKey, track0Id) {
      const token = ++this.fetchToken;
      api
        .fetchSinglePart(context, track0Id)
        .then((partData) => {
          if (token !== this.fetchToken || !this.opened || !this.el?.isConnected) {
            return;
          }
          if (!partData || !Array.isArray(partData.measures) || partData.measures.length === 0) {
            return;
          }
          this.fetchedTrack0Parts.set(cacheKey, partData);
          if (this.lastKey !== expectedKey) {
            return;
          }
          const refreshed = analyzer.analyzeSongStructure(context, {
            extraHarmonicParts: [partData]
          });
          if (refreshed) {
            this.analysis = refreshed;
            this.mergeAndRender(refreshed, context);
            const snap = api.getSnapshot?.();
            if (snap?.available) {
              this.updateActiveTarget(snap.cursor, Boolean(snap.playing));
            }
          }
        })
        .catch(() => {
          // Keep current view
        });
    }

    mergeSectionsWithDom(analysis, context) {
      const jsonSections =
        analysis?.hasMarkers && Array.isArray(analysis.sections)
          ? analysis.sections.map((s) => ({
              label: s.label,
              startMeasure: s.startMeasure,
              endMeasure: s.endMeasure,
              startMs: s.startMs,
              endMs: s.endMs,
              scrollEl: null
            }))
          : [];

      const totalMeasures = Array.isArray(context?.partCurrent?.measures)
        ? context.partCurrent.measures.length
        : analysis?.totalMeasures || 0;
      const domSections = scanDomTablatureSections(totalMeasures, context?.tracksMeta);

      if (domSections.length === 0) {
        return jsonSections;
      }

      const merged = jsonSections.slice();
      const missingDom = [];

      for (const domItem of domSections) {
        const normLabel = stripAccents(domItem.label).toLowerCase();
        const match = merged.find(
          (sec) =>
            stripAccents(sec.label).toLowerCase() === normLabel &&
            (domItem.measureIndex < 0 || Math.abs(sec.startMeasure - domItem.measureIndex) <= 2)
        );
        if (match) {
          if (!match.scrollEl && domItem.scrollEl) {
            match.scrollEl = domItem.scrollEl;
          }
        } else {
          missingDom.push({
            label: domItem.label,
            startMeasure: Math.max(0, domItem.measureIndex),
            endMeasure: Math.max(1, domItem.measureIndex + 1),
            startMs: 0,
            endMs: 0,
            scrollEl: domItem.scrollEl
          });
        }
      }

      if (missingDom.length > 0 && typeof ns.SongStructure?.mapRangesToTimestamps === "function") {
        const measures = context?.partCurrent?.measures || [];
        if (measures.length > 0) {
          ns.SongStructure.mapRangesToTimestamps(
            missingDom,
            measures,
            context?.partCurrent?.timestamps,
            context?.partCurrent?.automations
          );
        }
        merged.push(...missingDom);
        merged.sort((a, b) => a.startMeasure - b.startMeasure);
        for (let i = 0; i < merged.length; i += 1) {
          const next = merged[i + 1];
          if (next && next.startMs > merged[i].startMs) {
            merged[i].endMs = next.startMs;
          }
        }
      }

      return merged;
    }

    mergeAndRender(analysis, context) {
      const merged = this.mergeSectionsWithDom(analysis, context);
      const prevSig = this.mergedSections.map((s) => `${s.label}@${s.startMeasure}`).join("|");
      const nextSig = merged.map((s) => `${s.label}@${s.startMeasure}`).join("|");
      this.mergedSections = merged;
      if (prevSig === nextSig && this.activeTargets.length === merged.length && merged.length > 0) {
        // Only update scrollEl references without rebuilding DOM
        merged.forEach((sec, idx) => {
          if (this.activeTargets[idx]) {
            this.activeTargets[idx].scrollEl = sec.scrollEl;
          }
        });
        return;
      }
      this.render(analysis, merged);
    }

    renderMessage(text) {
      if (!this.listEl) {
        return;
      }
      this.activeTargets = [];
      const empty = document.createElement("div");
      empty.className = "sh-ss-empty";
      empty.textContent = text;
      this.listEl.replaceChildren(empty);
    }

    render(analysis, sections) {
      if (!this.el || !this.listEl || !analysis) {
        return;
      }

      this.subtitleEl.textContent = analysis.title || "";

      if (!Array.isArray(sections) || sections.length === 0) {
        this.renderMessage("Nenhuma seção marcada nesta cifra.");
        return;
      }

      this.listEl.replaceChildren();
      this.activeTargets = [];
      this.lastActiveTargetKey = "";

      sections.forEach((sec, sIdx) => {
        const targetKey = `${sIdx}`;
        const row = document.createElement("div");
        row.className = "sh-ss-section-row";
        row.setAttribute("role", "button");
        row.setAttribute("tabindex", "0");

        const jump = () => this.jumpToSection(sec, targetKey);
        row.addEventListener("click", jump);
        row.addEventListener("keydown", (event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            event.stopPropagation();
            jump();
          }
        });

        const label = document.createElement("span");
        label.className = "sh-ss-label";
        label.textContent = sec.label;

        row.appendChild(label);
        this.listEl.appendChild(row);

        this.activeTargets.push({
          key: targetKey,
          el: row,
          startMs: sec.startMs,
          endMs: sec.endMs,
          scrollEl: sec.scrollEl || null
        });
      });
    }

    jumpToSection(sec, targetKey) {
      const api = this.getApi();
      if (api && typeof api.seekTo === "function" && Number.isFinite(sec.startMs)) {
        api.seekTo(sec.startMs);
      }
      if (sec.scrollEl?.isConnected) {
        try {
          sec.scrollEl.scrollIntoView({ block: "center", behavior: "smooth" });
        } catch {
          // ignore
        }
      }
      this.setActiveTarget(targetKey, false);
    }

    setActiveTarget(targetKey, shouldScroll = false) {
      if (targetKey === this.lastActiveTargetKey && !shouldScroll) {
        return;
      }
      this.lastActiveTargetKey = targetKey;

      let activeEl = null;
      for (const item of this.activeTargets) {
        const isActive = item.key === targetKey;
        item.el.setAttribute("data-active", isActive ? "true" : "false");
        if (isActive) {
          activeEl = item.el;
        }
      }

      if (shouldScroll && activeEl && this.listEl) {
        const listRect = this.listEl.getBoundingClientRect();
        const rowRect = activeEl.getBoundingClientRect();
        if (rowRect.top < listRect.top + 8 || rowRect.bottom > listRect.bottom - 8) {
          activeEl.scrollIntoView({ block: "nearest", behavior: "smooth" });
        }
      }
    }

    updateActiveTarget(cursorMs, isPlaying) {
      if (this.activeTargets.length === 0) {
        return;
      }
      const c = Number(cursorMs) || 0;
      let matchKey = "";
      for (const item of this.activeTargets) {
        if (c >= item.startMs - 5 && c < item.endMs) {
          matchKey = item.key;
          break;
        }
      }
      if (!matchKey) {
        const last = this.activeTargets[this.activeTargets.length - 1];
        if (last && c >= last.startMs) {
          matchKey = last.key;
        }
      }

      const allowAutoScroll =
        isPlaying && Date.now() - this.lastUserScrollAt > USER_SCROLL_GUARD_MS;
      const changed = matchKey !== this.lastActiveTargetKey;
      this.setActiveTarget(matchKey, changed && allowAutoScroll);
    }

    destroy() {
      this.opened = false;
      this.fetchToken += 1;
      this.stopTabObserver();
      this.analysis = null;
      this.mergedSections = [];
      this.lastKey = "";
      this.lastActiveTargetKey = "";
      this.activeTargets = [];
      this.fetchedTrack0Parts.clear();
      if (this.listEl) {
        this.listEl.removeEventListener("scroll", this.onListScroll);
      }
      if (this.el) {
        this.el.remove();
        this.el = null;
      }
      this.listEl = null;
      this.subtitleEl = null;
    }
  }

  ns.StructureSidebar = StructureSidebar;
})();
