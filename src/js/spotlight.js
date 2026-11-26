/* spotlight.js — globale Suche: Apps, VFS-Dateien, Einstellungen. Live, ↑↓/Enter/Esc. */
(function () {
  "use strict";

  var SETTINGS = [
    { label: "Erscheinungsbild: Dunkel/Hell", section: "theme", keys: "theme dunkel hell dark light" },
    { label: "Akzentfarbe", section: "accent", keys: "akzent farbe accent color" },
    { label: "Hintergrund", section: "wallpaper", keys: "hintergrund wallpaper hintergrundbild bild" },
    { label: "Dock-Größe", section: "dock", keys: "dock größe groesse size" },
    { label: "Helligkeit", section: "display", keys: "helligkeit brightness anzeige" },
    { label: "Lautstärke", section: "sound", keys: "lautstärke lautstaerke ton volume sound" },
    { label: "Systeminfo", section: "system", keys: "system info browser hardware" },
    { label: "System zurücksetzen", section: "reset", keys: "zurücksetzen reset werkseinstellung" }
  ];

  var overlay, input, list, items = [], sel = 0, lastFocus = null;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  function norm(s) {
    return String(s || "").toLowerCase();
  }

  function search(q) {
    var out = [];
    var needle = norm(q).trim();
    // Apps
    Shell.DOCK.forEach(function (d) {
      if (!needle || norm(d.title).indexOf(needle) >= 0 || d.id.indexOf(needle) >= 0) {
        out.push({ kind: "Apps", icon: iconOf(d.id), label: d.title, run: function () { WM.open(d.id); } });
      }
    });
    if (!needle) return out.slice(0, 10);
    // Einstellungen
    SETTINGS.forEach(function (s) {
      var hay = norm(s.label + " " + s.keys);
      if (hay.indexOf(needle) >= 0) {
        out.push({ kind: "Einstellungen", icon: "settings", label: s.label, run: function () { WM.open("settings", { section: s.section }); } });
      }
    });
    // Dateien
    var files = [];
    VFS.walk(function (path, node) {
      if (node.type !== "file") return;
      if (norm(node.name).indexOf(needle) >= 0) files.push({ path: path, node: node });
    });
    files.slice(0, 8).forEach(function (f) {
      var dir = VFS.dirname(f.path);
      out.push({ kind: "Dateien", icon: VFS.isImage(f.node) ? "image" : "file", label: f.node.name, hint: dir, run: function () { openFile(f.path); } });
    });
    return out.slice(0, 14);
  }

  function iconOf(id) {
    var map = { settings: "settings", calc: "calc", clock: "clock", notes: "notes", terminal: "terminal", paint: "paint", music: "music", monitor: "monitor", browser: "browser", finder: "finder" };
    return map[id] || "file";
  }

  function openFile(path) {
    var node = VFS.stat(path);
    if (!node) return;
    if (VFS.isText(node) && VFS.dirname(path).indexOf(VFS.HOME + "/Notizen") === 0 && /\.md$/i.test(node.name)) {
      WM.open("notes", { file: path });
    } else {
      WM.open("finder", { path: VFS.dirname(path), select: node.name });
    }
  }

  function render() {
    items = search(input.value);
    sel = Math.min(sel, Math.max(0, items.length - 1));
    list.innerHTML = "";
    if (!items.length) {
      var empty = el("div", "spot-empty", "Keine Treffer für „" + input.value + "“");
      empty.setAttribute("role", "status");
      list.appendChild(empty);
      input.removeAttribute("aria-activedescendant");
      return;
    }
    var lastKind = "";
    items.forEach(function (it, i) {
      if (it.kind !== lastKind) {
        lastKind = it.kind;
        list.appendChild(el("div", "spot-kind", it.kind));
      }
      var row = el("div", "spot-row" + (i === sel ? " is-sel" : ""));
      row.id = "spot-opt-" + i;
      row.setAttribute("role", "option");
      row.setAttribute("aria-selected", i === sel ? "true" : "false");
      row.dataset.index = String(i);
      var ic = el("span", "spot-ico");
      ic.innerHTML = Icons.svg(it.icon);
      row.appendChild(ic);
      row.appendChild(el("span", "spot-label", it.label));
      if (it.hint) row.appendChild(el("span", "spot-hint", it.hint));
      row.addEventListener("pointerdown", function (e) {
        e.preventDefault();
        run(i);
      });
      row.addEventListener("pointermove", function () {
        if (sel !== i) {
          sel = i;
          markSel();
        }
      });
      list.appendChild(row);
    });
    input.setAttribute("aria-activedescendant", "spot-opt-" + sel);
    var selEl = list.querySelector(".is-sel");
    if (selEl && selEl.scrollIntoView) selEl.scrollIntoView({ block: "nearest" });
  }

  function markSel() {
    list.querySelectorAll(".spot-row").forEach(function (r) {
      var on = Number(r.dataset.index) === sel;
      r.classList.toggle("is-sel", on);
      r.setAttribute("aria-selected", on ? "true" : "false");
    });
    input.setAttribute("aria-activedescendant", "spot-opt-" + sel);
  }

  function run(i) {
    var it = items[i];
    if (!it) return;
    close();
    Kernel.safe(it.run, null, "spotlight");
  }

  function open() {
    if (!overlay || Menus.modalOpen()) return;
    lastFocus = document.activeElement;
    overlay.hidden = false;
    input.value = "";
    sel = 0;
    render();
    input.focus(); // synchron: Tastendrucke direkt nach dem Öffnen gehen nicht verloren
  }

  function close() {
    if (!overlay || overlay.hidden) return;
    overlay.hidden = true;
    if (lastFocus && document.contains(lastFocus)) {
      try {
        lastFocus.focus({ preventScroll: true });
      } catch (e) { /* ignorieren */ }
    }
  }

  function toggle() {
    if (overlay && overlay.hidden) open();
    else close();
  }

  function init() {
    overlay = document.getElementById("spotlight");
    input = document.getElementById("spot-input");
    list = document.getElementById("spot-list");
    if (!overlay || !input || !list) return;
    input.setAttribute("role", "combobox");
    input.setAttribute("aria-expanded", "true");
    input.setAttribute("aria-controls", "spot-list");
    input.addEventListener("input", function () {
      sel = 0;
      render();
    });
    input.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (!items.length) return;
        sel = e.key === "ArrowDown" ? (sel + 1) % items.length : (sel - 1 + items.length) % items.length;
        markSel();
      } else if (e.key === "Enter") {
        e.preventDefault();
        run(sel);
      } else if (e.key === "Escape") {
        e.preventDefault();
        close();
      }
    });
    overlay.addEventListener("pointerdown", function (e) {
      if (e.target === overlay) close();
    });
    Kernel.on("spotlight-toggle", toggle);
  }

  window.Spotlight = { init: init, open: open, close: close, toggle: toggle, search: search, isOpen: function () {
    return !!overlay && !overlay.hidden;
  } };
})();
