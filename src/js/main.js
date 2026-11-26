/* main.js — Start: Module verdrahten, globale Tastenkürzel, Lock-Screen, Boot. */
(function () {
  "use strict";

  var lockClock = 0;
  var MODIFIERS = ["Shift", "Control", "Alt", "Meta", "CapsLock"];

  function $(id) {
    return document.getElementById(id);
  }

  function updateLockClock() {
    var now = new Date();
    var t = $("lock-time"), d = $("lock-date");
    if (!t || !d) return;
    try {
      t.textContent = new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit" }).format(now);
      d.textContent = new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "long" }).format(now);
    } catch (e) {
      t.textContent = now.getHours() + ":" + String(now.getMinutes()).padStart(2, "0");
    }
  }

  function onKey(e) {
    if (Kernel.booting) return;
    if (Kernel.locked) {
      if (MODIFIERS.indexOf(e.key) < 0 && !e.repeat) {
        e.preventDefault();
        Kernel.unlock();
      }
      return;
    }
    if (Menus.hasMenu() && Menus.handleKey(e)) return;
    if (Menus.modalOpen()) return; // Dialoge verwalten ihre Tasten selbst (Fokus-Falle, Esc)
    if ((e.ctrlKey || e.metaKey) && (e.key === "k" || e.key === "K")) {
      e.preventDefault();
      Spotlight.toggle();
      return;
    }
    if (e.defaultPrevented) return; // Eine App hat die Taste bereits verarbeitet
    if (WM.handleKey(e)) {
      e.preventDefault();
      return;
    }
    if (e.key === "Escape") {
      if (!$("cc").hidden) Shell.toggleCC(false);
      if (!$("nc").hidden) Shell.toggleNC(false);
    }
  }

  function init() {
    Icons.inject();
    State.load();
    VFS.ensure();
    Wallpapers.init();
    Shell.init();
    Spotlight.init();

    Kernel.applyUI(State.get("ui"));
    Wallpapers.apply(State.get("ui.wallpaper"));
    Kernel.on("ui-applied", function (ui) {
      if (Wallpapers.current() !== ui.wallpaper) Wallpapers.apply(ui.wallpaper);
    });

    document.addEventListener("keydown", onKey);

    var lock = $("lock");
    lock.addEventListener("pointerdown", function () {
      if (Kernel.locked) Kernel.unlock();
    });
    $("lock-btn").addEventListener("click", function () {
      Kernel.unlock();
    });
    Kernel.on("locked", function () {
      updateLockClock();
      clearInterval(lockClock);
      lockClock = setInterval(updateLockClock, 1000);
    });
    Kernel.on("unlocked", function () {
      clearInterval(lockClock);
      lockClock = 0;
    });

    Kernel.boot();

    if (/[?&]selftest=1/.test(window.location.search) && window.Selftest) {
      window.Selftest.run();
    }
  }

  // Start, sobald das Dokument fertig geparst ist
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
