/* kernel.js — Event-Bus, Error-Bus, sicherer Storage, Theme-Apply, Boot- und Lock-Screen. */
(function () {
  "use strict";

  var listeners = {};
  var ACCENTS = [
    { name: "Blau", hex: "#5b8cff" },
    { name: "Violett", hex: "#9a7cff" },
    { name: "Türkis", hex: "#3cc7c0" },
    { name: "Bernstein", hex: "#f0b35a" },
    { name: "Rosa", hex: "#f07ba8" },
    { name: "Graphit", hex: "#a7b0c0" }
  ];

  var Kernel = {
    version: "1.0.0",
    ACCENTS: ACCENTS,
    errors: [],

    on: function (evt, fn) {
      (listeners[evt] = listeners[evt] || []).push(fn);
      return function () {
        Kernel.off(evt, fn);
      };
    },
    off: function (evt, fn) {
      var l = listeners[evt];
      if (!l) return;
      var i = l.indexOf(fn);
      if (i >= 0) l.splice(i, 1);
    },
    emit: function (evt, data) {
      var l = (listeners[evt] || []).slice();
      for (var i = 0; i < l.length; i++) {
        try {
          l[i](data);
        } catch (e) {
          Kernel.report(e, "emit:" + evt);
        }
      }
    },

    /** Error-Bus: sammelt Fehler, Shell zeigt Badge. */
    report: function (err, src) {
      var msg = err && err.message ? err.message : String(err);
      Kernel.errors.push({ msg: msg, src: src || "", time: Date.now() });
      if (Kernel.errors.length > 200) Kernel.errors.shift();
      Kernel.emit("errors-changed", Kernel.errors.length);
    },

    /** Führt fn aus und fängt Fehler ab; gibt fallback bei Fehler zurück. */
    safe: function (fn, fallback, src) {
      try {
        return fn();
      } catch (e) {
        Kernel.report(e, src || "safe");
        return fallback;
      }
    },

    storage: {
      get: function (k) {
        try {
          return window.localStorage.getItem(k);
        } catch (e) {
          return null;
        }
      },
      /** Gibt true zurück, wenn gespeichert wurde. Quota-Fehler werden gemeldet, nicht geworfen. */
      set: function (k, v) {
        try {
          window.localStorage.setItem(k, v);
          return true;
        } catch (e) {
          Kernel.emit("storage-error", e);
          return false;
        }
      },
      remove: function (k) {
        try {
          window.localStorage.removeItem(k);
        } catch (e) { /* ignorieren */ }
      }
    },

    luminance: function (hex) {
      var n = parseInt(hex.slice(1), 16);
      var r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    },

    /** Wendet die UI-Einstellungen auf das Dokument an (Theme, Akzent, Dock, Helligkeit, Bewegung, Wallpaper). */
    applyUI: function (ui) {
      var root = document.documentElement;
      var theme = ui.theme === "light" ? "light" : "dark";
      root.setAttribute("data-theme", theme);
      var accent = /^#[0-9a-f]{6}$/i.test(ui.accent) ? ui.accent : ACCENTS[0].hex;
      root.style.setProperty("--accent", accent);
      root.style.setProperty("--accent-soft", hexA(accent, 0.12));
      root.style.setProperty("--accent-contrast", Kernel.luminance(accent) > 0.55 ? "#0b0d12" : "#ffffff");
      root.style.setProperty("--dock-size", ui.dockSize + "px");
      var veil = document.getElementById("brightness-veil");
      if (veil) veil.style.opacity = String(Math.max(0, Math.min(0.7, (1 - ui.brightness) * 0.9)));
      root.setAttribute("data-reduce", ui.reduceMotion || (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) ? "1" : "0");
      Kernel.emit("ui-applied", ui);
    },

    /* ---------- Boot ---------- */
    booting: false,
    boot: function () {
      var boot = document.getElementById("boot");
      var bar = document.getElementById("boot-bar");
      var log = document.getElementById("boot-log");
      var steps = ["Kernel initialisiert", "Dateisystem geladen", "Fensterverwaltung bereit", "Oberfläche wird gestartet"];
      var reduce = document.documentElement.getAttribute("data-reduce") === "1";
      var stepMs = reduce ? 10 : 330;
      var i = 0;
      Kernel.booting = true;
      function finish() {
        Kernel.booting = false;
        Kernel.lock(true);
      }
      function next() {
        if (i < steps.length) {
          var li = document.createElement("li");
          li.textContent = steps[i];
          log.appendChild(li);
          bar.style.width = Math.round(((i + 1) / steps.length) * 100) + "%";
          i++;
          setTimeout(next, stepMs);
        } else {
          boot.classList.add("is-done");
          setTimeout(function () {
            boot.hidden = true;
            finish();
          }, reduce ? 10 : 420);
        }
      }
      if (boot) next();
      else finish();
    },

    /* ---------- Lock-Screen ---------- */
    locked: false,
    lock: function (initial) {
      var lock = document.getElementById("lock");
      if (!lock) return;
      Kernel.locked = true;
      lock.hidden = false;
      lock.classList.remove("is-leaving");
      Kernel.emit("locked");
      if (!initial) {
        var btn = document.getElementById("lock-btn");
        if (btn) btn.focus();
      } else {
        setTimeout(function () {
          var b = document.getElementById("lock-btn");
          if (b) b.focus();
        }, 50);
      }
    },
    unlock: function () {
      var lock = document.getElementById("lock");
      if (!lock || !Kernel.locked) return;
      Kernel.locked = false;
      lock.classList.add("is-leaving");
      var reduce = document.documentElement.getAttribute("data-reduce") === "1";
      setTimeout(function () {
        lock.hidden = true;
        lock.classList.remove("is-leaving");
      }, reduce ? 10 : 420);
      Kernel.emit("unlocked");
    }
  };

  function hexA(hex, a) {
    var n = parseInt(hex.slice(1), 16);
    return "rgba(" + ((n >> 16) & 255) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + a + ")";
  }

  /* Globale Fehlerfassung */
  window.addEventListener("error", function (e) {
    Kernel.report(e.error || e.message, "window.onerror");
  });
  window.addEventListener("unhandledrejection", function (e) {
    Kernel.report(e.reason || "unhandledrejection", "unhandledrejection");
  });

  window.Kernel = Kernel;
  window.LGOS = Kernel; /* Kurzname für Selbsttest und Konsole */
})();
