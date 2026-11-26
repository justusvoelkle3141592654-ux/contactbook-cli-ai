/* menus.js — Kontextmenüs (↑↓/Enter/Esc, role=menu) und modale Dialoge mit Fokus-Falle. */
(function () {
  "use strict";

  var active = null; // { el, close, prevFocus }
  var modalStack = 0;

  function layer() {
    return document.getElementById("menu-layer");
  }

  function focusables(root) {
    return Array.prototype.slice.call(root.querySelectorAll("button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])")).filter(function (el) {
      return el.offsetParent !== null || el === document.activeElement;
    });
  }

  function closeMenu() {
    if (!active) return;
    var a = active;
    active = null;
    if (a.el && a.el.parentNode) a.el.parentNode.removeChild(a.el);
    document.removeEventListener("pointerdown", a.outside, true);
    if (a.prevFocus && a.prevFocus.focus && document.contains(a.prevFocus)) {
      try {
        a.prevFocus.focus({ preventScroll: true });
      } catch (e) { /* ignorieren */ }
    }
  }

  /**
   * Öffnet ein Kontextmenü an (x, y).
   * items: [{label, icon?, action?, checked?, disabled?, danger?} | {sep:true}]
   */
  function openContext(x, y, items, opts) {
    closeMenu();
    var host = layer();
    if (!host) return null;
    var prev = document.activeElement;
    var el = document.createElement("div");
    el.className = "ctx glass";
    el.setAttribute("role", "menu");
    el.setAttribute("aria-label", (opts && opts.label) || "Kontextmenü");
    el.tabIndex = -1;

    items.forEach(function (it) {
      if (it.sep) {
        var s = document.createElement("div");
        s.className = "ctx-sep";
        s.setAttribute("role", "separator");
        el.appendChild(s);
        return;
      }
      var b = document.createElement("button");
      b.type = "button";
      b.className = "ctx-item" + (it.danger ? " is-danger" : "");
      b.setAttribute("role", it.checked !== undefined ? "menuitemcheckbox" : "menuitem");
      if (it.checked !== undefined) b.setAttribute("aria-checked", it.checked ? "true" : "false");
      b.disabled = !!it.disabled;
      var mark = document.createElement("span");
      mark.className = "ctx-mark";
      if (it.checked) mark.innerHTML = Icons.svg("check");
      b.appendChild(mark);
      if (it.icon) {
        var ic = document.createElement("span");
        ic.className = "ctx-icon";
        ic.innerHTML = Icons.svg(it.icon);
        b.appendChild(ic);
      }
      var lbl = document.createElement("span");
      lbl.className = "ctx-label";
      lbl.textContent = it.label;
      b.appendChild(lbl);
      if (it.hint) {
        var h = document.createElement("span");
        h.className = "ctx-hint";
        h.textContent = it.hint;
        b.appendChild(h);
      }
      b.addEventListener("click", function (e) {
        e.stopPropagation();
        closeMenu();
        if (it.action) Kernel.safe(it.action, null, "menu:" + it.label);
      });
      el.appendChild(b);
    });

    host.appendChild(el);
    // Position im Viewport halten
    var vw = window.innerWidth, vh = window.innerHeight;
    var r = el.getBoundingClientRect();
    var left = Math.min(x, vw - r.width - 8);
    var top = Math.min(y, vh - r.height - 8);
    el.style.left = Math.max(8, left) + "px";
    el.style.top = Math.max(8, top) + "px";

    function outside(e) {
      if (!el.contains(e.target)) closeMenu();
    }
    document.addEventListener("pointerdown", outside, true);
    active = { el: el, close: closeMenu, prevFocus: prev, outside: outside };

    var first = Array.prototype.find.call(el.querySelectorAll(".ctx-item"), function (b) {
      return !b.disabled;
    });
    if (first) first.focus({ preventScroll: true });
    return { close: closeMenu };
  }

  /** Tastaturnavigation für aktives Kontextmenü. Gibt true zurück, wenn verarbeitet. */
  function handleKey(e) {
    if (!active) return false;
    var el = active.el;
    var items = Array.prototype.filter.call(el.querySelectorAll(".ctx-item"), function (b) {
      return !b.disabled;
    });
    if (e.key === "Escape") {
      e.preventDefault();
      closeMenu();
      return true;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!items.length) return true;
      var i = items.indexOf(document.activeElement);
      var n = e.key === "ArrowDown" ? (i + 1) % items.length : (i <= 0 ? items.length - 1 : i - 1);
      items[n].focus({ preventScroll: true });
      return true;
    }
    if (e.key === "Enter" || e.key === " ") {
      var t = document.activeElement;
      if (t && t.classList && t.classList.contains("ctx-item") && !t.disabled) {
        e.preventDefault();
        t.click();
      }
      return true;
    }
    if (e.key === "Tab") {
      e.preventDefault();
      return true;
    }
    return true;
  }

  /* ---------- Modale Dialoge ---------- */

  function modal(buildFn, opts) {
    var host = document.getElementById("dialog-layer");
    if (!host) return Promise.resolve(null);
    var prev = document.activeElement;
    modalStack++;
    closeMenu();
    return new Promise(function (resolve) {
      var done = false;
      var wrap = document.createElement("div");
      wrap.className = "dialog-scrim";
      var box = document.createElement("div");
      box.className = "dialog glass-strong" + (opts && opts.danger ? " is-danger" : "");
      box.setAttribute("role", "dialog");
      box.setAttribute("aria-modal", "true");
      box.setAttribute("aria-labelledby", "dlg-title");
      var title = document.createElement("h2");
      title.id = "dlg-title";
      title.className = "dialog-title";
      title.textContent = (opts && opts.title) || "";
      box.appendChild(title);
      var body = document.createElement("div");
      body.className = "dialog-body";
      box.appendChild(body);
      var actions = document.createElement("div");
      actions.className = "dialog-actions";
      box.appendChild(actions);
      wrap.appendChild(box);
      host.appendChild(wrap);
      host.hidden = false;

      function finish(val) {
        if (done) return;
        done = true;
        document.removeEventListener("keydown", onKey, true);
        if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
        if (!host.children.length) host.hidden = true;
        modalStack = Math.max(0, modalStack - 1);
        if (prev && prev.focus && document.contains(prev)) {
          try {
            prev.focus({ preventScroll: true });
          } catch (e) { /* ignorieren */ }
        }
        resolve(val);
      }

      function onKey(e) {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          finish(opts && opts.cancelValue !== undefined ? opts.cancelValue : null);
          return;
        }
        if (e.key === "Tab") {
          var f = focusables(box);
          if (!f.length) return;
          var first = f[0], last = f[f.length - 1];
          if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last.focus();
          } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first.focus();
          }
        }
      }
      document.addEventListener("keydown", onKey, true);
      buildFn({ body: body, actions: actions, finish: finish, box: box });
    });
  }

  function button(label, cls, onClick) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "btn " + (cls || "");
    b.textContent = label;
    b.addEventListener("click", onClick);
    return b;
  }

  function confirmDialog(opts) {
    opts = opts || {};
    return modal(function (m) {
      var p = document.createElement("p");
      p.className = "dialog-text";
      p.textContent = opts.text || "";
      m.body.appendChild(p);
      var cancel = button(opts.cancel || "Abbrechen", "", function () {
        m.finish(false);
      });
      var ok = button(opts.ok || "OK", opts.danger ? "btn-danger" : "btn-primary", function () {
        m.finish(true);
      });
      m.actions.appendChild(cancel);
      m.actions.appendChild(ok);
      setTimeout(function () {
        (opts.danger ? cancel : ok).focus();
      }, 0);
    }, { title: opts.title, danger: opts.danger, cancelValue: false }).then(function (v) {
      return v === true;
    });
  }

  function promptDialog(opts) {
    opts = opts || {};
    return modal(function (m) {
      if (opts.text) {
        var p = document.createElement("p");
        p.className = "dialog-text";
        p.textContent = opts.text;
        m.body.appendChild(p);
      }
      var input = document.createElement("input");
      input.type = "text";
      input.className = "field";
      input.value = opts.value || "";
      input.setAttribute("aria-label", opts.title || "Eingabe");
      input.maxLength = 255;
      m.body.appendChild(input);
      var err = document.createElement("p");
      err.className = "dialog-error";
      err.setAttribute("role", "alert");
      m.body.appendChild(err);
      function submit() {
        var v = input.value.trim();
        if (!v) {
          err.textContent = "Bitte einen Namen eingeben.";
          input.focus();
          return;
        }
        if (opts.validate) {
          var msg = opts.validate(v);
          if (msg) {
            err.textContent = msg;
            input.focus();
            return;
          }
        }
        m.finish(v);
      }
      input.addEventListener("keydown", function (e) {
        if (e.key === "Enter") {
          e.preventDefault();
          submit();
        }
      });
      m.actions.appendChild(button("Abbrechen", "", function () {
        m.finish(null);
      }));
      m.actions.appendChild(button(opts.ok || "OK", "btn-primary", submit));
      setTimeout(function () {
        input.focus();
        input.select();
      }, 0);
    }, { title: opts.title, cancelValue: null });
  }

  function alertDialog(opts) {
    opts = opts || {};
    return modal(function (m) {
      var p = document.createElement("p");
      p.className = "dialog-text";
      p.textContent = opts.text || "";
      m.body.appendChild(p);
      var ok = button("OK", "btn-primary", function () {
        m.finish(true);
      });
      m.actions.appendChild(ok);
      setTimeout(function () {
        ok.focus();
      }, 0);
    }, { title: opts.title, cancelValue: true });
  }

  window.Menus = {
    context: openContext,
    close: closeMenu,
    handleKey: handleKey,
    hasMenu: function () {
      return !!active;
    },
    modalOpen: function () {
      return modalStack > 0;
    },
    confirm: confirmDialog,
    prompt: promptDialog,
    alert: alertDialog
  };
})();
