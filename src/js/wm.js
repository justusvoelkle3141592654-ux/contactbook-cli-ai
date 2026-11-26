/* wm.js — Window Manager: Z-Stack, Drag (transform), 8 Resize-Griffe, Snap, Min/Max/Vollbild, 2 virtuelle Desktops. */
(function () {
  "use strict";

  var MIN_W = 360, MIN_H = 260, SNAP_EDGE = 6;
  var apps = {};       // appId -> Definition
  var wins = [];       // offene Fenster (inkl. minimiert)
  var zTop = 10, seq = 0, activeDesk = 0, focusedId = null;
  var DIRS = ["n", "s", "e", "w", "ne", "nw", "se", "sw"];

  function $(id) {
    return document.getElementById(id);
  }
  function clamp(v, a, b) {
    return Math.max(a, Math.min(b, v));
  }
  function topH() {
    var t = $("topbar");
    return t ? t.offsetHeight : 34;
  }

  /** Arbeitsbereich: unter Top-Bar, über dem Dock. */
  function workArea() {
    var dock = $("dock");
    var bottom = window.innerHeight - (dock ? dock.offsetHeight + 14 : 0);
    var top = topH();
    return { x: 0, y: top, w: window.innerWidth, h: Math.max(MIN_H, bottom - top) };
  }
  function fullArea() {
    return { x: 0, y: topH(), w: window.innerWidth, h: Math.max(MIN_H, window.innerHeight - topH()) };
  }

  /** Reine Geometrie (für Selbsttest). zone: 'left' | 'right' | 'max' | null */
  function snapRect(zone, area) {
    var half = Math.floor(area.w / 2);
    if (zone === "left") return { x: area.x, y: area.y, w: half, h: area.h };
    if (zone === "right") return { x: area.x + half, y: area.y, w: area.w - half, h: area.h };
    if (zone === "max") return { x: area.x, y: area.y, w: area.w, h: area.h };
    return null;
  }

  function clampRect(r, area) {
    var w = Math.min(Math.max(MIN_W, r.w), area.w);
    var h = Math.min(Math.max(MIN_H, r.h), area.h);
    var x = clamp(r.x, area.x - w + 90, area.x + area.w - 90);
    var y = clamp(r.y, area.y, area.y + area.h - 42);
    return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
  }

  function setRect(win, r) {
    win.rect = r;
    var s = win.el.style;
    s.left = r.x + "px";
    s.top = r.y + "px";
    s.width = r.w + "px";
    s.height = r.h + "px";
  }

  function dockItem(appId) {
    return document.querySelector('[data-dock="' + appId + '"]');
  }

  /** Verschiebung von Fenstermitte zum Dock-Icon (für Minimieren/Wiederherstellen). */
  function dockDelta(win) {
    var item = dockItem(win.appId);
    var r = win.el.getBoundingClientRect();
    if (!item) return { dx: 0, dy: 80 };
    var t = item.getBoundingClientRect();
    return {
      dx: t.left + t.width / 2 - (r.left + r.width / 2),
      dy: t.top + t.height / 2 - (r.top + r.height / 2)
    };
  }

  function emit() {
    Kernel.emit("wm-changed", WM.windows());
  }

  function buildWindow(win, def) {
    var el = document.createElement("section");
    el.className = "win";
    el.setAttribute("role", "group");
    el.setAttribute("aria-label", def.title);
    el.tabIndex = -1;
    el.dataset.id = String(win.id);

    var bar = document.createElement("header");
    bar.className = "win-bar";
    var lights = document.createElement("div");
    lights.className = "win-lights";
    var btns = [
      ["close", "Schließen", "close"],
      ["min", "Minimieren", "minimize"],
      ["max", "Maximieren", "maximize"],
      ["full", "Vollbild", "fullscreen"]
    ];
    btns.forEach(function (b) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "win-btn win-btn-" + b[0];
      btn.setAttribute("aria-label", b[1]);
      btn.title = b[1];
      btn.dataset.act = b[0];
      btn.innerHTML = Icons.svg(b[2]);
      lights.appendChild(btn);
    });
    bar.appendChild(lights);
    var title = document.createElement("div");
    title.className = "win-title";
    title.textContent = def.title;
    bar.appendChild(title);
    var tools = document.createElement("div");
    tools.className = "win-tools";
    bar.appendChild(tools);
    el.appendChild(bar);

    var body = document.createElement("div");
    body.className = "win-body";
    el.appendChild(body);

    DIRS.forEach(function (d) {
      var h = document.createElement("div");
      h.className = "rz rz-" + d;
      h.dataset.dir = d;
      h.setAttribute("aria-hidden", "true");
      el.appendChild(h);
    });

    return { el: el, bar: bar, title: title, tools: tools, body: body };
  }

  function defaultRect(def) {
    var a = workArea();
    var off = (wins.length % 8) * 28;
    var w = Math.min(def.w || 880, a.w - 40);
    var h = Math.min(def.h || 580, a.h - 40);
    return clampRect({ x: a.x + 48 + off, y: a.y + 28 + off, w: w, h: h }, a);
  }

  function disposeInstance(win) {
    var fns = win.cleanups.slice().reverse();
    win.cleanups = [];
    fns.forEach(function (fn) {
      Kernel.safe(fn, null, "dispose:" + win.appId);
    });
  }

  function findById(id) {
    for (var i = 0; i < wins.length; i++) if (wins[i].id === id) return wins[i];
    return null;
  }

  function open(appId, opts) {
    var def = apps[appId];
    if (!def) throw new Error("Unbekannte App: " + appId);
    if (def.single) {
      var ex = wins.filter(function (w) {
        return w.appId === appId && !w.closing;
      })[0];
      if (ex) {
        if (ex.minimized) restore(ex);
        focus(ex);
        return ex;
      }
    }
    var win = {
      id: ++seq, appId: appId, title: def.title, rect: null, minimized: false,
      maximized: false, fullscreen: false, prev: null, desk: activeDesk,
      cleanups: [], closing: false, el: null, parts: null
    };
    var parts = buildWindow(win, def);
    win.el = parts.el;
    win.parts = parts;
    win.rect = defaultRect(def);
    setRect(win, win.rect);
    var layers = document.querySelectorAll(".desk-layer");
    (layers[win.desk] || layers[0]).appendChild(win.el);
    wins.push(win);
    wireWindow(win);

    win.el.classList.add("is-opening");
    setTimeout(function () {
      if (win.el) win.el.classList.remove("is-opening");
    }, 300);

    var ctx = {
      win: win,
      body: parts.body,
      el: win.el,
      setTitle: function (t) {
        win.title = String(t);
        parts.title.textContent = win.title;
        win.el.setAttribute("aria-label", win.title);
        emit();
      },
      /** Ressourcen-Aufräumen beim Schließen (Intervalle, rAF, AudioContext, Listener). */
      onDispose: function (fn) {
        if (typeof fn === "function") win.cleanups.push(fn);
      },
      tools: parts.tools,
      close: function () {
        close(win);
      },
      focus: function () {
        focus(win);
      },
      notify: function (t, b) {
        Kernel.emit("notify", { title: t, body: b || "", app: appId });
      }
    };
    try {
      def.open(ctx);
    } catch (e) {
      Kernel.report(e, "app-open:" + appId);
      parts.body.innerHTML = "";
      var msg = document.createElement("div");
      msg.className = "empty";
      msg.textContent = "Diese App konnte nicht gestartet werden. Details stehen in der Fehlerübersicht.";
      parts.body.appendChild(msg);
    }
    focus(win);
    emit();
    return win;
  }

  function wireWindow(win) {
    var el = win.el, bar = win.parts.bar;

    el.addEventListener("pointerdown", function () {
      if (!win.minimized && focusedId !== win.id) focus(win);
    }, true);

    bar.addEventListener("click", function (e) {
      var b = e.target.closest(".win-btn");
      if (!b) return;
      e.stopPropagation();
      var act = b.dataset.act;
      if (act === "close") close(win);
      else if (act === "min") minimize(win);
      else if (act === "max") toggleMax(win);
      else if (act === "full") toggleFullscreen(win);
    });
    bar.addEventListener("dblclick", function (e) {
      if (e.target.closest(".win-btn")) return;
      toggleMax(win);
    });

    // Drag mit transform; Rasterung erst beim Ablegen
    bar.addEventListener("pointerdown", function (e) {
      if (e.button !== 0 || e.target.closest(".win-btn") || win.fullscreen) return;
      if (win.maximized) return;
      var start = { x: e.clientX, y: e.clientY };
      var origin = { x: win.rect.x, y: win.rect.y, w: win.rect.w, h: win.rect.h };
      var zone = null, dx = 0, dy = 0;
      bar.setPointerCapture(e.pointerId);
      el.classList.add("is-dragging");
      function move(ev) {
        dx = ev.clientX - start.x;
        dy = ev.clientY - start.y;
        el.style.transform = "translate(" + dx + "px," + dy + "px)";
        zone = detectZone(ev.clientX, ev.clientY);
        showSnap(zone);
      }
      function up(ev) {
        bar.removeEventListener("pointermove", move);
        bar.removeEventListener("pointerup", up);
        bar.removeEventListener("pointercancel", up);
        try {
          bar.releasePointerCapture(ev.pointerId);
        } catch (err) { /* ignorieren */ }
        el.classList.remove("is-dragging");
        el.style.transform = "";
        showSnap(null);
        if (zone) {
          applySnap(win, zone);
        } else {
          setRect(win, clampRect({ x: origin.x + dx, y: origin.y + dy, w: origin.w, h: origin.h }, workArea()));
        }
      }
      bar.addEventListener("pointermove", move);
      bar.addEventListener("pointerup", up);
      bar.addEventListener("pointercancel", up);
    });

    // 8 Resize-Griffe
    win.el.querySelectorAll(".rz").forEach(function (h) {
      h.addEventListener("pointerdown", function (e) {
        if (e.button !== 0 || win.fullscreen) return;
        e.stopPropagation();
        focus(win);
        var dir = h.dataset.dir;
        var sx = e.clientX, sy = e.clientY;
        var o = { x: win.rect.x, y: win.rect.y, w: win.rect.w, h: win.rect.h };
        var area = workArea();
        var pending = null;
        h.setPointerCapture(e.pointerId);
        win.el.classList.add("is-resizing");
        function calc(ev) {
          var dx = ev.clientX - sx, dy = ev.clientY - sy;
          var x = o.x, y = o.y, w = o.w, hh = o.h;
          if (dir.indexOf("e") >= 0) w = Math.max(MIN_W, o.w + dx);
          if (dir.indexOf("w") >= 0) {
            w = Math.max(MIN_W, o.w - dx);
            x = o.x + (o.w - w);
          }
          if (dir.indexOf("s") >= 0) hh = Math.max(MIN_H, o.h + dy);
          if (dir.indexOf("n") >= 0) {
            hh = Math.max(MIN_H, o.h - dy);
            y = o.y + (o.h - hh);
          }
          if (y < area.y) {
            hh += y - area.y;
            y = area.y;
          }
          return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(hh) };
        }
        function move(ev) {
          pending = calc(ev);
          if (!win.el.dataset.raf) {
            win.el.dataset.raf = "1";
            requestAnimationFrame(function () {
              win.el.dataset.raf = "";
              if (pending) setRectStyle(win, pending);
            });
          }
        }
        function up(ev) {
          h.removeEventListener("pointermove", move);
          h.removeEventListener("pointerup", up);
          h.removeEventListener("pointercancel", up);
          try {
            h.releasePointerCapture(ev.pointerId);
          } catch (err) { /* ignorieren */ }
          win.el.classList.remove("is-resizing");
          if (win.maximized) {
            win.maximized = false;
            win.prev = null;
            win.el.classList.remove("is-max");
          }
          setRect(win, pending ? pending : o);
        }
        h.addEventListener("pointermove", move);
        h.addEventListener("pointerup", up);
        h.addEventListener("pointercancel", up);
      });
    });
  }

  function setRectStyle(win, r) {
    var s = win.el.style;
    s.left = r.x + "px";
    s.top = r.y + "px";
    s.width = r.w + "px";
    s.height = r.h + "px";
  }

  function detectZone(x, y) {
    if (x <= SNAP_EDGE) return "left";
    if (x >= window.innerWidth - SNAP_EDGE) return "right";
    if (y <= topH() + 4) return "max";
    return null;
  }

  function showSnap(zone) {
    var el = $("snap-preview");
    if (!el) return;
    if (!zone) {
      el.hidden = true;
      return;
    }
    var a = workArea();
    var r = snapRect(zone, a);
    var pad = 8;
    el.style.left = r.x + pad + "px";
    el.style.top = r.y + pad + "px";
    el.style.width = r.w - pad * 2 + "px";
    el.style.height = r.h - pad * 2 + "px";
    el.hidden = false;
  }

  function animateRect(win, r) {
    win.el.classList.add("is-animating");
    setRect(win, r);
    setTimeout(function () {
      if (win.el) win.el.classList.remove("is-animating");
    }, 240);
  }

  function applySnap(win, zone) {
    if (zone === "max") {
      if (!win.maximized) win.prev = win.rect;
      win.maximized = true;
      win.el.classList.add("is-max");
      animateRect(win, snapRect("max", workArea()));
    } else {
      win.maximized = false;
      win.prev = null;
      win.el.classList.remove("is-max");
      animateRect(win, snapRect(zone, workArea()));
    }
    focus(win);
    emit();
  }

  function toggleMax(win) {
    if (win.minimized) return;
    if (win.fullscreen) toggleFullscreen(win);
    if (win.maximized) {
      win.maximized = false;
      win.el.classList.remove("is-max");
      var r = win.prev || defaultRect(apps[win.appId]);
      win.prev = null;
      animateRect(win, clampRect(r, workArea()));
    } else {
      win.prev = win.rect;
      win.maximized = true;
      win.el.classList.add("is-max");
      animateRect(win, snapRect("max", workArea()));
    }
    focus(win);
    emit();
  }

  function toggleFullscreen(win) {
    if (win.minimized) return;
    if (win.fullscreen) {
      win.fullscreen = false;
      win.el.classList.remove("is-fullscreen");
      var r = win.prev || defaultRect(apps[win.appId]);
      win.prev = null;
      animateRect(win, clampRect(r, workArea()));
    } else {
      if (!win.maximized) win.prev = win.rect;
      win.maximized = false;
      win.el.classList.remove("is-max");
      win.fullscreen = true;
      win.el.classList.add("is-fullscreen");
      animateRect(win, fullArea());
    }
    focus(win);
    emit();
  }

  function minimize(win) {
    if (win.minimized || win.closing) return;
    win.minimized = true;
    var d = dockDelta(win);
    win.el.classList.add("is-minimizing");
    win.el.style.transform = "translate(" + d.dx + "px," + d.dy + "px) scale(.12)";
    setTimeout(function () {
      if (!win.minimized || !win.el) return;
      win.el.hidden = true;
      win.el.classList.remove("is-minimizing");
      win.el.style.transform = "";
      if (focusedId === win.id) focusTopmost(win.desk);
      emit();
    }, 340);
    emit();
  }

  function restore(win) {
    if (!win.minimized) return;
    win.minimized = false;
    var d = dockDelta(win);
    var node = win.el; // lokal binden: das Fenster kann bis zum nächsten Frame geschlossen werden
    node.hidden = false;
    node.style.transition = "none";
    node.classList.add("is-minimizing");
    node.style.transform = "translate(" + d.dx + "px," + d.dy + "px) scale(.12)";
    void node.offsetWidth;
    node.style.transition = "";
    requestAnimationFrame(function () {
      if (!node.isConnected) return;
      node.classList.remove("is-minimizing");
      node.style.transform = "";
    });
    focus(win);
    emit();
  }

  function close(win) {
    if (!win || win.closing) return;
    win.closing = true;
    disposeInstance(win);
    var el = win.el;
    el.classList.add("is-closing");
    setTimeout(function () {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 200);
    wins = wins.filter(function (w) {
      return w !== win;
    });
    win.el = null;
    if (focusedId === win.id) focusTopmost(win.desk);
    emit();
  }

  function focus(win) {
    if (!win || win.closing) return;
    if (win.minimized) return restore(win);
    if (win.desk !== activeDesk) switchDesk(win.desk);
    zTop++;
    win.el.style.zIndex = String(zTop);
    wins.forEach(function (w) {
      if (w.el) w.el.classList.toggle("is-focused", w === win);
    });
    focusedId = win.id;
    emit();
  }

  function focusTopmost(desk) {
    var cand = wins.filter(function (w) {
      return !w.closing && !w.minimized && w.desk === desk;
    });
    if (!cand.length) {
      focusedId = null;
      wins.forEach(function (w) {
        if (w.el) w.el.classList.remove("is-focused");
      });
      emit();
      return;
    }
    cand.sort(function (a, b) {
      return (parseInt(b.el.style.zIndex, 10) || 0) - (parseInt(a.el.style.zIndex, 10) || 0);
    });
    focus(cand[0]);
  }

  function switchDesk(i) {
    i = clamp(i, 0, 1);
    activeDesk = i;
    var track = $("desk-track");
    if (track) track.style.transform = "translateX(" + (-i * 50) + "%)";
    if (!focused() || focused().desk !== i) focusTopmost(i);
    Kernel.emit("desk-changed", i);
    emit();
  }

  function focused() {
    return focusedId ? findById(focusedId) : null;
  }

  var WM = {
    /** Registriert eine App. def: {title, icon, w, h, single, open(ctx)} */
    register: function (appId, def) {
      apps[appId] = def;
    },
    apps: function () {
      return apps;
    },
    open: open,
    focus: focus,
    close: close,
    minimize: minimize,
    restore: restore,
    toggleMax: toggleMax,
    toggleFullscreen: toggleFullscreen,
    switchDesk: switchDesk,
    desk: function () {
      return activeDesk;
    },
    focused: focused,
    focusTopmost: focusTopmost,
    get: findById,
    byApp: function (appId) {
      return wins.filter(function (w) {
        return w.appId === appId && !w.closing;
      });
    },
    workArea: workArea,
    snapRect: snapRect,
    clampRect: clampRect,
    /** Liste für Dock, Monitor, Spotlight. */
    windows: function () {
      var f = focused();
      return wins.filter(function (w) {
        return !w.closing;
      }).map(function (w) {
        return {
          id: w.id, appId: w.appId, title: w.title, minimized: w.minimized,
          desk: w.desk, focused: !!f && f.id === w.id, maximized: w.maximized, fullscreen: w.fullscreen
        };
      });
    },
    count: function () {
      return wins.filter(function (w) {
        return !w.closing;
      }).length;
    },
    /** Tastatur-Kurzbefehle der Window-Ebene. Gibt true zurück, wenn verarbeitet. */
    handleKey: function (e) {
      var mod = e.ctrlKey || e.metaKey;
      if (!mod) return false;
      if (e.key === "1" || e.key === "2") {
        switchDesk(Number(e.key) - 1);
        return true;
      }
      var f = focused();
      if (!f) return false;
      if (e.key === "w" || e.key === "W") {
        close(f);
        return true;
      }
      if (e.key === "m" || e.key === "M") {
        minimize(f);
        return true;
      }
      return false;
    }
  };

  window.WM = WM;
})();
