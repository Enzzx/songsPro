(() => {
  if (window.__songsterrHelperBridgeLoaded) {
    return;
  }
  window.__songsterrHelperBridgeLoaded = true;

  const BRIDGE_ATTR = "data-sh-bridge";
  const STORE_READY_ATTR = "data-sh-store";
  const SNAPSHOT_EVENT = "songsterr-helper:snapshot";
  const COMMAND_EVENT = "songsterr-helper:command";
  const REPLY_EVENT = "songsterr-helper:reply";

  const SNAPSHOT_SIGNATURE_KEYS = [
    "available",
    "playing",
    "cursor",
    "loopStart",
    "loopEnd",
    "speed",
    "metronome",
    "countIn",
    "countInBetweenLoops",
    "solo",
    "mute",
    "hasLoopStart",
    "songId",
    "revisionId",
    "currentPartId",
    "transpose",
    "measuresCount"
  ];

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

  function setRootAttr(name, value) {
    try {
      document.documentElement?.setAttribute(name, value);
    } catch {
      // ignore
    }
  }

  function isStoreLike(candidate) {
    try {
      return (
        Boolean(candidate) &&
        typeof candidate.dispatch === "function" &&
        typeof candidate.get === "function"
      );
    } catch {
      return false;
    }
  }

  function readNumber(value, fallback = 0) {
    const num = Number(value);
    return Number.isFinite(num) ? num : fallback;
  }

  function readBoolean(value) {
    return Boolean(value);
  }

  function cloneValue(value, seen = new WeakSet(), depth = 0) {
    if (value === null || value === undefined) {
      return value;
    }
    if (typeof value !== "object") {
      return value;
    }
    if (depth === 0) {
      try {
        const json = JSON.stringify(value);
        if (typeof json === "string") {
          return JSON.parse(json);
        }
      } catch {
        // Fallback para clonagem manual em caso de referências circulares/não serializáveis
      }
    }
    if (depth > 25) {
      return undefined;
    }
    try {
      if (seen.has(value)) {
        return undefined;
      }
      seen.add(value);
    } catch {
      return undefined;
    }
    if (Array.isArray(value)) {
      const out = [];
      for (let i = 0; i < value.length; i += 1) {
        out.push(cloneValue(value[i], seen, depth + 1));
      }
      return out;
    }
    const out = {};
    try {
      for (const key of Object.keys(value)) {
        const cloned = cloneValue(value[key], seen, depth + 1);
        if (cloned !== undefined) {
          out[key] = cloned;
        }
      }
    } catch {
      // ignore inaccessible properties
    }
    return out;
  }

  function readSsrStateFallback() {
    try {
      const el = document.getElementById("state");
      const raw = el?.textContent?.trim();
      if (!raw) {
        return null;
      }
      const parsed = JSON.parse(raw);
      const stack = [parsed];
      const seen = new Set();
      let foundMeta = null;
      while (stack.length > 0) {
        const item = stack.pop();
        if (!item || typeof item !== "object" || seen.has(item)) {
          continue;
        }
        seen.add(item);
        if (
          Array.isArray(item.tracks) &&
          (item.songId !== undefined || item.revisionId !== undefined || item.title !== undefined)
        ) {
          foundMeta = item;
          break;
        }
        for (const v of Object.values(item)) {
          if (v && typeof v === "object") {
            stack.push(v);
          }
        }
      }
      return foundMeta || parsed;
    } catch {
      return null;
    }
  }

  function parseDocumentTitleFallback() {
    const raw = String(document.title || "").trim();
    const match = raw.match(
      /^(.+?)\s+by\s+(.+?)\s+(?:Guitar|Bass|Drum|Ukulele|Piano)?\s*Tab/i
    );
    if (match) {
      return { title: match[1].trim(), artist: match[2].trim() };
    }
    const clean = raw.replace(/\s*\|\s*Songsterr.*$/i, "").trim();
    return { title: clean || "Songsterr Tab", artist: "" };
  }

  function extractSongIdFromUrl() {
    const match = location.pathname.match(/-s(\d+)\b/);
    return match ? Number(match[1]) : 0;
  }

  function searchPreactTree(startVNode) {
    if (!startVNode || typeof startVNode !== "object") {
      return null;
    }

    const stack = [startVNode];
    const seen = new Set();
    let inspected = 0;

    while (stack.length > 0 && inspected < 150000) {
      const vnode = stack.pop();
      if (!vnode || typeof vnode !== "object" || seen.has(vnode)) {
        continue;
      }
      seen.add(vnode);
      inspected += 1;

      const props = vnode.props || null;
      if (props) {
        if (isStoreLike(props.store)) {
          return props.store;
        }
        if (isStoreLike(props.value)) {
          return props.value;
        }
      }

      const component = vnode.__c || null;
      if (component) {
        if (isStoreLike(component)) {
          return component;
        }
        if (isStoreLike(component.store)) {
          return component.store;
        }
        if (component.props && isStoreLike(component.props.store)) {
          return component.props.store;
        }
        if (component.state && isStoreLike(component.state.store)) {
          return component.state.store;
        }
      }

      const children = vnode.__k || null;
      if (children) {
        if (Array.isArray(children)) {
          for (let i = children.length - 1; i >= 0; i -= 1) {
            stack.push(children[i]);
          }
        } else {
          stack.push(children);
        }
      }
    }

    return null;
  }

  function searchReactTree(startFiber) {
    if (!startFiber || typeof startFiber !== "object") {
      return null;
    }

    const stack = [startFiber];
    const seen = new Set();
    let inspected = 0;

    while (stack.length > 0 && inspected < 150000) {
      const fiber = stack.pop();
      if (!fiber || typeof fiber !== "object" || seen.has(fiber)) {
        continue;
      }
      seen.add(fiber);
      inspected += 1;

      const props = fiber.memoizedProps || null;
      if (props) {
        if (isStoreLike(props.store)) {
          return props.store;
        }
        if (isStoreLike(props.value)) {
          return props.value;
        }
      }

      const stateNode = fiber.stateNode || null;
      if (stateNode) {
        if (isStoreLike(stateNode)) {
          return stateNode;
        }
        if (isStoreLike(stateNode.store)) {
          return stateNode.store;
        }
      }

      if (fiber.child) {
        stack.push(fiber.child);
      }
      if (fiber.sibling) {
        stack.push(fiber.sibling);
      }
    }

    return null;
  }

  function findStoreInElement(element) {
    if (!element) {
      return null;
    }

    try {
      if (isStoreLike(element.__store__)) {
        return element.__store__;
      }
    } catch {
      // ignore
    }

    try {
      const preactStore = searchPreactTree(element.__k);
      if (preactStore) {
        return preactStore;
      }
    } catch {
      // ignore
    }

    try {
      const reactKey = Object.getOwnPropertyNames(element).find(
        (key) => key.startsWith("__reactContainer$") || key.startsWith("__reactFiber$")
      );
      if (reactKey) {
        let fiber = element[reactKey];
        if (fiber && fiber.current) {
          fiber = fiber.current;
        }
        const reactStore = searchReactTree(fiber);
        if (reactStore) {
          return reactStore;
        }
      }
    } catch {
      // ignore
    }

    return null;
  }

  function findStore() {
    try {
      if (isStoreLike(window.__store__)) {
        return window.__store__;
      }
    } catch {
      // ignore
    }

    const selectors = ["#root", "#app", "#apptab"];
    for (const selector of selectors) {
      const store = findStoreInElement(document.querySelector(selector));
      if (store) {
        return store;
      }
    }

    return null;
  }

  function getCurrentPartId(state) {
    const selectedPartIds = state?.multiPart?.selectedPartIds;
    if (
      state?.multiPart?.enabled &&
      Array.isArray(selectedPartIds) &&
      selectedPartIds.length > 0
    ) {
      return selectedPartIds[0];
    }
    return (
      state?.meta?.current?.partId ??
      state?.part?.current?.partId ??
      state?.part?.partId ??
      null
    );
  }

  function getMixerDominantType(tracks) {
    const values = Object.values(tracks || {});
    if (values.some((track) => track && track.type === "solo")) {
      return "solo";
    }
    if (values.some((track) => track && track.type === "mute")) {
      return "mute";
    }
    return "focus";
  }

  function computeMixerToggle(state, type, explicitPartId = null) {
    const playback = state?.playback;
    const configurations = playback?.configurations;
    const config = configurations?.tab;
    if (!config || typeof config !== "object") {
      return null;
    }
    const mixer =
      config.mixer && typeof config.mixer === "object"
        ? config.mixer
        : { tracks: {} };

    const tracks =
      mixer.tracks && typeof mixer.tracks === "object" ? mixer.tracks : {};
    const hasExplicitPartId =
      explicitPartId !== null &&
      explicitPartId !== undefined &&
      Number.isFinite(Number(explicitPartId));
    const rawTargetPartId = hasExplicitPartId ? explicitPartId : getCurrentPartId(state);
    const targetPartId = Number(rawTargetPartId);
    if (
      rawTargetPartId === null ||
      rawTargetPartId === undefined ||
      !Number.isFinite(targetPartId)
    ) {
      return null;
    }

    const allIds = new Set();
    for (const key of Object.keys(tracks)) {
      const id = Number(key);
      if (Number.isFinite(id)) {
        allIds.add(id);
      }
    }
    const metaTracks = state?.meta?.current?.tracks;
    const fallbackTracks = !Array.isArray(metaTracks) || metaTracks.length === 0
      ? readSsrStateFallback()?.tracks
      : null;
    const sourceTracks = Array.isArray(metaTracks) && metaTracks.length > 0
      ? metaTracks
      : Array.isArray(fallbackTracks)
        ? fallbackTracks
        : [];
    sourceTracks.forEach((track, index) => {
      const id = Number(track?.partId ?? track?.trackId ?? index);
      if (Number.isFinite(id)) {
        allIds.add(id);
      }
    });
    allIds.add(targetPartId);

    const dominant = getMixerDominantType(tracks);
    let activeIds =
      dominant === type
        ? Object.keys(tracks)
            .filter((key) => tracks[key]?.type === type)
            .map((key) => Number(key))
            .filter((id) => Number.isFinite(id))
        : [];

    if (type === "solo") {
      if (hasExplicitPartId) {
        if (activeIds.includes(targetPartId)) {
          activeIds = activeIds.filter((id) => id !== targetPartId);
        } else {
          activeIds = [...activeIds, targetPartId];
        }
      } else if (activeIds.includes(targetPartId)) {
        activeIds = [];
      } else {
        const selected =
          state?.multiPart?.enabled &&
          Array.isArray(state.multiPart.selectedPartIds) &&
          state.multiPart.selectedPartIds.length > 0
            ? state.multiPart.selectedPartIds
                .map((id) => Number(id))
                .filter((id) => Number.isFinite(id))
            : [];
        activeIds = selected.length > 0 ? selected : [targetPartId];
      }
    } else if (type === "mute") {
      if (activeIds.includes(targetPartId)) {
        activeIds = activeIds.filter((id) => id !== targetPartId);
      } else {
        // Mesma proteção do site: não silenciar todas as faixas de uma vez.
        if (allIds.size <= 1 || activeIds.length >= allIds.size - 1) {
          return null;
        }
        activeIds = [...activeIds, targetPartId];
      }
    } else {
      return null;
    }

    const activeSet = new Set(activeIds);
    const nextTracks = {};
    for (const id of allIds) {
      const key = String(id);
      const previous =
        tracks[key] && typeof tracks[key] === "object"
          ? tracks[key]
          : { type: "none", volume: 100 };
      nextTracks[key] = {
        ...previous,
        type: activeSet.has(id) ? type : "none"
      };
    }
    for (const key of Object.keys(tracks)) {
      if (nextTracks[key]) {
        continue;
      }
      const previous =
        tracks[key] && typeof tracks[key] === "object"
          ? tracks[key]
          : { volume: 100 };
      nextTracks[key] = {
        ...previous,
        type: activeSet.has(Number(key)) ? type : "none"
      };
    }

    const nextMixer = { ...mixer, tracks: nextTracks };
    return {
      playback: {
        configurations: {
          ...configurations,
          tab: { ...config, mixer: nextMixer }
        }
      },
      player: { ...(state?.player || {}), previousMixer: mixer }
    };
  }

  function snapshotSignature(snapshot) {
    if (!snapshot || !snapshot.available) {
      return "unavailable";
    }
    const values = SNAPSHOT_SIGNATURE_KEYS.map((key) => {
      const value = snapshot[key];
      if (typeof value === "number") {
        return Math.round(value / 20) * 20;
      }
      return value;
    });
    const mixerSig = Object.keys(snapshot.mixerTrackTypes || {})
      .sort()
      .map((k) => `${k}:${snapshot.mixerTrackTypes[k]}`)
      .join(",");
    values.push(mixerSig);
    values.push((snapshot.tracksList || []).length);
    values.push(snapshot.timestampsCount || 0);
    return values.join("|");
  }

  function snapDown(ms, timestamps) {
    if (!Array.isArray(timestamps) || timestamps.length === 0) {
      return Math.max(0, ms);
    }
    let best = timestamps[0];
    for (const timestamp of timestamps) {
      if (!Number.isFinite(timestamp)) {
        continue;
      }
      if (timestamp <= ms + 0.5) {
        best = timestamp;
      } else {
        break;
      }
    }
    return best;
  }

  function snapUp(ms, timestamps) {
    if (!Array.isArray(timestamps) || timestamps.length === 0) {
      return ms + 1000;
    }
    for (const timestamp of timestamps) {
      if (!Number.isFinite(timestamp)) {
        continue;
      }
      if (timestamp > ms + 0.5) {
        return timestamp;
      }
    }
    return Math.max(ms, timestamps[timestamps.length - 1] || ms);
  }

  class PageStoreBridge {
    constructor() {
      this.store = null;
      this.snapshot = { ...EMPTY_SNAPSHOT };
      this.timestamps = [];
      this.lastSignature = "";
      this.lastStoreAttemptAt = 0;
      this.lastLoopJumpAt = 0;
      this.startMarked = false;
      this.loopStartMemory = 0;
      this.rememberedLoop = null;
      this.reducerStores = new WeakSet();
      this.mixerActionsReady = false;

      this.poll = this.poll.bind(this);
      this.onCommand = this.onCommand.bind(this);

      document.addEventListener(COMMAND_EVENT, this.onCommand);
      this.pollTimer = window.setInterval(this.poll, 120);
      this.poll();
    }

    ensureStoreReducers(store) {
      if (!store) {
        return;
      }
      if (this.reducerStores.has(store)) {
        return;
      }

      const register = (action, type) => {
        store.on(action, (state, payload) => {
          try {
            const partId =
              payload &&
              typeof payload === "object" &&
              payload.partId !== undefined &&
              payload.partId !== null
                ? payload.partId
                : null;
            return computeMixerToggle(state, type, partId) || undefined;
          } catch {
            return undefined;
          }
        });
      };

      try {
        register("sh/toggleSolo", "solo");
        register("sh/toggleMute", "mute");
        this.mixerActionsReady = true;
        this.reducerStores.add(store);
      } catch (error) {
        this.mixerActionsReady = false;
        console.warn("[Songsterr Helper] Falha ao registrar ações de Solo/Mute:", error);
      }
    }

    ensureStore() {
      if (this.store) {
        try {
          this.store.get();
          this.ensureStoreReducers(this.store);
          return this.store;
        } catch {
          this.store = null;
          setRootAttr(STORE_READY_ATTR, "unavailable");
        }
      }

      const found = findStore();
      if (found) {
        this.store = found;
        this.ensureStoreReducers(found);
        setRootAttr(STORE_READY_ATTR, "ready");
      }
      return this.store;
    }

    readState() {
      const store = this.ensureStore();
      if (!store) {
        this.timestamps = [];
        return { ...EMPTY_SNAPSHOT };
      }

      try {
        const state = store.get();
        const position = state?.cursor?.position || {};
        const config = state?.playback?.configurations?.tab || {};
        const rawTimestamps = state?.part?.current?.timestamps;
        const timestamps = Array.isArray(rawTimestamps) ? Array.from(rawTimestamps) : [];
        const mixerTracks = config.mixer?.tracks || {};
        const currentPartId = getCurrentPartId(state);
        const currentTrack =
          currentPartId !== null && currentPartId !== undefined
            ? mixerTracks[currentPartId] || mixerTracks[String(currentPartId)]
            : null;
        const currentTrackType =
          typeof currentTrack?.type === "string" ? currentTrack.type.toLowerCase() : "";

        const loopStart = readNumber(position.loopStart, 0);
        const loopEnd = readNumber(position.loopEnd, 0);
        const metaCurrent = state?.meta?.current || {};
        const rawMeasures = state?.part?.current?.measures;
        const measuresCount = Array.isArray(rawMeasures) ? rawMeasures.length : 0;

        const mixerTrackTypes = {};
        for (const [key, val] of Object.entries(mixerTracks)) {
          mixerTrackTypes[String(key)] =
            typeof val?.type === "string" ? val.type.toLowerCase() : "none";
        }

        const rawMetaTracks =
          Array.isArray(metaCurrent.tracks) && metaCurrent.tracks.length > 0
            ? metaCurrent.tracks
            : Array.isArray(readSsrStateFallback()?.tracks)
              ? readSsrStateFallback().tracks
              : [];
        const tracksList = rawMetaTracks.map((t, idx) => ({
          partId: readNumber(t?.partId, idx),
          name: String(t?.name || ""),
          instrument: String(t?.instrument || "")
        }));

        this.timestamps = timestamps;
        return {
          available: true,
          playing: readBoolean(state?.player?.shouldPlay),
          cursor: readNumber(position.cursor, 0),
          loopStart,
          loopEnd,
          speed: readNumber(config.speed, 100),
          metronome: readBoolean(config.metronome?.enabled),
          countIn: readBoolean(config.countIn),
          countInBetweenLoops: readBoolean(config.countInBetweenLoops),
          solo: currentTrackType === "solo",
          mute: currentTrackType === "mute",
          mixerTrackTypes,
          tracksList,
          timestampsCount: timestamps.length,
          hasLoopStart: this.startMarked || loopEnd > loopStart || loopStart > 0,
          songId: readNumber(state?.meta?.songId || metaCurrent.songId || state?.player?.songId, 0),
          revisionId: readNumber(metaCurrent.revisionId ?? state?.meta?.revisionId, 0),
          currentPartId: currentPartId !== null && currentPartId !== undefined ? currentPartId : null,
          transpose: readNumber(
            config.transpose ?? state?.playback?.transpose ?? state?.transpose,
            0
          ),
          measuresCount
        };
      } catch (error) {
        this.store = null;
        this.timestamps = [];
        setRootAttr(STORE_READY_ATTR, "unavailable");
        console.warn("[Songsterr Helper] Não foi possível ler o estado do player:", error);
        return { ...EMPTY_SNAPSHOT };
      }
    }

    emitSnapshot(snapshot) {
      document.dispatchEvent(
        new CustomEvent(SNAPSHOT_EVENT, {
          detail: JSON.stringify(snapshot)
        })
      );
    }

    poll() {
      const now = Date.now();
      if (!this.store && now - this.lastStoreAttemptAt < 750) {
        return;
      }
      if (!this.store) {
        this.lastStoreAttemptAt = now;
      }

      const next = this.readState();
      this.snapshot = next;
      this.enforceLoop(next);

      const signature = snapshotSignature(next);
      if (signature === this.lastSignature) {
        return;
      }
      this.lastSignature = signature;
      this.emitSnapshot(next);
    }

    refresh() {
      const next = this.readState();
      this.snapshot = next;
      this.lastSignature = snapshotSignature(next);
      this.emitSnapshot(next);
      return next;
    }

    dispatch(action, payload) {
      const store = this.ensureStore();
      if (!store || !action) {
        return false;
      }

      try {
        if (payload === undefined) {
          store.dispatch(action);
        } else {
          store.dispatch(action, payload);
        }
        return true;
      } catch (error) {
        console.warn(`[Songsterr Helper] Falha ao executar "${action}":`, error);
        return false;
      }
    }

    applyLoop(start, end, shouldSeek) {
      const snapshot = this.snapshot?.available ? this.snapshot : this.readState();
      const cursor = shouldSeek ? start : snapshot.cursor;
      const ok = this.dispatch("cursor/move", {
        cursor,
        loopStart: start,
        loopEnd: end,
        source: "songsterr-helper"
      });
      if (ok) {
        this.startMarked = true;
        this.loopStartMemory = start;
        if (end > start) {
          this.rememberedLoop = { start, end };
        }
        this.refresh();
      }
      return ok;
    }

    markLoopStart() {
      const snapshot = this.readState();
      if (!snapshot.available) {
        return false;
      }

      const start = snapDown(snapshot.cursor, this.timestamps);
      let end = snapshot.loopEnd > start ? snapshot.loopEnd : 0;

      if (!end && this.rememberedLoop && this.rememberedLoop.end > start) {
        end = this.rememberedLoop.end;
      }

      this.startMarked = true;
      this.loopStartMemory = start;
      if (end > start) {
        this.rememberedLoop = { start, end };
      }

      return this.applyLoop(start, end, false);
    }

    markLoopEnd() {
      const snapshot = this.readState();
      if (!snapshot.available) {
        return false;
      }

      let end = snapUp(snapshot.cursor, this.timestamps);
      if (!(end > 0)) {
        end = snapshot.cursor + 1000;
      }

      let start;
      if (snapshot.loopEnd > snapshot.loopStart) {
        start = snapshot.loopStart;
      } else if (this.startMarked) {
        start = this.loopStartMemory;
      } else {
        start = snapDown(snapshot.cursor, this.timestamps);
      }

      if (end <= start) {
        end = snapUp(start, this.timestamps);
      }
      if (end <= start) {
        end = start + 1000;
      }

      return this.applyLoop(start, end, false);
    }

    clearLoop() {
      const snapshot = this.readState();
      const ok = this.dispatch("cursor/move", {
        cursor: snapshot.cursor,
        loopStart: 0,
        loopEnd: 0,
        source: "songsterr-helper"
      });
      if (ok) {
        this.startMarked = false;
        this.loopStartMemory = 0;
        this.rememberedLoop = null;
        this.refresh();
      }
      return ok;
    }

    toggleLoop() {
      const snapshot = this.readState();
      if (!snapshot.available) {
        return false;
      }

      if (snapshot.loopEnd > snapshot.loopStart) {
        this.rememberedLoop = {
          start: snapshot.loopStart,
          end: snapshot.loopEnd
        };
        const ok = this.dispatch("cursor/move", {
          cursor: snapshot.cursor,
          loopStart: 0,
          loopEnd: 0,
          source: "songsterr-helper"
        });
        if (ok) {
          this.refresh();
        }
        return ok;
      }

      if (this.rememberedLoop && this.rememberedLoop.end > this.rememberedLoop.start) {
        return this.applyLoop(
          this.rememberedLoop.start,
          this.rememberedLoop.end,
          true
        );
      }

      const ok = this.dispatch("player/toggleLoop");
      if (ok) {
        this.refresh();
      }
      return ok;
    }

    setSpeed(speed) {
      const value = Math.max(15, Math.min(200, Math.round(Number(speed) / 5) * 5));
      const ok = this.dispatch("player/changeSpeed", { speed: value });
      if (ok) {
        this.refresh();
      }
      return ok;
    }

    nudgeSpeed(delta) {
      const snapshot = this.snapshot?.available ? this.snapshot : this.readState();
      return this.setSpeed(snapshot.speed + delta);
    }

    toggleMetronome() {
      const ok = this.dispatch("player/toggleMetronome:init");
      if (ok) {
        this.refresh();
      }
      return ok;
    }

    toggleCountIn() {
      const ok = this.dispatch("player/toggleCountIn");
      if (ok) {
        this.refresh();
      }
      return ok;
    }

    toggleCountInBetweenLoops() {
      const ok = this.dispatch("player/toggleCountInBetweenLoops");
      if (ok) {
        this.refresh();
      }
      return ok;
    }

    toggleSolo(partId) {
      this.ensureStore();
      if (!this.mixerActionsReady) {
        return false;
      }
      const hasPartId =
        partId !== undefined && partId !== null && Number.isFinite(Number(partId));
      const ok = hasPartId
        ? this.dispatch("sh/toggleSolo", { partId: Number(partId) })
        : this.dispatch("sh/toggleSolo");
      if (ok) {
        this.refresh();
      }
      return ok;
    }

    toggleMute(partId) {
      this.ensureStore();
      if (!this.mixerActionsReady) {
        return false;
      }
      const hasPartId =
        partId !== undefined && partId !== null && Number.isFinite(Number(partId));
      const ok = hasPartId
        ? this.dispatch("sh/toggleMute", { partId: Number(partId) })
        : this.dispatch("sh/toggleMute");
      if (ok) {
        this.refresh();
      }
      return ok;
    }

    probeTrackPartId() {
      const el = document.querySelector('[data-sh-probe="1"]');
      if (!el) {
        return null;
      }

      const validPartIds = new Set();
      try {
        const store = this.ensureStore();
        const state = store?.get?.();
        const metaTracks = state?.meta?.current?.tracks;
        const ssrTracks = readSsrStateFallback()?.tracks;
        const trackSources = [
          Array.isArray(metaTracks) ? metaTracks : [],
          Array.isArray(ssrTracks) ? ssrTracks : []
        ];
        for (const source of trackSources) {
          source.forEach((t, idx) => {
            const id = Number(t?.partId ?? t?.trackId ?? idx);
            if (Number.isFinite(id)) {
              validPartIds.add(id);
            }
          });
        }
        const mixerTracks = state?.playback?.configurations?.tab?.mixer?.tracks;
        if (mixerTracks && typeof mixerTracks === "object") {
          for (const key of Object.keys(mixerTracks)) {
            const id = Number(key);
            if (Number.isFinite(id)) {
              validPartIds.add(id);
            }
          }
        }
      } catch {
        // ignore
      }

      const extractValidPartId = (candidate) => {
        if (candidate === null || candidate === undefined || candidate === "") {
          return null;
        }
        const num = Number(candidate);
        if (!Number.isFinite(num)) {
          return null;
        }
        if (validPartIds.size > 0 && !validPartIds.has(num)) {
          return null;
        }
        return num;
      };

      const inspectPropsObj = (obj) => {
        if (!obj || typeof obj !== "object") {
          return null;
        }
        try {
          const candidates = [
            obj.partId,
            obj.part_id,
            obj.trackId,
            obj.track_id,
            obj.trackPartId,
            obj.part?.partId,
            obj.part?.id,
            obj.track?.partId,
            obj.track?.trackId,
            obj.track?.id,
            obj.item?.partId,
            obj.item?.trackId,
            obj.data?.partId,
            obj.meta?.partId,
            obj.trackMeta?.partId
          ];
          for (const c of candidates) {
            const valid = extractValidPartId(c);
            if (valid !== null) {
              return valid;
            }
          }
        } catch {
          // ignore
        }
        return null;
      };

      let cur = el;
      let depth = 0;
      while (
        cur &&
        cur.nodeType === 1 &&
        cur !== document.body &&
        cur !== document.documentElement &&
        cur.id !== "root" &&
        cur.id !== "app" &&
        cur.id !== "apptab" &&
        depth < 12
      ) {
        // 1. Atributos DOM diretos
        for (const attr of ["data-part-id", "data-track-id", "data-part", "data-partid"]) {
          const valid = extractValidPartId(cur.getAttribute?.(attr));
          if (valid !== null) {
            return valid;
          }
        }
        if (cur.id) {
          const idMatch = cur.id.match(/(?:track|part|mixer)[_-]?(\d+)\b/i);
          if (idMatch) {
            const valid = extractValidPartId(idMatch[1]);
            if (valid !== null) {
              return valid;
            }
          }
        }

        // 2. Ponteiros internos Preact
        try {
          for (const key of ["__v", "_v", "__k", "__c", "_component"]) {
            const node = cur[key];
            if (!node || typeof node !== "object") {
              continue;
            }
            const directHit = inspectPropsObj(node.props);
            if (directHit !== null) {
              return directHit;
            }
            let v = node;
            for (let hop = 0; hop < 16 && v && typeof v === "object"; hop += 1) {
              const pHit = inspectPropsObj(v.props) ?? inspectPropsObj(v.__c?.props);
              if (pHit !== null) {
                return pHit;
              }
              v = v.__;
            }
          }
        } catch {
          // ignore
        }

        // 3. Ponteiros internos React
        try {
          const ownNames = Object.getOwnPropertyNames(cur);
          for (const name of ownNames) {
            if (name.startsWith("__reactProps$")) {
              const hit = inspectPropsObj(cur[name]);
              if (hit !== null) {
                return hit;
              }
            } else if (name.startsWith("__reactFiber$")) {
              let fiber = cur[name];
              for (let hop = 0; hop < 16 && fiber && typeof fiber === "object"; hop += 1) {
                const hit = inspectPropsObj(fiber.memoizedProps);
                if (hit !== null) {
                  return hit;
                }
                fiber = fiber.return;
              }
            }
          }
        } catch {
          // ignore
        }

        cur = cur.parentElement;
        depth += 1;
      }

      return null;
    }

    printTab() {
      const ok = this.dispatch("controls/print");
      if (ok) {
        this.refresh();
      }
      return ok;
    }

    togglePlay() {
      const snapshot = this.snapshot?.available ? this.snapshot : this.readState();
      const ok = this.dispatch("player/togglePlay", {
        shouldPlay: !snapshot.playing
      });
      if (ok) {
        this.refresh();
      }
      return ok;
    }

    setPlaying(shouldPlay) {
      const ok = this.dispatch("player/togglePlay", {
        shouldPlay: Boolean(shouldPlay)
      });
      if (ok) {
        this.refresh();
      }
      return ok;
    }

    restart() {
      const snapshot = this.snapshot?.available ? this.snapshot : this.readState();
      const ok = this.dispatch("cursor/move", {
        cursor: 0,
        loopStart: snapshot.loopStart,
        loopEnd: snapshot.loopEnd,
        source: "songsterr-helper"
      });
      if (ok) {
        this.refresh();
      }
      return ok;
    }

    seekBy(deltaMs) {
      const snapshot = this.snapshot?.available ? this.snapshot : this.readState();
      const cursor = Math.max(0, snapshot.cursor + deltaMs);
      const ok = this.dispatch("cursor/move", {
        cursor,
        loopStart: snapshot.loopStart,
        loopEnd: snapshot.loopEnd,
        source: "songsterr-helper"
      });
      if (ok) {
        this.refresh();
      }
      return ok;
    }

    seekTo(ms) {
      const snapshot = this.snapshot?.available ? this.snapshot : this.readState();
      const cursor = Math.max(0, Math.round(Number(ms) || 0));
      let loopStart = snapshot.loopStart;
      let loopEnd = snapshot.loopEnd;
      if (loopEnd > loopStart && (cursor < loopStart || cursor >= loopEnd)) {
        loopStart = 0;
        loopEnd = 0;
      }
      const ok = this.dispatch("cursor/move", {
        cursor,
        loopStart,
        loopEnd,
        source: "songsterr-helper"
      });
      if (ok) {
        if (loopStart === 0 && loopEnd === 0 && snapshot.loopEnd > snapshot.loopStart) {
          this.startMarked = false;
          this.loopStartMemory = 0;
          this.rememberedLoop = null;
        }
        this.refresh();
      }
      return ok;
    }

    setLoopRange(startMs, endMs) {
      const start = Math.max(0, Math.round(Number(startMs) || 0));
      const end = Math.round(Number(endMs) || 0);
      if (!(end > start)) {
        return false;
      }
      return this.applyLoop(start, end, true);
    }

    readSongContextBase() {
      const store = this.ensureStore();
      if (!store) {
        return null;
      }

      const rawState = store.get();
      const ssr = readSsrStateFallback();
      const titleFallback = parseDocumentTitleFallback();

      const metaCurrent = cloneValue(rawState?.meta?.current) || {};
      const songId = readNumber(
        rawState?.meta?.songId ??
          metaCurrent.songId ??
          rawState?.player?.songId ??
          ssr?.songId ??
          extractSongIdFromUrl(),
        0
      );
      const revisionId = readNumber(
        metaCurrent.revisionId ?? rawState?.meta?.revisionId ?? ssr?.revisionId,
        0
      );
      const image =
        metaCurrent.image ||
        rawState?.meta?.image ||
        ssr?.image ||
        "";
      const title =
        metaCurrent.title ||
        rawState?.meta?.title ||
        ssr?.title ||
        titleFallback.title;
      const artist =
        metaCurrent.artist ||
        rawState?.meta?.artist ||
        ssr?.artist ||
        titleFallback.artist;

      const rawTracks = Array.isArray(metaCurrent.tracks)
        ? metaCurrent.tracks
        : Array.isArray(ssr?.tracks)
          ? ssr.tracks
          : [];

      const currentPartId = getCurrentPartId(rawState);
      const partCurrent = cloneValue(rawState?.part?.current) || null;

      const inMemoryParts = new Map();
      const registerPart = (partObj, fallbackId, authoritative = false) => {
        if (!partObj || typeof partObj !== "object") {
          return;
        }
        if (!Array.isArray(partObj.measures) || partObj.measures.length === 0) {
          return;
        }
        const pid = partObj.partId ?? fallbackId;
        if (pid === null || pid === undefined) {
          return;
        }
        const key = String(pid);
        if (authoritative || !inMemoryParts.has(key)) {
          inMemoryParts.set(key, partObj);
        }
      };

      const registerPartCollection = (collection) => {
        if (!collection || typeof collection !== "object") {
          return;
        }
        const cloned = cloneValue(collection);
        if (!cloned || typeof cloned !== "object") {
          return;
        }
        if (Array.isArray(cloned)) {
          cloned.forEach((p, idx) => registerPart(p, p?.partId ?? idx, false));
        } else {
          for (const [key, val] of Object.entries(cloned)) {
            registerPart(val, val?.partId ?? key, false);
          }
        }
      };

      registerPartCollection(rawState?.part?.parts);
      registerPartCollection(rawState?.part?.loaded);
      registerPartCollection(rawState?.parts);
      registerPartCollection(rawState?.multiPart?.parts);

      if (partCurrent) {
        registerPart(partCurrent, currentPartId ?? partCurrent.partId ?? 0, true);
      }

      const config = cloneValue(rawState?.playback?.configurations?.tab) || {};
      const transpose = readNumber(
        config.transpose ?? rawState?.playback?.transpose ?? rawState?.transpose,
        0
      );

      const storeMarkers = [];
      const markerSources = [
        ["part.current.markers", rawState?.part?.current?.markers],
        ["part.current.sections", rawState?.part?.current?.sections],
        ["part.markers", rawState?.part?.markers],
        ["part.sections", rawState?.part?.sections],
        ["meta.current.markers", rawState?.meta?.current?.markers],
        ["meta.current.sections", rawState?.meta?.current?.sections],
        ["markers", rawState?.markers],
        ["sections", rawState?.sections],
        ["tablature.markers", rawState?.tablature?.markers],
        ["tablature.sections", rawState?.tablature?.sections],
        ["ssr.markers", ssr?.markers],
        ["ssr.sections", ssr?.sections]
      ];
      for (const [source, candidate] of markerSources) {
        if (!candidate || typeof candidate !== "object") {
          continue;
        }
        if (Array.isArray(candidate) && candidate.length === 0) {
          continue;
        }
        const cloned = cloneValue(candidate);
        if (!cloned || typeof cloned !== "object") {
          continue;
        }
        if (Array.isArray(cloned) ? cloned.length > 0 : Object.keys(cloned).length > 0) {
          storeMarkers.push({ source, data: cloned });
        }
      }

      return {
        rawState,
        config,
        songId,
        revisionId,
        image,
        title,
        artist,
        tracksMeta: cloneValue(rawTracks),
        inMemoryPartsEntries: Array.from(inMemoryParts.entries()),
        partCurrent,
        currentPartId,
        transpose,
        storeMarkers
      };
    }

    readSongStructureContext() {
      const base = this.readSongContextBase();
      if (!base) {
        return null;
      }
      return {
        songId: base.songId,
        revisionId: base.revisionId,
        image: base.image,
        title: base.title,
        artist: base.artist,
        tracksMeta: base.tracksMeta,
        inMemoryPartsEntries: base.inMemoryPartsEntries,
        partCurrent: base.partCurrent,
        currentPartId: base.currentPartId,
        transpose: base.transpose,
        storeMarkers: base.storeMarkers
      };
    }

    readPlayerExportContext() {
      const base = this.readSongContextBase();
      if (!base) {
        return null;
      }

      const position = cloneValue(base.rawState?.cursor?.position) || {};
      const playerState = {
        speed: readNumber(base.config.speed, 100),
        mixerTracks:
          base.config.mixer?.tracks && typeof base.config.mixer.tracks === "object"
            ? base.config.mixer.tracks
            : {},
        transpose: base.transpose,
        currentPartId: base.currentPartId,
        loopStart: readNumber(position.loopStart, 0),
        loopEnd: readNumber(position.loopEnd, 0)
      };

      return {
        songId: base.songId,
        revisionId: base.revisionId,
        image: base.image,
        title: base.title,
        artist: base.artist,
        tracksMeta: base.tracksMeta,
        inMemoryPartsEntries: base.inMemoryPartsEntries,
        partCurrent: base.partCurrent,
        currentPartId: base.currentPartId,
        playerState
      };
    }

    enforceLoop(snapshot) {
      if (!snapshot?.available || !snapshot.playing) {
        return;
      }
      if (!(snapshot.loopEnd > snapshot.loopStart)) {
        return;
      }
      if (snapshot.cursor < snapshot.loopEnd - 35) {
        return;
      }

      const now = Date.now();
      if (now - this.lastLoopJumpAt < 280) {
        return;
      }
      this.lastLoopJumpAt = now;

      this.dispatch("cursor/move", {
        cursor: snapshot.loopStart,
        loopStart: snapshot.loopStart,
        loopEnd: snapshot.loopEnd,
        source: "songsterr-helper-loop-guard"
      });
    }

    onCommand(event) {
      if (typeof event?.detail !== "string") {
        return;
      }

      let payload;
      try {
        payload = JSON.parse(event.detail);
      } catch {
        return;
      }

      const { id, method, args } = payload || {};
      const allowedMethods = {
        refresh: () => this.refresh(),
        markLoopStart: () => this.markLoopStart(),
        markLoopEnd: () => this.markLoopEnd(),
        clearLoop: () => this.clearLoop(),
        toggleLoop: () => this.toggleLoop(),
        setSpeed: (speed) => this.setSpeed(speed),
        nudgeSpeed: (delta) => this.nudgeSpeed(delta),
        toggleMetronome: () => this.toggleMetronome(),
        toggleCountIn: () => this.toggleCountIn(),
        toggleCountInBetweenLoops: () => this.toggleCountInBetweenLoops(),
        toggleSolo: (partId) => this.toggleSolo(partId),
        toggleMute: (partId) => this.toggleMute(partId),
        probeTrackPartId: () => this.probeTrackPartId(),
        printTab: () => this.printTab(),
        togglePlay: () => this.togglePlay(),
        setPlaying: (shouldPlay) => this.setPlaying(shouldPlay),
        restart: () => this.restart(),
        seekBy: (deltaMs) => this.seekBy(deltaMs),
        seekTo: (ms) => this.seekTo(ms),
        setLoopRange: (startMs, endMs) => this.setLoopRange(startMs, endMs),
        readSongStructureContext: () => this.readSongStructureContext(),
        readPlayerExportContext: () => this.readPlayerExportContext()
      };

      const fn = allowedMethods[method];
      let result;
      try {
        result = typeof fn === "function" ? fn(...(Array.isArray(args) ? args : [])) : undefined;
      } catch {
        result = undefined;
      }

      document.dispatchEvent(
        new CustomEvent(REPLY_EVENT, {
          detail: JSON.stringify({ id, result })
        })
      );
    }
  }

  setRootAttr(BRIDGE_ATTR, "ready");
  new PageStoreBridge();
})();
