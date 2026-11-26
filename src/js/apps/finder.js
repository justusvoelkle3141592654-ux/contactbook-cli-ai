/* apps/finder.js — Dateimanager: Sidebar, Breadcrumb, Mehrfachauswahl, Inline-Umbenennung, Vorschau, Tastatur. */
(function () {
  "use strict";

  var FAVS = [
    { name: "Dokumente", path: "/Documents", icon: "file" },
    { name: "Bilder", path: "/Pictures", icon: "image" },
    { name: "Musik", path: "/Music", icon: "music" },
    { name: "Downloads", path: "/Downloads", icon: "download" },
    { name: "System", path: "/System", icon: "cpu" }
  ];

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  function fmtSize(n) {
    if (n < 1024) return n + " B";
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + " KB";
    return (n / 1024 / 1024).toFixed(1) + " MB";
  }

  function kindOf(node) {
    if (node.type === "dir") return "Ordner";
    if (VFS.isImage(node)) return "Bild";
    if (node.mime === "text/markdown") return "Markdown";
    return "Text";
  }

  function open(ctx, opts) {
    opts = opts || {};
    var body = ctx.body;
    var cwd = VFS.normalize(opts.path || VFS.HOME, "/");
    var history = [];
    var selected = [];      // Pfade
    var anchor = null;      // Pfad für Shift-Auswahl
    var renaming = null;    // Pfad während Inline-Umbenennung
    var suppressBlur = false;

    if (!VFS.stat(cwd) || VFS.stat(cwd).type !== "dir") cwd = VFS.HOME;

    var root = el("div", "finder");
    root.tabIndex = -1;

    /* Toolbar */
    var tb = el("div", "finder-bar");
    var back = el("button", "btn-icon", null);
    back.type = "button";
    back.setAttribute("aria-label", "Zurück");
    back.innerHTML = Icons.svg("back");
    var crumbs = el("nav", "crumbs");
    crumbs.setAttribute("aria-label", "Pfad");
    var acts = el("div", "finder-acts");
    var bNew = mkBtn("folder", "Neuer Ordner", newFolder);
    var bFile = mkBtn("plus", "Neue Datei", newFile);
    var bDel = mkBtn("trash", "Löschen", deleteSelected);
    var bRen = mkBtn("edit", "Umbenennen", function () {
      if (selected.length === 1) startRename(selected[0]);
    });
    acts.appendChild(bNew);
    acts.appendChild(bFile);
    acts.appendChild(bRen);
    acts.appendChild(bDel);
    tb.appendChild(back);
    tb.appendChild(crumbs);
    tb.appendChild(acts);
    root.appendChild(tb);

    /* Hauptbereich */
    var main = el("div", "finder-main");
    var side = el("aside", "finder-side");
    side.setAttribute("aria-label", "Favoriten");
    side.appendChild(el("div", "side-title", "Favoriten"));
    var sideList = el("ul", "side-list");
    FAVS.forEach(function (f) {
      var li = el("li");
      var b = el("button", "side-item");
      b.type = "button";
      b.dataset.path = f.path;
      b.innerHTML = Icons.svg(f.icon, "side-ico");
      b.appendChild(el("span", "side-label", f.name));
      b.addEventListener("click", function () {
        go(f.path);
      });
      li.appendChild(b);
      sideList.appendChild(li);
    });
    side.appendChild(sideList);
    main.appendChild(side);

    var listWrap = el("div", "finder-list-wrap");
    var head = el("div", "list-head");
    head.setAttribute("aria-hidden", "true");
    ["Name", "Art", "Größe", "Geändert"].forEach(function (t, i) {
      head.appendChild(el("span", "lh lh-" + i, t));
    });
    listWrap.appendChild(head);
    var list = el("div", "finder-list");
    list.setAttribute("role", "listbox");
    list.setAttribute("aria-multiselectable", "true");
    list.setAttribute("aria-label", "Dateien");
    list.tabIndex = 0;
    listWrap.appendChild(list);
    main.appendChild(listWrap);

    var prev = el("aside", "finder-preview");
    prev.setAttribute("aria-label", "Vorschau");
    main.appendChild(prev);
    root.appendChild(main);

    var status = el("div", "finder-status");
    status.setAttribute("role", "status");
    root.appendChild(status);
    body.appendChild(root);

    function mkBtn(icon, label, fn) {
      var b = el("button", "btn-icon");
      b.type = "button";
      b.title = label;
      b.setAttribute("aria-label", label);
      b.innerHTML = Icons.svg(icon);
      b.addEventListener("click", fn);
      return b;
    }

    /* Navigation */
    function go(path, push) {
      if (push !== false && cwd !== path) history.push(cwd);
      cwd = path;
      selected = [];
      anchor = null;
      renaming = null;
      render();
    }
    back.addEventListener("click", function () {
      if (!history.length) return;
      cwd = history.pop();
      selected = [];
      render();
    });

    function renderCrumbs() {
      crumbs.innerHTML = "";
      var parts = cwd.split("/").filter(Boolean);
      var acc = "";
      var rootBtn = el("button", "crumb", "/");
      rootBtn.type = "button";
      rootBtn.addEventListener("click", function () {
        go("/");
      });
      crumbs.appendChild(rootBtn);
      parts.forEach(function (p) {
        acc += "/" + p;
        var target = acc;
        crumbs.appendChild(el("span", "crumb-sep", "›"));
        var b = el("button", "crumb", p);
        b.type = "button";
        b.addEventListener("click", function () {
          go(target);
        });
        crumbs.appendChild(b);
      });
      var last = crumbs.lastElementChild;
      if (last) last.setAttribute("aria-current", "page");
    }

    /* Liste */
    function rowPath(row) {
      return row.dataset.path;
    }

    function render() {
      renderCrumbs();
      sideList.querySelectorAll(".side-item").forEach(function (b) {
        b.classList.toggle("is-active", b.dataset.path === cwd);
        b.setAttribute("aria-current", b.dataset.path === cwd ? "true" : "false");
      });
      back.disabled = !history.length;
      list.innerHTML = "";
      var items;
      try {
        items = VFS.ls(cwd);
      } catch (e) {
        Kernel.report(e, "finder.ls");
        items = [];
      }
      if (!items.length) {
        var empty = el("div", "empty");
        empty.innerHTML = Icons.svg("folder", "empty-ico");
        empty.appendChild(el("p", "empty-title", "Dieser Ordner ist leer"));
        empty.appendChild(el("p", "empty-hint", "Lege mit „Neuer Ordner“ oder „Neue Datei“ etwas an."));
        list.appendChild(empty);
      }
      items.forEach(function (node) {
        var p = (cwd === "/" ? "" : cwd) + "/" + node.name;
        var row = el("div", "frow" + (selected.indexOf(p) >= 0 ? " is-sel" : ""));
        row.setAttribute("role", "option");
        row.setAttribute("aria-selected", selected.indexOf(p) >= 0 ? "true" : "false");
        row.dataset.path = p;
        row.tabIndex = -1;
        var ic = el("span", "frow-ic");
        ic.innerHTML = Icons.svg(node.type === "dir" ? "folder" : VFS.isImage(node) ? "image" : "file");
        row.appendChild(ic);
        if (renaming === p) {
          row.appendChild(renameInput(node));
        } else {
          row.appendChild(el("span", "frow-name", node.name));
        }
        row.appendChild(el("span", "frow-kind", kindOf(node)));
        row.appendChild(el("span", "frow-size num", node.type === "dir" ? "–" : fmtSize((node.content || "").length)));
        row.appendChild(el("span", "frow-date num", new Date(node.mtime).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" })));
        list.appendChild(row);
      });
      status.textContent = items.length + (items.length === 1 ? " Element" : " Elemente") + (selected.length ? " · " + selected.length + " ausgewählt" : "");
      renderPreview();
    }

    function renameInput(node) {
      var inp = el("input", "field field-inline");
      inp.type = "text";
      inp.value = node.name;
      inp.maxLength = 255;
      inp.setAttribute("aria-label", "Neuer Name");
      inp.addEventListener("click", function (e) {
        e.stopPropagation();
      });
      inp.addEventListener("keydown", function (e) {
        e.stopPropagation();
        if (e.key === "Enter") {
          e.preventDefault();
          commitRename(inp.value);
        } else if (e.key === "Escape") {
          e.preventDefault();
          renaming = null;
          render();
          list.focus();
        }
      });
      inp.addEventListener("blur", function () {
        if (!suppressBlur && renaming) commitRename(inp.value);
      });
      return inp;
    }

    function startRename(p) {
      renaming = p;
      render();
      // Fokus sofort setzen (nicht per Timeout), damit Tasten direkt im Feld landen
      var inp = list.querySelector(".field-inline");
      if (inp) {
        inp.focus();
        var node = VFS.stat(p);
        var dot = node ? node.name.lastIndexOf(".") : -1;
        inp.setSelectionRange(0, dot > 0 && node.type !== "dir" ? dot : inp.value.length);
      }
    }

    function commitRename(value) {
      var p = renaming;
      renaming = null;
      if (!p) return;
      var v = String(value || "").trim();
      var old = VFS.basename(p);
      if (!v || v === old) {
        render();
        return;
      }
      try {
        VFS.rename(p, v, "/");
        selected = [VFS.dirname(p) === "/" ? "/" + v : VFS.dirname(p) + "/" + v];
        ctx.notify("Umbenannt", old + " → " + v);
      } catch (e) {
        Kernel.report(e, "finder.rename");
        Menus.alert({ title: "Umbenennen nicht möglich", text: e.code === "EEXIST" ? "Dieser Name ist im Ordner schon vergeben." : "Ungültiger Name." });
      }
      render();
      list.focus();
    }

    function renderPreview() {
      prev.innerHTML = "";
      if (selected.length !== 1) {
        var msg = selected.length > 1 ? selected.length + " Elemente ausgewählt" : "Wähle eine Datei für die Vorschau";
        prev.appendChild(el("p", "prev-hint", msg));
        return;
      }
      var p = selected[0];
      var node = VFS.stat(p);
      if (!node) {
        selected = [];
        prev.appendChild(el("p", "prev-hint", "Wähle eine Datei für die Vorschau"));
        return;
      }
      prev.appendChild(el("div", "prev-name", node.name));
      prev.appendChild(el("div", "prev-meta", kindOf(node) + (node.type === "file" ? " · " + fmtSize((node.content || "").length) : "") + " · " + node.mime));
      if (node.type === "dir") {
        prev.appendChild(el("p", "prev-hint", VFS.ls(p).length + " Elemente"));
      } else if (VFS.isImage(node)) {
        var img = document.createElement("img");
        img.className = "prev-img";
        img.alt = "Vorschau von " + node.name;
        img.src = node.content;
        prev.appendChild(img);
      } else if (VFS.isText(node)) {
        var pre = el("pre", "prev-text", node.content.length > 20000 ? node.content.slice(0, 20000) + "\n…" : node.content);
        pre.tabIndex = 0;
        prev.appendChild(pre);
      } else {
        prev.appendChild(el("p", "prev-hint", "Keine Vorschau für diesen Dateityp."));
      }
    }

    /* Auswahl */
    function select(p, mode) {
      if (mode === "toggle") {
        var i = selected.indexOf(p);
        if (i >= 0) selected.splice(i, 1);
        else selected.push(p);
        anchor = p;
      } else if (mode === "range" && anchor) {
        var paths = rowPaths();
        var a = paths.indexOf(anchor), b = paths.indexOf(p);
        if (a >= 0 && b >= 0) {
          var lo = Math.min(a, b), hi = Math.max(a, b);
          selected = paths.slice(lo, hi + 1);
        } else {
          selected = [p];
        }
      } else {
        selected = [p];
        anchor = p;
      }
      updateSelectionDom();
    }

    function rowPaths() {
      return Array.prototype.map.call(list.querySelectorAll(".frow"), rowPath);
    }

    function updateSelectionDom() {
      list.querySelectorAll(".frow").forEach(function (r) {
        var on = selected.indexOf(rowPath(r)) >= 0;
        r.classList.toggle("is-sel", on);
        r.setAttribute("aria-selected", on ? "true" : "false");
      });
      status.textContent = (rowPaths().length) + " Elemente" + (selected.length ? " · " + selected.length + " ausgewählt" : "");
      renderPreview();
    }

    list.addEventListener("click", function (e) {
      var row = e.target.closest(".frow");
      if (!row || renaming) return;
      var mode = e.shiftKey ? "range" : (e.ctrlKey || e.metaKey) ? "toggle" : "single";
      select(rowPath(row), mode);
      list.focus();
    });
    list.addEventListener("dblclick", function (e) {
      var row = e.target.closest(".frow");
      if (!row || renaming) return;
      openPath(rowPath(row));
    });
    list.addEventListener("contextmenu", function (e) {
      var row = e.target.closest(".frow");
      if (!row) return;
      e.preventDefault();
      if (selected.indexOf(rowPath(row)) < 0) select(rowPath(row), "single");
      Menus.context(e.clientX, e.clientY, [
        { label: "Öffnen", icon: "eye", action: function () { openPath(rowPath(row)); } },
        { label: "Umbenennen", icon: "edit", disabled: selected.length !== 1, action: function () { startRename(rowPath(row)); } },
        { sep: true },
        { label: "Löschen…", icon: "trash", danger: true, action: deleteSelected }
      ], { label: "Datei" });
    });

    function openPath(p) {
      var node = VFS.stat(p);
      if (!node) return;
      if (node.type === "dir") {
        go(p);
        return;
      }
      select(p, "single");
      if (/\.md$/i.test(node.name) && VFS.dirname(p).indexOf(VFS.HOME + "/Notizen") === 0) {
        WM.open("notes", { file: p });
      }
    }

    function newFolder() {
      Menus.prompt({ title: "Neuer Ordner", value: "Neuer Ordner", ok: "Anlegen", validate: function (v) {
        return VFS.exists(v, cwd) ? "Dieser Name ist schon vergeben." : null;
      } }).then(function (name) {
        if (!name) return;
        try {
          var node = VFS.mkdir(name, cwd);
          selected = [(cwd === "/" ? "" : cwd) + "/" + node.name];
          render();
          startRename(selected[0]);
        } catch (e) {
          Kernel.report(e, "finder.mkdir");
          Menus.alert({ title: "Fehler", text: "Der Ordner konnte nicht angelegt werden." });
        }
      });
    }

    function newFile() {
      Menus.prompt({ title: "Neue Datei", value: "Neue Datei.txt", ok: "Anlegen", validate: function (v) {
        return VFS.exists(v, cwd) ? "Dieser Name ist schon vergeben." : null;
      } }).then(function (name) {
        if (!name) return;
        try {
          VFS.write(name, "", { cwd: cwd });
          var p = (cwd === "/" ? "" : cwd) + "/" + VFS.normalize(name, cwd).split("/").pop();
          selected = [p];
          render();
        } catch (e) {
          Kernel.report(e, "finder.write");
          Menus.alert({ title: "Fehler", text: "Die Datei konnte nicht angelegt werden." });
        }
      });
    }

    function deleteSelected() {
      if (!selected.length) return;
      var names = selected.map(VFS.basename).join(", ");
      Menus.confirm({
        title: selected.length === 1 ? "Löschen?" : selected.length + " Elemente löschen?",
        text: "„" + names + "“ wird endgültig entfernt. Das lässt sich nicht rückgängig machen.",
        ok: "Löschen",
        danger: true
      }).then(function (yes) {
        if (!yes) return;
        var failed = 0;
        selected.forEach(function (p) {
          try {
            VFS.remove(p, "/", { recursive: true });
          } catch (e) {
            failed++;
            Kernel.report(e, "finder.remove");
          }
        });
        selected = [];
        render();
        ctx.notify("Gelöscht", (names.length > 60 ? names.slice(0, 60) + "…" : names) + (failed ? " (" + failed + " fehlgeschlagen)" : ""));
      });
    }

    /* Tastatur */
    list.addEventListener("keydown", function (e) {
      if (renaming) return;
      var paths = rowPaths();
      var cur = selected.length ? selected[selected.length - 1] : null;
      var i = cur ? paths.indexOf(cur) : -1;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (!paths.length) return;
        var n = e.key === "ArrowDown" ? Math.min(paths.length - 1, i + 1) : Math.max(0, i < 0 ? 0 : i - 1);
        if (i < 0) n = 0;
        select(paths[n], e.shiftKey ? "range" : "single");
        scrollRow(paths[n]);
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (cur) openPath(cur);
      } else if (e.key === "Delete" || (e.key === "Backspace" && e.metaKey)) {
        e.preventDefault();
        deleteSelected();
      } else if (e.key === "F2") {
        e.preventDefault();
        if (selected.length === 1) startRename(selected[0]);
      } else if (e.key === "Backspace") {
        e.preventDefault();
        if (cwd !== "/") go(VFS.dirname(cwd));
      } else if ((e.ctrlKey || e.metaKey) && (e.key === "a" || e.key === "A")) {
        e.preventDefault();
        selected = paths.slice();
        updateSelectionDom();
      } else if (e.key === "Escape") {
        selected = [];
        updateSelectionDom();
      }
    });

    function scrollRow(p) {
      var r = list.querySelector('.frow[data-path="' + cssEsc(p) + '"]');
      if (r && r.scrollIntoView) r.scrollIntoView({ block: "nearest" });
    }
    function cssEsc(s) {
      return String(s).replace(/["\\]/g, "\\$&");
    }

    /* Live-Aktualisierung bei VFS-Änderungen (z. B. aus Terminal) */
    var unsub = State.subscribe(function (path) {
      if (path === "vfs" && !renaming) render();
    });
    ctx.onDispose(unsub);

    render();
    if (opts.select) {
      var sp = (cwd === "/" ? "" : cwd) + "/" + opts.select;
      if (VFS.stat(sp)) select(sp, "single");
    }
    list.focus();
  }

  WM.register("finder", { title: "Dateien", w: 900, h: 560, single: false, open: open });
  window.FinderApp = { open: open };
})();
