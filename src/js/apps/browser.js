/* apps/browser.js — Browser: Tabs, Adressleiste, Verlauf/Lesezeichen (persistiert), interne Seiten (offline), iframe mit Blockade-Hinweis. */
(function () {
  "use strict";

  var LOAD_TIMEOUT = 6000;
  var MAX_HISTORY = 200;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  /** Normalisiert Eingabe zu einer URL oder null (ungültig). */
  function resolveInput(raw) {
    var s = String(raw || "").trim();
    if (!s) return null;
    if (/^lgos:\/\//i.test(s)) return s.toLowerCase();
    if (/^https?:\/\//i.test(s)) {
      try {
        return new URL(s).href;
      } catch (e) {
        return null;
      }
    }
    if (/^[^\s/]+\.[a-z]{2,}(\/.*)?$/i.test(s) || /^localhost(:\d+)?/i.test(s)) {
      try {
        return new URL("https://" + s).href;
      } catch (e) {
        return null;
      }
    }
    return null;
  }

  function hostOf(url) {
    try {
      return new URL(url).hostname;
    } catch (e) {
      return url;
    }
  }

  var INTERNAL = {
    "lgos://start": { title: "Startseite" },
    "lgos://info": { title: "Info" },
    "lgos://verlauf": { title: "Verlauf" },
    "lgos://lesezeichen": { title: "Lesezeichen" }
  };

  function open(ctx) {
    var root = el("div", "browser");
    root.tabIndex = -1;
    var tabbar = el("div", "br-tabs");
    tabbar.setAttribute("role", "tablist");
    tabbar.setAttribute("aria-label", "Tabs");
    var bNewTab = el("button", "btn-icon br-newtab");
    bNewTab.type = "button";
    bNewTab.setAttribute("aria-label", "Neuer Tab");
    bNewTab.title = "Neuer Tab (Strg+T)";
    bNewTab.innerHTML = Icons.svg("plus");
    tabbar.appendChild(bNewTab);
    root.appendChild(tabbar);

    var toolbar = el("div", "br-toolbar");
    var bBack = tbBtn("back", "Zurück");
    var bFwd = tbBtn("forward", "Vorwärts");
    var bReload = tbBtn("reload", "Neu laden");
    var addr = document.createElement("input");
    addr.type = "text";
    addr.className = "field br-addr";
    addr.setAttribute("aria-label", "Adresse");
    addr.placeholder = "Adresse eingeben, z. B. example.com oder lgos://start";
    addr.spellcheck = false;
    addr.autocomplete = "off";
    var bStar = tbBtn("star", "Als Lesezeichen speichern");
    toolbar.appendChild(bBack);
    toolbar.appendChild(bFwd);
    toolbar.appendChild(bReload);
    toolbar.appendChild(addr);
    toolbar.appendChild(bStar);
    root.appendChild(toolbar);

    var viewport = el("div", "br-view");
    root.appendChild(viewport);
    var statusBar = el("div", "br-status");
    statusBar.setAttribute("role", "status");
    root.appendChild(statusBar);
    ctx.body.appendChild(root);

    function tbBtn(icon, label) {
      var b = el("button", "btn-icon");
      b.type = "button";
      b.title = label;
      b.setAttribute("aria-label", label);
      b.innerHTML = Icons.svg(icon);
      return b;
    }

    var tabs = [];
    var active = null;
    var seq = 0;

    function saveHistory(url, title) {
      if (!url || /^lgos:\/\/(verlauf|lesezeichen)$/.test(url)) return;
      var h = (State.get("history") || []).slice();
      h.unshift({ url: url, title: title || hostOf(url), time: Date.now() });
      if (h.length > MAX_HISTORY) h.length = MAX_HISTORY;
      State.set("history", h);
    }

    function isBookmarked(url) {
      return (State.get("bookmarks") || []).some(function (b) {
        return b.url === url;
      });
    }

    function toggleBookmark() {
      if (!active || !active.url) return;
      var list = (State.get("bookmarks") || []).slice();
      var i = list.findIndex(function (b) {
        return b.url === active.url;
      });
      if (i >= 0) {
        list.splice(i, 1);
        ctx.notify("Lesezeichen entfernt", active.title);
      } else {
        list.push({ title: active.title, url: active.url });
        ctx.notify("Lesezeichen gespeichert", active.title);
      }
      State.set("bookmarks", list);
      syncToolbar();
    }

    function renderTabs() {
      tabbar.querySelectorAll(".br-tab").forEach(function (n) {
        n.remove();
      });
      tabs.forEach(function (t) {
        var b = el("div", "br-tab" + (t === active ? " is-on" : ""));
        b.setAttribute("role", "tab");
        b.setAttribute("aria-selected", t === active ? "true" : "false");
        b.tabIndex = t === active ? 0 : -1;
        var label = el("span", "br-tab-title", t.title);
        b.appendChild(label);
        var x = el("button", "br-tab-x");
        x.type = "button";
        x.setAttribute("aria-label", "Tab schließen: " + t.title);
        x.innerHTML = Icons.svg("close");
        x.addEventListener("click", function (e) {
          e.stopPropagation();
          closeTab(t);
        });
        b.appendChild(x);
        b.addEventListener("click", function () {
          activate(t);
        });
        tabbar.insertBefore(b, bNewTab);
      });
    }

    function syncToolbar() {
      var t = active;
      bBack.disabled = !t || t.index <= 0;
      bFwd.disabled = !t || t.index >= t.history.length - 1;
      bStar.disabled = !t || !t.url;
      var on = !!t && !!t.url && isBookmarked(t.url);
      bStar.classList.toggle("is-on", on);
      bStar.setAttribute("aria-pressed", on ? "true" : "false");
      if (t && document.activeElement !== addr) addr.value = t.url || "";
      statusBar.textContent = t && t.loading ? "Lädt " + hostOf(t.url) + " …" : "";
      ctx.setTitle(t ? "Browser · " + t.title : "Browser");
    }

    function newTab(url) {
      var t = { id: ++seq, url: "", title: "Neuer Tab", history: [], index: -1, view: null, loading: false, timer: 0 };
      tabs.push(t);
      activate(t);
      navigate(t, url || "lgos://start", { push: true });
      return t;
    }

    function activate(t) {
      if (active === t) return;
      active = t;
      tabs.forEach(function (x) {
        if (x.view) x.view.hidden = x !== t;
      });
      if (!t.view) renderInternal(t, t.url || "lgos://start");
      renderTabs();
      syncToolbar();
    }

    function closeTab(t) {
      var i = tabs.indexOf(t);
      if (i < 0) return;
      clearTimeout(t.timer);
      if (t.view && t.view.parentNode) t.view.parentNode.removeChild(t.view);
      tabs.splice(i, 1);
      if (!tabs.length) {
        ctx.close();
        return;
      }
      if (active === t) activate(tabs[Math.max(0, i - 1)]);
      renderTabs();
    }

    function clearView(t) {
      if (t.view && t.view.parentNode) t.view.parentNode.removeChild(t.view);
      t.view = null;
      clearTimeout(t.timer);
      t.loading = false;
    }

    /** Navigiert. opts.push = Verlaufseintrag anlegen; opts.replace = ersetzt aktuellen; sonst reload. */
    function navigate(t, url, opts) {
      opts = opts || {};
      if (!url) return;
      if (opts.push) {
        t.history = t.history.slice(0, t.index + 1);
        t.history.push(url);
        t.index = t.history.length - 1;
      }
      t.url = url;
      clearView(t);
      if (INTERNAL[url]) {
        t.title = INTERNAL[url].title;
        renderInternal(t, url);
      } else if (/^https?:\/\//.test(url)) {
        t.title = hostOf(url);
        renderExternal(t, url);
      } else {
        t.title = "Fehler";
        renderInternal(t, "lgos://unbekannt");
      }
      if (t === active) {
        renderTabs();
        syncToolbar();
      }
    }

    function go(t, url) {
      navigate(t, url, { push: true });
    }

    function back() {
      if (!active || active.index <= 0) return;
      active.index--;
      navigate(active, active.history[active.index]);
    }
    function fwd() {
      if (!active || active.index >= active.history.length - 1) return;
      active.index++;
      navigate(active, active.history[active.index]);
    }

    function pageView(t, cls) {
      var v = el("div", "br-page " + (cls || ""));
      viewport.appendChild(v);
      t.view = v;
      if (t !== active) v.hidden = true;
      return v;
    }

    function renderInternal(t, url) {
      var v = pageView(t, "br-internal");
      t.title = (INTERNAL[url] && INTERNAL[url].title) || "Fehler";
      if (t === active) renderTabs();
      if (url === "lgos://start") pageStart(v, t);
      else if (url === "lgos://info") pageInfo(v);
      else if (url === "lgos://verlauf") pageHistory(v, t);
      else if (url === "lgos://lesezeichen") pageBookmarks(v, t);
      else pageError(v, "Keine gültige Adresse", "„" + url + "“ ist kein bekanntes Ziel. Die Suche funktioniert offline nicht; gib eine Web-Adresse wie example.com ein.");
      syncToolbar();
    }

    function renderExternal(t, url) {
      var v = pageView(t, "br-external");
      t.loading = true;
      var notice = el("div", "br-notice");
      notice.hidden = true;
      var iframe = document.createElement("iframe");
      iframe.className = "br-frame";
      iframe.title = "Seite: " + hostOf(url);
      iframe.setAttribute("referrerpolicy", "no-referrer");
      iframe.src = url;
      var done = false;
      iframe.addEventListener("load", function () {
        if (done) return;
        done = true;
        clearTimeout(t.timer);
        t.loading = false;
        if (t === active) syncToolbar();
      });
      t.timer = setTimeout(function () {
        if (done) return;
        done = true;
        t.loading = false;
        iframe.hidden = true;
        notice.hidden = false;
        if (t === active) syncToolbar();
      }, LOAD_TIMEOUT);
      v.appendChild(iframe);
      notice.appendChild(el("h2", "br-notice-title", "Die Seite lädt nicht hier"));
      notice.appendChild(el("p", "br-notice-text", "Die Seite hat nicht rechtzeitig geantwortet, oder sie erlaubt keine Anzeige in einem Fenster (Einbettung blockiert). Offline ist keine externe Seite erreichbar."));
      var a = el("a", "btn btn-primary", "Extern öffnen");
      a.href = url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      notice.appendChild(a);
      v.appendChild(notice);
      saveHistory(url, hostOf(url));
    }

    function pageError(v, h, text) {
      var box = el("div", "empty");
      box.innerHTML = Icons.svg("warning", "empty-ico");
      box.appendChild(el("p", "empty-title", h));
      box.appendChild(el("p", "empty-hint", text));
      v.appendChild(box);
    }

    function pageStart(v, t) {
      var h = el("div", "br-start");
      h.appendChild(el("h2", "br-start-title", "Startseite"));
      h.appendChild(el("p", "br-start-lead", "Diese Seite funktioniert offline. Lesezeichen und Verlauf bleiben in diesem Browser gespeichert."));
      var grid = el("div", "br-tiles");
      function tile(label, url, icon) {
        var b = el("button", "br-tile");
        b.type = "button";
        b.setAttribute("aria-label", label);
        b.innerHTML = Icons.svg(icon, "br-tile-ico");
        b.appendChild(el("span", "br-tile-label", label));
        b.addEventListener("click", function () {
          go(t, url);
        });
        grid.appendChild(b);
      }
      tile("Info", "lgos://info", "info");
      tile("Verlauf", "lgos://verlauf", "eye");
      tile("Lesezeichen", "lgos://lesezeichen", "bookmark");
      tile("MDN Web Docs", "https://developer.mozilla.org/", "globe");
      tile("example.com", "https://example.com/", "globe");
      h.appendChild(grid);
      var bm = State.get("bookmarks") || [];
      if (bm.length) {
        h.appendChild(el("h3", "br-sub", "Lesezeichen"));
        var ul = el("ul", "br-links");
        bm.slice(0, 8).forEach(function (b) {
          var li = el("li");
          var a = el("button", "br-link", b.title || b.url);
          a.type = "button";
          a.addEventListener("click", function () {
            go(t, b.url);
          });
          li.appendChild(a);
          li.appendChild(el("span", "br-link-url", b.url));
          ul.appendChild(li);
        });
        h.appendChild(ul);
      }
      v.appendChild(h);
    }

    function pageInfo(v) {
      var h = el("div", "br-info");
      h.appendChild(el("h2", "br-start-title", "Info"));
      h.appendChild(el("p", "br-start-lead", "Dieser Browser ist Teil von Liquid Glass OS. Interne Seiten (lgos://) funktionieren ohne Netzwerk."));
      h.appendChild(el("p", "br-start-lead", "Externe Seiten laden nur bei bestehender Verbindung. Manche Seiten erlauben keine Anzeige in Fenstern; dann erscheint ein Hinweis mit „Extern öffnen“."));
      v.appendChild(h);
    }

    function pageHistory(v, t) {
      var h = el("div", "br-list-page");
      var head = el("div", "br-list-head");
      head.appendChild(el("h2", "br-start-title", "Verlauf"));
      var clear = el("button", "btn btn-sm", "Verlauf leeren");
      clear.type = "button";
      clear.addEventListener("click", function () {
        Menus.confirm({ title: "Verlauf leeren?", text: "Der gesamte Browser-Verlauf wird gelöscht.", ok: "Leeren", danger: true }).then(function (yes) {
          if (!yes) return;
          State.set("history", []);
          clearView(t);
          renderInternal(t, "lgos://verlauf");
        });
      });
      head.appendChild(clear);
      h.appendChild(head);
      var list = State.get("history") || [];
      if (!list.length) {
        pageError(h, "Noch kein Verlauf", "Besuchte Seiten erscheinen hier.");
      } else {
        var ul = el("ul", "br-links");
        list.slice(0, 100).forEach(function (e) {
          var li = el("li");
          var a = el("button", "br-link", e.title || e.url);
          a.type = "button";
          a.addEventListener("click", function () {
            go(t, e.url);
          });
          li.appendChild(a);
          li.appendChild(el("span", "br-link-url num", new Date(e.time).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) + " · " + e.url));
          ul.appendChild(li);
        });
        h.appendChild(ul);
      }
      v.appendChild(h);
    }

    function pageBookmarks(v, t) {
      var h = el("div", "br-list-page");
      h.appendChild(el("h2", "br-start-title", "Lesezeichen"));
      var list = State.get("bookmarks") || [];
      if (!list.length) {
        pageError(h, "Keine Lesezeichen", "Mit dem Stern in der Adressleiste speicherst du die aktuelle Seite.");
      } else {
        var ul = el("ul", "br-links");
        list.forEach(function (b, i) {
          var li = el("li");
          var a = el("button", "br-link", b.title || b.url);
          a.type = "button";
          a.addEventListener("click", function () {
            go(t, b.url);
          });
          li.appendChild(a);
          li.appendChild(el("span", "br-link-url", b.url));
          var rm = el("button", "btn btn-sm", "Entfernen");
          rm.type = "button";
          rm.setAttribute("aria-label", "Lesezeichen entfernen: " + (b.title || b.url));
          rm.addEventListener("click", function () {
            var next = (State.get("bookmarks") || []).filter(function (_, j) {
              return j !== i;
            });
            State.set("bookmarks", next);
            clearView(t);
            renderInternal(t, "lgos://lesezeichen");
          });
          li.appendChild(rm);
          ul.appendChild(li);
        });
        h.appendChild(ul);
      }
      v.appendChild(h);
    }

    /* Ereignisse */
    addr.addEventListener("keydown", function (e) {
      e.stopPropagation();
      if (e.key === "Enter") {
        e.preventDefault();
        var url = resolveInput(addr.value);
        if (!url) {
          statusBar.textContent = "Keine gültige Adresse: „" + addr.value.trim() + "“. Gib eine Web-Adresse wie example.com ein.";
          return;
        }
        go(active, url);
        addr.blur();
      } else if (e.key === "Escape") {
        e.preventDefault();
        syncToolbar();
        addr.blur();
      }
    });
    addr.addEventListener("focus", function () {
      addr.select();
    });
    bBack.addEventListener("click", back);
    bFwd.addEventListener("click", fwd);
    bReload.addEventListener("click", function () {
      if (active && active.url) navigate(active, active.url);
    });
    bStar.addEventListener("click", toggleBookmark);
    bNewTab.addEventListener("click", function () {
      newTab("lgos://start");
      addr.focus();
    });
    root.addEventListener("keydown", function (e) {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.key === "t" || e.key === "T") {
        e.preventDefault();
        newTab("lgos://start");
        addr.focus();
      } else if (e.key === "w" || e.key === "W") {
        e.preventDefault();
        if (active) closeTab(active);
      } else if (e.key === "l" || e.key === "L") {
        e.preventDefault();
        addr.focus();
      }
    });

    ctx.onDispose(function () {
      tabs.forEach(function (t) {
        clearTimeout(t.timer);
      });
    });

    newTab("lgos://start");
  }

  WM.register("browser", { title: "Browser", w: 980, h: 640, single: false, open: open });
  window.BrowserApp = { resolveInput: resolveInput };
})();
