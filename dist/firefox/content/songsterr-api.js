(() => {
  const ext = globalThis.SongsterrWebExt;
  const ns = (window.SongsterrHelper = window.SongsterrHelper || {});

  const BRIDGE_ATTR = "data-sh-bridge";
  const BRIDGE_SCRIPT_ATTR = "data-sh-bridge-script";
  const SNAPSHOT_EVENT = "songsterr-helper:snapshot";
  const COMMAND_EVENT = "songsterr-helper:command";
  const REPLY_EVENT = "songsterr-helper:reply";

  const STAGE_HOST = "d3d3l6a6rcgkaf";
  const NORMAL_HOSTS = ["dqsljvtekg760", "d34shlm8p2ums2", "d3cqchs6g3b5ew"];
  const LEGACY_HOSTS = ["d3rrfvx08uyjp1", "dodkcbujl0ebx", "dj1usja78sinh"];

  const EMPTY_SNAPSHOT = {
    available: false,
    playing: false,
    cursor: 0,
    loopStart: 0,
    loopEnd: 0,
    speed: 100,
    metronome: false,
    countIn: false,
    countInBetweenLoops: false,
    solo: false,
    mute: false,
    mixerTrackTypes: {},
    tracksList: [],
    timestampsCount: 0,
    hasLoopStart: false,
    songId: 0,
    revisionId: 0,
    currentPartId: null,
    transpose: 0,
    measuresCount: 0
  };

  function discoverCdnPartUrlTemplate(songId, revisionId, image) {
    try {
      if (typeof performance === "undefined" || typeof performance.getEntriesByType !== "function") {
        return null;
      }
      const entries = performance.getEntriesByType("resource") || [];
      for (let i = entries.length - 1; i >= 0; i -= 1) {
        const name = String(entries[i]?.name || "");
        if (!name.includes("cloudfront.net")) {
          continue;
        }
        const jsonMatch = name.match(
          /^(https:\/\/[^/]+)\/(\d+)\/(\d+)\/([^/]+)\/(\d+)\.json(?:\?.*)?$/
        );
        if (jsonMatch) {
          const [, host, eSong, eRev] = jsonMatch;
          if (
            (!songId || Number(eSong) === Number(songId)) &&
            (!revisionId || Number(eRev) === Number(revisionId))
          ) {
            return (partId) => `${host}/${eSong}/${eRev}/${image || jsonMatch[4]}/${partId}.json`;
          }
        }
        const legacyMatch = name.match(
          /^(https:\/\/[^/]+)\/part\/(\d+)\/(\d+)(?:\?.*)?$/
        );
        if (legacyMatch) {
          const [, host, eRev] = legacyMatch;
          if (!revisionId || Number(eRev) === Number(revisionId)) {
            return (partId) => `${host}/part/${eRev}/${partId}`;
          }
        }
      }
    } catch {
      // ignore
    }
    return null;
  }

  function buildCandidatePartUrls(templateFn, songId, revisionId, image, partId) {
    const urls = [];
    const seen = new Set();
    const push = (u) => {
      if (u && !seen.has(u)) {
        seen.add(u);
        urls.push(u);
      }
    };

    if (typeof templateFn === "function") {
      push(templateFn(partId));
    }

    if (songId && revisionId && image) {
      if (String(image).endsWith("-stage")) {
        push(`https://${STAGE_HOST}.cloudfront.net/${songId}/${revisionId}/${image}/${partId}.json`);
      } else {
        for (const host of NORMAL_HOSTS) {
          push(`https://${host}.cloudfront.net/${songId}/${revisionId}/${image}/${partId}.json`);
        }
      }
    }

    if (revisionId) {
      for (const host of LEGACY_HOSTS) {
        push(`https://${host}.cloudfront.net/part/${revisionId}/${partId}`);
      }
    }

    return urls;
  }

  class SongsterrApi {
    constructor() {
      this.snapshot = { ...EMPTY_SNAPSHOT };
      this.listeners = new Set();
      this.exportingGp = false;
      this.destroyed = false;
      this.requestSeq = 0;
      this.pendingReply = null;
      this.partCache = new Map();

      this.onSnapshotEvent = this.onSnapshotEvent.bind(this);
      this.onReplyEvent = this.onReplyEvent.bind(this);

      document.addEventListener(SNAPSHOT_EVENT, this.onSnapshotEvent);
      document.addEventListener(REPLY_EVENT, this.onReplyEvent);

      this.ensurePageBridge();
      if (this.isBridgeReady()) {
        this.refresh();
      }
    }

    isBridgeReady() {
      return document.documentElement?.getAttribute(BRIDGE_ATTR) === "ready";
    }

    ensurePageBridge() {
      if (this.isBridgeReady()) {
        return;
      }
      if (document.querySelector(`script[${BRIDGE_SCRIPT_ATTR}="true"]`)) {
        return;
      }
      const scriptUrl = ext?.runtime?.getURL?.("content/page-bridge.js");
      const parent = document.head || document.documentElement;
      if (!scriptUrl || !parent) {
        return;
      }
      const script = document.createElement("script");
      script.src = scriptUrl;
      script.setAttribute(BRIDGE_SCRIPT_ATTR, "true");
      script.addEventListener("load", () => {
        script.remove();
        if (!this.destroyed && this.isBridgeReady()) {
          this.refresh();
        }
      });
      script.addEventListener("error", () => {
        script.remove();
      });
      parent.appendChild(script);
    }

    onSnapshotEvent(event) {
      if (this.destroyed || typeof event?.detail !== "string") {
        return;
      }
      try {
        const next = JSON.parse(event.detail);
        if (next && typeof next === "object") {
          this.snapshot = next;
          this.emit(next);
        }
      } catch {
        // ignore malformed event payload
      }
    }

    onReplyEvent(event) {
      if (typeof event?.detail !== "string") {
        return;
      }
      try {
        this.pendingReply = JSON.parse(event.detail);
      } catch {
        this.pendingReply = null;
      }
    }

    sendBridgeCommand(method, args = []) {
      if (this.destroyed) {
        return undefined;
      }
      if (!this.isBridgeReady()) {
        this.ensurePageBridge();
        if (!this.isBridgeReady()) {
          return undefined;
        }
      }

      const id = ++this.requestSeq;
      this.pendingReply = null;
      document.dispatchEvent(
        new CustomEvent(COMMAND_EVENT, {
          detail: JSON.stringify({ id, method, args })
        })
      );
      if (this.pendingReply && this.pendingReply.id === id) {
        return this.pendingReply.result;
      }
      return undefined;
    }

    emit(snapshot) {
      for (const listener of this.listeners) {
        try {
          listener(snapshot);
        } catch (error) {
          console.error("[Songsterr Helper] Erro em listener de prática:", error);
        }
      }
    }

    refresh() {
      const next = this.sendBridgeCommand("refresh");
      if (next && typeof next === "object") {
        this.snapshot = next;
      }
      return this.snapshot;
    }

    subscribe(listener) {
      if (typeof listener !== "function") {
        return () => {};
      }
      this.listeners.add(listener);
      listener(this.snapshot);
      return () => {
        this.listeners.delete(listener);
      };
    }

    getSnapshot() {
      return this.snapshot;
    }

    markLoopStart() {
      return Boolean(this.sendBridgeCommand("markLoopStart"));
    }

    markLoopEnd() {
      return Boolean(this.sendBridgeCommand("markLoopEnd"));
    }

    clearLoop() {
      return Boolean(this.sendBridgeCommand("clearLoop"));
    }

    toggleLoop() {
      return Boolean(this.sendBridgeCommand("toggleLoop"));
    }

    setSpeed(speed) {
      return Boolean(this.sendBridgeCommand("setSpeed", [speed]));
    }

    nudgeSpeed(delta) {
      return Boolean(this.sendBridgeCommand("nudgeSpeed", [delta]));
    }

    toggleMetronome() {
      return Boolean(this.sendBridgeCommand("toggleMetronome"));
    }

    toggleCountIn() {
      return Boolean(this.sendBridgeCommand("toggleCountIn"));
    }

    toggleCountInBetweenLoops() {
      return Boolean(this.sendBridgeCommand("toggleCountInBetweenLoops"));
    }

    toggleSolo(partId) {
      const hasPartId =
        partId !== undefined && partId !== null && Number.isFinite(Number(partId));
      return Boolean(
        this.sendBridgeCommand("toggleSolo", hasPartId ? [Number(partId)] : [])
      );
    }

    toggleMute(partId) {
      const hasPartId =
        partId !== undefined && partId !== null && Number.isFinite(Number(partId));
      return Boolean(
        this.sendBridgeCommand("toggleMute", hasPartId ? [Number(partId)] : [])
      );
    }

    probeTrackPartId(el) {
      if (!el || el.nodeType !== 1 || !el.isConnected) {
        return null;
      }
      const hadAttr = el.hasAttribute("data-sh-probe");
      const prevVal = hadAttr ? el.getAttribute("data-sh-probe") : null;
      el.setAttribute("data-sh-probe", "1");
      try {
        const result = this.sendBridgeCommand("probeTrackPartId");
        return result !== null && result !== undefined && Number.isFinite(Number(result))
          ? Number(result)
          : null;
      } finally {
        if (hadAttr) {
          el.setAttribute("data-sh-probe", prevVal);
        } else {
          el.removeAttribute("data-sh-probe");
        }
      }
    }

    readPlayerExportContext() {
      const raw = this.sendBridgeCommand("readPlayerExportContext");
      if (!raw || typeof raw !== "object") {
        return null;
      }
      return {
        ...raw,
        inMemoryParts: new Map(
          Array.isArray(raw.inMemoryPartsEntries) ? raw.inMemoryPartsEntries : []
        )
      };
    }

    readSongStructureContext() {
      const raw = this.sendBridgeCommand("readSongStructureContext");
      if (!raw || typeof raw !== "object") {
        return null;
      }
      return {
        ...raw,
        inMemoryParts: new Map(
          Array.isArray(raw.inMemoryPartsEntries) ? raw.inMemoryPartsEntries : []
        )
      };
    }

    async fetchSinglePart(context, partId) {
      if (!context || partId === null || partId === undefined) {
        return null;
      }
      const { songId, revisionId, image } = context;
      const cacheKey = `${songId || 0}:${revisionId || 0}:${partId}`;
      if (this.partCache.has(cacheKey)) {
        return this.partCache.get(cacheKey);
      }

      const templateFn = discoverCdnPartUrlTemplate(songId, revisionId, image);
      const urls = buildCandidatePartUrls(templateFn, songId, revisionId, image, partId);
      for (const url of urls) {
        try {
          const resp = await fetch(url, { credentials: "omit" });
          if (!resp.ok) {
            continue;
          }
          const json = await resp.json();
          if (json && Array.isArray(json.measures)) {
            const enriched = { ...json, partId };
            this.partCache.set(cacheKey, enriched);
            return enriched;
          }
        } catch {
          // Tenta próximo host CDN
        }
      }
      return null;
    }

    async fetchMissingParts(context) {
      const {
        songId,
        revisionId,
        image,
        tracksMeta,
        inMemoryParts,
        partCurrent,
        currentPartId
      } = context;

      const templateFn = discoverCdnPartUrlTemplate(songId, revisionId, image);

      const fetchSinglePart = async (partId) => {
        const urls = buildCandidatePartUrls(templateFn, songId, revisionId, image, partId);
        for (const url of urls) {
          try {
            const resp = await fetch(url, { credentials: "omit" });
            if (!resp.ok) {
              continue;
            }
            const json = await resp.json();
            if (json && Array.isArray(json.measures)) {
              return json;
            }
          } catch {
            // Tenta próximo host CDN
          }
        }
        return null;
      };

      if (tracksMeta.length === 0) {
        if (partCurrent && Array.isArray(partCurrent.measures) && partCurrent.measures.length > 0) {
          return {
            tracks: [
              {
                ...partCurrent,
                partId: currentPartId ?? partCurrent.partId ?? 0,
                name: partCurrent.name || partCurrent.instrument || "Track 1"
              }
            ],
            failedCount: 0
          };
        }
        return { tracks: [], failedCount: 1 };
      }

      let failedCount = 0;
      const mergedTracks = await Promise.all(
        tracksMeta.map(async (tmeta, index) => {
          const partId = tmeta?.partId ?? index;
          const partKey = String(partId);
          let partData = inMemoryParts.get(partKey) || null;

          if (!partData) {
            partData = await fetchSinglePart(partId);
          }

          if (!partData || !Array.isArray(partData.measures) || partData.measures.length === 0) {
            failedCount += 1;
          }

          return {
            ...(partData || {}),
            ...(tmeta || {}),
            partId,
            name: tmeta?.name || partData?.name || tmeta?.instrument || `Track ${index + 1}`,
            instrument: tmeta?.instrument || partData?.instrument || "",
            instrumentId: tmeta?.instrumentId ?? partData?.instrumentId,
            tuning:
              (Array.isArray(partData?.tuning) && partData.tuning.length > 0
                ? partData.tuning
                : null) ||
              (Array.isArray(tmeta?.tuning) && tmeta.tuning.length > 0
                ? tmeta.tuning
                : null),
            frets: partData?.frets ?? tmeta?.frets,
            capo: partData?.capo ?? tmeta?.capo,
            isDrums: Boolean(tmeta?.isDrums ?? partData?.isDrums),
            automations: partData?.automations || tmeta?.automations || null,
            measures: Array.isArray(partData?.measures) ? partData.measures : []
          };
        })
      );

      return { tracks: mergedTracks, failedCount };
    }

    async downloadTab() {
      if (this.exportingGp) {
        return { ok: false, error: "Exportação já em andamento." };
      }
      if (!ns.GpExporter) {
        return { ok: false, error: "Exportador .gp não carregado." };
      }

      const context = this.readPlayerExportContext();
      if (!context) {
        return { ok: false, error: "Player do Songsterr ainda não está pronto." };
      }

      this.exportingGp = true;
      try {
        const { tracks, failedCount } = await this.fetchMissingParts(context);
        const usableTracks = tracks.filter(
          (t) => Array.isArray(t.measures) && t.measures.length > 0
        );
        if (usableTracks.length === 0) {
          return {
            ok: false,
            error: "Não foi possível obter os compassos desta tablatura."
          };
        }

        const songData = {
          songId: context.songId,
          revisionId: context.revisionId,
          title: context.title,
          artist: context.artist,
          tracks: tracks.some((t) => t.measures.length > 0) ? tracks : usableTracks
        };

        const result = await ns.GpExporter.exportToGp(songData, context.playerState);
        ns.GpExporter.triggerGpDownload(result.bytes, result.filename);
        this.refresh();

        return {
          ok: true,
          filename: result.filename,
          trackCount: result.trackCount,
          measureCount: result.measureCount,
          partial: failedCount > 0,
          failedCount
        };
      } catch (error) {
        console.warn("[Songsterr Helper] Falha ao exportar .gp:", error);
        return { ok: false, error: error?.message || "Erro ao gerar arquivo .gp." };
      } finally {
        this.exportingGp = false;
      }
    }

    printTab() {
      return Boolean(this.sendBridgeCommand("printTab"));
    }

    togglePlay() {
      return Boolean(this.sendBridgeCommand("togglePlay"));
    }

    setPlaying(shouldPlay) {
      return Boolean(this.sendBridgeCommand("setPlaying", [shouldPlay]));
    }

    restart() {
      return Boolean(this.sendBridgeCommand("restart"));
    }

    seekBy(deltaMs) {
      return Boolean(this.sendBridgeCommand("seekBy", [deltaMs]));
    }

    seekTo(ms) {
      return Boolean(this.sendBridgeCommand("seekTo", [ms]));
    }

    setLoopRange(startMs, endMs) {
      return Boolean(this.sendBridgeCommand("setLoopRange", [startMs, endMs]));
    }

    hasLoop() {
      const snapshot = this.snapshot?.available ? this.snapshot : this.refresh();
      return Boolean(snapshot?.available && snapshot.loopEnd > snapshot.loopStart);
    }

    hasLoopStart() {
      const snapshot = this.snapshot?.available ? this.snapshot : this.refresh();
      return Boolean(
        snapshot?.available &&
          (snapshot.hasLoopStart ||
            snapshot.loopEnd > snapshot.loopStart ||
            snapshot.loopStart > 0)
      );
    }

    destroy() {
      this.destroyed = true;
      document.removeEventListener(SNAPSHOT_EVENT, this.onSnapshotEvent);
      document.removeEventListener(REPLY_EVENT, this.onReplyEvent);
      this.listeners.clear();
    }
  }

  let singleton = null;

  function getSongsterrApi() {
    if (!singleton) {
      singleton = new SongsterrApi();
    }
    return singleton;
  }

  ns.SongsterrApi = SongsterrApi;
  ns.getSongsterrApi = getSongsterrApi;
})();
