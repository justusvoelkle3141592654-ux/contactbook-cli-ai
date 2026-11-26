/* apps/settings.js — Einstellungen: Theme, Akzent, Hintergrund-Galerie, Dock, Anzeige/Ton, Systeminfo, Zurücksetzen. */
(function () {
  "use strict";

  var SECTIONS = [
    { id: "appearance", label: "Erscheinungsbild", icon: "sun" },
    { id: "wallpaper", label: "Hintergrund", icon: "image" },
    { id: "dock", label: "Dock", icon: "grid" },
    { id: "display", label: "Anzeige & Ton", icon: "volume" },
    { id: "system", label: "System", icon: "cpu" },
    { id: "reset", label: "Zurücksetzen", icon: "power" }
  ];
  var ALIAS = { theme: "appearance", accent: "appearance", sound: "display", reset: "reset" };

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  function open(ctx, opts) {
    opts = opts || {};
    var root = el("div", "settings");
    var nav = el("nav", "set-nav");
    nav.setAttribute("aria-label", "Einstellungsbereiche");
    var pane = el("div", "set-pane");
    pane.tabIndex = -1;
    root.appendChild(nav);
    root.appendChild(pane);
    ctx.body.appendChild(root);

    var current = ALIAS[opts.section] || opts.section || "appearance";
    if (!SECTIONS.some(function (s) { return s.id === current; })) current = "appearance";

    SECTIONS.forEach(function (s) {
      var b = el("button", "set-nav-item");
      b.type = "button";
      b.dataset.id = s.id;
      b.innerHTML = Icons.svg(s.icon, "set-ico");
      b.appendChild(el("span", null, s.label));
      b.addEventListener("click", function () {
        show(s.id);
      });
      b.addEventListener("keydown", function (e) {
        var items = Array.prototype.slice.call(nav.querySelectorAll(".set-nav-item"));
        var i = items.indexOf(b);
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          var n = e.key === "ArrowDown" ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
          items[n].focus();
          show(items[n].dataset.id);
        }
      });
      nav.appendChild(b);
    });

    function group(title) {
      var g = el("section", "set-group");
      g.appendChild(el("h3", "set-h", title));
      return g;
    }
    function row(label, control, hint) {
      var r = el("div", "set-row");
      var t = el("div", "set-row-text");
      t.appendChild(el("div", "set-row-label", label));
      if (hint) t.appendChild(el("div", "set-row-hint", hint));
      r.appendChild(t);
      r.appendChild(control);
      return r;
    }
    function heading(text) {
      var h = el("h2", "set-title", text);
      h.id = "set-title";
      return h;
    }

    function segmented(options, value, onPick, label) {
      var grp = el("div", "seg");
      grp.setAttribute("role", "radiogroup");
      grp.setAttribute("aria-label", label);
      options.forEach(function (o) {
        var b = el("button", "seg-item");
        b.type = "button";
        b.setAttribute("role", "radio");
        var on = o.value === value;
        b.setAttribute("aria-checked", on ? "true" : "false");
        b.tabIndex = on ? 0 : -1;
        b.classList.toggle("is-on", on);
        b.textContent = o.label;
        b.addEventListener("click", function () {
          onPick(o.value);
          grp.querySelectorAll(".seg-item").forEach(function (x) {
            var sel = x === b;
            x.setAttribute("aria-checked", sel ? "true" : "false");
            x.classList.toggle("is-on", sel);
            x.tabIndex = sel ? 0 : -1;
          });
        });
        grp.appendChild(b);
      });
      return grp;
    }

    function slider(min, max, value, onInput, label, fmt) {
      var wrap = el("div", "set-slider");
      var inp = document.createElement("input");
      inp.type = "range";
      inp.className = "range";
      inp.min = String(min);
      inp.max = String(max);
      inp.step = "1";
      inp.value = String(value);
      inp.setAttribute("aria-label", label);
      var out = el("span", "num set-val", fmt(value));
      inp.addEventListener("input", function () {
        out.textContent = fmt(Number(inp.value));
        onInput(Number(inp.value));
      });
      wrap.appendChild(inp);
      wrap.appendChild(out);
      return wrap;
    }

    function toggle(label, on, onChange) {
      var b = el("button", "switch");
      b.type = "button";
      b.setAttribute("role", "switch");
      b.setAttribute("aria-label", label);
      b.setAttribute("aria-checked", on ? "true" : "false");
      b.classList.toggle("is-on", on);
      b.appendChild(el("span", "switch-knob"));
      b.addEventListener("click", function () {
        var now = b.getAttribute("aria-checked") !== "true";
        b.setAttribute("aria-checked", now ? "true" : "false");
        b.classList.toggle("is-on", now);
        onChange(now);
      });
      return b;
    }

    /* ---- Bereiche ---- */
    function appearance() {
      var ui = State.get("ui");
      var wrap = el("div");
      wrap.appendChild(heading("Erscheinungsbild"));
      var g = group("Modus");
      g.appendChild(row("Darstellung", segmented([
        { value: "dark", label: "Dunkel" }, { value: "light", label: "Hell" }
      ], ui.theme, function (v) {
        Shell.setUI("theme", v);
      }, "Darstellung")));
      wrap.appendChild(g);

      var ga = group("Akzentfarbe");
      var sw = el("div", "swatches");
      Kernel.ACCENTS.forEach(function (a) {
        var b = el("button", "swatch");
        b.type = "button";
        b.style.setProperty("--sw", a.hex);
        b.setAttribute("aria-label", a.name);
        b.title = a.name;
        var on = a.hex.toLowerCase() === String(ui.accent).toLowerCase();
        b.setAttribute("aria-pressed", on ? "true" : "false");
        b.classList.toggle("is-on", on);
        b.addEventListener("click", function () {
          Shell.setUI("accent", a.hex);
          sw.querySelectorAll(".swatch").forEach(function (x) {
            x.setAttribute("aria-pressed", x === b ? "true" : "false");
            x.classList.toggle("is-on", x === b);
          });
        });
        sw.appendChild(b);
      });
      ga.appendChild(sw);
      var preview = el("div", "set-preview glass");
      preview.appendChild(el("span", "set-preview-btn btn-primary", "Vorschau"));
      preview.appendChild(el("span", "set-preview-text", "So wirkt der Akzent auf Flächen und Schaltflächen."));
      ga.appendChild(preview);
      wrap.appendChild(ga);
      return wrap;
    }

    function wallpaperSec() {
      var wrap = el("div");
      wrap.appendChild(heading("Hintergrund"));
      wrap.appendChild(el("p", "set-lead", "Zwölf prozedurale Hintergründe. Vier davon sind animiert; animiert wird nur, wenn sichtbar und Bewegung nicht reduziert ist."));
      var grid = el("div", "wp-grid");
      grid.setAttribute("role", "radiogroup");
      grid.setAttribute("aria-label", "Hintergrund");
      var cur = State.get("ui.wallpaper");
      Wallpapers.LIST.forEach(function (w) {
        var b = el("button", "wp-thumb");
        b.type = "button";
        b.setAttribute("role", "radio");
        var on = w.id === cur;
        b.setAttribute("aria-checked", on ? "true" : "false");
        b.classList.toggle("is-on", on);
        b.setAttribute("aria-label", w.name + " (" + w.family + ")");
        b.dataset.id = w.id;
        var pic = el("span", "wp-pic");
        pic.style.backgroundImage = Wallpapers.thumbCss(w.id);
        b.appendChild(pic);
        b.appendChild(el("span", "wp-name", w.name));
        if (w.anim) b.appendChild(el("span", "wp-anim", "animiert"));
        b.addEventListener("click", function () {
          State.set("ui.wallpaper", w.id);
          Wallpapers.apply(w.id);
          grid.querySelectorAll(".wp-thumb").forEach(function (x) {
            var sel = x === b;
            x.setAttribute("aria-checked", sel ? "true" : "false");
            x.classList.toggle("is-on", sel);
          });
        });
        grid.appendChild(b);
      });
      wrap.appendChild(grid);
      return wrap;
    }

    function dockSec() {
      var wrap = el("div");
      wrap.appendChild(heading("Dock"));
      var g = group("Größe");
      g.appendChild(row("Symbolgröße", slider(40, 72, State.get("ui.dockSize"), function (v) {
        Shell.setUI("dockSize", v);
      }, "Dock-Größe", function (v) {
        return v + " px";
      }), "Wirkt sofort auf das Dock."));
      wrap.appendChild(g);
      return wrap;
    }

    function displaySec() {
      var wrap = el("div");
      wrap.appendChild(heading("Anzeige & Ton"));
      var g = group("Anzeige");
      g.appendChild(row("Helligkeit", slider(30, 100, Math.round(State.get("ui.brightness") * 100), function (v) {
        Shell.setUI("brightness", v / 100);
      }, "Helligkeit", function (v) {
        return v + " %";
      }), "Dimmt den Bildschirm über einen Schleier."));
      g.appendChild(row("Bewegung reduzieren", toggle("Bewegung reduzieren", State.get("ui.reduceMotion"), function (on) {
        Shell.setUI("reduceMotion", on);
      }), "Schaltet Übergänge und Hintergrundanimation ab."));
      wrap.appendChild(g);
      var gs = group("Ton");
      gs.appendChild(row("Lautstärke", slider(0, 100, Math.round(State.get("ui.volume") * 100), function (v) {
        Shell.setUI("volume", v / 100);
      }, "Lautstärke", function (v) {
        return v + " %";
      }), "Gilt für Musik und Signaltöne."));
      wrap.appendChild(gs);
      return wrap;
    }

    function systemSec() {
      var wrap = el("div");
      wrap.appendChild(heading("System"));
      wrap.appendChild(el("p", "set-lead", "Werte stammen aus dem Browser. Nicht verfügbare Angaben sind als solche markiert."));
      var nav = window.navigator || {};
      var mem = nav.deviceMemory ? nav.deviceMemory + " GB (gerundet)" : "nicht verfügbar";
      var heap = performance && performance.memory ? (performance.memory.usedJSHeapSize / 1048576).toFixed(1) + " MB (Chromium, echt)" : "nicht verfügbar";
      var storage = Kernel.storage.get(State.KEY) !== null ? "lesbar" : "leer oder blockiert";
      var rows = [
        ["Browser", nav.userAgent || "unbekannt"],
        ["Plattform", nav.platform || "unbekannt"],
        ["Sprache", nav.language || "unbekannt"],
        ["Logische Kerne", String(nav.hardwareConcurrency || "unbekannt")],
        ["Arbeitsspeicher", mem],
        ["Viewport", window.innerWidth + " × " + window.innerHeight + " px · DPR " + (window.devicePixelRatio || 1)],
        ["Zustand (State)", Math.round(State.sizeBytes() / 1024) + " KB"],
        ["Speicher-Status", storage + (State.isDegraded() ? " · Schreiben fehlgeschlagen" : "")],
        ["JS-Heap", heap],
        ["Dateien im System", String(VFS.count())],
        ["Offene Fenster", String(WM.count())],
        ["Gemeldete Fehler", String(Kernel.errors.length)],
        ["Version", "Liquid Glass OS " + Kernel.version]
      ];
      var dl = el("dl", "sysinfo");
      rows.forEach(function (r) {
        dl.appendChild(el("dt", null, r[0]));
        dl.appendChild(el("dd", "num", r[1]));
      });
      wrap.appendChild(dl);
      return wrap;
    }

    function resetSec() {
      var wrap = el("div");
      wrap.appendChild(heading("Zurücksetzen"));
      wrap.appendChild(el("p", "set-lead", "Löscht alle Dateien, Notizen, Verlauf und Einstellungen in diesem Browser und lädt das System neu."));
      var b = el("button", "btn btn-danger", "System zurücksetzen…");
      b.type = "button";
      b.addEventListener("click", function () {
        Menus.confirm({
          title: "System zurücksetzen?",
          text: "Alle lokalen Daten dieses Systems werden gelöscht. Das kann nicht rückgängig gemacht werden.",
          ok: "Zurücksetzen",
          danger: true
        }).then(function (yes) {
          if (!yes) return;
          State.reset();
          Kernel.storage.remove(State.KEY);
          window.location.reload();
        });
      });
      wrap.appendChild(b);
      return wrap;
    }

    var builders = { appearance: appearance, wallpaper: wallpaperSec, dock: dockSec, display: displaySec, system: systemSec, reset: resetSec };

    function show(id) {
      current = id;
      nav.querySelectorAll(".set-nav-item").forEach(function (b) {
        var on = b.dataset.id === id;
        b.classList.toggle("is-on", on);
        b.setAttribute("aria-current", on ? "true" : "false");
      });
      pane.innerHTML = "";
      pane.appendChild(builders[id]());
      pane.scrollTop = 0;
    }

    show(current);
  }

  WM.register("settings", { title: "Einstellungen", w: 860, h: 580, single: true, open: open });
})();
