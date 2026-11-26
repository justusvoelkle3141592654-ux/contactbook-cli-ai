/* apps/notes.js — Notizen: Liste + Editor, Autosave (400 ms) ins VFS /Documents/Notizen, Markdown-Vorschau, Suche. */
(function () {
  "use strict";

  var DIR = VFS.HOME + "/Notizen";
  var SAVE_MS = 400;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  function ensureDir() {
    if (!VFS.stat(DIR)) {
      try {
        VFS.mkdir(DIR, "/");
      } catch (e) {
        // Elternordner fehlt (z. B. nach Umbau) — Notizen sind dann nicht speicherbar
        Kernel.report(e, "notes.ensureDir");
      }
    }
  }

  function titleOf(content, fallback) {
    var lines = String(content || "").split("\n");
    for (var i = 0; i < lines.length; i++) {
      var t = lines[i].replace(/^#+\s*/, "").trim();
      if (t) return t.length > 60 ? t.slice(0, 60) + "…" : t;
    }
    return fallback;
  }

  function uniqueName(base) {
    var name = base + ".md", n = 2;
    while (VFS.exists(DIR + "/" + name)) {
      name = base + " " + n + ".md";
      n++;
    }
    return name;
  }

  function listNotes() {
    ensureDir();
    try {
      return VFS.ls(DIR).filter(function (n) {
        return n.type === "file" && VFS.isText(n);
      });
    } catch (e) {
      return [];
    }
  }

  /* Minimaler Markdown-Renderer. Erzeugt DOM-Knoten über textContent — kein innerHTML mit Nutzerdaten. */
  function renderMarkdown(src, host) {
    host.innerHTML = "";
    var lines = String(src || "").split("\n");
    var ul = null, para = null;
    function flush() {
      ul = null;
      para = null;
    }
    lines.forEach(function (line) {
      var m;
      if (!line.trim()) {
        flush();
        return;
      }
      if ((m = /^(#{1,3})\s+(.*)$/.exec(line))) {
        flush();
        var h = el("h" + (m[1].length + 1), null);
        inline(m[2], h);
        host.appendChild(h);
        return;
      }
      if ((m = /^\s*[-*]\s+(.*)$/.exec(line))) {
        if (!ul) {
          ul = el("ul", "md-list");
          host.appendChild(ul);
          para = null;
        }
        var li = el("li");
        inline(m[1], li);
        ul.appendChild(li);
        return;
      }
      if ((m = /^>\s?(.*)$/.exec(line))) {
        flush();
        var q = el("blockquote");
        inline(m[1], q);
        host.appendChild(q);
        return;
      }
      if (!para) {
        ul = null;
        para = el("p");
        host.appendChild(para);
      } else {
        para.appendChild(document.createTextNode(" "));
      }
      inline(line, para);
    });
  }

  function inline(text, parent) {
    var re = /(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|`[^`]+`)/g;
    var last = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > last) parent.appendChild(document.createTextNode(text.slice(last, m.index)));
      var tok = m[0];
      var node;
      if (tok.indexOf("**") === 0) {
        node = el("strong", null, tok.slice(2, -2));
      } else if (tok.charAt(0) === "`") {
        node = el("code", null, tok.slice(1, -1));
      } else {
        node = el("em", null, tok.slice(1, -1));
      }
      parent.appendChild(node);
      last = m.index + tok.length;
    }
    if (last < text.length) parent.appendChild(document.createTextNode(text.slice(last)));
  }

  function open(ctx, opts) {
    opts = opts || {};
    ensureDir();
    var root = el("div", "notes");
    var side = el("aside", "notes-side");
    var search = document.createElement("input");
    search.type = "search";
    search.className = "field notes-search";
    search.placeholder = "In Notizen suchen";
    search.setAttribute("aria-label", "In Notizen suchen");
    side.appendChild(search);
    var list = el("ul", "notes-list");
    list.setAttribute("role", "listbox");
    list.setAttribute("aria-label", "Notizen");
    list.tabIndex = 0;
    side.appendChild(list);

    var main = el("section", "notes-main");
    var tb = el("div", "notes-bar");
    var bNew = iconBtn("plus", "Neue Notiz (Strg+N)", newNote);
    var bDup = iconBtn("copy", "Duplizieren", duplicate);
    var bDel = iconBtn("trash", "Löschen", removeNote);
    var bPrev = iconBtn("eye", "Vorschau umschalten", togglePreview);
    bPrev.setAttribute("aria-pressed", "false");
    var status = el("span", "notes-status num", "");
    status.setAttribute("role", "status");
    tb.appendChild(bNew);
    tb.appendChild(bDup);
    tb.appendChild(bDel);
    tb.appendChild(bPrev);
    tb.appendChild(status);
    main.appendChild(tb);

    var ta = document.createElement("textarea");
    ta.className = "notes-editor";
    ta.setAttribute("aria-label", "Notiztext");
    ta.spellcheck = false;
    var view = el("article", "notes-view");
    view.hidden = true;
    view.tabIndex = 0;
    main.appendChild(ta);
    main.appendChild(view);

    var foot = el("div", "notes-foot num");
    main.appendChild(foot);
    root.appendChild(side);
    root.appendChild(main);
    ctx.body.appendChild(root);

    function iconBtn(icon, label, fn) {
      var b = el("button", "btn-icon");
      b.type = "button";
      b.title = label;
      b.setAttribute("aria-label", label);
      b.innerHTML = Icons.svg(icon);
      b.addEventListener("click", fn);
      return b;
    }

    var current = null;   // Dateiname
    var previewOn = false;
    var dirty = false;
    var saveTimer = null;
    var savedAt = 0;

    function currentPath() {
      return current ? DIR + "/" + current : null;
    }

    function setStatus(t) {
      status.textContent = t;
    }

    function flushSave() {
      if (saveTimer) {
        clearTimeout(saveTimer);
        saveTimer = null;
      }
      if (!dirty || !current) return;
      try {
        VFS.write(currentPath(), ta.value, { mime: "text/markdown" });
        dirty = false;
        savedAt = Date.now();
        setStatus("Gespeichert");
      } catch (e) {
        Kernel.report(e, "notes.save");
        setStatus("Nicht gespeichert");
      }
    }

    function scheduleSave() {
      dirty = true;
      setStatus("Speichert …");
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = setTimeout(flushSave, SAVE_MS);
    }

    function updateFoot() {
      var t = ta.value;
      var words = t.trim() ? t.trim().split(/\s+/).length : 0;
      foot.textContent = words + (words === 1 ? " Wort" : " Wörter") + " · " + t.length + " Zeichen";
    }

    function renderList() {
      var q = search.value.trim().toLowerCase();
      var notes = listNotes().sort(function (a, b) {
        return b.mtime - a.mtime;
      });
      list.innerHTML = "";
      var shown = 0;
      notes.forEach(function (n) {
        var content = n.content || "";
        var title = titleOf(content, n.name.replace(/\.md$/i, ""));
        if (q && title.toLowerCase().indexOf(q) < 0 && content.toLowerCase().indexOf(q) < 0) return;
        shown++;
        var li = el("li", "note-row" + (n.name === current ? " is-sel" : ""));
        li.setAttribute("role", "option");
        li.setAttribute("aria-selected", n.name === current ? "true" : "false");
        li.tabIndex = -1;
        li.dataset.name = n.name;
        li.appendChild(el("div", "note-title", title));
        var snip = content.replace(/[#*`>-]/g, "").replace(/\s+/g, " ").trim().slice(0, 80);
        li.appendChild(el("div", "note-snip", snip || "Leere Notiz"));
        li.appendChild(el("div", "note-date num", new Date(n.mtime).toLocaleDateString("de-DE", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })));
        li.addEventListener("click", function () {
          select(n.name);
        });
        list.appendChild(li);
      });
      if (!shown) {
        var empty = el("div", "empty");
        empty.innerHTML = Icons.svg("notes", "empty-ico");
        empty.appendChild(el("p", "empty-title", q ? "Keine Treffer" : "Noch keine Notizen"));
        empty.appendChild(el("p", "empty-hint", q ? "Anderen Suchbegriff probieren." : "Mit „+“ oder Strg+N legst du eine neue Notiz an."));
        list.appendChild(empty);
      }
    }

    function select(name) {
      if (current === name) return;
      flushSave();
      current = name;
      var node = VFS.stat(DIR + "/" + name);
      if (!node) {
        current = null;
        ta.value = "";
        renderList();
        return;
      }
      ta.value = node.content || "";
      ta.disabled = false;
      setStatus("Bereit");
      updateFoot();
      renderView();
      renderList();
      ta.focus();
    }

    function renderView() {
      if (previewOn) renderMarkdown(ta.value, view);
    }

    function togglePreview() {
      previewOn = !previewOn;
      bPrev.setAttribute("aria-pressed", previewOn ? "true" : "false");
      ta.hidden = previewOn;
      view.hidden = !previewOn;
      if (previewOn) {
        renderView();
        view.focus();
      } else {
        ta.focus();
      }
    }

    function newNote() {
      flushSave();
      var name = uniqueName("Neue Notiz");
      try {
        VFS.write(DIR + "/" + name, "# Neue Notiz\n\n", { mime: "text/markdown" });
      } catch (e) {
        Kernel.report(e, "notes.new");
        Menus.alert({ title: "Fehler", text: "Die Notiz konnte nicht angelegt werden." });
        return;
      }
      search.value = "";
      current = null;
      select(name);
      ta.setSelectionRange(ta.value.length, ta.value.length);
    }

    function duplicate() {
      if (!current) return;
      flushSave();
      var base = current.replace(/\.md$/i, "") + " Kopie";
      var name = uniqueName(base);
      try {
        VFS.write(DIR + "/" + name, ta.value, { mime: "text/markdown" });
        select(name);
        ctx.notify("Notiz dupliziert", name.replace(/\.md$/i, ""));
      } catch (e) {
        Kernel.report(e, "notes.dup");
      }
    }

    function removeNote() {
      if (!current) return;
      var name = current;
      Menus.confirm({
        title: "Notiz löschen?",
        text: "„" + titleOf(ta.value, name) + "“ wird endgültig entfernt.",
        ok: "Löschen",
        danger: true
      }).then(function (yes) {
        if (!yes) return;
        if (saveTimer) clearTimeout(saveTimer);
        dirty = false;
        try {
          VFS.remove(DIR + "/" + name, "/");
        } catch (e) {
          Kernel.report(e, "notes.remove");
        }
        current = null;
        ta.value = "";
        ta.disabled = true;
        setStatus("");
        updateFoot();
        var rest = listNotes().sort(function (a, b) {
          return b.mtime - a.mtime;
        });
        renderList();
        if (rest.length) select(rest[0].name);
        ctx.notify("Notiz gelöscht", name.replace(/\.md$/i, ""));
      });
    }

    ta.addEventListener("input", function () {
      if (!current) return;
      scheduleSave();
      updateFoot();
      renderList();
    });
    ta.addEventListener("keydown", function (e) {
      if (e.key === "Tab") {
        e.preventDefault();
        var s = ta.selectionStart, en = ta.selectionEnd;
        ta.value = ta.value.slice(0, s) + "  " + ta.value.slice(en);
        ta.setSelectionRange(s + 2, s + 2);
        ta.dispatchEvent(new Event("input"));
      }
    });
    root.addEventListener("keydown", function (e) {
      if ((e.ctrlKey || e.metaKey) && (e.key === "n" || e.key === "N")) {
        e.preventDefault();
        newNote();
      }
    });
    search.addEventListener("input", renderList);
    list.addEventListener("keydown", function (e) {
      var rows = Array.prototype.slice.call(list.querySelectorAll(".note-row"));
      var i = rows.indexOf(document.activeElement);
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (!rows.length) return;
        var n = e.key === "ArrowDown" ? Math.min(rows.length - 1, i + 1) : Math.max(0, i - 1);
        rows[n].focus();
        select(rows[n].dataset.name);
      } else if (e.key === "Enter") {
        e.preventDefault();
        ta.focus();
      }
    });

    var unsub = State.subscribe(function (path) {
      if (path !== "vfs") return;
      if (current && !dirty && !VFS.stat(DIR + "/" + current)) {
        current = null;
        ta.value = "";
      }
      renderList();
      if (!dirty && current) {
        var node = VFS.stat(DIR + "/" + current);
        if (node && node.content !== ta.value && document.activeElement !== ta) {
          ta.value = node.content;
          updateFoot();
          renderView();
        }
      }
    });
    ctx.onDispose(unsub);
    ctx.onDispose(flushSave);

    renderList();
    var first = opts.file ? VFS.basename(opts.file) : (listNotes().sort(function (a, b) { return b.mtime - a.mtime; })[0] || {}).name;
    if (first && VFS.stat(DIR + "/" + first)) {
      select(first);
    } else {
      ta.disabled = true;
      ta.value = "";
      updateFoot();
      setStatus("");
    }
    ta.hidden = false;
    view.hidden = true;
    ta.disabled = !current;
  }

  WM.register("notes", { title: "Notizen", w: 820, h: 560, single: false, open: open });
  window.NotesApp = { open: open, renderMarkdown: renderMarkdown, titleOf: titleOf };
})();
