/* shell.js — Top-Bar, Dock (mit Magnification), Kontrollzentrum, Mitteilungszentrum, Toasts, Systemmenü, Desktop-Kontextmenü. */
(function () {
  "use strict";

  var DOCK = [
    { id: "finder", title: "Dateien", tint: "#4c8dff" },
    { id: "browser", title: "Browser", tint: "#3cc7c0" },
    { id: "notes", title: "Notizen", tint: "#f0b35a" },
    { id: "calc", title: "Rechner", tint: "#6f7b93" },
    { id: "clock", title: "Uhr & Kalender", tint: "#9a7cff" },
    { id: "terminal", title: "Terminal", tint: "#2b3142" },
    { id: "paint", title: "Paint", tint: "#f07ba8" },
    { id: "music", title: "Musik", tint: "#f05a7e" },
    { id: "monitor", title: "Systemmonitor", tint: "#3d9a6b" },
    { id: "settings", title: "Einstellungen", tint: "#8790a3" }
  ];

  var notifCollapsed = {};
  var toastCount = 0;
  var dockEls = [];

  function $(id) {
    return document.getElementById(id);
  }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }
  function pad(n) {
    return n < 10 ? "0" + n : String(n);
  }

  /* ---------- Top-Bar ---------- */
  var dfDate = null, dfTime = null;
  function tickClock() {
    var now = new Date();
    try {
      if (!dfDate) {
        dfDate = new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "numeric", month: "short" });
        dfTime = new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
      }
      $("tb-clock").textContent = dfDate.format(now) + "  " + dfTime.format(now);
      $("tb-clock").setAttribute("datetime", now.toISOString());
    } catch (e) {
      $("tb-clock").textContent = pad(now.getHours()) + ":" + pad(now.getMinutes()) + ":" + pad(now.getSeconds());
    }
    setTimeout(tickClock, 1000 - (Date.now() % 1000) + 5);
  }

  function renderTopbar() {
    var list = WM.windows();
    var f = list.filter(function (w) {
      return w.focused;
    })[0];
    $("tb-app").textContent = f ? f.title : "Schreibtisch";
    $("tb-desk").textContent = (WM.desk() + 1) + " / 2";
    $("tb-desk").setAttribute("aria-label", "Schreibtisch " + (WM.desk() + 1) + " von 2, wechseln");
    var wifi = State.get("ui.wifi");
    $("tb-wifi").setAttribute("aria-pressed", wifi ? "true" : "false");
    $("tb-wifi").classList.toggle("is-off", !wifi);
    var n = State.get("notifications").length;
    var nb = $("tb-nc-count");
    nb.textContent = n > 99 ? "99+" : String(n);
    nb.hidden = n === 0;
  }

  function renderErrors(count) {
    var b = $("tb-errors");
    b.hidden = !count;
    b.querySelector(".tb-badge-n").textContent = String(count);
    b.setAttribute("aria-label", count + " Fehler protokolliert, öffnen");
  }

  /* ---------- Dock ---------- */
  function buildDock() {
    var host = $("dock-items");
    DOCK.forEach(function (d) {
      var li = el("div", "dock-slot");
      li.setAttribute("role", "listitem");
      var b = el("button", "dock-item");
      b.type = "button";
      b.dataset.dock = d.id;
      b.setAttribute("aria-label", d.title);
      b.title = d.title;
      var ic = el("span", "dock-icon");
      ic.style.setProperty("--tint", d.tint);
      ic.innerHTML = Icons.svg(d.id === "finder" ? "finder" : iconFor(d.id));
      b.appendChild(ic);
      b.appendChild(el("span", "dock-dot"));
      var badge = el("span", "dock-badge", "0");
      badge.hidden = true;
      badge.dataset.badge = d.id;
      b.appendChild(badge);
      b.appendChild(el("span", "dock-tip", d.title));
      b.addEventListener("click", function () {
        dockActivate(d.id);
      });
      li.appendChild(b);
      host.appendChild(li);
      dockEls.push({ id: d.id, btn: b, icon: ic });
    });
    host.addEventListener("pointermove", magnify);
    host.addEventListener("pointerleave", resetMagnify);
    host.addEventListener("keydown", function (e) {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      var items = dockEls.map(function (x) {
        return x.btn;
      });
      var i = items.indexOf(document.activeElement);
      if (i < 0) return;
      e.preventDefault();
      var n = e.key === "ArrowRight" ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
      items[n].focus();
    });
  }

  function iconFor(id) {
    var map = { calc: "calc", clock: "clock", notes: "notes", terminal: "terminal", paint: "paint", music: "music", monitor: "monitor", settings: "settings", browser: "browser" };
    return map[id] || "file";
  }

  function magnify(e) {
    dockEls.forEach(function (d) {
      var r = d.btn.getBoundingClientRect();
      var cx = r.left + r.width / 2;
      var dist = Math.abs(e.clientX - cx);
      var k = Math.max(0, 1 - dist / 140);
      var s = 1 + 0.55 * k * k;
      d.icon.style.transform = "translateY(" + (-(s - 1) * 14).toFixed(1) + "px) scale(" + s.toFixed(3) + ")";
    });
  }
  function resetMagnify() {
    dockEls.forEach(function (d) {
      d.icon.style.transform = "";
    });
  }

  function dockActivate(appId) {
    var list = WM.byApp(appId);
    if (!list.length) {
      WM.open(appId);
      return;
    }
    var f = WM.focused();
    if (f && f.appId === appId && !f.minimized) {
      WM.minimize(f);
    } else {
      var target = list.filter(function (w) {
        return !w.minimized;
      })[0] || list[0];
      WM.focus(target);
    }
  }

  function renderDock(list) {
    var running = {};
    var focusedApp = null;
    list.forEach(function (w) {
      running[w.appId] = true;
      if (w.focused) focusedApp = w.appId;
    });
    dockEls.forEach(function (d) {
      d.btn.classList.toggle("is-running", !!running[d.id]);
      d.btn.classList.toggle("is-focused", focusedApp === d.id);
      d.btn.setAttribute("aria-current", focusedApp === d.id ? "true" : "false");
    });
  }

  function setDockBadge(appId, n) {
    var b = document.querySelector('[data-badge="' + appId + '"]');
    if (!b) return;
    b.textContent = n > 9 ? "9+" : String(n);
    b.hidden = !n;
  }

  /* ---------- Benachrichtigungen ---------- */
  function notify(d) {
    var list = State.get("notifications") || [];
    list.unshift({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), title: String(d.title || ""), body: String(d.body || ""), app: d.app || "system", time: Date.now() });
    if (list.length > 50) list.length = 50;
    State.set("notifications", list);
    showToast(d);
    renderNC();
    renderTopbar();
    var live = $("live");
    if (live) live.textContent = d.title;
  }

  function showToast(d) {
    var host = $("toasts");
    if (!host) return;
    while (host.children.length >= 3) host.removeChild(host.firstChild);
    var t = el("div", "toast glass");
    t.setAttribute("role", "status");
    t.appendChild(el("div", "toast-title", String(d.title || "")));
    if (d.body) t.appendChild(el("div", "toast-body", String(d.body)));
    host.appendChild(t);
    toastCount++;
    requestAnimationFrame(function () {
      t.classList.add("is-in");
    });
    setTimeout(function () {
      t.classList.add("is-out");
      setTimeout(function () {
        if (t.parentNode) t.parentNode.removeChild(t);
      }, 260);
    }, 4200);
  }

  function renderNC() {
    var host = $("nc-list");
    if (!host) return;
    host.innerHTML = "";
    var list = State.get("notifications") || [];
    if (!list.length) {
      var empty = el("div", "empty");
      empty.innerHTML = Icons.svg("bell", "empty-ico");
      empty.appendChild(el("p", "empty-title", "Keine Mitteilungen"));
      empty.appendChild(el("p", "empty-hint", "Hinweise aus Apps und dem System erscheinen hier."));
      host.appendChild(empty);
      $("nc-clear").disabled = true;
      return;
    }
    $("nc-clear").disabled = false;
    // Stapeln nach App
    var groups = {};
    var order = [];
    list.forEach(function (n) {
      if (!groups[n.app]) {
        groups[n.app] = [];
        order.push(n.app);
      }
      groups[n.app].push(n);
    });
    order.forEach(function (app) {
      var items = groups[app];
      var g = el("div", "nc-group");
      var head = el("button", "nc-group-head", app === "system" ? "System" : (WM.apps()[app] ? WM.apps()[app].title : app));
      head.type = "button";
      head.setAttribute("aria-expanded", notifCollapsed[app] ? "false" : "true");
      head.appendChild(el("span", "nc-count", String(items.length)));
      head.addEventListener("click", function () {
        notifCollapsed[app] = !notifCollapsed[app];
        renderNC();
      });
      g.appendChild(head);
      var shown = notifCollapsed[app] ? items.slice(0, 1) : items;
      shown.forEach(function (n) {
        g.appendChild(notifItem(n));
      });
      if (notifCollapsed[app] && items.length > 1) {
        g.appendChild(el("div", "nc-more", "+" + (items.length - 1) + " weitere"));
      }
      host.appendChild(g);
    });
  }

  function notifItem(n) {
    var item = el("div", "nc-item");
    item.tabIndex = 0;
    var txt = el("div", "nc-text");
    txt.appendChild(el("div", "nc-title", n.title));
    if (n.body) txt.appendChild(el("div", "nc-body", n.body));
    item.appendChild(txt);
    var rm = el("button", "nc-dismiss");
    rm.type = "button";
    rm.setAttribute("aria-label", "Mitteilung entfernen: " + n.title);
    rm.innerHTML = Icons.svg("close");
    rm.addEventListener("click", function (e) {
      e.stopPropagation();
      dismiss(n.id);
    });
    item.appendChild(rm);
    item.addEventListener("keydown", function (e) {
      if (e.key === "Delete" || e.key === "Backspace") dismiss(n.id);
    });
    // Wegwischen (Pointer)
    var sx = 0, dx = 0, active = false;
    item.addEventListener("pointerdown", function (e) {
      if (e.target.closest(".nc-dismiss")) return;
      sx = e.clientX;
      active = true;
      item.setPointerCapture(e.pointerId);
      item.classList.add("is-dragging");
    });
    item.addEventListener("pointermove", function (e) {
      if (!active) return;
      dx = e.clientX - sx;
      item.style.transform = "translateX(" + dx + "px)";
      item.style.opacity = String(Math.max(0.2, 1 - Math.abs(dx) / 220));
    });
    var end = function () {
      if (!active) return;
      active = false;
      item.classList.remove("is-dragging");
      if (Math.abs(dx) > 90) {
        dismiss(n.id);
      } else {
        item.style.transform = "";
        item.style.opacity = "";
      }
      dx = 0;
    };
    item.addEventListener("pointerup", end);
    item.addEventListener("pointercancel", end);
    return item;
  }

  function dismiss(id) {
    var list = (State.get("notifications") || []).filter(function (n) {
      return n.id !== id;
    });
    State.set("notifications", list);
    renderNC();
    renderTopbar();
  }

  function clearAll() {
    State.set("notifications", []);
    renderNC();
    renderTopbar();
  }

  /* ---------- Kontrollzentrum ---------- */
  function setUI(key, value) {
    State.set("ui." + key, value);
    Kernel.applyUI(State.get("ui"));
  }

  function buildCC() {
    var cc = $("cc");
    cc.innerHTML = "";
    var h = el("h2", "panel-title", "Kontrollzentrum");
    h.id = "cc-title";
    cc.setAttribute("aria-labelledby", "cc-title");
    cc.appendChild(h);

    var grid = el("div", "cc-grid");
    grid.appendChild(tile("wifi", "WLAN", "wifi", function () {
      return State.get("ui.wifi") ? "Nicht verbunden (simuliert)" : "Aus";
    }, function (on) {
      setUI("wifi", on);
    }));
    grid.appendChild(tile("bluetooth", "Bluetooth", "bluetooth", function () {
      return State.get("ui.bluetooth") ? "An (simuliert)" : "Aus";
    }, function (on) {
      setUI("bluetooth", on);
    }));
    grid.appendChild(tile("moon", "Erscheinungsbild", "theme", function () {
      return State.get("ui.theme") === "light" ? "Hell" : "Dunkel";
    }, function () {
      setUI("theme", State.get("ui.theme") === "light" ? "dark" : "light");
    }));
    cc.appendChild(grid);
    cc.appendChild(slider("Helligkeit", "sun", 30, 100, "brightness", function (v) {
      return Math.round(v);
    }));
    cc.appendChild(slider("Lautstärke", "volume", 0, 100, "volume", function (v) {
      return Math.round(v);
    }));
    var foot = el("div", "cc-foot");
    var open = el("button", "btn", "Einstellungen…");
    open.type = "button";
    open.addEventListener("click", function () {
      toggleCC(false);
      WM.open("settings");
    });
    foot.appendChild(open);
    cc.appendChild(foot);
  }

  function tile(icon, label, key, subFn, onToggle) {
    var b = el("button", "cc-tile");
    b.type = "button";
    b.setAttribute("aria-label", label);
    b.innerHTML = Icons.svg(icon, "cc-ico");
    var t = el("div", "cc-tile-text");
    t.appendChild(el("div", "cc-tile-label", label));
    var sub = el("div", "cc-tile-sub", subFn());
    t.appendChild(sub);
    b.appendChild(t);
    b.addEventListener("click", function () {
      var on = key === "wifi" ? !State.get("ui.wifi") : key === "bluetooth" ? !State.get("ui.bluetooth") : null;
      onToggle(on);
      refreshCC();
    });
    b.dataset.tile = key;
    b.refresh = function () {
      sub.textContent = subFn();
      var active = key === "wifi" ? State.get("ui.wifi") : key === "bluetooth" ? State.get("ui.bluetooth") : key === "theme" ? State.get("ui.theme") === "light" : false;
      b.classList.toggle("is-on", !!active);
      b.setAttribute("aria-pressed", active ? "true" : "false");
    };
    return b;
  }

  function slider(label, icon, min, max, key, fmt) {
    var wrap = el("div", "cc-slider");
    var top = el("div", "cc-slider-top");
    top.innerHTML = Icons.svg(icon, "cc-ico-s");
    top.appendChild(el("span", "cc-slider-label", label));
    var val = el("span", "cc-slider-val num");
    top.appendChild(val);
    wrap.appendChild(top);
    var input = document.createElement("input");
    input.type = "range";
    input.min = String(min);
    input.max = String(max);
    input.step = "1";
    input.className = "range";
    input.setAttribute("aria-label", label);
    input.dataset.key = key;
    wrap.appendChild(input);
    input.addEventListener("input", function () {
      var v = Number(input.value);
      val.textContent = v + " %";
      if (key === "brightness") setUI("brightness", v / 100);
      else setUI("volume", v / 100);
    });
    input.refresh = function () {
      var raw = key === "brightness" ? State.get("ui.brightness") * 100 : State.get("ui.volume") * 100;
      input.value = String(Math.round(raw));
      val.textContent = fmt(raw) + " %";
    };
    return wrap;
  }

  function refreshCC() {
    var cc = $("cc");
    cc.querySelectorAll(".cc-tile").forEach(function (t) {
      if (t.refresh) t.refresh();
    });
    cc.querySelectorAll("input[type=range]").forEach(function (i) {
      if (i.refresh) i.refresh();
    });
  }

  function toggleCC(force) {
    var cc = $("cc");
    var show = typeof force === "boolean" ? force : cc.hidden;
    if (show) toggleNC(false);
    cc.hidden = !show;
    $("tb-cc").setAttribute("aria-expanded", show ? "true" : "false");
    if (show) {
      refreshCC();
      var f = cc.querySelector("button, input");
      if (f) f.focus();
    }
  }

  function toggleNC(force) {
    var nc = $("nc");
    var show = typeof force === "boolean" ? force : nc.hidden;
    if (show) toggleCC(false);
    nc.hidden = !show;
    $("tb-nc").setAttribute("aria-expanded", show ? "true" : "false");
    if (show) {
      renderNC();
      $("nc-close").focus();
    }
  }

  /* ---------- Systemmenü & Desktop-Kontextmenü ---------- */
  function osMenu(anchor) {
    var r = anchor.getBoundingClientRect();
    Menus.context(r.left, r.bottom + 4, [
      { label: "Über Liquid Glass OS", icon: "info", action: aboutDialog },
      { label: "Systemeinstellungen…", icon: "settings", action: function () { WM.open("settings"); } },
      { label: "Systemmonitor öffnen", icon: "monitor", action: function () { WM.open("monitor"); } },
      { sep: true },
      { label: "Sperren", icon: "lock", action: function () { Kernel.lock(false); } },
      { label: "Neu laden", icon: "reload", action: function () { window.location.reload(); } }
    ], { label: "Systemmenü" });
  }

  function aboutDialog() {
    var n = Kernel.errors.length;
    Menus.alert({
      title: "Liquid Glass OS " + Kernel.version,
      text: "Läuft vollständig im Browser, ohne Netzwerk. Datenhaltung im Browser-Speicher dieses Geräts.\n\nFehler seit dem Start: " + n + "\nDateien im System: " + VFS.count() + "\nFenster offen: " + WM.count()
    });
  }

  function desktopMenu(x, y) {
    Menus.context(x, y, [
      { label: "Neue Notiz", icon: "notes", action: function () { WM.open("notes"); } },
      { label: "Neuer Ordner…", icon: "folder", action: newFolder },
      { label: "Dateien öffnen", icon: "finder", action: function () { WM.open("finder"); } },
      { label: "Terminal öffnen", icon: "terminal", action: function () { WM.open("terminal"); } },
      { sep: true },
      { label: "Hintergrund ändern…", icon: "image", action: function () { WM.open("settings"); } },
      { label: "Alle Fenster minimieren", icon: "minimize", disabled: WM.count() === 0, action: function () {
        WM.windows().forEach(function (w) {
          var fw = WM.get(w.id);
          if (fw) WM.minimize(fw);
        });
      } }
    ], { label: "Schreibtisch" });
  }

  function newFolder() {
    Menus.prompt({ title: "Neuer Ordner", text: "Name des Ordners in Dokumente:", value: "Neuer Ordner", ok: "Anlegen", validate: function (v) {
      return VFS.exists(v, VFS.HOME) ? "Dieser Name ist schon vergeben." : null;
    } }).then(function (name) {
      if (!name) return;
      try {
        VFS.mkdir(name, VFS.HOME);
        notify({ title: "Ordner angelegt", body: name, app: "finder" });
        WM.open("finder", { path: VFS.HOME });
      } catch (e) {
        Kernel.report(e, "newFolder");
        Menus.alert({ title: "Fehler", text: "Der Ordner konnte nicht angelegt werden." });
      }
    });
  }

  /* ---------- Init ---------- */
  function init() {
    buildDock();
    buildCC();
    renderTopbar();
    renderNC();
    tickClock();
    renderErrors(Kernel.errors.length);

    $("os-menu-btn").addEventListener("click", function () {
      osMenu(this);
    });
    $("tb-desk").addEventListener("click", function () {
      WM.switchDesk(WM.desk() === 0 ? 1 : 0);
    });
    $("tb-wifi").addEventListener("click", function () {
      setUI("wifi", !State.get("ui.wifi"));
      renderTopbar();
      Kernel.emit("notify", { title: "WLAN " + (State.get("ui.wifi") ? "an" : "aus"), body: "Status ist simuliert.", app: "system" });
    });
    $("tb-cc").addEventListener("click", function () {
      toggleCC();
    });
    $("tb-nc").addEventListener("click", function () {
      toggleNC();
    });
    $("tb-spot").addEventListener("click", function () {
      Kernel.emit("spotlight-toggle");
    });
    $("tb-errors").addEventListener("click", function () {
      var txt = Kernel.errors.slice(-8).map(function (e) {
        return "• " + e.msg;
      }).join("\n") || "Keine Fehler.";
      Menus.alert({ title: "Fehlerübersicht", text: txt });
    });
    $("nc-clear").addEventListener("click", clearAll);
    $("nc-close").addEventListener("click", function () {
      toggleNC(false);
    });

    // Klick außerhalb schließt Panels
    document.addEventListener("pointerdown", function (e) {
      if (!$("cc").hidden && !e.target.closest("#cc, #tb-cc")) toggleCC(false);
      if (!$("nc").hidden && !e.target.closest("#nc, #tb-nc")) toggleNC(false);
    }, true);

    // Desktop-Kontextmenü
    $("stage").addEventListener("contextmenu", function (e) {
      if (e.target.closest(".win, #dock, #topbar, #cc, #nc, .dialog, #spotlight, .lock")) return;
      e.preventDefault();
      desktopMenu(e.clientX, e.clientY);
    });

    Kernel.on("notify", notify);
    Kernel.on("errors-changed", renderErrors);
    Kernel.on("storage-error", function () {
      notify({ title: "Speicher voll", body: "Änderungen bleiben nur bis zum Neuladen erhalten. Lösche Dateien oder Bilder.", app: "system" });
    });
    Kernel.on("wm-changed", function (list) {
      renderTopbar();
      renderDock(list);
    });
    // Uhr-App meldet laufende Timer; Badge am Dock-Icon zeigt die Anzahl.
    Kernel.on("timers-changed", function (n) {
      setDockBadge("clock", n);
    });
    Kernel.on("desk-changed", function (i) {
      var track = $("desk-track");
      if (track) track.style.transform = "translateX(" + (-i * 50) + "%)";
      renderTopbar();
    });
    renderDock(WM.windows());
  }

  window.Shell = {
    DOCK: DOCK,
    init: init,
    notify: notify,
    setUI: setUI,
    dockActivate: dockActivate,
    toggleCC: toggleCC,
    toggleNC: toggleNC,
    desktopMenu: desktopMenu,
    refreshCC: refreshCC,
    toastCount: function () {
      return toastCount;
    }
  };
})();
