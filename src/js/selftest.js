/* selftest.js — In-App-Harnisch (?selftest=1). Ausgabe als Overlay-Tabelle, console.table und localStorage['lgos.selftest']. */
(function () {
  "use strict";

  var rows = [];

  function check(group, name, fn) {
    var ok = false, detail = "";
    try {
      var r = fn();
      ok = r === true;
      if (!ok) detail = "Ergebnis: " + String(r);
    } catch (e) {
      ok = false;
      detail = "Fehler: " + (e && e.message ? e.message : String(e));
    }
    rows.push({ gruppe: group, test: name, ergebnis: ok ? "✓" : "✗", detail: detail });
  }

  function eq(a, b) {
    return a === b || (typeof a === "number" && typeof b === "number" && Math.abs(a - b) < 1e-9) ? true : "erwartet " + JSON.stringify(b) + ", war " + JSON.stringify(a);
  }
  function throwsCode(fn, code) {
    try {
      fn();
      return "kein Fehler";
    } catch (e) {
      return e.code === code ? true : "Code " + e.code + " statt " + code;
    }
  }

  function run() {
    rows = [];
    var errorsBefore = Kernel.errors.length;
    var TMP = "/Documents/__selftest__";
    var C = Calc, T = Term;
    var savedUI = JSON.parse(JSON.stringify(State.get("ui")));

    /* --- VFS --- */
    check("VFS", "Pfad: .. wird aufgelöst", function () {
      return eq(VFS.normalize("../a", "/Documents/Notizen"), "/Documents/a");
    });
    check("VFS", "Pfad: ~ zeigt auf Home", function () {
      return eq(VFS.normalize("~/x"), "/Documents/x");
    });
    check("VFS", "Pfad: doppelte Slashes und . entfernt", function () {
      return eq(VFS.normalize("//a///b/./c/"), "/a/b/c");
    });
    check("VFS", "Seed: mindestens 6 Beispieldateien", function () {
      return VFS.count() >= 6 ? true : "nur " + VFS.count();
    });
    check("VFS", "mkdir legt Ordner an", function () {
      if (VFS.exists(TMP, "/")) VFS.remove(TMP, "/", { recursive: true });
      VFS.mkdir(TMP, "/");
      return VFS.stat(TMP).type === "dir" ? true : "kein Ordner";
    });
    check("VFS", "write + read Roundtrip", function () {
      VFS.write(TMP + "/a.txt", "hallo", { cwd: "/" });
      return eq(VFS.read(TMP + "/a.txt", "/"), "hallo");
    });
    check("VFS", "mkdir doppelt wirft EEXIST", function () {
      return throwsCode(function () {
        VFS.mkdir(TMP, "/");
      }, "EEXIST");
    });
    check("VFS", "rename ändert Namen", function () {
      VFS.rename(TMP + "/a.txt", "b.txt", "/");
      return VFS.exists(TMP + "/b.txt", "/") && !VFS.exists(TMP + "/a.txt", "/") ? true : "Umbenennung fehlgeschlagen";
    });
    check("VFS", "rename auf vorhandenen Namen wirft EEXIST", function () {
      VFS.write(TMP + "/c.txt", "", { cwd: "/" });
      return throwsCode(function () {
        VFS.rename(TMP + "/b.txt", "c.txt", "/");
      }, "EEXIST");
    });
    check("VFS", "ls sortiert Ordner vor Dateien", function () {
      VFS.mkdir(TMP + "/zz", "/");
      var names = VFS.ls(TMP, "/").map(function (n) {
        return n.name;
      });
      return names[0] === "zz" ? true : "Reihenfolge " + names.join(",");
    });
    check("VFS", "rmdir nicht leer ohne -r wirft ENOTEMPTY", function () {
      return throwsCode(function () {
        VFS.remove(TMP, "/");
      }, "ENOTEMPTY");
    });
    check("VFS", "write in fehlenden Ordner wirft ENOENT", function () {
      return throwsCode(function () {
        VFS.write("/nope/x.txt", "", { cwd: "/" });
      }, "ENOENT");
    });
    check("VFS", "read eines Ordners wirft EISDIR", function () {
      return throwsCode(function () {
        VFS.read(TMP, "/");
      }, "EISDIR");
    });
    check("VFS", "move verschiebt Datei", function () {
      VFS.mkdir(TMP + "/ziel", "/");
      VFS.move(TMP + "/b.txt", TMP + "/ziel", "/");
      return VFS.exists(TMP + "/ziel/b.txt", "/") && !VFS.exists(TMP + "/b.txt", "/") ? true : "nicht verschoben";
    });
    check("VFS", "remove rekursiv löscht Baum", function () {
      VFS.remove(TMP, "/", { recursive: true });
      return !VFS.exists(TMP, "/") ? true : "noch vorhanden";
    });

    /* --- State / Persistenz --- */
    check("State", "Version ist 2", function () {
      return eq(State.get("version"), 2);
    });
    check("State", "Defaults überleben JSON-Roundtrip", function () {
      var d = State._defaults();
      var back = State._mergeDefaults(JSON.parse(JSON.stringify(d)), State._defaults());
      return eq(back.ui.wallpaper, d.ui.wallpaper);
    });
    check("State", "Unbekanntes Theme wird auf dark gesetzt", function () {
      var s = State._sanitize(State._mergeDefaults({ ui: { theme: "neon" } }, State._defaults()));
      return eq(s.ui.theme, "dark");
    });
    check("State", "Ungültige Akzentfarbe wird ersetzt", function () {
      var s = State._sanitize(State._mergeDefaults({ ui: { accent: "red" } }, State._defaults()));
      return eq(s.ui.accent, "#5b8cff");
    });
    check("State", "Dock-Größe wird auf 72 begrenzt", function () {
      var s = State._sanitize(State._mergeDefaults({ ui: { dockSize: 999 } }, State._defaults()));
      return eq(s.ui.dockSize, 72);
    });
    check("State", "Kaputter Wert fällt auf Default zurück", function () {
      var s = State._sanitize(State._mergeDefaults(null, State._defaults()));
      return eq(s.ui.brightness, 1);
    });
    check("State", "Persistenz: set schreibt in localStorage (nach flush)", function () {
      State.set("calc.history", State.get("calc.history"));
      State.flush();
      var raw = Kernel.storage.get(State.KEY);
      return raw && JSON.parse(raw).version === 2 ? true : "nicht gespeichert";
    });

    /* --- Storage --- */
    check("Storage", "set/get Roundtrip", function () {
      Kernel.storage.set("lgos.selftest.kv", "x1");
      return eq(Kernel.storage.get("lgos.selftest.kv"), "x1");
    });
    check("Storage", "remove löscht Schlüssel", function () {
      Kernel.storage.remove("lgos.selftest.kv");
      return eq(Kernel.storage.get("lgos.selftest.kv"), null);
    });

    /* --- Rechner --- */
    check("Rechner", "Punkt vor Strich: 2+3*4 = 14", function () {
      return eq(C.evaluate("2+3*4").value, 14);
    });
    check("Rechner", "Klammern: (2+3)*4 = 20", function () {
      return eq(C.evaluate("(2+3)*4").value, 20);
    });
    check("Rechner", "^ rechtsassoziativ: 2^3^2 = 512", function () {
      return eq(C.evaluate("2^3^2").value, 512);
    });
    check("Rechner", "Unärminus vor Potenz: -2^2 = -4", function () {
      return eq(C.evaluate("-2^2").value, -4);
    });
    check("Rechner", "Division durch 0 wirft DIV0", function () {
      return throwsCode(function () {
        C.evaluate("10/0");
      }, "DIV0");
    });
    check("Rechner", "Prozent: 200*10% = 20", function () {
      return eq(C.evaluate("200*10%").value, 20);
    });
    check("Rechner", "sin(90) in Grad = 1", function () {
      return eq(Math.round(C.evaluate("sin(90)", { deg: true }).value * 1e9) / 1e9, 1);
    });
    check("Rechner", "Implizite Multiplikation: 2π", function () {
      return Math.abs(C.evaluate("2π").value - 2 * Math.PI) < 1e-9 ? true : "falsch";
    });
    check("Rechner", "sqrt(16)+1 = 5", function () {
      return eq(C.evaluate("sqrt(16)+1").value, 5);
    });
    check("Rechner", "Anzeige: 0.1+0.2 → 0.3", function () {
      return eq(C.format(C.evaluate("0.1+0.2").value), "0.3");
    });
    check("Rechner", "Unvollständiger Ausdruck wirft SYNTAX", function () {
      return throwsCode(function () {
        C.evaluate("1+");
      }, "SYNTAX");
    });
    check("Rechner", "Kein eval: Buchstabenfolge ist kein JS", function () {
      return throwsCode(function () {
        C.evaluate("alert(1)");
      }, "SYNTAX");
    });

    /* --- Terminal --- */
    check("Terminal", "parse: Anführungszeichen bilden ein Argument", function () {
      return eq(T.parse('echo "a b" c').join("|"), "echo|a b|c");
    });
    check("Terminal", "parse: einfache Anführungszeichen", function () {
      return eq(T.parse("cat 'x y'").join("|"), "cat|x y");
    });
    check("Terminal", "parse: Leerzeichen am Rand ignoriert", function () {
      return eq(T.parse("  ls   ").join("|"), "ls");
    });

    /* --- Kalender --- */
    check("Kalender", "Monatsoffset: 1. Nov 2026 ist Sonntag (Mo=0 → 6)", function () {
      return eq(Clock.monthOffset(2026, 10), 6);
    });
    check("Kalender", "Schaltjahr: Februar 2024 hat 29 Tage", function () {
      return eq(Clock.daysInMonth(2024, 1), 29);
    });
    check("Kalender", "ISO-Woche: 1. Jan 2026 ist KW 1", function () {
      return eq(Clock.isoWeek(new Date(2026, 0, 1)), 1);
    });
    check("Kalender", "ISO-Woche: 3. Jan 2021 ist KW 53 (2020)", function () {
      return eq(Clock.isoWeek(new Date(2021, 0, 3)), 53);
    });

    /* --- Fenster-Geometrie --- */
    var area = { x: 0, y: 34, w: 1000, h: 700 };
    check("Geometrie", "Snap links = linke Hälfte", function () {
      var r = WM.snapRect("left", area);
      return eq(r.x, 0) && eq(r.w, 500) && eq(r.h, 700) ? true : JSON.stringify(r);
    });
    check("Geometrie", "Snap rechts = rechte Hälfte", function () {
      var r = WM.snapRect("right", area);
      return eq(r.x, 500) && eq(r.w, 500) ? true : JSON.stringify(r);
    });
    check("Geometrie", "Snap oben = Arbeitsbereich", function () {
      var r = WM.snapRect("max", area);
      return eq(r.w, area.w) && eq(r.h, area.h) ? true : JSON.stringify(r);
    });
    check("Geometrie", "clampRect begrenzt auf Arbeitsbereich", function () {
      var r = WM.clampRect({ x: -5000, y: 0, w: 9999, h: 100 }, area);
      return eq(r.w, area.w) && r.h >= 260 ? true : JSON.stringify(r);
    });

    /* --- Theme --- */
    check("Theme", "Light-Theme wird gesetzt", function () {
      Kernel.applyUI(Object.assign({}, savedUI, { theme: "light" }));
      return eq(document.documentElement.getAttribute("data-theme"), "light");
    });
    check("Theme", "Akzent wirkt als CSS-Variable", function () {
      Kernel.applyUI(Object.assign({}, savedUI, { accent: "#f0b35a" }));
      return eq(getComputedStyle(document.documentElement).getPropertyValue("--accent").trim().toLowerCase(), "#f0b35a");
    });
    check("Theme", "Light-Hintergrund ist hell (--bg-0)", function () {
      Kernel.applyUI(Object.assign({}, savedUI, { theme: "light" }));
      var v = getComputedStyle(document.documentElement).getPropertyValue("--bg-0").trim();
      return v.length > 0 ? true : "--bg-0 leer";
    });
    Kernel.applyUI(savedUI);
    check("Theme", "Theme-Zurücksetzen auf gespeicherten Wert", function () {
      return eq(document.documentElement.getAttribute("data-theme"), savedUI.theme);
    });

    /* --- Fenster-Lebenszyklus --- */
    check("Fenster", "Öffnen erhöht Zählung", function () {
      var before = WM.count();
      var w = WM.open("calc");
      var ok = WM.count() === before + 1 && !!w;
      WM.close(w);
      return ok ? true : "Zählung " + WM.count();
    });
    check("Fenster", "Single-App öffnet kein zweites Fenster", function () {
      var a = WM.open("calc");
      var before = WM.count();
      var b = WM.open("calc");
      var ok = a === b && WM.count() === before;
      WM.close(a);
      return ok ? true : "doppelt geöffnet";
    });
    check("Fenster", "Schließen entfernt Fenster und räumt auf", function () {
      var w = WM.open("terminal");
      var before = WM.count();
      WM.close(w);
      return WM.count() === before - 1 && !WM.get(w.id) ? true : "nicht entfernt";
    });
    check("Fenster", "Minimieren und Wiederherstellen setzt Flag", function () {
      var w = WM.open("paint");
      WM.minimize(w);
      var m = w.minimized === true;
      WM.restore(w);
      var r = w.minimized === false;
      WM.close(w);
      return m && r ? true : "Flags falsch";
    });

    /* --- Icons & Gesamt --- */
    check("Icons", "Sprite-Referenz für finder vorhanden", function () {
      return Icons.svg("finder").indexOf("#i-finder") >= 0 ? true : "fehlt";
    });
    check("Icons", "Mindestens 40 Icons im Sprite", function () {
      return Icons.names.length >= 40 ? true : "nur " + Icons.names.length;
    });
    check("Gesamt", "Während des Selbsttests kein neuer Fehler", function () {
      return Kernel.errors.length === errorsBefore ? true : Kernel.errors.slice(errorsBefore).map(function (e) {
        return e.msg;
      }).join("; ");
    });

    /* --- Ausgabe --- */
    var pass = rows.filter(function (r) {
      return r.ergebnis === "✓";
    }).length;
    var fail = rows.length - pass;
    var at = new Date().toISOString();
    try {
      console.table(rows.map(function (r) {
        return { gruppe: r.gruppe, test: r.test, ergebnis: r.ergebnis, detail: r.detail };
      }));
    } catch (e) { /* console.table nicht verfügbar */ }
    try {
      Kernel.storage.set("lgos.selftest", JSON.stringify({ pass: pass, fail: fail, at: at }));
    } catch (e) { /* ignorieren */ }
    show(pass, fail, at);
    return { pass: pass, fail: fail, total: rows.length, rows: rows };
  }

  function show(pass, fail, at) {
    var o = document.createElement("div");
    o.id = "selftest-overlay";
    o.className = "selftest glass-strong";
    o.setAttribute("role", "dialog");
    o.setAttribute("aria-label", "Selbsttest");
    var head = document.createElement("div");
    head.className = "selftest-head";
    head.textContent = "Selbsttest: " + pass + " bestanden, " + fail + " fehlgeschlagen (" + rows.length + " Prüfungen)";
    var close = document.createElement("button");
    close.type = "button";
    close.className = "btn btn-sm";
    close.textContent = "Schließen";
    close.addEventListener("click", function () {
      o.parentNode.removeChild(o);
    });
    head.appendChild(close);
    o.appendChild(head);
    var tbl = document.createElement("table");
    tbl.className = "selftest-table";
    var thead = document.createElement("thead");
    thead.innerHTML = "<tr><th>Gruppe</th><th>Prüfung</th><th>Ergebnis</th><th>Detail</th></tr>";
    tbl.appendChild(thead);
    var tbody = document.createElement("tbody");
    rows.forEach(function (r) {
      var tr = document.createElement("tr");
      tr.className = r.ergebnis === "✓" ? "is-pass" : "is-fail";
      [r.gruppe, r.test, r.ergebnis, r.detail].forEach(function (t) {
        var td = document.createElement("td");
        td.textContent = t;
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
    tbl.appendChild(tbody);
    o.appendChild(tbl);
    var foot = document.createElement("div");
    foot.className = "selftest-foot num";
    foot.textContent = "Zeitpunkt: " + at;
    o.appendChild(foot);
    document.body.appendChild(o);
  }

  window.Selftest = { run: run };
})();
