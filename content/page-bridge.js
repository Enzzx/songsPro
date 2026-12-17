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
    "hasLoopStart"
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
    timestampsCount: 0,
    hasLoopStart: false,
    songId: 0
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

  function computeMixerToggle(state, type) {
    const playback = state?.playback;
    const configurations = playback?.configurations;
    const config = configurations?.tab;
    const mixer = config?.mixer;
    if (!mixer || typeof mixer !== "object") {
      return null;
    }

    const tracks =
      mixer.tracks && typeof mixer.tracks === "object" ? mixer.tracks : {};
    const rawCurrentPartId = getCurrentPartId(state);
    const currentPartId = Number(rawCurrentPartId);
    if (rawCurrentPartId === null || rawCurrentPartId === undefined || !Number.isFinite(currentPartId)) {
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
    if (Array.isArray(metaTracks)) {
      metaTracks.forEach((track, index) => {
        const id = Number(track?.partId ?? index);
        if (Number.isFinite(id)) {
          allIds.add(id);
        }
      });
    }
    allIds.add(currentPartId);

    const dominant = getMixerDominantType(tracks);
    let activeIds =
      dominant === type
        ? Object.keys(tracks)
            .filter((key) => tracks[key]?.type === type)
            .map((key) => Number(key))
            .filter((id) => Number.isFinite(id))
        : [];

    if (type === "solo") {
      if (activeIds.includes(currentPartId)) {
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
        activeIds = selected.length > 0 ? selected : [currentPartId];
      }
    } else if (type === "mute") {
      if (activeIds.includes(currentPartId)) {
        activeIds = activeIds.filter((id) => id !== currentPartId);
      } else {
        // Mesma proteção do site: não silenciar todas as faixas de uma vez.
        if (activeIds.length > 0 && activeIds.length === allIds.size - 1) {
          return null;
        }
        activeIds = [...activeIds, currentPartId];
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
        store.on(action, (state) => {
          try {
            return computeMixerToggle(state, type) || undefined;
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
          timestampsCount: timestamps.length,
          hasLoopStart: this.startMarked || loopEnd > loopStart || loopStart > 0,
          songId: readNumber(state?.meta?.songId || state?.player?.songId, 0)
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

    toggleSolo() {
      this.ensureStore();
      if (!this.mixerActionsReady) {
        return false;
      }
      const ok = this.dispatch("sh/toggleSolo");
      if (ok) {
        this.refresh();
      }
      return ok;
    }

    toggleMute() {
      this.ensureStore();
      if (!this.mixerActionsReady) {
        return false;
      }
      const ok = this.dispatch("sh/toggleMute");
      if (ok) {
        this.refresh();
      }
      return ok;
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

    readPlayerExportContext() {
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
      const position = cloneValue(rawState?.cursor?.position) || {};
      const playerState = {
        speed: readNumber(config.speed, 100),
        mixerTracks:
          config.mixer?.tracks && typeof config.mixer.tracks === "object"
            ? config.mixer.tracks
            : {},
        transpose: readNumber(
          config.transpose ?? rawState?.playback?.transpose ?? rawState?.transpose,
          0
        ),
        currentPartId,
        loopStart: readNumber(position.loopStart, 0),
        loopEnd: readNumber(position.loopEnd, 0)
      };

      return {
        songId,
        revisionId,
        image,
        title,
        artist,
        tracksMeta: cloneValue(rawTracks),
        inMemoryPartsEntries: Array.from(inMemoryParts.entries()),
        partCurrent,
        currentPartId,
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
        toggleSolo: () => this.toggleSolo(),
        toggleMute: () => this.toggleMute(),
        printTab: () => this.printTab(),
        togglePlay: () => this.togglePlay(),
        setPlaying: (shouldPlay) => this.setPlaying(shouldPlay),
        restart: () => this.restart(),
        seekBy: (deltaMs) => this.seekBy(deltaMs),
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
