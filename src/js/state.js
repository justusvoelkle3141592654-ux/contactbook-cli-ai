/* state.js — einzige Quelle der Wahrheit. Persistiert versioniert, debounced, mit try/catch. */
(function () {
  "use strict";

  var KEY = "lgos.state.v1";
  var VERSION = 2;
  var SAVE_DELAY = 300;
  var subs = [];
  var saveTimer = null;
  var data = null;
  var degraded = false;

  function isPlain(o) {
    return o !== null && typeof o === "object" && !Array.isArray(o);
  }

  function defaults() {
    return {
      version: VERSION,
      ui: {
        theme: "dark",
        accent: "#5b8cff",
        wallpaper: "aurora-02",
        dockSize: 56,
        brightness: 1,
        volume: 0.6,
        reduceMotion: false,
        wifi: true,
        bluetooth: false,
        virtualDesktop: 0,
        desktops: 2
      },
      windows: [],
      vfs: null,
      bookmarks: [
        { title: "Startseite", url: "lgos://start" },
        { title: "Info", url: "lgos://info" }
      ],
      history: [],
      notifications: [],
      calc: { history: [] },
      notes: { lastOpened: "" }
    };
  }

  /** Füllt fehlende/kaputte Felder aus den Defaults auf. Unbekannte Werte werden nie ungeprüft übernommen. */
  function mergeDefaults(saved, def) {
    if (!isPlain(saved)) return def;
    var out = {};
    for (var k in def) {
      if (!Object.prototype.hasOwnProperty.call(def, k)) continue;
      var d = def[k], s = saved[k];
      if (isPlain(d)) {
        out[k] = isPlain(s) ? mergeDefaults(s, d) : d;
      } else if (Array.isArray(d)) {
        out[k] = Array.isArray(s) ? s : d;
      } else if (typeof s === typeof d && s !== null) {
        out[k] = s;
      } else {
        out[k] = d;
      }
    }
    return out;
  }

  /** Wertebereiche absichern (nur auf oberster Ebene aufrufen). */
  function sanitize(out) {
    var ui = out.ui;
    if (ui.theme !== "dark" && ui.theme !== "light") ui.theme = "dark";
    if (!/^#[0-9a-f]{6}$/i.test(ui.accent)) ui.accent = "#5b8cff";
    ui.dockSize = clamp(Number(ui.dockSize) || 56, 40, 72);
    ui.brightness = clamp(Number(ui.brightness) || 1, 0.3, 1);
    ui.volume = clamp(Number(ui.volume), 0, 1);
    if (isNaN(ui.volume)) ui.volume = 0.6;
    ui.reduceMotion = ui.reduceMotion === true;
    out.version = VERSION;
    out.windows = [];
    return out;
  }

  function clamp(v, a, b) {
    return Math.max(a, Math.min(b, v));
  }

  function load() {
    var raw = Kernel.storage.get(KEY);
    var parsed = null;
    if (raw) {
      try {
        parsed = JSON.parse(raw);
      } catch (e) {
        Kernel.report(e, "state.load");
        parsed = null;
      }
    }
    data = sanitize(mergeDefaults(parsed, defaults()));
    return data;
  }

  function get(path) {
    if (!path) return data;
    var parts = path.split("."), cur = data;
    for (var i = 0; i < parts.length; i++) {
      if (cur === null || cur === undefined) return undefined;
      cur = cur[parts[i]];
    }
    return cur;
  }

  function notify(path) {
    var list = subs.slice();
    for (var i = 0; i < list.length; i++) {
      try {
        list[i](path, data);
      } catch (e) {
        Kernel.report(e, "state.subscribe");
      }
    }
  }

  function scheduleSave() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, SAVE_DELAY);
  }

  function flush() {
    saveTimer = null;
    var json;
    try {
      json = JSON.stringify(data);
    } catch (e) {
      Kernel.report(e, "state.stringify");
      return false;
    }
    var ok = Kernel.storage.set(KEY, json);
    if (!ok && !degraded) {
      degraded = true;
      Kernel.emit("state-degraded");
    } else if (ok && degraded) {
      degraded = false;
    }
    return ok;
  }

  /** Setzt einen Pfad (z. B. "ui.theme") und speichert. */
  function set(path, value) {
    var parts = path.split("."), cur = data;
    for (var i = 0; i < parts.length - 1; i++) {
      if (!isPlain(cur[parts[i]])) cur[parts[i]] = {};
      cur = cur[parts[i]];
    }
    cur[parts[parts.length - 1]] = value;
    touch(path);
  }

  /** Flaches Patch auf Top-Level-Ebene. */
  function commit(patch) {
    for (var k in patch) {
      if (Object.prototype.hasOwnProperty.call(patch, k)) data[k] = patch[k];
    }
    touch(Object.keys(patch).join(","));
  }

  /** Meldet eine interne Mutation (z. B. nach VFS-Änderung). */
  function touch(path) {
    scheduleSave();
    notify(path || "*");
  }

  function subscribe(fn) {
    subs.push(fn);
    return function () {
      var i = subs.indexOf(fn);
      if (i >= 0) subs.splice(i, 1);
    };
  }

  function reset() {
    if (saveTimer) clearTimeout(saveTimer);
    Kernel.storage.remove(KEY);
    data = defaults();
  }

  function sizeBytes() {
    try {
      return new Blob([JSON.stringify(data)]).size;
    } catch (e) {
      return -1;
    }
  }

  window.addEventListener("pagehide", function () {
    if (saveTimer) flush();
  });

  window.State = {
    KEY: KEY,
    load: load,
    get: get,
    set: set,
    commit: commit,
    touch: touch,
    subscribe: subscribe,
    flush: flush,
    reset: reset,
    sizeBytes: sizeBytes,
    isDegraded: function () {
      return degraded;
    },
    /** Nur für Selbsttest: Defaults ohne Speicher */
    _mergeDefaults: mergeDefaults,
    _sanitize: sanitize,
    _defaults: defaults
  };
})();
