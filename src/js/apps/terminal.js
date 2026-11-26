/* apps/terminal.js — Terminal mit eigenem Parser (kein eval). UNIX-Fehlermeldungen, Verlauf ↑↓, Tab-Vervollständigung. */
(function () {
  "use strict";

  var USER = "gast";
  var HOST = "lgos";
  var APPS = ["finder", "settings", "notes", "calc", "clock", "terminal", "paint", "music", "monitor", "browser"];

  /** Zerlegt eine Zeile in Argumente. Unterstützt "..." und '...'. */
  function parse(line) {
    var out = [], cur = "", q = null, has = false;
    for (var i = 0; i < line.length; i++) {
      var ch = line.charAt(i);
      if (q) {
        if (ch === q) q = null;
        else cur += ch;
      } else if (ch === '"' || ch === "'") {
        q = ch;
        has = true;
      } else if (/\s/.test(ch)) {
        if (has) {
          out.push(cur);
          cur = "";
          has = false;
        }
      } else {
        cur += ch;
        has = true;
      }
    }
    if (has) out.push(cur);
    return out;
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  function errMsg(cmd, path, e) {
    var map = {
      ENOENT: "No such file or directory",
      ENOTDIR: "Not a directory",
      EISDIR: "Is a directory",
      EEXIST: "File exists",
      ENOTEMPTY: "Directory not empty",
      EINVAL: "Invalid argument"
    };
    return cmd + ": " + path + ": " + (map[e.code] || "Input/output error");
  }

  function open(ctx) {
    var root = el("div", "term");
    root.tabIndex = -1;
    var out = el("div", "term-out");
    out.setAttribute("role", "log");
    out.setAttribute("aria-live", "polite");
    var line = el("div", "term-line");
    var prompt = el("span", "term-prompt");
    var input = document.createElement("input");
    input.type = "text";
    input.className = "term-input";
    input.setAttribute("aria-label", "Terminal-Eingabe");
    input.autocomplete = "off";
    input.spellcheck = false;
    line.appendChild(prompt);
    line.appendChild(input);
    root.appendChild(out);
    root.appendChild(line);
    ctx.body.appendChild(root);

    var cwd = VFS.HOME;
    var hist = [];
    var hIdx = -1;
    var draft = "";

    function tilde(p) {
      if (p === VFS.HOME) return "~";
      if (p.indexOf(VFS.HOME + "/") === 0) return "~" + p.slice(VFS.HOME.length);
      return p;
    }
    function renderPrompt() {
      prompt.textContent = USER + "@" + HOST + ":" + tilde(cwd) + " $ ";
    }
    function print(text, cls) {
      var lines = String(text).split("\n");
      lines.forEach(function (t) {
        out.appendChild(el("div", "term-row" + (cls ? " " + cls : ""), t));
      });
      out.scrollTop = out.scrollHeight;
    }
    function printNode(parts) {
      var row = el("div", "term-row");
      parts.forEach(function (p) {
        row.appendChild(el("span", p.cls || "", p.text));
        row.appendChild(document.createTextNode(p.gap === false ? "" : "  "));
      });
      out.appendChild(row);
      out.scrollTop = out.scrollHeight;
    }
    function echo(l) {
      var row = el("div", "term-row term-echo");
      row.appendChild(el("span", "term-echo-p", prompt.textContent));
      row.appendChild(el("span", null, l));
      out.appendChild(row);
    }

    var COMMANDS = {
      help: function () {
        print("Verfügbare Befehle:\n" +
          "  help              diese Hilfe\n" +
          "  ls [pfad]         Inhalt eines Ordners anzeigen\n" +
          "  cd [pfad]         Ordner wechseln (~, .., absolut oder relativ)\n" +
          "  pwd               aktuellen Pfad anzeigen\n" +
          "  cat datei …       Datei ausgeben\n" +
          "  mkdir pfad        Ordner anlegen\n" +
          "  touch datei       Datei anlegen oder Zeitstempel aktualisieren\n" +
          "  rm [-r] pfad      Datei oder Ordner löschen (sofort, ohne Rückfrage)\n" +
          "  clear             Ausgabe leeren\n" +
          "  date              Datum und Uhrzeit\n" +
          "  whoami            Benutzername\n" +
          "  echo text …       Text ausgeben\n" +
          "  open app|pfad    App starten oder Pfad öffnen\n" +
          "  theme dark|light|toggle   Erscheinungsbild wechseln\n" +
          "  neofetch          Systemübersicht\n" +
          "Tab vervollständigt Pfade, ↑ ↓ blättert im Verlauf.");
      },
      ls: function (a) {
        var target = a[0] || cwd;
        try {
          var node = VFS.stat(target, cwd);
          if (!node) throw Object.assign(new Error(), { code: "ENOENT" });
          if (node.type === "file") {
            print(VFS.basename(VFS.normalize(target, cwd)));
            return;
          }
          var items = VFS.ls(target, cwd);
          if (!items.length) return;
          printNode(items.map(function (n) {
            return { text: n.name + (n.type === "dir" ? "/" : ""), cls: n.type === "dir" ? "t-dir" : "t-file", gap: true };
          }));
        } catch (e) {
          print(errMsg("ls", a[0], e), "is-err");
        }
      },
      cd: function (a) {
        var target = a.length ? a[0] : VFS.HOME;
        var p = VFS.normalize(target, cwd);
        var node = VFS.stat(p);
        if (!node) return print(errMsg("cd", target, { code: "ENOENT" }), "is-err");
        if (node.type !== "dir") return print("cd: not a directory: " + target, "is-err");
        cwd = p;
        renderPrompt();
      },
      pwd: function () {
        print(cwd);
      },
      cat: function (a) {
        if (!a.length) return print("cat: Dateiname fehlt", "is-err");
        a.forEach(function (f) {
          try {
            var node = VFS.stat(f, cwd);
            if (!node) throw Object.assign(new Error(), { code: "ENOENT" });
            if (node.type === "dir") throw Object.assign(new Error(), { code: "EISDIR" });
            if (VFS.isImage(node)) return print("cat: " + f + ": Binärdatei (Bild), im Dateimanager ansehen", "is-err");
            print(node.content === "" ? "" : node.content.replace(/\n$/, ""));
          } catch (e) {
            print(errMsg("cat", f, e), "is-err");
          }
        });
      },
      mkdir: function (a) {
        if (!a.length) return print("mkdir: fehlender Operand", "is-err");
        a.forEach(function (f) {
          try {
            VFS.mkdir(f, cwd);
          } catch (e) {
            print(errMsg("mkdir", f, e), "is-err");
          }
        });
      },
      touch: function (a) {
        if (!a.length) return print("touch: fehlender Operand", "is-err");
        a.forEach(function (f) {
          try {
            VFS.touch(f, cwd);
          } catch (e) {
            print(errMsg("touch", f, e), "is-err");
          }
        });
      },
      rm: function (a) {
        var rec = a.some(function (x) {
          return /^-.*r/.test(x);
        });
        var files = a.filter(function (x) {
          return x.charAt(0) !== "-";
        });
        if (!files.length) return print("rm: fehlender Operand", "is-err");
        files.forEach(function (f) {
          try {
            var node = VFS.stat(f, cwd);
            if (node && node.type === "dir" && !rec) {
              throw Object.assign(new Error(), { code: "EISDIR" });
            }
            VFS.remove(f, cwd, { recursive: rec });
          } catch (e) {
            if (e.code === "EISDIR") print("rm: " + f + ": is a directory (verwende -r)", "is-err");
            else if (e.code === "EINVAL") print("rm: " + f + ": Operation not permitted", "is-err");
            else print(errMsg("rm", f, e), "is-err");
          }
        });
      },
      clear: function () {
        out.innerHTML = "";
      },
      date: function () {
        var d = new Date();
        try {
          print(d.toLocaleString("de-DE", { weekday: "long", day: "2-digit", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", timeZoneName: "short" }));
        } catch (e) {
          print(d.toString());
        }
      },
      whoami: function () {
        print(USER);
      },
      echo: function (a) {
        print(a.join(" "));
      },
      open: function (a) {
        if (!a.length) return print("open: fehlendes Ziel", "is-err");
        var t = a[0].toLowerCase();
        if (APPS.indexOf(t) >= 0) {
          WM.open(t);
          return print("Öffne " + t + " …");
        }
        var p = VFS.normalize(a[0], cwd);
        var node = VFS.stat(p);
        if (!node) return print("open: " + a[0] + ": Unbekannte App oder Datei", "is-err");
        if (node.type === "dir") {
          WM.open("finder", { path: p });
        } else if (/\.md$/i.test(node.name) && VFS.dirname(p).indexOf(VFS.HOME + "/Notizen") === 0) {
          WM.open("notes", { file: p });
        } else {
          WM.open("finder", { path: VFS.dirname(p), select: node.name });
        }
        print("Öffne " + a[0] + " …");
      },
      theme: function (a) {
        var v = (a[0] || "").toLowerCase();
        var cur = State.get("ui.theme");
        if (v === "toggle" || v === "") v = cur === "dark" ? "light" : "dark";
        if (v !== "dark" && v !== "light") return print("theme: erwartet dark, light oder toggle", "is-err");
        Shell.setUI("theme", v);
        print("Theme: " + v);
      },
      neofetch: function () {
        var nav = window.navigator || {};
        var mem = nav.deviceMemory ? nav.deviceMemory + " GB" : "unbekannt";
        var rows = [
          ["OS", "Liquid Glass OS " + Kernel.version],
          ["Browser", (nav.userAgent || "unbekannt").slice(0, 70)],
          ["Sprache", nav.language || "unbekannt"],
          ["Kerne", String(nav.hardwareConcurrency || "unbekannt")],
          ["Speicher", mem],
          ["Viewport", window.innerWidth + "×" + window.innerHeight + " @" + (window.devicePixelRatio || 1) + "x"],
          ["Dateien", String(VFS.count())],
          ["Fenster", String(WM.count())],
          ["Hardware", "simuliert"]
        ];
        print("        ▄▄▄▄▄▄\n     ▄▄█▀▀   ▀▀█▄\n    ██   ◯  ◯   ██\n     ▀█▄▄▄▄▄▄█▀", "t-dim");
        rows.forEach(function (r) {
          var row = el("div", "term-row");
          row.appendChild(el("span", "t-key", r[0] + ": "));
          row.appendChild(el("span", r[0] === "Hardware" ? "t-sim" : "", r[1]));
          if (r[0] === "Hardware") row.appendChild(el("span", "badge-sim", "simuliert"));
          out.appendChild(row);
        });
      }
    };

    function run(l) {
      var args = parse(l);
      if (!args.length) return;
      var cmd = args.shift();
      if (Object.prototype.hasOwnProperty.call(COMMANDS, cmd)) {
        Kernel.safe(function () {
          COMMANDS[cmd](args);
        }, null, "terminal:" + cmd);
      } else {
        print("bash: " + cmd + ": command not found", "is-err");
      }
    }

    /** Tab: Vervollständigung für Pfade im letzten Token. */
    function complete() {
      var val = input.value;
      var m = /([^\s]*)$/.exec(val);
      var token = m ? m[1] : "";
      var slash = token.lastIndexOf("/");
      var dirPart = slash >= 0 ? token.slice(0, slash + 1) : "";
      var prefix = slash >= 0 ? token.slice(slash + 1) : token;
      var base = dirPart ? VFS.normalize(dirPart, cwd) : cwd;
      var node;
      try {
        node = VFS.stat(base);
      } catch (e) {
        return;
      }
      if (!node || node.type !== "dir") return;
      var matches = Object.keys(node.children).filter(function (k) {
        return k.indexOf(prefix) === 0;
      }).sort();
      if (!matches.length) return;
      if (matches.length === 1) {
        var child = node.children[matches[0]];
        var rest = matches[0].slice(prefix.length) + (child.type === "dir" ? "/" : " ");
        input.value = val + rest;
        return;
      }
      var common = matches.reduce(function (acc, s) {
        var i = 0;
        while (i < acc.length && i < s.length && acc.charAt(i) === s.charAt(i)) i++;
        return acc.slice(0, i);
      });
      if (common.length > prefix.length) input.value = val + common.slice(prefix.length);
      else {
        echo(val);
        printNode(matches.map(function (n) {
          var c = node.children[n];
          return { text: n + (c.type === "dir" ? "/" : ""), cls: c.type === "dir" ? "t-dir" : "t-file" };
        }));
      }
    }

    input.addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        e.preventDefault();
        var l = input.value;
        echo(l);
        input.value = "";
        if (l.trim()) {
          hist.push(l);
          if (hist.length > 100) hist.shift();
        }
        hIdx = -1;
        run(l);
        renderPrompt();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        if (!hist.length) return;
        if (hIdx === -1) {
          draft = input.value;
          hIdx = hist.length - 1;
        } else if (hIdx > 0) {
          hIdx--;
        }
        input.value = hist[hIdx];
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        if (hIdx === -1) return;
        if (hIdx < hist.length - 1) {
          hIdx++;
          input.value = hist[hIdx];
        } else {
          hIdx = -1;
          input.value = draft;
        }
      } else if (e.key === "Tab") {
        e.preventDefault();
        complete();
      } else if (e.key === "l" && e.ctrlKey) {
        e.preventDefault();
        out.innerHTML = "";
      }
    });
    root.addEventListener("pointerdown", function (e) {
      if (!e.target.closest || !e.target.closest(".term-input")) {
        setTimeout(function () {
          var sel = window.getSelection ? String(window.getSelection()) : "";
          if (!sel) input.focus({ preventScroll: true });
        }, 0);
      }
    });

    print("Liquid Glass OS " + Kernel.version + " · Terminal. Tippe „help“ für eine Übersicht.", "t-dim");
    renderPrompt();
    input.focus({ preventScroll: true });
  }

  WM.register("terminal", { title: "Terminal", w: 720, h: 460, single: false, open: open });

  window.Term = { parse: parse, APPS: APPS };
})();
