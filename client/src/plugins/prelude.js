(() => {
  const host = globalThis.__host;
  const hostAsync = globalThis.__hostAsync;
  delete globalThis.__host;
  delete globalThis.__hostAsync;

  const call = (op, payload) => {
    const out = host(op, JSON.stringify(payload === undefined ? null : payload));
    return out === "" ? undefined : JSON.parse(out);
  };

  const pending = new Map();
  const callAsync = (op, payload) =>
    new Promise((resolve, reject) => {
      const id = hostAsync(op, JSON.stringify(payload === undefined ? null : payload));
      pending.set(id, { resolve, reject });
    });

  const text = (value, max) => String(value === undefined || value === null ? "" : value).slice(0, max);
  const format = args =>
    args
      .map(a => {
        if (typeof a === "string") return a;
        if (a instanceof Error) return a.stack || a.message;
        try {
          return JSON.stringify(a);
        } catch (e) {
          return String(a);
        }
      })
      .join(" ");

  const listeners = new Map();
  const on = (type, cb) => {
    if (typeof cb !== "function") return () => {};
    if (!listeners.has(type)) listeners.set(type, new Set());
    listeners.get(type).add(cb);
    return () => off(type, cb);
  };
  const off = (type, cb) => listeners.get(type)?.delete(cb);

  let state = { track: null, isPlaying: false, position: 0, duration: 0, volume: 0, shuffle: false, repeat: "off", context: null };

  const handlers = new Map();
  let nextHandle = 1;
  const handle = fn => {
    const id = String(nextHandle++);
    handlers.set(id, fn);
    return id;
  };

  const timers = new Map();
  let nextTimer = 1;
  const addTimer = (fn, ms, repeat, args) => {
    if (typeof fn !== "function") return 0;
    const id = nextTimer++;
    timers.set(id, { fn, args, repeat });
    call("timer.set", { id, ms: Math.max(0, Number(ms) || 0), repeat });
    return id;
  };
  const clearTimer = id => {
    if (timers.delete(id)) call("timer.clear", { id });
  };

  globalThis.setTimeout = (fn, ms, ...args) => addTimer(fn, ms, false, args);
  globalThis.setInterval = (fn, ms, ...args) => addTimer(fn, ms, true, args);
  globalThis.clearTimeout = clearTimer;
  globalThis.clearInterval = clearTimer;

  globalThis.console = {
    log: (...a) => call("log", { level: "info", text: format(a) }),
    info: (...a) => call("log", { level: "info", text: format(a) }),
    debug: (...a) => call("log", { level: "info", text: format(a) }),
    warn: (...a) => call("log", { level: "warn", text: format(a) }),
    error: (...a) => call("log", { level: "error", text: format(a) }),
  };

  const ICONS = {
    play: "M8 5.5 V18.5 L19 12 Z",
    pause: "M7 5 H10 V19 H7 Z M14 5 H17 V19 H14 Z",
    next: "M6 5.5 V18.5 L15 12 Z M17 5 V19",
    heart: "M12 20 L4.5 12.5 A4.5 4.5 0 0 1 12 6.3 A4.5 4.5 0 0 1 19.5 12.5 Z",
    star: "M12 3.5 L14.6 9 L20.5 9.6 L16 13.6 L17.3 19.5 L12 16.5 L6.7 19.5 L8 13.6 L3.5 9.6 L9.4 9 Z",
    list: "M4 6.5 H20 M4 12 H20 M4 17.5 H14",
    music: "M9 18 A2.5 2.5 0 1 1 4 18 A2.5 2.5 0 1 1 9 18 Z M9 18 V5.5 L19 3.5 V16 M19 16 A2.5 2.5 0 1 1 14 16 A2.5 2.5 0 1 1 19 16 Z",
    settings: "M12 8.5 A3.5 3.5 0 1 1 11.99 8.5 Z M12 2.5 V5 M12 19 V21.5 M2.5 12 H5 M19 12 H21.5 M5.3 5.3 L7.1 7.1 M16.9 16.9 L18.7 18.7 M5.3 18.7 L7.1 16.9 M16.9 7.1 L18.7 5.3",
    search: "M17.5 11 A6.5 6.5 0 1 1 4.5 11 A6.5 6.5 0 1 1 17.5 11 Z M15.9 15.9 L20.5 20.5",
    info: "M21 12 A9 9 0 1 1 3 12 A9 9 0 1 1 21 12 Z M12 11 V16.5 M12 7.5 V8",
    bolt: "M13 3 L5 13.5 H11.5 L10.5 21 L19 10.5 H12.5 Z",
    lyrics: "M5 5.5 H19 M5 10 H19 M5 14.5 H13 M17 13 V20",
    download: "M12 4 V15 M7.5 10.5 L12 15 L16.5 10.5 M5 19.5 H19",
    plus: "M12 5.5 V18.5 M5.5 12 H18.5",
  };

  const icon = value => {
    if (!value) return ICONS.music;
    const name = String(value);
    if (ICONS[name]) return ICONS[name];
    const fromSvg = name.match(/\sd="([^"]+)"/);
    return text(fromSvg ? fromSvg[1] : name, 2000);
  };

  const controls = (kind, op) => (label, iconName, onClick, active) => {
    let props = { label: text(label, 40), icon: icon(iconName), active: !!active };
    const id = handle(target => typeof onClick === "function" && onClick(button, target || undefined));
    const sync = () => call(op, { id, ...props });
    const button = {
      get label() {
        return props.label;
      },
      set label(v) {
        props.label = text(v, 40);
        sync();
      },
      get icon() {
        return props.icon;
      },
      set icon(v) {
        props.icon = icon(v);
        sync();
      },
      get active() {
        return props.active;
      },
      set active(v) {
        props.active = !!v;
        sync();
      },
      update(next) {
        if (next.label !== undefined) props.label = text(next.label, 40);
        if (next.icon !== undefined) props.icon = icon(next.icon);
        if (next.active !== undefined) props.active = !!next.active;
        sync();
      },
      remove() {
        handlers.delete(id);
        call(op, { id, remove: true });
      },
    };
    sync();
    return button;
  };

  const TYPES = ["track", "album", "playlist", "artist", "show", "episode"];

  const menuItem = (label, types, onClick) => {
    const wanted = (Array.isArray(types) && types.length ? types : TYPES).filter(t => TYPES.includes(t));
    const id = handle(target => typeof onClick === "function" && onClick(target));
    call("ui.menu", { id, label: text(label, 40), types: wanted });
    return {
      remove() {
        handlers.delete(id);
        call("ui.menu", { id, remove: true });
      },
    };
  };

  const tagList = tags =>
    (Array.isArray(tags) ? tags : typeof tags === "string" ? tags.split(",") : [])
      .map(t => text(t, 24).trim())
      .filter(Boolean)
      .slice(0, 4);

  const NODE_TYPES = ["heading", "text", "button", "toggle", "slider", "input", "row", "divider", "image"];

  const normalize = (nodes, max) =>
    (Array.isArray(nodes) ? nodes : [])
      .filter(n => n && NODE_TYPES.includes(n.type))
      .slice(0, max)
      .map(n => ({
        type: n.type,
        id: text(n.id, 64),
        text: text(n.text ?? n.label ?? n.title, 2000),
        sub: text(n.sub ?? n.subtitle ?? n.placeholder, 500),
        value: typeof n.value === "number" ? n.value : 0,
        input: typeof n.value === "string" ? text(n.value, 500) : "",
        min: typeof n.min === "number" ? n.min : 0,
        max: typeof n.max === "number" ? n.max : 1,
        on: !!(n.checked ?? n.on),
        primary: !!n.primary,
        image: text(n.image ?? n.url, 500),
        tags: tagList(n.tags),
        index: text(n.index ?? n.number, 6),
        active: !!n.active,
        trailing: text(n.trailing ?? n.duration, 12),
      }));



  const section = place => (id, title) => {
    const sectionId = text(id, 40);
    let actionHandler = null;
    const view = renderer(nodes => call("ui.section.render", { id: sectionId, nodes }), 100);
    const key = handle(event => view.handle(event.id) || (actionHandler && actionHandler(event.id, event.value)));
    call("ui.section", { id: sectionId, place, title: text(title, 60), handle: key });
    return {
      render(content) {
        view.set(content);
      },
      onAction(fn) {
        actionHandler = typeof fn === "function" ? fn : null;
      },
      remove() {
        handlers.delete(key);
        call("ui.section", { id: sectionId, place, remove: true });
      },
    };
  };

  const reactShim = (() => {
    const Fragment = Symbol("Fragment");
    const createElement = (type, props, ...children) => ({ type, props: props || {}, children: children.flat(Infinity) });
    let hooks = null;
    let hookIndex = 0;
    let rerender = null;
    const useState = initial => {
      const slots = hooks;
      const i = hookIndex++;
      if (!(i in slots)) slots[i] = typeof initial === "function" ? initial() : initial;
      const set = value => {
        slots[i] = typeof value === "function" ? value(slots[i]) : value;
        if (rerender) rerender();
      };
      return [slots[i], set];
    };
    const useEffect = () => {};
    const useRef = initial => {
      const [ref] = useState(() => ({ current: initial }));
      return ref;
    };
    const useMemo = fn => fn();
    const useCallback = fn => fn;

    const textOf = node => {
      if (node === null || node === undefined || node === false || node === true) return "";
      if (typeof node === "string" || typeof node === "number") return String(node);
      if (Array.isArray(node)) return node.map(textOf).join("");
      if (typeof node.type === "function") return textOf(node.type({ ...node.props, children: node.children }));
      return (node.children || []).map(textOf).join("");
    };

    const toBlocks = (root, actions) => {
      const blocks = [];
      const walk = node => {
        if (node === null || node === undefined || typeof node === "boolean") return;
        if (typeof node === "string" || typeof node === "number") {
          if (String(node).trim()) blocks.push({ type: "text", text: String(node) });
          return;
        }
        if (Array.isArray(node)) return node.forEach(walk);
        if (typeof node.type === "function") return walk(node.type({ ...node.props, children: node.children }));
        const tag = node.type;
        const props = node.props || {};
        if (tag === "button") {
          const id = "r" + actions.length;
          actions.push(props.onClick);
          const bg = String((props.style || {}).background || "");
          blocks.push({ type: "button", id, text: textOf(node.children), primary: bg !== "" && bg !== "transparent" && bg !== "none" });
          return;
        }
        if (tag === "input" && props.type === "checkbox") {
          const id = "r" + actions.length;
          actions.push(() => props.onChange && props.onChange({ target: { checked: !props.checked } }));
          blocks.push({ type: "toggle", id, text: props["aria-label"] || "", checked: !!props.checked });
          return;
        }
        if (typeof props.onClick === "function" && tag !== "a") {
          const id = "r" + actions.length;
          actions.push(props.onClick);
          const kids = node.children || [];
          const findImg = list => {
            for (const k of list) {
              if (!k || typeof k !== "object") continue;
              if (k.type === "img") return k.props && k.props.src;
              const inner = findImg(k.children || []);
              if (inner) return inner;
            }
            return "";
          };
          const parts = kids.map(textOf).map(t => t.trim()).filter(Boolean);
          blocks.push({
            type: "row",
            id,
            text: parts[0] || textOf(kids),
            sub: parts.slice(1).join(" • "),
            image: findImg(kids) || "",
            tags: props["data-tags"],
            index: props["data-index"],
            active: !!props["data-active"],
            trailing: props["data-trailing"],
          });
          return;
        }
        if (tag === "img") {
          blocks.push({ type: "image", image: props.src || "" });
          return;
        }
        if (/^h[1-3]$/.test(tag)) {
          blocks.push({ type: "heading", text: textOf(node.children) });
          return;
        }
        if (tag === "hr") {
          blocks.push({ type: "divider" });
          return;
        }
        if (tag === "p" || tag === "span" || tag === "code" || tag === "pre" || tag === "label" || tag === "li" || tag === "h4" || tag === "h5" || tag === "h6") {
          const kids = node.children || [];
          if (kids.some(k => k && typeof k === "object" && (k.type === "button" || typeof k.type === "function"))) return kids.forEach(walk);
          const text = textOf(kids);
          if (text.trim()) blocks.push({ type: "text", text });
          return;
        }
        (node.children || []).forEach(walk);
      };
      walk(root);
      return blocks;
    };

    return { Fragment, createElement, useState, useEffect, useRef, useMemo, useCallback, toBlocks, textOf, setRender(fn) { rerender = fn; }, begin(slots) { hooks = slots; hookIndex = 0; } };
  })();

  const renderer = (sendBlocks, max) => {
    const slots = [];
    let actions = [];
    let content = null;
    const render = () => {
      if (content === null) return;
      actions = [];
      let blocks;
      if (Array.isArray(content)) blocks = content;
      else if (typeof content === "string") blocks = [{ type: "text", text: content }];
      else {
        reactShim.begin(slots);
        reactShim.setRender(render);
        try {
          blocks = reactShim.toBlocks(content, actions);
        } finally {
          reactShim.setRender(null);
        }
      }
      sendBlocks(normalize(blocks, max));
    };
    return {
      set(next) {
        content = next;
        render();
      },
      handle(actionId) {
        const match = /^r(\d+)$/.exec(String(actionId));
        if (!match || Array.isArray(content) || typeof content === "string") return false;
        const fn = actions[Number(match[1])];
        if (typeof fn === "function") {
          reactShim.setRender(render);
          try {
            fn({ preventDefault() {}, stopPropagation() {}, target: {} });
          } finally {
            reactShim.setRender(null);
          }
        }
        render();
        return true;
      },
    };
  };

  let dialogCount = 0;
  const dialog = (title, content) => {
    const id = "popup" + ++dialogCount;
    const card = section("dialog")(id, title);
    card.render(content);
    return {
      update(next) {
        card.render(next);
      },
      close() {
        card.remove();
      },
    };
  };
  let openDialog = null;

  const ELEMENTS = ["friends-button", "news-button", "now-playing-button", "lyrics-button", "queue-button", "devices-button", "mini-player-button", "fullscreen-button"];

  const page = (id, title, iconName) => {
    const pageId = text(id, 40);
    let actionHandler = null;
    const view = renderer(nodes => call("ui.render", { id: pageId, nodes }), 300);
    const key = handle(event => view.handle(event.id) || (actionHandler && actionHandler(event.id, event.value)));
    call("ui.page", { id: pageId, title: text(title, 60), icon: icon(iconName), handle: key });
    return {
      render(content) {
        view.set(content);
      },
      onAction(fn) {
        actionHandler = typeof fn === "function" ? fn : null;
      },
      open() {
        call("ui.open", { id: pageId });
      },
      remove() {
        handlers.delete(key);
        call("ui.page", { id: pageId, remove: true });
      },
    };
  };

  const Player = {
    get data() {
      return state;
    },
    play: () => call("player", { action: "play" }),
    pause: () => call("player", { action: "pause" }),
    togglePlay: () => call("player", { action: "toggle" }),
    next: () => call("player", { action: "next" }),
    back: () => call("player", { action: "prev" }),
    seek: ms => call("player", { action: "seek", value: Number(ms) || 0 }),
    setVolume: level => call("player", { action: "volume", value: Math.max(0, Math.min(1, Number(level) || 0)) }),
    toggleShuffle: () => call("player", { action: "shuffle" }),
    toggleRepeat: () => call("player", { action: "repeat" }),
    toggleLike: () => call("player", { action: "like" }),
    getVolume: () => state.volume,
    isPlaying: () => state.isPlaying,
    getProgress: () => state.position,
    getDuration: () => state.duration,
    addEventListener: (type, cb) => on(type, cb),
    removeEventListener: (type, cb) => off(type, cb),
  };

  const Storage = {
    get: key => call("storage.get", { key: text(key, 128) }) ?? null,
    set: (key, value) => call("storage.set", { key: text(key, 128), value: text(value, 100000) }),
    remove: key => call("storage.remove", { key: text(key, 128) }),
    keys: () => call("storage.keys", null) || [],
    clear: () => call("storage.clear", null),
  };


  const makeResponse = raw => {
    const status = Number(raw.status) || 0;
    const body = String(raw.body ?? "");
    const headers = new Map(Object.entries(raw.headers || {}).map(([k, v]) => [k.toLowerCase(), String(v)]));
    return Object.freeze({
      ok: status >= 200 && status < 300,
      status,
      statusText: String(raw.statusText || ""),
      url: String(raw.url || ""),
      headers: Object.freeze({ get: name => headers.get(String(name).toLowerCase()) ?? null, has: name => headers.has(String(name).toLowerCase()) }),
      text: () => Promise.resolve(body),
      json: () => Promise.resolve().then(() => JSON.parse(body)),
    });
  };

  const netFetch = (input, init = {}) => {
    const url = typeof input === "string" ? input : String((input && input.url) || input);
    let headers = init.headers || {};
    if (headers && typeof headers.forEach === "function" && !Array.isArray(headers)) {
      const plain = {};
      headers.forEach((v, k) => (plain[k] = v));
      headers = plain;
    } else if (Array.isArray(headers)) headers = Object.fromEntries(headers);
    const body = init.body === undefined || init.body === null ? undefined : typeof init.body === "string" ? init.body : JSON.stringify(init.body);
    return callAsync("net.fetch", { url, method: init.method || "GET", headers, body }).then(makeResponse);
  };

  const selfId = call("info", null).plugin;
  const ownsTrack = () => !!(state.track && String(state.track.uri || "").startsWith("plugin:" + selfId + ":"));
  const audioListeners = new Map();
  let queueCard = null;
  const audioEmit = (event, data) => {
    for (const cb of [...(audioListeners.get(event) || [])]) {
      try {
        cb(data);
      } catch (e) {
        console.error(e);
      }
    }
  };
  on("audio", event => event && audioEmit(event.event, event));

  const encodeLocal = part =>
    encodeURIComponent(String(part ?? ""))
      .replace(/%20/g, "+")
      .replace(/[!'()]/g, c => "%" + c.charCodeAt(0).toString(16).toUpperCase());

  const LibraryApi = Object.freeze({
    addToPlaylist: (playlist, song) => {
      try {
        const pending = callAsync("library.add", { playlist: String(playlist || ""), song: song || {} });
        call("library.register", { songs: [song || {}] });
        return pending;
      } catch (e) {
        return Promise.reject(e);
      }
    },
    register: songs => call("library.register", { songs: Array.isArray(songs) ? songs : [] }),
    localUri: song =>
      "spotify:local:" +
      [song?.artist, song?.album, song?.title].map(encodeLocal).join(":") +
      ":" +
      Math.floor((Number(song?.duration) || 0) / 1000),
    onPlay: cb => on("localplay", entry => typeof cb === "function" && cb(entry)),
  });

  const lyricLines = lyrics => {
    const list = typeof lyrics === "string" ? lyrics.split("\n") : Array.isArray(lyrics) ? lyrics : [];
    return list.slice(0, 2000).map(line => {
      if (line && typeof line === "object") {
        const at = Number(line.time ?? line.startTime ?? line.start ?? line.startTimeMs);
        return { text: text(line.text ?? line.words ?? line.line, 300), time: isFinite(at) && at >= 0 ? Math.round(at) : null };
      }
      return { text: text(line, 300), time: null };
    });
  };

  const AudioApi = Object.freeze({
    load: track => {
      const loaded = call("audio", { action: "load", track: track || {} });
      if (track && track.lyrics) AudioApi.setLyrics(track.lyrics, track.id);
      return loaded;
    },
    setLyrics: (lyrics, id) => call("audio.lyrics", { lines: lyricLines(lyrics), id: text(id, 100) }),
    play: () => call("audio", { action: "play" }),
    pause: () => call("audio", { action: "pause" }),
    toggle: () => call("audio", { action: "toggle" }),
    seek: ms => call("audio", { action: "seek", value: Math.max(0, Number(ms) || 0) }),
    stop: () => call("audio", { action: "stop" }),
    setQueue: (items, title) => {
      const list = (Array.isArray(items) ? items : []).slice(0, 100);
      if (!list.length) {
        if (queueCard) queueCard.remove();
        queueCard = null;
        return;
      }
      if (!queueCard) {
        queueCard = section("queue")("queue", text(title || "Next up", 60));
        queueCard.onAction(id => audioEmit("select", { event: "select", id: String(id).replace(/^q:/, "") }));
      }
      queueCard.render(list.map(t => ({ type: "row", id: "q:" + text(t.id, 60), text: text(t.title, 200), sub: text(t.artist, 200), image: text(t.image, 500), tags: t.tags })));
    },
    get playing() {
      return ownsTrack() && state.isPlaying;
    },
    get position() {
      return state.position;
    },
    get duration() {
      return state.duration;
    },
    on: (event, cb) => {
      if (typeof cb !== "function") return () => {};
      if (!audioListeners.has(event)) audioListeners.set(event, new Set());
      audioListeners.get(event).add(cb);
      return () => audioListeners.get(event)?.delete(cb);
    },
  });

  class AudioElement {
    constructor(src) {
      this.src = src || "";
      this.title = "";
      this.artist = "";
      this.album = "";
      this.artwork = "";
      this.listeners = new Map();
      this.paused = true;
      this.loaded = "";
      AudioApi.on("ended", () => this.fire("ended"));
      AudioApi.on("error", e => this.fire("error", e));
      on("state", () => {
        if (!this.loaded || !ownsTrack()) return;
        const was = this.paused;
        this.paused = !state.isPlaying;
        if (was !== this.paused) this.fire(this.paused ? "pause" : "play");
        this.fire("timeupdate");
      });
    }
    get currentTime() {
      return (state.position || 0) / 1000;
    }
    set currentTime(seconds) {
      AudioApi.seek((Number(seconds) || 0) * 1000);
    }
    get duration() {
      return state.duration ? state.duration / 1000 : NaN;
    }
    addEventListener(type, cb) {
      if (!this.listeners.has(type)) this.listeners.set(type, new Set());
      this.listeners.get(type).add(cb);
    }
    removeEventListener(type, cb) {
      this.listeners.get(type)?.delete(cb);
    }
    fire(type, detail) {
      for (const cb of [...(this.listeners.get(type) || [])]) {
        try {
          cb({ type, target: this, detail });
        } catch (e) {
          console.error(e);
        }
      }
      const handler = this["on" + type];
      if (typeof handler === "function") handler.call(this, { type, target: this, detail });
    }
    play() {
      if (this.loaded !== this.src) {
        this.loaded = this.src;
        AudioApi.load({ url: this.src, title: this.title, artist: this.artist, album: this.album, image: this.artwork });
      } else AudioApi.play();
      return Promise.resolve();
    }
    pause() {
      AudioApi.pause();
    }
    load() {
      this.loaded = "";
    }
  }

  const Rustify = Object.freeze({
    version: call("info", null).version,
    plugin: call("info", null).plugin,
    Player: Object.freeze(Player),
    Storage: Object.freeze(Storage),
    Spotify: Object.freeze({ get: path => callAsync("spotify.get", { path: String(path) }) }),
    fetch: netFetch,
    Audio: AudioApi,
    Library: LibraryApi,
    UI: Object.freeze({
      Topbar: Object.freeze({ Button: controls("topbar", "ui.topbar") }),
      Playbar: Object.freeze({ Button: controls("playbar", "ui.playbar") }),
      ContextMenu: Object.freeze({ Item: menuItem }),
      Page: page,
      NowPlaying: Object.freeze({ Section: section("now-playing") }),
      Home: Object.freeze({ Section: section("home") }),
      Search: Object.freeze({ Section: section("search") }),
      Dialog: Object.freeze({
        show: (title, content) => {
          if (openDialog) openDialog.close();
          openDialog = dialog(text(title, 60), content);
          return openDialog;
        },
        hide: () => {
          if (openDialog) openDialog.close();
          openDialog = null;
        },
      }),
      TrackRow: Object.freeze({ Button: controls("trackrow", "ui.trackrow") }),
      hide: element => call("ui.hide", { element: text(element, 40), hidden: true }),
      show: element => call("ui.hide", { element: text(element, 40), hidden: false }),
      elements: Object.freeze([...ELEMENTS]),
      icons: Object.freeze(Object.keys(ICONS)),
    }),
    Theme: Object.freeze({
      set: colors => call("theme.set", colors || {}),
      reset: () => call("theme.reset", null),
    }),
    on,
    off,
    navigate: uri => call("navigate", { uri: text(uri, 200) }),
    showNotification: message => call("notify", { text: text(message, 200) }),
    Clipboard: Object.freeze({ copy: value => call("clipboard", { text: text(value, 5000) }) }),
  });

  const asSpicetifyData = () => {
    const t = state.track;
    return {
      item: t && {
        uri: t.uri,
        name: t.name,
        duration: { milliseconds: t.duration },
        artists: t.artists.map(a => ({ name: a.name, uri: "spotify:artist:" + a.id })),
        album: { name: t.album, images: t.image ? [{ url: t.image }] : [] },
        metadata: {
          title: t.name,
          artist_name: t.artists.map(a => a.name).join(", "),
          album_title: t.album,
          image_url: t.image || "",
          image_xlarge_url: t.image || "",
        },
      },
      isPaused: !state.isPlaying,
      duration: state.duration,
      position: state.position,
      context: { uri: state.context || "" },
    };
  };

  const toUris = target => (target && target.uri ? [target.uri] : []);

  class SpicetifyMenuItem {
    constructor(name, onClick, shouldAdd, iconName) {
      this.name = name;
      this.onClick = onClick;
      this.shouldAdd = typeof shouldAdd === "function" ? shouldAdd : () => true;
      this.icon = iconName;
      this.entry = null;
    }
    register() {
      if (this.entry) return;
      this.entry = menuItem(this.name, TYPES, target => {
        const uris = toUris(target);
        if (this.shouldAdd(uris)) this.onClick(uris);
      });
    }
    deregister() {
      if (this.entry) this.entry.remove();
      this.entry = null;
    }
  }

  const spicetifyButton = make =>
    class {
      constructor(label, iconName, onClick, disabled, active) {
        this.inner = make(label, iconName, () => onClick && onClick(this), active);
      }
      get label() {
        return this.inner.label;
      }
      set label(v) {
        this.inner.label = v;
      }
      get icon() {
        return this.inner.icon;
      }
      set icon(v) {
        this.inner.icon = v;
      }
      get active() {
        return this.inner.active;
      }
      set active(v) {
        this.inner.active = v;
      }
      register() {}
      deregister() {
        this.inner.remove();
      }
    };

  const eventMap = { songchange: "songchange", onplaypause: "onplaypause", onprogress: "onprogress" };

  const Spicetify = {
    Player: {
      ...Player,
      get data() {
        return asSpicetifyData();
      },
      addEventListener: (type, cb) => on(eventMap[type] || type, () => cb({ data: asSpicetifyData(), type })),
      getRepeat: () => ({ off: 0, context: 1, track: 2 })[state.repeat] ?? 0,
      getShuffle: () => !!state.shuffle,
      getMute: () => state.volume === 0,
      toggleHeart: () => Player.toggleLike(),
    },
    showNotification: message => Rustify.showNotification(message),
    LocalStorage: { get: Storage.get, set: Storage.set, remove: Storage.remove, clear: Storage.clear },
    ContextMenu: { Item: SpicetifyMenuItem },
    Topbar: { Button: spicetifyButton(controls("topbar", "ui.topbar")) },
    Playbar: { Button: spicetifyButton(controls("playbar", "ui.playbar")) },
    CosmosAsync: {
      get: url => {
        const raw = String(url);
        const path = raw.startsWith("https://api.spotify.com") ? raw.slice("https://api.spotify.com".length) : raw;
        return Rustify.Spotify.get(path);
      },
    },
    URI: {
      isTrack: uri => String(uri).startsWith("spotify:track:"),
      isAlbum: uri => String(uri).startsWith("spotify:album:"),
      isArtist: uri => String(uri).startsWith("spotify:artist:"),
      isPlaylistV1OrV2: uri => String(uri).includes(":playlist:"),
    },
    SVGIcons: Object.fromEntries(Object.entries(ICONS)),
    React: Object.freeze({
      createElement: reactShim.createElement,
      Fragment: reactShim.Fragment,
      useState: reactShim.useState,
      useEffect: reactShim.useEffect,
      useRef: reactShim.useRef,
      useMemo: reactShim.useMemo,
      useCallback: reactShim.useCallback,
      cloneElement: (el, props, ...children) => ({ ...el, props: { ...(el.props || {}), ...(props || {}) }, children: children.length ? children.flat(Infinity) : el.children }),
    }),
    ReactJSX: Object.freeze({
      jsx: (type, { children, ...props } = {}) => reactShim.createElement(type, props, children),
      jsxs: (type, { children, ...props } = {}) => reactShim.createElement(type, props, children),
      Fragment: reactShim.Fragment,
    }),
    ReactDOM: Object.freeze({
      createPortal: element => element,
      render: () => {},
      unmountComponentAtNode: () => false,
    }),
    Locale: Object.freeze({ get: key => String(key ?? ""), getLocale: () => "en" }),
    PopupModal: Object.freeze({
      display: ({ title, content } = {}) => Rustify.UI.Dialog.show(title, content),
      hide: () => Rustify.UI.Dialog.hide(),
    }),
    Platform: {
      History: { push: path => Rustify.navigate(String(path && path.pathname ? path.pathname : path)) },
      ClipboardAPI: { copy: value => Promise.resolve(Rustify.Clipboard.copy(value)) },
      PlayerAPI: {
        pause: () => Promise.resolve(Player.pause()),
        resume: () => Promise.resolve(Player.play()),
        skipToNext: () => Promise.resolve(Player.next()),
        skipToPrevious: () => Promise.resolve(Player.back()),
        seekTo: ms => Promise.resolve(Player.seek(ms)),
        getState: () => asSpicetifyData(),
      },
    },
    Config: Object.freeze({ custom_apps: Object.freeze([]), extensions: Object.freeze([]), current_theme: "" }),
  };

  globalThis.__emit = (type, json) => {
    const data = json ? JSON.parse(json) : null;
    if (type === "state") state = data;
    for (const cb of [...(listeners.get(type) || [])]) {
      try {
        cb(data);
      } catch (e) {
        console.error(e);
      }
    }
  };

  globalThis.__resolve = (id, ok, json) => {
    const entry = pending.get(id);
    if (!entry) return;
    pending.delete(id);
    if (ok) entry.resolve(json ? JSON.parse(json) : null);
    else entry.reject(new Error(json));
  };

  globalThis.__fire = id => {
    const timer = timers.get(id);
    if (!timer) return;
    if (!timer.repeat) timers.delete(id);
    timer.fn(...(timer.args || []));
  };

  globalThis.__action = (key, json) => {
    const fn = handlers.get(key);
    if (fn) fn(json ? JSON.parse(json) : null);
  };

  const localStore = Object.freeze({
    getItem: key => Storage.get(key),
    setItem: (key, value) => Storage.set(key, String(value)),
    removeItem: key => Storage.remove(key),
    clear: () => Storage.clear(),
    key: i => Storage.keys()[i] ?? null,
    get length() {
      return Storage.keys().length;
    },
  });
  globalThis.localStorage = localStore;
  globalThis.navigator = Object.freeze({ userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Rustify", platform: "Win32", language: "en-US" });
  globalThis.window = globalThis;
  globalThis.fetch = netFetch;
  globalThis.Audio = AudioElement;

  Object.defineProperty(globalThis, "Rustify", { value: Rustify, writable: false, configurable: false });
  Object.defineProperty(globalThis, "Spicetify", { value: Object.freeze(Spicetify), writable: false, configurable: false });
})();
